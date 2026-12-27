import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { supabase } from '@/data/supabase';
import { resolvePlanSpecAsync as resolvePlanSpec } from '@/lib/subscriptionPlans';
import { isFdeDiagnosticScope, resolveMaintenancePlanKey, type DiscoveryBrief } from '@/lib/clientOrder';
import {
  getSettlementFxRate,
  mergeChangeOrderIntoScope,
  type PricingSnapshot,
  type PromoDiscountInfo,
} from '@/lib/pricing';
import { getActivePricingCatalog } from '@/lib/pricingCatalog';
import { recordPromoRedemptionServer } from '@/lib/promo';
import {
  sendPaymentConfirmationNotifications,
  sendRetrieverSubscriptionNotifications,
  sendFinalBalanceSettlementNotifications,
  sendPlaygroundFulfillmentEmail,
} from '@/lib/emailNotification';
import {
  deactivateRetrieverEngineTenant,
  ensureRetrieverEngineTenant,
} from '@/lib/retrieverProvision';
import {
  clearStoredTenantKey,
  loadTenantApiKey,
  persistTenantApiKey,
  stripLegacyRetrieverKey,
} from '@/lib/ragTenantKeys';
import { encryptSecret, hashSecret } from '@/lib/secretBox';
import {
  claimAndSettlePlaygroundOrder,
  generatePlaygroundLicenseKey,
  inviteCustomerToGitHubRepo,
  normalizePlaygroundProduct,
  recordPlaygroundAffiliateCommission,
  resolvePlaygroundTierPackage,
} from '@/lib/playgroundCommerce';
import { getPlaygroundItemBySlug } from '@/data/playgroundItems';


const KNOWN_MILESTONE_TYPES = new Set(['deposit', 'beta', 'balance', 'full', 'change_order', 'custom']);

function normalizeMilestoneType(raw: unknown): string {
  const value = String(raw ?? '').trim().toLowerCase();
  return KNOWN_MILESTONE_TYPES.has(value) ? value : '';
}

function normalizePaidAmountToInvoiceCurrency(
  amountPaise: number,
  paymentCurrency: string,
  invoiceCurrency: string,
  fxRate: number
): number | null {
  if (!Number.isFinite(amountPaise) || amountPaise < 0) return null;
  const paid = amountPaise / 100;
  const payCurr = paymentCurrency.trim().toUpperCase();
  const invCurr = invoiceCurrency.trim().toUpperCase();
  if (payCurr === invCurr) return paid;
  if (payCurr === 'USD' && invCurr === 'INR') return paid * fxRate;
  if (payCurr === 'INR' && invCurr === 'USD') return paid / fxRate;
  return null;
}

function assertWriteOk(error: unknown, message: string): void {
  if (error) {
    throw new Error(`${message}: ${(error as { message?: string }).message || 'write failed'}`);
  }
}

