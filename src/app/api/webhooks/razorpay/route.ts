import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { supabase } from '@/data/supabase';
import { resolvePlanSpecAsync as resolvePlanSpec } from '@/lib/subscriptionPlans';
import { resolveMaintenancePlanKey } from '@/lib/clientOrder';
import { mergeChangeOrderIntoScope, type PricingSnapshot, type PromoDiscountInfo } from '@/lib/pricing';
import { getActivePricingCatalog } from '@/lib/pricingCatalog';
import { recordPromoRedemptionServer } from '@/lib/promo';
import {
  sendPaymentConfirmationNotifications,
  sendRetrieverSubscriptionNotifications,
  sendFinalBalanceSettlementNotifications,
  sendPlaygroundFulfillmentEmail,
} from '@/lib/emailNotification';
import { ensureRetrieverEngineTenant } from '@/lib/retrieverProvision';
import {
  loadTenantApiKey,
  persistTenantApiKey,
  stripLegacyRetrieverKey,
} from '@/lib/ragTenantKeys';
import { encryptSecret, hashSecret } from '@/lib/secretBox';
import {
  claimAndSettlePlaygroundOrder,
  generatePlaygroundLicenseKey,
  inviteCustomerToGitHubRepo,
  recordPlaygroundAffiliateCommission,
  resolvePlaygroundTierPackage,
} from '@/lib/playgroundCommerce';
import { getPlaygroundItemBySlug, type PlaygroundItem } from '@/data/playgroundItems';

export async function POST(req: Request) {
  let releaseEventClaim: (() => Promise<void>) | null = null;
  try {
    const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET || '';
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
    const eventId =
      payload.event_id ||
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
        try {
          const { data: pgOrder } = await supabase
            .from('playground_orders')
            .select('*')
            .eq('razorpay_order_id', razorpayOrderId)
            .maybeSingle();

          if (pgOrder) {
            const { wonSettlementRace, order } = await claimAndSettlePlaygroundOrder(
              supabase,
              pgOrder.id,
              razorpayPaymentId || pgOrder.razorpay_payment_id || '',
              signature
            );

            if (wonSettlementRace && order) {
              let product = getPlaygroundItemBySlug(order.product_slug);
              try {
                const { data: dbProduct } = await supabase
                  .from('playground_products')
                  .select('*')
                  .eq('slug', order.product_slug)
                  .maybeSingle();
                if (dbProduct) {
                  product = { ...product, ...dbProduct } as unknown as PlaygroundItem;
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
                const { data: existingLic } = await supabase
                  .from('playground_licenses')
                  .select('license_key')
                  .eq('order_id', order.id)
                  .maybeSingle();
                if (existingLic?.license_key) {
                  licenseKey = existingLic.license_key;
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
        } catch (pgErr) {
          console.warn('Webhook playground order check error:', pgErr);
        }
      }

      // Resolve the internal invoice: try razorpay_order_id, razorpay_invoice_id, or notes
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
      } | null = null;

      if (razorpayOrderId) {
        const { data, error: invoiceError } = await supabase
          .from('invoices')
          .select('id, invoice_number, scope_id, payment_status, razorpay_payment_id, amount, currency, customer_email, customer_name, milestone_name')
          .eq('razorpay_order_id', razorpayOrderId)
          .maybeSingle();
        if (invoiceError) {
          console.error('Webhook invoice lookup by order failure:', invoiceError);
        } else if (data) {
          invoice = data;
        }
      }

      if (!invoice && razorpayInvoiceId) {
        const { data, error: invoiceError } = await supabase
          .from('invoices')
          .select('id, invoice_number, scope_id, payment_status, razorpay_payment_id, amount, currency, customer_email, customer_name, milestone_name')
          .eq('razorpay_invoice_id', razorpayInvoiceId)
          .maybeSingle();
        if (invoiceError) {
          console.error('Webhook invoice lookup by invoice_id failure:', invoiceError);
        } else if (data) {
          invoice = data;
        }
      }

      // Fallback: check notes for invoice_id or invoice_number
      const noteInvId = paymentEntity?.notes?.invoice_id || invoiceEntity?.notes?.invoice_id;
      const noteInvNum = paymentEntity?.notes?.invoice_number || invoiceEntity?.notes?.invoice_number;
      if (!invoice && (noteInvId || noteInvNum)) {
        let altQuery = supabase
          .from('invoices')
          .select('id, invoice_number, scope_id, payment_status, razorpay_payment_id, amount, currency, customer_email, customer_name, milestone_name');
        if (noteInvId) altQuery = altQuery.eq('id', noteInvId);
        else if (noteInvNum) altQuery = altQuery.eq('invoice_number', noteInvNum);
        const { data } = await altQuery.maybeSingle();
        if (data) invoice = data;
      }

      if (!invoice) {
        return NextResponse.json({ status: 'ok', ignored: 'unknown_order_or_invoice' });
      }

      if (invoice.payment_status !== 'paid') {
        const { error: updateInvoiceError } = await supabase
          .from('invoices')
          .update({
            payment_status: 'paid',
            paid_at: nowIso,
            razorpay_payment_id: razorpayPaymentId || invoice.razorpay_payment_id || '',
            updated_at: nowIso,
          })
          .eq('id', invoice.id);

        if (updateInvoiceError) {
          console.error('Webhook invoice update failure:', updateInvoiceError);
          await releaseEventClaim?.();
          return NextResponse.json({ error: 'Could not update payment invoice.' }, { status: 500 });
        }
      }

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
      } | null = null;
      let isBetaMilestone = false;
      let isBalanceMilestone = false;
      let isFullMilestone = false;
      let isChangeOrder = false;

      if (invoice.scope_id) {
        let sowHash = '';
        try {
          const { data: targetScope } = await supabase
            .from('client_scopes')
            .select('id, scope_code, company_name, client_email, base_engine, features, brand_asset, maintenance_plan, total_cost_inr, total_cost_usd, currency, timeline, deposit_paid, beta_paid, balance_paid, payment_structure, sow_hash, pricing_snapshot, retriever_tenant_id, metadata')
            .eq('id', invoice.scope_id)
            .maybeSingle();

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
        } catch (hashErr) {
          console.warn('Could not generate SOW hash on payment capture:', hashErr);
        }

        // Check if this invoice settles a Change Order
        try {
          const { data: coRow } = await supabase
            .from('scope_change_orders')
            .select('id, added_features, removed_features, price_delta_inr, price_delta_usd')
            .eq('invoice_id', invoice.id)
            .maybeSingle();

          if (coRow && coRow.id) {
            isChangeOrder = true;
            await supabase
              .from('scope_change_orders')
              .update({ status: 'paid', updated_at: nowIso })
              .eq('id', coRow.id);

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
              await supabase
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
            }
          }
        } catch {}

        const milestoneLower = (invoice.milestone_name || '').toLowerCase();
        const isThreePartScope = targetScopeRow?.payment_structure === '40/30/30';
        const noteMilestoneType = String(paymentEntity?.notes?.milestone_type || invoiceEntity?.notes?.milestone_type || '').toLowerCase();

        isBetaMilestone =
          !isChangeOrder &&
          (noteMilestoneType === 'beta' ||
            milestoneLower.includes('beta') ||
            milestoneLower.includes('staging milestone') ||
            (isThreePartScope &&
              Boolean(targetScopeRow?.deposit_paid) &&
              !Boolean(targetScopeRow?.beta_paid) &&
              !milestoneLower.includes('balance') &&
              !milestoneLower.includes('final')));

        isBalanceMilestone =
          !isChangeOrder &&
          !isBetaMilestone &&
          (noteMilestoneType === 'balance' ||
            milestoneLower.includes('balance') ||
            milestoneLower.includes('final') ||
            (Boolean(targetScopeRow?.deposit_paid) && (!isThreePartScope || Boolean(targetScopeRow?.beta_paid))));

        isFullMilestone =
          milestoneLower.includes('100%') ||
          milestoneLower.includes('full project');

        if (isBetaMilestone && !isChangeOrder) {
          const { error: updateScopeBetaError } = await supabase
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
            .eq('id', invoice.scope_id);

          if (updateScopeBetaError) {
            console.error('Webhook scope beta update failure:', updateScopeBetaError);
            await releaseEventClaim?.();
            return NextResponse.json({ error: 'Could not update beta milestone.' }, { status: 500 });
          }
        } else if (isBalanceMilestone && !isChangeOrder) {
          const { error: updateScopeError } = await supabase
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
            .eq('id', invoice.scope_id);

          if (updateScopeError) {
            console.error('Webhook scope balance update failure:', updateScopeError);
            await releaseEventClaim?.();
            return NextResponse.json({ error: 'Could not update scope balance.' }, { status: 500 });
          }
        } else if (!targetScopeRow?.deposit_paid && !isChangeOrder) {
          let provisionedTenantId: string | null = targetScopeRow?.retriever_tenant_id || null;
          let provisionedApiKey: string | null = null;
          try {
            const tenantResult = await ensureRetrieverEngineTenant({
              existingTenantId: targetScopeRow?.retriever_tenant_id,
              workspaceName: `${targetScopeRow?.company_name || 'Client'} Workspace`,
              planTier: 'standard',
            });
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
                try {
                  const { data: existingMember } = await supabase
                    .from('rag_tenant_members')
                    .select('id')
                    .eq('tenant_id', provisionedTenantId)
                    .eq('email', clientEmail)
                    .maybeSingle();

                  if (!existingMember) {
                    await supabase.from('rag_tenant_members').insert({
                      tenant_id: provisionedTenantId,
                      email: clientEmail,
                      role: 'owner',
                      created_at: nowIso,
                      updated_at: nowIso,
                    });
                  }
                } catch (memberLinkErr) {
                  console.warn('Failed to link client membership to SOW tenant:', memberLinkErr);
                }
              }
            }
          } catch (tenantErr) {
            console.warn('Could not auto-provision Retriever tenant on deposit capture:', tenantErr);
          }

          if (provisionedTenantId && provisionedApiKey) {
            const persisted = await persistTenantApiKey({
              tenantId: provisionedTenantId,
              apiKey: provisionedApiKey,
              workspaceName: `${targetScopeRow?.company_name || 'Client'} Workspace`,
              nowIso,
            });
            if (!persisted) {
              await releaseEventClaim?.();
              return NextResponse.json(
                { error: 'Could not persist the Retriever workspace key.' },
                { status: 500 }
              );
            }
          }

          const scopeUpdatePayload = {
            deposit_paid: true,
            balance_paid: isFullMilestone,
            is_fully_paid: isFullMilestone,
            delivery_stage: isFullMilestone ? 'live' : 'engineering',
            status: isFullMilestone ? 'Project Settled — Production Live' : 'Deposit Paid — In Development',
            sow_hash: sowHash,
            retriever_tenant_id: provisionedTenantId,
            metadata: stripLegacyRetrieverKey(targetScopeRow?.metadata),
            updated_at: nowIso,
          };

          // Atomic compare-and-set transition (`deposit_paid = false -> true`) prevents
          // concurrent webhooks (`payment.captured` + `order.paid`) from double-redeeming promos.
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

          if (updateScopeError) {
            console.error('Webhook scope deposit update failure:', updateScopeError);
            await releaseEventClaim?.();
            return NextResponse.json({ error: 'Could not activate payment scope.' }, { status: 500 });
          }

          // Atomically record promo redemption + audit ledger on winning deposit transition
          const promoObj =
            ((targetScopeRow?.metadata?.promoCode || targetScopeRow?.metadata?.appliedPromoCode) as
              | Partial<PromoDiscountInfo>
              | undefined) || null;
          if (wonDepositTransition && promoObj?.code) {
            await recordPromoRedemptionServer({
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

          if (targetScopeRow && (isBalanceMilestone || isFullMilestone) && !isChangeOrder) {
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
        Boolean(scopeCode) ||
        Boolean(planSpec.isCarePlan) ||
        Boolean(notes?.plan_id?.startsWith('care_')) ||
        Boolean(rawPlanIdentifier.startsWith('care_'));

      if (!isCarePlan && !notes?.subscription_type && !targetTenantId && subId) {
        const { data: matchedBySub } = await supabase
          .from('client_scopes')
          .select('id, scope_code, client_id, company_name, client_email, maintenance_plan, currency, maintenance_subscription_id')
          .eq('maintenance_subscription_id', subId)
          .maybeSingle();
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

        let targetScope = prematchedCareScope;

        if (!targetScope && scopeCode) {
          const { data } = await supabase
            .from('client_scopes')
            .select('id, scope_code, client_id, company_name, client_email, maintenance_plan, currency')
            .eq('scope_code', scopeCode)
            .maybeSingle();
          targetScope = data;
        }

        if (!targetScope && subId) {
          const { data } = await supabase
            .from('client_scopes')
            .select('id, scope_code, client_id, company_name, client_email, maintenance_plan, currency')
            .eq('maintenance_subscription_id', subId)
            .maybeSingle();
          targetScope = data;
        }

        if (!targetScope && clientEmail) {
          const { data } = await supabase
            .from('client_scopes')
            .select('id, scope_code, client_id, company_name, client_email, maintenance_plan, currency')
            .eq('client_email', clientEmail)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          targetScope = data;
        }

        // Fall back cleanly to scope's maintenance_plan when notes.plan_id is absent or unresolved
        if (!planSpec.isCarePlan) {
          const curr: 'INR' | 'USD' = targetScope?.currency === 'USD' ? 'USD' : 'INR';
          const fallbackCareKey = resolveMaintenancePlanKey(targetScope?.maintenance_plan || '', curr);
          planSpec = await resolvePlanSpec(fallbackCareKey);
          planTier = planSpec.tier;
        }

        if (targetScope) {
          const canonicalMaintPlan =
            (explicitPlanHint && planSpec.isCarePlan
              ? planSpec.canonicalName
              : targetScope.maintenance_plan) ||
            planSpec.canonicalName ||
            targetScope.maintenance_plan ||
            planSpec.name;
          await supabase
            .from('client_scopes')
            .update({
              maintenance_subscription_id: subId,
              maintenance_status: newStatus,
              maintenance_current_period_end: currentPeriodEnd,
              maintenance_plan: canonicalMaintPlan,
              updated_at: nowIso,
            })
            .eq('id', targetScope.id);
        }

        if (newStatus === 'active' && (event === 'subscription.charged' || event === 'subscription.activated')) {
          const invoiceRef = payId || subId;
          const invoiceNumber = `CARE-${String(invoiceRef).replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase()}`;
          const amountMajor = Math.round(planSpec.amount / 100);

          try {
            await supabase.from('invoices').upsert(
              {
                invoice_number: invoiceNumber,
                client_id: targetScope?.client_id || null,
                scope_id: targetScope?.id || null,
                customer_name: targetScope?.company_name || (clientEmail ? clientEmail.split('@')[0] : 'Client'),
                customer_email: clientEmail || targetScope?.client_email || '',
                milestone_name: `Maintenance Retainer (${planSpec.name})`,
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

            const notifyEmail = clientEmail || targetScope?.client_email;
            if (notifyEmail) {
              sendPaymentConfirmationNotifications({
                clientEmail: notifyEmail,
                clientName: targetScope?.company_name || notifyEmail.split('@')[0],
                scopeCode: targetScope?.scope_code || scopeCode || 'RETAINER',
                projectName: targetScope?.company_name || 'Project Care Plan',
                invoiceNumber,
                milestoneName: `Monthly Maintenance Retainer (${planSpec.name})`,
                amount: amountMajor,
                currency: planSpec.currency,
                paymentId: payId || subId,
              }).catch((err) => console.warn('Webhook care retainer notification warning:', err));
            }
          } catch (invErr) {
            console.warn('Webhook care retainer invoice upsert warning:', invErr);
          }
        }

        return NextResponse.json({
          status: 'ok',
          subscription_type: 'care_plan',
          event,
          scope_code: targetScope?.scope_code || scopeCode,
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
            const { data: memberRows } = await supabase
              .from('rag_tenant_members')
              .select('email')
              .eq('tenant_id', targetTenantId);
            memberEmails = Array.isArray(memberRows) ? memberRows : memberRows ? [memberRows] : [];
          }
          const isExistingMember = memberEmails.some(
            (row) => (row?.email || '').trim().toLowerCase() === normalizedEmail
          );
          let isBoundSubscription = false;
          if (!isExistingMember) {
            const { data: boundSub } = await supabase
              .from('rag_subscriptions')
              .select('tenant_id')
              .eq('razorpay_subscription_id', subId)
              .maybeSingle();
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
          try {
            const displayName = clientEmail.split('@')[0];
            const { data: clientData } = await supabase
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
            if (clientData?.id) {
              clientId = clientData.id;
            }
          } catch (clientErr) {
            console.warn('Webhook subscription client upsert warning:', clientErr);
          }
        }

        // Resolve tenant ID if not provided in payment notes
        if (!targetTenantId) {
          const { data: existingSub } = await supabase
            .from('rag_subscriptions')
            .select('tenant_id')
            .eq('razorpay_subscription_id', subId)
            .maybeSingle();

          if (existingSub?.tenant_id) {
            targetTenantId = existingSub.tenant_id;
          }
        }

        if (!targetTenantId && clientEmail) {
          const { data: existingMember } = await supabase
            .from('rag_tenant_members')
            .select('tenant_id')
            .eq('email', clientEmail)
            .limit(1)
            .maybeSingle();

          if (existingMember?.tenant_id) {
            targetTenantId = existingMember.tenant_id;
          }
        }

        const displayName = clientEmail ? clientEmail.split('@')[0] : 'Subscriber';
        const workspaceName = `${displayName}'s Workspace`;

        let existingApiKey: string | null = null;
        if (targetTenantId) {
          const storedKey = await loadTenantApiKey(targetTenantId);
          existingApiKey = storedKey?.apiKey || null;
        }

        const provisioned = await ensureRetrieverEngineTenant({
          existingTenantId: targetTenantId || null,
          existingApiKey,
          workspaceName,
          planTier,
        });

        const apiKeyHash = provisioned.apiKeyHash || hashSecret(provisioned.apiKey);
        const apiKeyCiphertext = encryptSecret(provisioned.apiKey);

        // If still no tenant existed prior to webhook, insert the newly provisioned workspace
        if (!targetTenantId && clientEmail) {
          targetTenantId = provisioned.tenantId;
          await supabase.from('rag_tenants').insert({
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

          await supabase.from('rag_tenant_members').insert({
            tenant_id: targetTenantId,
            email: clientEmail,
            role: 'owner',
            created_at: nowIso,
            updated_at: nowIso,
          });
        } else if (targetTenantId) {
          targetTenantId = provisioned.tenantId;
        }

        if (targetTenantId) {
          await supabase.from('rag_subscriptions').upsert(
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

          await supabase.from('rag_tenants').upsert(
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

          await supabase.from('rag_tenant_credentials').upsert(
            {
              tenant_id: targetTenantId,
              api_key: '',
              api_key_hash: apiKeyHash,
              api_key_ciphertext: apiKeyCiphertext,
              updated_at: nowIso,
            },
            { onConflict: 'tenant_id' }
          );

          if (clientEmail) {
            try {
              await supabase.from('rag_tenant_members').upsert(
                {
                  tenant_id: targetTenantId,
                  email: clientEmail,
                  role: 'owner',
                  updated_at: nowIso,
                },
                { onConflict: 'tenant_id,email' }
              );
            } catch (memberErr) {
              console.warn('Could not sync rag_tenant_members in webhook:', memberErr);
            }
          }

          // For charged/activated events, ensure an invoice ledger entry exists and notify if not already sent
          if (isActive && (event === 'subscription.charged' || event === 'subscription.activated') && clientEmail) {
            try {
              const invoiceRef = payId || subId;
              const invoiceNumber = `RET-${String(invoiceRef).replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase()}`;
              const { data: existingInv } = await supabase
                .from('invoices')
                .select('id, payment_status')
                .eq('invoice_number', invoiceNumber)
                .maybeSingle();

              const wasAlreadyPaid = existingInv?.payment_status === 'paid';
              const amountMajor = Math.round(planSpec.amount / 100);

              await supabase.from('invoices').upsert(
                {
                  invoice_number: invoiceNumber,
                  client_id: clientId,
                  customer_name: displayName,
                  customer_email: clientEmail,
                  milestone_name: `Retriever ${planTier.toUpperCase()} Monthly Subscription`,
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
            } catch (invErr) {
              console.warn('Webhook subscription invoice ledger warning:', invErr);
            }
          }
        }
      }
    }

    return NextResponse.json({ status: 'ok', event });
  } catch (err: unknown) {
    console.error('Razorpay webhook error:', err);
    await releaseEventClaim?.();
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