export async function POST(req: Request) {
  let releaseEventClaim: (() => Promise<void>) | null = null;
  let revertInvoiceClaim: (() => Promise<void>) | null = null;
  try {
    // M8: require the dedicated webhook signing secret. Never fall back to the
    // API key secret, which is shared with Razorpay REST calls and browser
    // order flows, weakening fail-closed webhook verification.
    const WEBHOOK_SECRET = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
    const rawBody = await req.text();
    const signature = req.headers.get('x-razorpay-signature');

    if (!signature) {
      return NextResponse.json({ error: 'Missing Razorpay signature header' }, { status: 400 });
    }

    if (!WEBHOOK_SECRET) {
      console.error('Razorpay webhook secret not configured on server.');
      return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 500 });
    }

    // Verify HMAC-SHA256 signature against raw body
    const expectedSignature = crypto
      .createHmac('sha256', WEBHOOK_SECRET)
      .update(rawBody)
      .digest('hex');

    const expectedBuf = Buffer.from(expectedSignature, 'utf-8');
    const signatureBuf = Buffer.from(signature, 'utf-8');

    if (
      expectedBuf.byteLength !== signatureBuf.byteLength ||
      !crypto.timingSafeEqual(expectedBuf, signatureBuf)
    ) {
      console.warn('Razorpay webhook signature mismatch');
      return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 400 });
    }

    const payload = JSON.parse(rawBody);
    const event = payload.event;
    const headerEventId = req.headers.get('x-razorpay-event-id')?.trim();
    const payloadEventId =
      typeof payload.event_id === 'string' ? payload.event_id.trim() : '';
    const subEntity = payload.payload?.subscription?.entity;
    const subscriptionFallbackId =
      typeof event === 'string' &&
      event.startsWith('subscription.') &&
      typeof subEntity?.id === 'string' &&
      subEntity.id.trim()
        ? `${event}:${subEntity.id.trim()}:${
            typeof subEntity.status === 'string' ? subEntity.status.trim() : ''
          }:${
            typeof subEntity.current_end === 'number' || typeof subEntity.current_end === 'string'
              ? subEntity.current_end
              : ''
          }`
        : '';
    // H16: header first, then payload.event_id, then a deterministic
    // subscription fallback so lifecycle events without event_id still process
    // and retries dedupe on the same ledger key.
    const refundFallbackId =
      typeof event === 'string' &&
      (event.startsWith('refund.') || event === 'payment.refunded') &&
      typeof payload.payload?.refund?.entity?.id === 'string'
        ? `refund:${payload.payload.refund.entity.id}:${
            typeof payload.payload?.refund?.entity?.payment_id === 'string'
              ? payload.payload.refund.entity.payment_id
              : ''
          }`
        : '';
    const eventId =
      headerEventId ||
      payloadEventId ||
      subscriptionFallbackId ||
      refundFallbackId ||
      payload.payload?.payment?.entity?.id ||
      payload.payload?.order?.entity?.id ||
      payload.payload?.invoice?.entity?.id;
    if (!eventId) {
      return NextResponse.json({ error: 'Webhook event is missing an event identifier.' }, { status: 400 });
    }

    if (!supabase) {
      return NextResponse.json({ status: 'ok', mode: 'degraded' });
    }

    const db = supabase;

    // Insert into the unique event ledger before processing. If Razorpay
    // retries the same event, the database uniqueness constraint blocks it.
    const { error: idempotencyError } = await supabase.from('processed_webhooks').insert({
      event_id: eventId,
      event_type: event,
      processed_at: new Date().toISOString(),
    });
    if (idempotencyError) {
      if (idempotencyError.code === '23505') {
        return NextResponse.json({ status: 'ok', duplicate: true });
      }
      console.error('Webhook idempotency ledger failure:', idempotencyError);
      return NextResponse.json({ error: 'Could not record webhook event.' }, { status: 500 });
    }

    // The ledger row is a claim, not proof of settlement. If any mutation
    // below fails, release the claim so Razorpay's retry can settle it.
    releaseEventClaim = async () => {
      try {
        const { error: releaseError } = await db
          .from('processed_webhooks')
          .delete()
          .eq('event_id', eventId);
        if (releaseError) {
          console.error('Webhook ledger release failure:', releaseError);
        }
      } catch (releaseError) {
        console.error('Webhook ledger release failure:', releaseError);
      }
    };

    // M8: idempotent refund reversal. A processed refund marks the invoice /
    // playground order refunded exactly once (CAS from paid -> refunded),
    // reverses the settled scope milestone, and revokes engine access or
    // playground license entitlements.
    if (
      event === 'refund.created' ||
      event === 'refund.processed' ||
      event === 'payment.refunded' ||
      event === 'refund.failed'
    ) {
      if (event === 'refund.failed') {
        return NextResponse.json({ status: 'ok', ignored: 'refund_failed' });
      }

      const nowIso = new Date().toISOString();
      const refundEntity = payload.payload?.refund?.entity;
      const refundPaymentEntity = payload.payload?.payment?.entity;
      const rawRefundPaymentId =
        refundEntity?.payment_id || refundPaymentEntity?.id || '';
      const refundPaymentId =
        typeof rawRefundPaymentId === 'string' ? rawRefundPaymentId.trim() : '';
      const refundOrderId =
        (typeof refundPaymentEntity?.order_id === 'string' && refundPaymentEntity.order_id) ||
        (typeof payload.payload?.order?.entity?.id === 'string'
          ? payload.payload.order.entity.id
          : '');
      const refundNotes = (
        refundEntity?.notes &&
        typeof refundEntity.notes === 'object' &&
        !Array.isArray(refundEntity.notes)
          ? refundEntity.notes
          : {}
      ) as Record<string, unknown>;
      const refundPaymentNotes = (
        refundPaymentEntity?.notes &&
        typeof refundPaymentEntity.notes === 'object' &&
        !Array.isArray(refundPaymentEntity.notes)
          ? refundPaymentEntity.notes
          : {}
      ) as Record<string, unknown>;
      const refundNoteInvId =
        (typeof refundNotes.invoice_id === 'string' && refundNotes.invoice_id) ||
        (typeof refundPaymentNotes.invoice_id === 'string' && refundPaymentNotes.invoice_id) ||
        '';
      const refundNoteInvNum =
        (typeof refundNotes.invoice_number === 'string' && refundNotes.invoice_number) ||
        (typeof refundPaymentNotes.invoice_number === 'string' && refundPaymentNotes.invoice_number) ||
        '';
      const refundMilestoneHint = normalizeMilestoneType(
        refundNotes.milestone_type || refundPaymentNotes.milestone_type
      );

      type RefundInvoiceRow = {
        id: string;
        invoice_number: string;
        scope_id: string | null;
        payment_status: string;
        razorpay_payment_id: string | null;
        amount: number;
        currency: string;
        customer_email: string;
        customer_name: string;
        milestone_name: string;
        milestone_type?: string | null;
        amount_paid?: number | null;
      };
      const refundInvoiceSelect =
        'id, invoice_number, scope_id, payment_status, razorpay_payment_id, amount, currency, customer_email, customer_name, milestone_name, milestone_type, amount_paid';
      let refundInvoice: RefundInvoiceRow | null = null;
      const lookupRefundInvoice = async (
        column: 'id' | 'invoice_number' | 'razorpay_payment_id' | 'razorpay_order_id',
        value: string
      ): Promise<RefundInvoiceRow | null> => {
        const { data, error } = await db
          .from('invoices')
          .select(refundInvoiceSelect)
          .eq(column, value)
          .maybeSingle();
        assertWriteOk(error, 'Could not load refund invoice');
        return (data as RefundInvoiceRow | null) ?? null;
      };

      if (refundNoteInvId) refundInvoice = await lookupRefundInvoice('id', refundNoteInvId);
      if (!refundInvoice && refundNoteInvNum) {
        refundInvoice = await lookupRefundInvoice('invoice_number', refundNoteInvNum);
      }
      if (!refundInvoice && refundPaymentId) {
        refundInvoice = await lookupRefundInvoice('razorpay_payment_id', refundPaymentId);
      }
      if (!refundInvoice && refundOrderId) {
        refundInvoice = await lookupRefundInvoice('razorpay_order_id', refundOrderId);
      }

      if (refundInvoice) {
        if (refundInvoice.payment_status === 'refunded') {
          return NextResponse.json({ status: 'ok', duplicate: true, already_refunded: true });
        }
        if (refundInvoice.payment_status !== 'paid') {
          return NextResponse.json({ status: 'ok', ignored: 'invoice_not_refundable' });
        }

        const priorRefundAmountPaid = Number(refundInvoice.amount_paid || 0);
        const { data: refundedRows, error: refundUpdateError } = await supabase
          .from('invoices')
          .update({
            payment_status: 'refunded',
            amount_paid: 0,
            updated_at: nowIso,
          })
          .eq('id', refundInvoice.id)
          .eq('payment_status', 'paid')
          .select('id');
        assertWriteOk(refundUpdateError, 'Could not mark invoice refunded');
        const wonRefund = Array.isArray(refundedRows)
          ? refundedRows.length > 0
          : Boolean(refundedRows);
        if (!wonRefund) {
          return NextResponse.json({ status: 'ok', duplicate: true, already_refunded: true });
        }

        const refundedInvoiceId = refundInvoice.id;
        revertInvoiceClaim = async () => {
          try {
            const { error: revertError } = await db
              .from('invoices')
              .update({
                payment_status: 'paid',
                amount_paid: priorRefundAmountPaid,
                updated_at: new Date().toISOString(),
              })
              .eq('id', refundedInvoiceId)
              .eq('payment_status', 'refunded');
            if (revertError) {
              console.error('Webhook refund reversal revert failure:', revertError);
            }
          } catch (revertErr) {
            console.error('Webhook refund reversal revert error:', revertErr);
          }
        };

        if (refundInvoice.scope_id) {
          const { data: refundScope, error: refundScopeErr } = await supabase
            .from('client_scopes')
            .select(
              'id, deposit_paid, beta_paid, balance_paid, is_fully_paid, retriever_tenant_id, metadata'
            )
            .eq('id', refundInvoice.scope_id)
            .maybeSingle();
          assertWriteOk(refundScopeErr, 'Could not load refund scope');

          if (refundScope) {
            const milestone =
              normalizeMilestoneType(refundInvoice.milestone_type) || refundMilestoneHint;
            const scopeUpdate: Record<string, unknown> = { updated_at: nowIso };
            let revokeTenantId: string | null = null;

            if (milestone === 'deposit') {
              scopeUpdate.deposit_paid = false;
              scopeUpdate.delivery_stage = 'architecture';
              scopeUpdate.status = 'Deposit Refunded';
              revokeTenantId = (refundScope.retriever_tenant_id as string | null) || null;
            } else if (milestone === 'beta') {
              scopeUpdate.beta_paid = false;
              scopeUpdate.delivery_stage = 'engineering';
              scopeUpdate.status = 'Beta Payment Refunded';
            } else if (milestone === 'balance') {
              scopeUpdate.balance_paid = false;
              scopeUpdate.is_fully_paid = false;
              scopeUpdate.delivery_stage = refundScope.beta_paid ? 'staging' : 'engineering';
              scopeUpdate.status = 'Balance Payment Refunded';
            } else if (milestone === 'full') {
              scopeUpdate.deposit_paid = false;
              scopeUpdate.balance_paid = false;
              scopeUpdate.is_fully_paid = false;
              scopeUpdate.delivery_stage = 'architecture';
              scopeUpdate.status = 'Payment Refunded';
              scopeUpdate.sow_hash = '';
              revokeTenantId = (refundScope.retriever_tenant_id as string | null) || null;
            }

            if (revokeTenantId) {
              try {
                await deactivateRetrieverEngineTenant({ tenantId: revokeTenantId });
              } catch (deactivateErr) {
                console.warn('Could not deactivate Retriever tenant on refund:', deactivateErr);
              }
              await clearStoredTenantKey(revokeTenantId, nowIso);
              scopeUpdate.retriever_tenant_id = null;
              scopeUpdate.metadata = stripLegacyRetrieverKey(refundScope.metadata);
            }

            if (Object.keys(scopeUpdate).length > 1) {
              let scopeRefundQuery = supabase
                .from('client_scopes')
                .update(scopeUpdate)
                .eq('id', refundInvoice.scope_id);
              if (milestone === 'deposit' || milestone === 'full') {
                scopeRefundQuery = scopeRefundQuery.eq('deposit_paid', true);
              } else if (milestone === 'beta') {
                scopeRefundQuery = scopeRefundQuery.eq('beta_paid', true);
              } else if (milestone === 'balance') {
                scopeRefundQuery = scopeRefundQuery.eq('balance_paid', true);
              }
              const { error: scopeRefundErr } = await scopeRefundQuery;
              assertWriteOk(scopeRefundErr, 'Could not reverse refunded scope milestone');
            }
          }
        }

        revertInvoiceClaim = null;
        return NextResponse.json({
          status: 'ok',
          refunded: true,
          invoice_id: refundInvoice.id,
          invoice_number: refundInvoice.invoice_number,
        });
      }

      // Playground digital order refunds: mark the order refunded once and
      // revoke the persisted license so downloads stop authorizing.
      type RefundPlaygroundOrder = { id: string; order_number: string; status: string };
      let playgroundRefundOrder: RefundPlaygroundOrder | null = null;
      if (refundPaymentId) {
        const { data, error } = await supabase
          .from('playground_orders')
          .select('id, order_number, status')
          .eq('razorpay_payment_id', refundPaymentId)
          .maybeSingle();
        assertWriteOk(error, 'Could not load playground order for refund');
        playgroundRefundOrder = (data as RefundPlaygroundOrder | null) ?? null;
      }
      if (!playgroundRefundOrder && refundOrderId) {
        const { data, error } = await supabase
          .from('playground_orders')
          .select('id, order_number, status')
          .eq('razorpay_order_id', refundOrderId)
          .maybeSingle();
        assertWriteOk(error, 'Could not load playground order for refund');
        playgroundRefundOrder = (data as RefundPlaygroundOrder | null) ?? null;
      }
      if (playgroundRefundOrder) {
        if (playgroundRefundOrder.status === 'refunded') {
          return NextResponse.json({ status: 'ok', duplicate: true, already_refunded: true });
        }
        const pgRefundOrderId = playgroundRefundOrder.id;
        const { data: pgRefundRows, error: pgRefundErr } = await supabase
          .from('playground_orders')
          .update({ status: 'refunded', updated_at: nowIso })
          .eq('id', pgRefundOrderId)
          .eq('status', 'paid')
          .select('id');
        assertWriteOk(pgRefundErr, 'Could not mark playground order refunded');
        const wonPgRefund = Array.isArray(pgRefundRows)
          ? pgRefundRows.length > 0
          : Boolean(pgRefundRows);
        if (!wonPgRefund) {
          return NextResponse.json({ status: 'ok', duplicate: true, already_refunded: true });
        }

        revertInvoiceClaim = async () => {
          try {
            await db
              .from('playground_orders')
              .update({ status: 'paid', updated_at: new Date().toISOString() })
              .eq('id', pgRefundOrderId)
              .eq('status', 'refunded');
          } catch (revertErr) {
            console.error('Webhook playground refund revert error:', revertErr);
          }
        };

        const { error: pgLicenseErr } = await supabase
          .from('playground_licenses')
          .update({
            is_active: false,
            revocation_reason: 'refunded',
            updated_at: nowIso,
          })
          .eq('order_id', pgRefundOrderId);
        assertWriteOk(pgLicenseErr, 'Could not revoke playground license');

        revertInvoiceClaim = null;
        return NextResponse.json({
          status: 'ok',
          refunded: true,
          playground_order: playgroundRefundOrder.order_number,
        });
      }

      return NextResponse.json({ status: 'ok', ignored: 'unknown_refund' });
    }

    if (event === 'payment.captured' || event === 'order.paid' || event === 'invoice.paid') {
      const paymentEntity = payload.payload?.payment?.entity;
      const orderEntity = payload.payload?.order?.entity;
      const invoiceEntity = payload.payload?.invoice?.entity;

      const razorpayOrderId =
        paymentEntity?.order_id ||
        orderEntity?.id ||
        invoiceEntity?.order_id ||
        (paymentEntity?.id?.startsWith('order_') ? paymentEntity?.id : '');

      const razorpayInvoiceId =
        invoiceEntity?.id ||
        paymentEntity?.invoice_id ||
        orderEntity?.invoice_id ||
        (paymentEntity?.id?.startsWith('inv_') ? paymentEntity?.id : '');

      const razorpayPaymentId =
        (paymentEntity?.id?.startsWith('pay_') ? paymentEntity?.id : '') ||
        invoiceEntity?.payment_id ||
        paymentEntity?.id ||
        '';

      const nowIso = new Date().toISOString();

      // Check for digital goods playground order settlement
      if (razorpayOrderId) {
        const { data: pgOrder, error: pgLookupErr } = await supabase
          .from('playground_orders')
          .select('*')
          .eq('razorpay_order_id', razorpayOrderId)
          .maybeSingle();
        assertWriteOk(pgLookupErr, 'Could not load playground order');

        if (pgOrder) {
          const { wonSettlementRace, order } = await claimAndSettlePlaygroundOrder(
            supabase,
            pgOrder.id,
            razorpayOrderId,
            razorpayPaymentId || pgOrder.razorpay_payment_id || '',
            signature
          );

          if (wonSettlementRace && order) {
            let product = getPlaygroundItemBySlug(order.product_slug);
            try {
              const { data: dbProduct, error: dbProductErr } = await supabase
                .from('playground_products')
                .select('*')
                .eq('slug', order.product_slug)
                .maybeSingle();
              if (dbProduct && !dbProductErr) {
                product = normalizePlaygroundProduct(dbProduct as Record<string, unknown>, product);
              }
            } catch {}

            const tierResolution = product
              ? resolvePlaygroundTierPackage(product, order.tier_id)
              : { packageKey: `${order.product_slug}/package.zip`, licenseType: 'commercial_single' };

            let licenseKey = generatePlaygroundLicenseKey();
            const { error: licErr } = await supabase.from('playground_licenses').insert({
              license_key: licenseKey,
              order_id: order.id,
              customer_email: order.customer_email,
              product_slug: order.product_slug,
              license_type: tierResolution.licenseType,
              is_active: true,
            });
            if (licErr) {
              const { data: existingLic, error: existingLicErr } = await supabase
                .from('playground_licenses')
                .select('license_key')
                .eq('order_id', order.id)
                .maybeSingle();
              if (existingLic?.license_key && !existingLicErr) {
                licenseKey = existingLic.license_key;
              } else {
                throw new Error(
                  `Could not persist playground license: ${(licErr as { message?: string }).message || 'insert failed'}`
                );
              }
            }

            const downloadGatewayUrl = `/api/playground/download?token=${encodeURIComponent(order.download_token)}&order=${encodeURIComponent(order.order_number)}`;

            sendPlaygroundFulfillmentEmail({
              customerName: order.customer_name || 'Valued Customer',
              customerEmail: order.customer_email,
              orderNumber: order.order_number,
              productTitle: order.product_title,
              productSlug: order.product_slug,
              amount: Number(order.amount),
              currency: order.currency,
              licenseKey,
              downloadSignedUrl: downloadGatewayUrl,
              downloadToken: order.download_token,
              githubUsername: order.github_username || undefined,
              githubRepoSource: product?.githubRepoSource,
            }).catch((e) => console.warn('Webhook email error:', e));

            if (order.github_username && product?.githubRepoSource) {
              inviteCustomerToGitHubRepo(product.githubRepoSource, order.github_username).catch(() => {});
            }

            if (order.referral_code) {
              recordPlaygroundAffiliateCommission(supabase, order).catch(() => {});
            }
          }

          return NextResponse.json({
            status: 'ok',
            playground_order: pgOrder.order_number,
            settled: wonSettlementRace,
            idempotent: !wonSettlementRace,
          });
        }
      }

      const capturedAmountPaise = Number(
        paymentEntity?.amount ??
          orderEntity?.amount_paid ??
          orderEntity?.amount ??
          invoiceEntity?.amount_paid ??
          invoiceEntity?.amount
      );
      const capturedCurrency = String(
        paymentEntity?.currency || orderEntity?.currency || invoiceEntity?.currency || ''
      ).trim().toUpperCase();
      if (!Number.isFinite(capturedAmountPaise) || capturedAmountPaise <= 0 || !capturedCurrency) {
        await releaseEventClaim?.();
        return NextResponse.json(
          { error: 'Webhook payment amount and currency are required.' },
          { status: 400 }
        );
      }

      // Resolve the internal invoice: notes identifiers first (immutable
      // order-creation binding), then razorpay_invoice_id, then legacy
      // razorpay_order_id lookup.
      let invoice: {
        id: string;
        invoice_number: string;
        scope_id: string | null;
        payment_status: string;
        razorpay_payment_id: string | null;
        amount: number;
        currency: string;
        customer_email: string;
        customer_name: string;
        milestone_name: string;
        milestone_type?: string | null;
        amount_paid?: number | null;
      } | null = null;
      const invoiceSelect =
        'id, invoice_number, scope_id, payment_status, razorpay_payment_id, amount, currency, customer_email, customer_name, milestone_name, milestone_type, amount_paid';
      const noteInvId =
        paymentEntity?.notes?.invoice_id ||
        orderEntity?.notes?.invoice_id ||
        invoiceEntity?.notes?.invoice_id;
      const noteInvNum =
        paymentEntity?.notes?.invoice_number ||
        orderEntity?.notes?.invoice_number ||
        invoiceEntity?.notes?.invoice_number;

      if (noteInvId) {
        const { data, error: noteIdErr } = await supabase
          .from('invoices')
          .select(invoiceSelect)
          .eq('id', noteInvId)
          .maybeSingle();
        assertWriteOk(noteIdErr, 'Could not load payment invoice');
        if (data) invoice = data;
      }
      if (!invoice && noteInvNum) {
        const { data, error: noteNumErr } = await supabase
          .from('invoices')
          .select(invoiceSelect)
          .eq('invoice_number', noteInvNum)
          .maybeSingle();
        assertWriteOk(noteNumErr, 'Could not load payment invoice');
        if (data) invoice = data;
      }

      if (!invoice && razorpayInvoiceId) {
        const { data, error: invoiceError } = await supabase
          .from('invoices')
          .select(invoiceSelect)
          .eq('razorpay_invoice_id', razorpayInvoiceId)
          .maybeSingle();
        assertWriteOk(invoiceError, 'Could not load payment invoice');
        if (data) {
          invoice = data;
        }
      }

      if (!invoice && razorpayOrderId) {
        const { data, error: invoiceError } = await supabase
          .from('invoices')
          .select(invoiceSelect)
          .eq('razorpay_order_id', razorpayOrderId)
          .maybeSingle();
        assertWriteOk(invoiceError, 'Could not load payment invoice');
        if (data) {
          invoice = data;
        }
      }

      if (!invoice) {
        return NextResponse.json({ status: 'ok', ignored: 'unknown_order_or_invoice' });
      }

      // Already settled: any duplicate distinct event (e.g. order.paid after
      // payment.captured) must not re-run milestone mutations or notifications.
      if (invoice.payment_status === 'paid') {
        return NextResponse.json({ status: 'ok', duplicate: true, already_settled: true });
      }
      if (invoice.payment_status !== 'pending' && invoice.payment_status !== 'issued') {
        return NextResponse.json({ status: 'ok', ignored: 'invoice_not_payable' });
      }

      // H3: milestone type must be explicit on the invoice (or system order notes).
      // Never infer final balance/live from deposit_paid or milestone_name text.
      const invoiceMilestoneType = normalizeMilestoneType(invoice.milestone_type);
      const noteMilestoneType = normalizeMilestoneType(
        paymentEntity?.notes?.milestone_type ||
          orderEntity?.notes?.milestone_type ||
          invoiceEntity?.notes?.milestone_type
      );
      const milestoneType = invoiceMilestoneType || noteMilestoneType;

      // H2: validate captured amount and currency (FX-normalized) against the invoice.
      const invoiceAmount = Number(invoice.amount);
      const invoiceCurrency = String(invoice.currency || 'INR').trim().toUpperCase();
      if (!Number.isFinite(invoiceAmount) || invoiceAmount <= 0 || !invoiceCurrency) {
        throw new Error('Stored invoice amount is invalid.');
      }
      const fxRate = getSettlementFxRate();
      const paidInInvoiceCurrency = normalizePaidAmountToInvoiceCurrency(
        capturedAmountPaise,
        capturedCurrency,
        invoiceCurrency,
        fxRate
      );
      if (paidInInvoiceCurrency === null) {
        console.warn('Razorpay webhook ignored payment with unsupported currency:', {
          invoiceId: invoice.id,
          invoiceCurrency,
          paymentCurrency: capturedCurrency,
        });
        return NextResponse.json({ status: 'ok', settled: false, ignored: 'currency_mismatch' });
      }
      const priorAmountPaid = Number(invoice.amount_paid || 0);
      if (paidInInvoiceCurrency + 0.01 < invoiceAmount) {
        const nextAmountPaid = Math.round((priorAmountPaid + paidInInvoiceCurrency) * 100) / 100;
        const { error: partialError } = await supabase
          .from('invoices')
          .update({ amount_paid: nextAmountPaid, updated_at: nowIso })
          .eq('id', invoice.id);
        assertWriteOk(partialError, 'Could not record partial invoice payment');
        return NextResponse.json({
          status: 'ok',
          settled: false,
          partial: true,
          amount_paid: nextAmountPaid,
          amount_due: Math.max(0, Math.round((invoiceAmount - nextAmountPaid) * 100) / 100),
        });
      }

      // C3: atomically claim the invoice transition (pending/issued -> paid).
      // Only the winning event may mutate the scope milestone, merge change
      // orders, redeem promos or send settlement notifications.
      const settledAmountPaid = Math.round(Math.max(priorAmountPaid + paidInInvoiceCurrency, invoiceAmount) * 100) / 100;
      const { data: claimedInvoiceRows, error: invoiceUpdateError } = await supabase
        .from('invoices')
        .update({
          payment_status: 'paid',
          paid_at: nowIso,
          razorpay_payment_id: razorpayPaymentId || invoice.razorpay_payment_id || '',
          amount_paid: settledAmountPaid,
          updated_at: nowIso,
        })
        .eq('id', invoice.id)
        .in('payment_status', ['pending', 'issued'])
        .select('id');
      assertWriteOk(invoiceUpdateError, 'Could not update payment invoice');
      const wonInvoiceTransition = Array.isArray(claimedInvoiceRows)
        ? claimedInvoiceRows.length > 0
        : Boolean(claimedInvoiceRows);
      if (!wonInvoiceTransition) {
        return NextResponse.json({ status: 'ok', duplicate: true, already_settled: true });
      }

      const priorPaymentStatus = invoice.payment_status;
      revertInvoiceClaim = async () => {
        try {
          const { error: revertError } = await db
            .from('invoices')
            .update({
              payment_status: priorPaymentStatus,
              paid_at: null,
              razorpay_payment_id: invoice.razorpay_payment_id ?? null,
              amount_paid: priorAmountPaid,
              updated_at: new Date().toISOString(),
            })
            .eq('id', invoice.id)
            .eq('payment_status', 'paid')
            .select('id');
          if (revertError) {
            console.error('Webhook invoice claim revert failure:', revertError);
          }
        } catch (revertErr) {
          console.error('Webhook invoice claim revert error:', revertErr);
        }
      };

      let targetScopeRow: {
        id?: string;
        scope_code?: string;
        company_name?: string;
        client_email?: string;
        base_engine?: string;
        features?: string[];
        brand_asset?: string;
        maintenance_plan?: string;
        total_cost_inr?: number;
        total_cost_usd?: number;
        currency?: string;
        timeline?: string;
        deposit_paid?: boolean;
        beta_paid?: boolean;
        balance_paid?: boolean;
        payment_structure?: string;
        pricing_snapshot?: PricingSnapshot | null;
        retriever_tenant_id?: string;
        metadata?: Record<string, unknown>;
        status?: string;
        delivery_stage?: string;
        is_fully_paid?: boolean;
        sow_hash?: string | null;
        discovery?: DiscoveryBrief | null;
      } | null = null;
      let isBetaMilestone = false;
      let isBalanceMilestone = false;
      let isFullMilestone = false;
      let isDiagnosticPayment = false;
      let isDepositMilestone = false;
      let isChangeOrder = milestoneType === 'change_order';

      if (invoice.scope_id) {
        let sowHash = '';
        const { data: targetScope, error: targetScopeErr } = await supabase
          .from('client_scopes')
          .select('id, scope_code, company_name, client_email, base_engine, features, brand_asset, maintenance_plan, total_cost_inr, total_cost_usd, currency, timeline, deposit_paid, beta_paid, balance_paid, payment_structure, sow_hash, pricing_snapshot, retriever_tenant_id, metadata, status, delivery_stage, is_fully_paid, discovery')
          .eq('id', invoice.scope_id)
          .maybeSingle();
        assertWriteOk(targetScopeErr, 'Could not load payment scope');

        if (targetScope) {
          targetScopeRow = targetScope;
          const existingSowHash = (targetScope as { sow_hash?: string | null }).sow_hash;
          if (existingSowHash) {
            sowHash = existingSowHash;
          } else {
            const snapshot = {
              ...targetScope,
              deposit_paid_at: nowIso,
              razorpay_order_id: razorpayOrderId,
              razorpay_invoice_id: razorpayInvoiceId,
              razorpay_payment_id: razorpayPaymentId,
            };
            sowHash = crypto.createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
          }
        }

        // Check if this invoice settles a Change Order
        const { data: coRow, error: coLookupError } = await supabase
          .from('scope_change_orders')
          .select('id, status, invoice_id, added_features, removed_features, price_delta_inr, price_delta_usd')
          .eq('invoice_id', invoice.id)
          .maybeSingle();
        assertWriteOk(coLookupError, 'Could not load linked change order');

        if (coRow && coRow.id) {
          isChangeOrder = true;

          // H8: only an approved change order whose bound invoice matches may
          // be settled by the webhook. Unapproved/rejected invoices are not
          // merged; roll back the invoice claim so the payment is not marked
          // paid against an unapproved change order.
          if (coRow.status !== 'approved' || coRow.invoice_id !== invoice.id) {
            await revertInvoiceClaim?.();
            revertInvoiceClaim = null;
            await releaseEventClaim?.();
            releaseEventClaim = null;
            return NextResponse.json({
              status: 'ok',
              ignored: 'change_order_not_approved',
              change_order_status: coRow.status || null,
            });
          }

          // H8: atomically claim approved -> paid exactly once and match the
          // invoice binding; only the winning transition may merge the delta.
          const { data: wonCoRows, error: coUpdateError } = await supabase
            .from('scope_change_orders')
            .update({ status: 'paid', updated_at: nowIso })
            .eq('id', coRow.id)
            .eq('status', 'approved')
            .eq('invoice_id', invoice.id)
            .select('id');
          assertWriteOk(coUpdateError, 'Could not mark change order paid');
          const wonChangeOrderTransition = Array.isArray(wonCoRows)
            ? wonCoRows.length > 0
            : Boolean(wonCoRows);
          if (!wonChangeOrderTransition) {
            await revertInvoiceClaim?.();
            revertInvoiceClaim = null;
            return NextResponse.json({ status: 'ok', duplicate: true, already_settled: true });
          }

          if (targetScopeRow) {
            const catalog = await getActivePricingCatalog();
            const merged = mergeChangeOrderIntoScope({
              scope: targetScopeRow,
              addedFeatures: Array.isArray(coRow.added_features) ? coRow.added_features : [],
              removedFeatures: Array.isArray(coRow.removed_features) ? coRow.removed_features : [],
              priceDeltaINR: Number(coRow.price_delta_inr) || 0,
              priceDeltaUSD: Number(coRow.price_delta_usd) || 0,
              catalog,
            });
            const { error: mergeError } = await supabase
              .from('client_scopes')
              .update({
                features: merged.mergedFeatures,
                total_cost_inr: merged.nextTotalINR,
                total_cost_usd: merged.nextTotalUSD,
                ...(merged.nextSnapshot ? { pricing_snapshot: merged.nextSnapshot } : {}),
                ...(merged.nextMetadata ? { metadata: merged.nextMetadata } : {}),
                updated_at: nowIso,
              })
              .eq('id', invoice.scope_id);
            if (mergeError) {
              // Release the paid transition so a retry can settle cleanly.
              const { error: revertCoError } = await supabase
                .from('scope_change_orders')
                .update({ status: 'approved', updated_at: nowIso })
                .eq('id', coRow.id)
                .eq('status', 'paid');
              if (revertCoError) {
                console.error('Webhook change-order status revert failure:', revertCoError);
              }
            }
            assertWriteOk(mergeError, 'Could not merge change order into scope');
          }
        }

        isBetaMilestone = !isChangeOrder && milestoneType === 'beta';
        isBalanceMilestone = !isChangeOrder && milestoneType === 'balance';
        isFullMilestone = !isChangeOrder && milestoneType === 'full';
        isDiagnosticPayment =
          isFullMilestone &&
          Boolean(
            targetScopeRow &&
              (targetScopeRow.payment_structure === '100%' || isFdeDiagnosticScope(targetScopeRow))
          );
        isDepositMilestone = !isChangeOrder && milestoneType === 'deposit';

        if (isBetaMilestone) {
          const { data: betaRows, error: updateScopeBetaError } = await supabase
            .from('client_scopes')
            .update({
              beta_paid: true,
              beta_amount_inr: (targetScopeRow?.currency === 'INR' || !targetScopeRow?.currency) ? Number(invoice.amount) || 0 : 0,
              beta_amount_usd: targetScopeRow?.currency === 'USD' ? Number(invoice.amount) || 0 : 0,
              beta_paid_at: nowIso,
              beta_payment_id: razorpayPaymentId || '',
              delivery_stage: 'staging',
              status: 'Staging Review — Beta Paid',
              updated_at: nowIso,
            })
            .eq('id', invoice.scope_id)
            .eq('beta_paid', false)
            .select('id');
          assertWriteOk(updateScopeBetaError, 'Could not update beta milestone');
          const wonBetaTransition = Array.isArray(betaRows)
            ? betaRows.length > 0
            : Boolean(betaRows);
          if (!wonBetaTransition) {
            return NextResponse.json({ status: 'ok', duplicate: true, already_settled: true });
          }
        } else if (isBalanceMilestone) {
          // M8: CAS `balance_paid = false -> true` so a concurrent distinct event
          // cannot settle the final balance twice or duplicate settlement emails.
          const { data: balanceRows, error: updateScopeError } = await supabase
            .from('client_scopes')
            .update({
              balance_paid: true,
              is_fully_paid: true,
              balance_amount_inr: (targetScopeRow?.currency === 'INR' || !targetScopeRow?.currency) ? Number(invoice.amount) || 0 : 0,
              balance_amount_usd: targetScopeRow?.currency === 'USD' ? Number(invoice.amount) || 0 : 0,
              balance_paid_at: nowIso,
              final_payment_id: razorpayPaymentId || '',
              delivery_stage: 'live',
              status: 'Project Settled — Production Live',
              updated_at: nowIso,
            })
            .eq('id', invoice.scope_id)
            .eq('balance_paid', false)
            .select('id');
          assertWriteOk(updateScopeError, 'Could not update scope balance');
          const wonBalanceTransition = Array.isArray(balanceRows)
            ? balanceRows.length > 0
            : Boolean(balanceRows);
          if (!wonBalanceTransition) {
            return NextResponse.json({ status: 'ok', duplicate: true, already_settled: true });
          }
        } else if ((isDepositMilestone || isFullMilestone) && !targetScopeRow?.deposit_paid) {
          const existingTenantId: string | null = targetScopeRow?.retriever_tenant_id || null;
          const scopeUpdatePayload = {
            deposit_paid: true,
            balance_paid: isFullMilestone,
            is_fully_paid: isFullMilestone,
            delivery_stage: isDiagnosticPayment ? 'architecture' : isFullMilestone ? 'live' : 'engineering',
            status: isDiagnosticPayment
              ? 'Diagnosis Fee Paid — Architecture Review'
              : isFullMilestone
                ? 'Project Settled — Production Live'
                : 'Deposit Paid — In Development',
            sow_hash: sowHash,
            metadata: stripLegacyRetrieverKey(targetScopeRow?.metadata),
            updated_at: nowIso,
          };

          // M8: atomic compare-and-set transition (`deposit_paid = false -> true`)
          // MUST happen before provisioning, SOW indexing, promos, or emails so a
          // concurrent CAS loser cannot create a duplicate engine tenant or notify.
          let wonDepositTransition = true;
          let updateScopeError: { message?: string } | null = null;
          const baseScopeUpdate = supabase
            .from('client_scopes')
            .update(scopeUpdatePayload)
            .eq('id', invoice.scope_id);

          if (typeof (baseScopeUpdate as unknown as { eq?: unknown }).eq === 'function') {
            const casQuery = (baseScopeUpdate as unknown as {
              eq: (col: string, val: unknown) => {
                select?: (cols: string) => Promise<{ data?: Array<{ id?: string }> | null; error: { message?: string } | null }>;
              };
            }).eq('deposit_paid', false);
            const casRes = typeof casQuery.select === 'function'
              ? await casQuery.select('id')
              : await (casQuery as unknown as Promise<{ data?: Array<{ id?: string }> | null; error: { message?: string } | null }>);
            updateScopeError = casRes?.error ?? null;
            if (Array.isArray(casRes?.data) && casRes.data.length === 0) {
              wonDepositTransition = false;
            }
          } else {
            const simpleRes = await (baseScopeUpdate as unknown as Promise<{ error: { message?: string } | null }>);
            updateScopeError = simpleRes?.error ?? null;
          }
          assertWriteOk(updateScopeError, 'Could not activate payment scope');

          if (!wonDepositTransition) {
            // CAS loser: skip provisioning, promo redemption, and notifications.
            return NextResponse.json({ status: 'ok', duplicate: true, already_settled: true });
          }

          const rollbackDepositTransition = async () => {
            const { error: revertScopeError } = await db
              .from('client_scopes')
              .update({
                deposit_paid: false,
                balance_paid: Boolean(targetScopeRow?.balance_paid),
                is_fully_paid: Boolean(targetScopeRow?.is_fully_paid),
                delivery_stage: targetScopeRow?.delivery_stage || 'architecture',
                status: targetScopeRow?.status || 'Draft Proposal',
                sow_hash: targetScopeRow?.sow_hash || '',
                retriever_tenant_id: existingTenantId,
                metadata: targetScopeRow?.metadata || {},
                updated_at: new Date().toISOString(),
              })
              .eq('id', invoice.scope_id)
              .eq('deposit_paid', true);
            if (revertScopeError) {
              console.error('Webhook scope revert after deposit failure failed:', revertScopeError);
            }
          };

          // Atomically record promo redemption + audit ledger on winning deposit transition.
          // If redemption cannot be claimed (exhausted/expired), roll back the scope
          // transition and fail the event so the invoice claim reverts for retry.
          const promoObj =
            ((targetScopeRow?.metadata?.promoCode || targetScopeRow?.metadata?.appliedPromoCode) as
              | Partial<PromoDiscountInfo>
              | undefined) || null;
          if (promoObj?.code) {
            const redemption = await recordPromoRedemptionServer({
              supabaseClient: supabase,
              code: promoObj.code,
              scopeId: invoice.scope_id,
              scopeCode: targetScopeRow?.scope_code || null,
              clientEmail: invoice.customer_email || targetScopeRow?.client_email || null,
              currency: invoice.currency || targetScopeRow?.currency || 'INR',
              discountAmountINR: Number(promoObj.discountAmountINR) || 0,
              discountAmountUSD: Number(promoObj.discountAmountUSD) || 0,
              source: 'webhook',
            });
            if (!redemption.redeemed) {
              await rollbackDepositTransition();
              throw new Error('Promo redemption could not be recorded for captured payment.');
            }
          }

          // M8: only the CAS-winning event provisions the Retriever engine tenant.
          let provisionedTenantId: string | null = existingTenantId;
          let provisionedApiKey: string | null = null;
          let tenantResult: Awaited<ReturnType<typeof ensureRetrieverEngineTenant>> | null = null;
          try {
            tenantResult = await ensureRetrieverEngineTenant({
              existingTenantId: targetScopeRow?.retriever_tenant_id,
              workspaceName: `${targetScopeRow?.company_name || 'Client'} Workspace`,
              planTier: 'standard',
            });
          } catch (tenantErr) {
            console.warn('Could not auto-provision Retriever tenant on deposit capture:', tenantErr);
          }

          if (tenantResult?.tenantId) {
            provisionedTenantId = tenantResult.tenantId;
            if (tenantResult.apiKey) {
              provisionedApiKey = tenantResult.apiKey;
            }

            // Index client SOW markdown into provisioned tenant
            const sowMarkdown = `# Statement of Work (SOW): ${targetScopeRow?.company_name || 'Client Project'}
- Scope Code: ${targetScopeRow?.scope_code || ''}
- Company: ${targetScopeRow?.company_name || ''}
- Base Engine: ${targetScopeRow?.base_engine || ''}
- Selected Features: ${(Array.isArray(targetScopeRow?.features) ? targetScopeRow.features : []).join(', ')}
- Brand Collateral: ${targetScopeRow?.brand_asset || 'None'}
- Maintenance SLA: ${targetScopeRow?.maintenance_plan || 'Standard'}
- Investment: ${targetScopeRow?.currency || 'INR'} ${targetScopeRow?.total_cost_inr || targetScopeRow?.total_cost_usd || 0}
- Cryptographic SOW Hash: ${sowHash || 'Pending'}
- Deposit Paid At: ${nowIso}
`;
            const retrieverApiUrl = (process.env.RETRIEVER_API_URL || 'https://rag.prateeq.in').replace(/\/$/, '');
            const formData = new FormData();
            const blob = new Blob([sowMarkdown], { type: 'text/markdown' });
            formData.append('file', blob, `sow_${targetScopeRow?.scope_code || 'client'}.md`);
            const docHeaders: Record<string, string> = {
              Authorization: `Bearer ${tenantResult.apiKey}`,
              'X-Tenant-ID': tenantResult.tenantId,
              'X-User-ID': '00000000-0000-4000-a000-000000000001',
            };
            await fetch(`${retrieverApiUrl}/v1/tenants/${tenantResult.tenantId}/documents`, {
              method: 'POST',
              headers: docHeaders,
              body: formData,
            }).catch((docErr) => {
              console.warn('Failed to index SOW markdown into Retriever tenant:', docErr);
            });

            // Ensure client is linked as owner in rag_tenant_members (RSK-03)
            const clientEmail = (invoice.customer_email || targetScopeRow?.client_email || '').toLowerCase().trim();
            if (clientEmail && provisionedTenantId) {
              const { data: existingMember, error: existingMemberError } = await supabase
                .from('rag_tenant_members')
                .select('id')
                .eq('tenant_id', provisionedTenantId)
                .eq('email', clientEmail)
                .maybeSingle();
              assertWriteOk(existingMemberError, 'Could not load tenant membership');

              if (!existingMember) {
                const { error: memberInsertError } = await supabase.from('rag_tenant_members').insert({
                  tenant_id: provisionedTenantId,
                  email: clientEmail,
                  role: 'owner',
                  created_at: nowIso,
                  updated_at: nowIso,
                });
                assertWriteOk(memberInsertError, 'Could not persist tenant membership');
              }
            }
          }

          if (provisionedTenantId && provisionedTenantId !== existingTenantId) {
            const { error: bindTenantError } = await supabase
              .from('client_scopes')
              .update({ retriever_tenant_id: provisionedTenantId, updated_at: nowIso })
              .eq('id', invoice.scope_id);
            if (bindTenantError) {
              await rollbackDepositTransition();
              assertWriteOk(bindTenantError, 'Could not bind Retriever tenant to scope');
            }
          }

          if (provisionedTenantId && provisionedApiKey) {
            const persisted = await persistTenantApiKey({
              tenantId: provisionedTenantId,
              apiKey: provisionedApiKey,
              workspaceName: `${targetScopeRow?.company_name || 'Client'} Workspace`,
              nowIso,
            });
            if (!persisted) {
              await rollbackDepositTransition();
              throw new Error('Could not persist the Retriever workspace key.');
            }
          }
        }
      }

      const notifyEmail = invoice.customer_email || targetScopeRow?.client_email || '';
      if (notifyEmail) {
        sendPaymentConfirmationNotifications({
          clientEmail: notifyEmail,
          clientName: invoice.customer_name || targetScopeRow?.company_name,
          scopeCode: targetScopeRow?.scope_code,
          projectName: targetScopeRow?.company_name || invoice.customer_name,
          invoiceNumber: invoice.invoice_number,
          milestoneName: invoice.milestone_name,
          amount: Number(invoice.amount) || 0,
          currency: invoice.currency || targetScopeRow?.currency || 'INR',
          paymentId: razorpayPaymentId,
        }).catch((err) => console.warn('Webhook payment notification warning:', err));

        if (targetScopeRow && (isBalanceMilestone || (isFullMilestone && !isDiagnosticPayment)) && !isChangeOrder) {
          (async () => {
            let delivRow: { production_url?: string; github_repo?: string; figma_url?: string } | null = null;
            if (invoice.scope_id) {
              try {
                const { data } = await supabase
                  .from('project_deliverables')
                  .select('production_url, github_repo, figma_url')
                  .eq('scope_id', invoice.scope_id)
                  .maybeSingle();
                delivRow = data;
              } catch {}
            }

            await sendFinalBalanceSettlementNotifications({
              clientEmail: notifyEmail,
              clientName: invoice.customer_name || targetScopeRow.company_name,
              companyName: targetScopeRow.company_name || 'Your Project',
              scopeCode: targetScopeRow.scope_code || '',
              invoiceNumber: invoice.invoice_number,
              amount: Number(invoice.amount) || 0,
              currency: invoice.currency || targetScopeRow.currency || 'INR',
              paymentId: razorpayPaymentId,
              productionUrl: delivRow?.production_url || undefined,
              githubRepo: delivRow?.github_repo || undefined,
              figmaUrl: delivRow?.figma_url || undefined,
              maintenancePlan: targetScopeRow.maintenance_plan,
            });
          })().catch((err) => console.warn('Webhook final balance settlement notification warning:', err));
        }
      }

      revertInvoiceClaim = null;
    } else if (
      event === 'subscription.charged' ||
      event === 'subscription.authenticated' ||
      event === 'subscription.activated' ||
      event === 'subscription.cancelled' ||
      event === 'subscription.halted' ||
      event === 'subscription.paused' ||
      event === 'subscription.resumed'
    ) {
      const subEntity = payload.payload?.subscription?.entity;
      const payEntity = payload.payload?.payment?.entity;
      const subId = subEntity?.id;
      const payId = payEntity?.id;
      const notes = subEntity?.notes || {};
      const clientEmail = notes?.client_email || notes?.email;
      const scopeCode = notes?.scope_code;
      let targetTenantId = notes?.tenant_id;
      const explicitPlanHint = notes?.plan_id || notes?.tier || '';
      const rawPlanIdentifier = explicitPlanHint || subEntity?.plan_id || 'starter_inr';
      let planSpec = await resolvePlanSpec(rawPlanIdentifier);
      let planTier = planSpec.tier;
      const nowIso = new Date().toISOString();
      const isActive =
        event !== 'subscription.cancelled' &&
        event !== 'subscription.halted' &&
        event !== 'subscription.paused';

      let prematchedCareScope: {
        id: string;
        scope_code: string;
        client_id: string | null;
        company_name: string;
        client_email: string;
        maintenance_plan?: string | null;
        currency?: string | null;
        maintenance_subscription_id?: string | null;
      } | null = null;

      let isCarePlan =
        notes?.subscription_type === 'care_plan' ||
        Boolean(planSpec.isCarePlan) ||
        Boolean(notes?.plan_id?.startsWith('care_')) ||
        Boolean(rawPlanIdentifier.startsWith('care_'));

      if (!isCarePlan && !notes?.subscription_type && !targetTenantId && subId) {
        const { data: matchedBySub, error: matchedBySubErr } = await supabase
          .from('client_scopes')
          .select('id, scope_code, client_id, company_name, client_email, maintenance_plan, currency, maintenance_subscription_id')
          .eq('maintenance_subscription_id', subId)
          .maybeSingle();
        assertWriteOk(matchedBySubErr, 'Could not resolve care-plan scope');
        if (matchedBySub && matchedBySub.maintenance_subscription_id === subId) {
          prematchedCareScope = matchedBySub;
          isCarePlan = true;
        }
      }

      if (isCarePlan && subId) {
        let newStatus: 'active' | 'paused' | 'cancelled' = 'active';
        if (event === 'subscription.paused') {
          newStatus = 'paused';
        } else if (event === 'subscription.cancelled' || event === 'subscription.halted') {
          newStatus = 'cancelled';
        }

        const currentPeriodEnd = subEntity?.current_end
          ? new Date(subEntity.current_end * 1000).toISOString()
          : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

        type CareScopeRef = {
          id: string;
          scope_code: string;
          client_id: string | null;
          company_name: string;
          client_email?: string | null;
          maintenance_plan?: string | null;
          currency?: string | null;
        };
        let targetScope: CareScopeRef | null = prematchedCareScope;

        if (!targetScope && scopeCode) {
          const { data, error: scopeLookupErr } = await supabase
            .from('client_scopes')
            .select('id, scope_code, client_id, company_name, client_email, maintenance_plan, currency')
            .eq('scope_code', scopeCode)
            .maybeSingle();
          assertWriteOk(scopeLookupErr, 'Could not resolve care-plan scope');
          if (!data) {
            return NextResponse.json({ status: 'ok', ignored: 'care_plan_scope_not_found' });
          }
          targetScope = data;
        }

        if (!targetScope && subId) {
          const { data, error: scopeLookupErr } = await supabase
            .from('client_scopes')
            .select('id, scope_code, client_id, company_name, client_email, maintenance_plan, currency')
            .eq('maintenance_subscription_id', subId)
            .maybeSingle();
          assertWriteOk(scopeLookupErr, 'Could not resolve care-plan scope');
          targetScope = data;
        }

        // H4: never guess the newest scope by email; care-plan mutations
        // require an explicit scope_code or an already-bound subscription id.
        if (!targetScope) {
          return NextResponse.json({ status: 'ok', ignored: 'care_plan_scope_unbound' });
        }

        // H4: notes.scope_code must belong to the same client email.
        if (scopeCode) {
          const notesEmail = String(clientEmail || '').trim().toLowerCase();
          const scopeEmail = String(targetScope.client_email || '').trim().toLowerCase();
          if (!notesEmail || !scopeEmail || notesEmail !== scopeEmail) {
            return NextResponse.json({ status: 'ok', ignored: 'care_plan_scope_email_mismatch' });
          }
        }

        const scopeCurrency: 'INR' | 'USD' = targetScope.currency === 'USD' ? 'USD' : 'INR';
        // A non-care plan must never be promoted to the scope's care plan.
        if (explicitPlanHint && !planSpec.isCarePlan) {
          return NextResponse.json({ status: 'ok', ignored: 'care_plan_plan_mismatch' });
        }
        if (!planSpec.isCarePlan) {
          const fallbackCareKey = resolveMaintenancePlanKey(targetScope.maintenance_plan || '', scopeCurrency);
          planSpec = await resolvePlanSpec(fallbackCareKey);
          planTier = planSpec.tier;
        }
        const expectedCareKey = resolveMaintenancePlanKey(targetScope.maintenance_plan || '', scopeCurrency);
        if (planSpec.planKey !== expectedCareKey || planSpec.currency !== scopeCurrency) {
          return NextResponse.json({ status: 'ok', ignored: 'care_plan_plan_mismatch' });
        }

        const canonicalMaintPlan =
          planSpec.canonicalName || targetScope.maintenance_plan || planSpec.name;
        const { error: careScopeUpdateErr } = await supabase
          .from('client_scopes')
          .update({
            maintenance_subscription_id: subId,
            maintenance_status: newStatus,
            maintenance_current_period_end: currentPeriodEnd,
            maintenance_plan: canonicalMaintPlan,
            updated_at: nowIso,
          })
          .eq('id', targetScope.id);
        assertWriteOk(careScopeUpdateErr, 'Could not update care-plan subscription state');

        if (newStatus === 'active' && (event === 'subscription.charged' || event === 'subscription.activated')) {
          const invoiceRef = payId || subId;
          const invoiceNumber = `CARE-${String(invoiceRef).replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase()}`;
          const verifiedPaidAmount = Number(payEntity?.amount);
          const verifiedPaidCurrency = String(payEntity?.currency || '').trim().toUpperCase();
          const invoiceCurrency =
            verifiedPaidCurrency === 'INR' || verifiedPaidCurrency === 'USD'
              ? verifiedPaidCurrency
              : planSpec.currency;
          const amountMajor =
            Number.isFinite(verifiedPaidAmount) && verifiedPaidAmount > 0
              ? Math.round(verifiedPaidAmount / 100)
              : Math.round(planSpec.amount / 100);

          const { error: careInvoiceErr } = await supabase.from('invoices').upsert(
            {
              invoice_number: invoiceNumber,
              client_id: targetScope.client_id || null,
              scope_id: targetScope.id,
              customer_name: targetScope.company_name || (clientEmail ? clientEmail.split('@')[0] : 'Client'),
              customer_email: clientEmail || targetScope.client_email || '',
              milestone_name: `Maintenance Retainer (${planSpec.name})`,
              milestone_type: 'custom',
              amount: amountMajor,
              currency: invoiceCurrency,
              payment_status: 'paid',
              razorpay_order_id: subId,
              razorpay_payment_id: payId || subId,
              paid_at: nowIso,
              updated_at: nowIso,
            },
            { onConflict: 'invoice_number' }
          );
          assertWriteOk(careInvoiceErr, 'Could not record care-plan retainer invoice');

          const notifyEmail = clientEmail || targetScope.client_email;
          if (notifyEmail) {
            sendPaymentConfirmationNotifications({
              clientEmail: notifyEmail,
              clientName: targetScope.company_name || notifyEmail.split('@')[0],
              scopeCode: targetScope.scope_code || scopeCode || 'RETAINER',
              projectName: targetScope.company_name || 'Project Care Plan',
              invoiceNumber,
              milestoneName: `Monthly Maintenance Retainer (${planSpec.name})`,
              amount: amountMajor,
              currency: invoiceCurrency,
              paymentId: payId || subId,
            }).catch((err) => console.warn('Webhook care retainer notification warning:', err));
          }
        }

        return NextResponse.json({
          status: 'ok',
          subscription_type: 'care_plan',
          event,
          scope_code: targetScope.scope_code || scopeCode,
          maintenance_status: newStatus,
        });
      }

      if (subId) {
        // A tenant ID carried in subscription notes is only honoured when the
        // verified subscriber email is an existing member of that tenant (or the
        // subscription is already bound to it). This blocks a non-member from
        // attaching to another client's workspace and being upserted as owner.
        if (targetTenantId) {
          const normalizedEmail = (clientEmail || '').trim().toLowerCase();
          let memberEmails: Array<{ email?: string | null }> = [];
          if (normalizedEmail) {
            const { data: memberRows, error: memberRowsErr } = await supabase
              .from('rag_tenant_members')
              .select('email')
              .eq('tenant_id', targetTenantId);
            assertWriteOk(memberRowsErr, 'Could not load RAG tenant membership');
            memberEmails = Array.isArray(memberRows) ? memberRows : memberRows ? [memberRows] : [];
          }
          const isExistingMember = memberEmails.some(
            (row) => (row?.email || '').trim().toLowerCase() === normalizedEmail
          );
          let isBoundSubscription = false;
          if (!isExistingMember) {
            const { data: boundSub, error: boundSubErr } = await supabase
              .from('rag_subscriptions')
              .select('tenant_id')
              .eq('razorpay_subscription_id', subId)
              .maybeSingle();
            assertWriteOk(boundSubErr, 'Could not verify bound RAG subscription');
            isBoundSubscription = Boolean(boundSub?.tenant_id && boundSub.tenant_id === targetTenantId);
          }
          if (!isExistingMember && !isBoundSubscription) {
            console.warn('Razorpay webhook refused tenant mutation: subscriber is not a member of the target tenant.');
            return NextResponse.json({ status: 'ok', ignored: 'tenant_membership_mismatch' });
          }
        }

        const tokenLimit =
          planTier === 'business' ? 10_000_000 : planTier === 'pro' ? 1_500_000 : 250_000;
        let clientId: string | null = null;
        if (clientEmail) {
          const displayName = clientEmail.split('@')[0];
          const { data: clientData, error: clientUpsertErr } = await supabase
            .from('clients')
            .upsert(
              {
                email: clientEmail,
                full_name: displayName,
                company_name: `${displayName}'s Workspace`,
                notes: `[Retriever SaaS: ${planTier.toUpperCase()}]`,
                updated_at: nowIso,
              },
              { onConflict: 'email' }
            )
            .select('id')
            .maybeSingle();
          assertWriteOk(clientUpsertErr, 'Could not persist subscription client');
          if (clientData?.id) {
            clientId = clientData.id;
          }
        }

        // Resolve tenant ID if not provided in payment notes
        if (!targetTenantId) {
          const { data: existingSub, error: existingSubErr } = await supabase
            .from('rag_subscriptions')
            .select('tenant_id')
            .eq('razorpay_subscription_id', subId)
            .maybeSingle();
          assertWriteOk(existingSubErr, 'Could not resolve existing RAG subscription');

          if (existingSub?.tenant_id) {
            targetTenantId = existingSub.tenant_id;
          }
        }

        if (!targetTenantId && clientEmail) {
          const { data: existingMember, error: existingMemberErr } = await supabase
            .from('rag_tenant_members')
            .select('tenant_id')
            .eq('email', clientEmail)
            .limit(1)
            .maybeSingle();
          assertWriteOk(existingMemberErr, 'Could not resolve existing RAG tenant membership');

          if (existingMember?.tenant_id) {
            targetTenantId = existingMember.tenant_id;
          }
        }

        const displayName = clientEmail ? clientEmail.split('@')[0] : 'Subscriber';
        const workspaceName = `${displayName}'s Workspace`;

        // H5: cancelled/halted/paused events must never provision or reactivate
        // the Retriever engine. Deactivate the engine tenant, revoke its API
        // keys, and clear stored key material before marking local rows inactive.
        if (!isActive) {
          if (!targetTenantId) {
            return NextResponse.json({
              status: 'ok',
              event,
              subscription_type: 'rag_saas',
              is_active: false,
            });
          }
          await deactivateRetrieverEngineTenant({ tenantId: targetTenantId });
          await clearStoredTenantKey(targetTenantId, nowIso);

          const { error: subDeactivateErr } = await supabase
            .from('rag_subscriptions')
            .update({
              razorpay_subscription_id: subId,
              is_active: false,
              plan_tier: 'starter',
              updated_at: nowIso,
            })
            .eq('tenant_id', targetTenantId);
          assertWriteOk(subDeactivateErr, 'Could not persist inactive RAG subscription');

          const { error: tenantDeactivateErr } = await supabase
            .from('rag_tenants')
            .update({
              is_active: false,
              plan_tier: 'starter',
              updated_at: nowIso,
            })
            .eq('tenant_id', targetTenantId);
          assertWriteOk(tenantDeactivateErr, 'Could not persist inactive RAG tenant');

          return NextResponse.json({
            status: 'ok',
            event,
            subscription_type: 'rag_saas',
            is_active: false,
            tenant_id: targetTenantId,
          });
        }

        const resolvedTenantBeforeProvision = targetTenantId || null;
        let existingApiKey: string | null = null;
        if (resolvedTenantBeforeProvision) {
          const storedKey = await loadTenantApiKey(resolvedTenantBeforeProvision);
          existingApiKey = storedKey?.apiKey || null;
        }

        // M8: on renewals of an already-active bound subscription whose stored
        // key is unchanged, do not re-provision the engine tenant or re-upsert
        // tenant/credential rows on every lifecycle event.
        let existingSubscriptionRow: {
          plan_tier?: string | null;
          is_active?: boolean | null;
          razorpay_subscription_id?: string | null;
          api_key_hash?: string | null;
        } | null = null;
        if (resolvedTenantBeforeProvision) {
          const { data: existingSubRow, error: existingSubRowErr } = await supabase
            .from('rag_subscriptions')
            .select('tenant_id, plan_tier, is_active, razorpay_subscription_id, api_key_hash')
            .eq('tenant_id', resolvedTenantBeforeProvision)
            .maybeSingle();
          assertWriteOk(existingSubRowErr, 'Could not load existing RAG subscription state');
          existingSubscriptionRow = existingSubRow;
        }
        const storedKeyHash = existingApiKey ? hashSecret(existingApiKey) : '';
        const alreadyProvisionedActive = Boolean(
          resolvedTenantBeforeProvision &&
          existingApiKey &&
          existingSubscriptionRow &&
          existingSubscriptionRow.is_active === true &&
          existingSubscriptionRow.plan_tier === planTier &&
          existingSubscriptionRow.razorpay_subscription_id === subId &&
          (!existingSubscriptionRow.api_key_hash ||
            existingSubscriptionRow.api_key_hash === storedKeyHash)
        );

        const provisioned = alreadyProvisionedActive
          ? {
              tenantId: resolvedTenantBeforeProvision as string,
              apiKey: existingApiKey as string,
              apiKeyHash: existingSubscriptionRow?.api_key_hash || storedKeyHash,
              provisionedOnEngine: false,
            }
          : await ensureRetrieverEngineTenant({
              existingTenantId: targetTenantId || null,
              existingApiKey,
              workspaceName,
              planTier,
            });

        const apiKeyHash = provisioned.apiKeyHash || hashSecret(provisioned.apiKey);
        const apiKeyCiphertext = alreadyProvisionedActive ? '' : encryptSecret(provisioned.apiKey);

        // If still no tenant existed prior to webhook, insert the newly provisioned workspace
        if (!targetTenantId && clientEmail) {
          targetTenantId = provisioned.tenantId;
          const { error: tenantInsertErr } = await supabase.from('rag_tenants').insert({
            tenant_id: targetTenantId,
            client_id: clientId,
            name: workspaceName,
            plan_tier: planTier,
            api_key: '',
            api_key_hash: apiKeyHash,
            api_key_ciphertext: apiKeyCiphertext,
            is_active: isActive,
            created_at: nowIso,
            updated_at: nowIso,
          });
          assertWriteOk(tenantInsertErr, 'Could not persist RAG tenant');

          const { error: memberInsertErr } = await supabase.from('rag_tenant_members').insert({
            tenant_id: targetTenantId,
            email: clientEmail,
            role: 'owner',
            created_at: nowIso,
            updated_at: nowIso,
          });
          assertWriteOk(memberInsertErr, 'Could not persist RAG tenant membership');
        } else if (targetTenantId) {
          targetTenantId = provisioned.tenantId;
        }

        if (targetTenantId) {
          const { error: subscriptionUpsertErr } = await supabase.from('rag_subscriptions').upsert(
            {
              client_id: clientId,
              tenant_id: targetTenantId,
              razorpay_subscription_id: subId,
              plan_tier: planTier,
              monthly_token_limit: tokenLimit,
              api_key_hash: provisioned.apiKeyHash,
              is_active: isActive,
              current_period_end: subEntity?.current_end
                ? new Date(subEntity.current_end * 1000).toISOString()
                : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
              updated_at: nowIso,
            },
            { onConflict: 'tenant_id' }
          );
          assertWriteOk(subscriptionUpsertErr, 'Could not persist RAG subscription');

          if (!alreadyProvisionedActive) {
            const { error: tenantUpsertErr } = await supabase.from('rag_tenants').upsert(
              {
                tenant_id: targetTenantId,
                client_id: clientId,
                plan_tier: planTier,
                api_key: '',
                api_key_hash: apiKeyHash,
                api_key_ciphertext: apiKeyCiphertext,
                is_active: isActive,
                updated_at: nowIso,
              },
              { onConflict: 'tenant_id' }
            );
            assertWriteOk(tenantUpsertErr, 'Could not persist RAG tenant state');

            const { error: credentialsUpsertErr } = await supabase.from('rag_tenant_credentials').upsert(
              {
                tenant_id: targetTenantId,
                api_key: '',
                api_key_hash: apiKeyHash,
                api_key_ciphertext: apiKeyCiphertext,
                updated_at: nowIso,
              },
              { onConflict: 'tenant_id' }
            );
            assertWriteOk(credentialsUpsertErr, 'Could not persist RAG tenant credentials');

            if (clientEmail) {
              const { error: memberUpsertErr } = await supabase.from('rag_tenant_members').upsert(
                {
                  tenant_id: targetTenantId,
                  email: clientEmail,
                  role: 'owner',
                  updated_at: nowIso,
                },
                { onConflict: 'tenant_id,email' }
              );
              assertWriteOk(memberUpsertErr, 'Could not persist RAG tenant membership');
            }
          }

          // For charged/activated events, ensure an invoice ledger entry exists and notify if not already sent
          if (isActive && (event === 'subscription.charged' || event === 'subscription.activated') && clientEmail) {
            const invoiceRef = payId || subId;
            const invoiceNumber = `RET-${String(invoiceRef).replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase()}`;
            const { data: existingInv, error: existingInvErr } = await supabase
              .from('invoices')
              .select('id, payment_status')
              .eq('invoice_number', invoiceNumber)
              .maybeSingle();
            assertWriteOk(existingInvErr, 'Could not load subscription invoice');

            const wasAlreadyPaid = existingInv?.payment_status === 'paid';
            const amountMajor = Math.round(planSpec.amount / 100);

            const { error: subInvoiceErr } = await supabase.from('invoices').upsert(
              {
                invoice_number: invoiceNumber,
                client_id: clientId,
                customer_name: displayName,
                customer_email: clientEmail,
                milestone_name: `Retriever ${planTier.toUpperCase()} Monthly Subscription`,
                milestone_type: 'custom',
                amount: amountMajor,
                currency: planSpec.currency,
                payment_status: 'paid',
                razorpay_order_id: subId,
                razorpay_payment_id: payId || subId,
                paid_at: nowIso,
                updated_at: nowIso,
              },
              { onConflict: 'invoice_number' }
            );
            assertWriteOk(subInvoiceErr, 'Could not record subscription invoice');

            if (!wasAlreadyPaid) {
              await sendRetrieverSubscriptionNotifications({
                subscriberEmail: clientEmail,
                subscriberName: displayName,
                planTier,
                amountFormatted: planSpec.formattedPrice,
                subscriptionId: subId,
                paymentId: payId,
                tenantId: targetTenantId,
                monthlyTokenLimit: tokenLimit,
              }).catch((err) => console.warn('Webhook Retriever notification warning:', err));
            }
          }
        }
      }
    }

    return NextResponse.json({ status: 'ok', event });
  } catch (err: unknown) {
    console.error('Razorpay webhook error:', err);
    await revertInvoiceClaim?.();
    await releaseEventClaim?.();
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
