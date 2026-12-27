import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import {
  calculateInvoiceTotals,
  normalizeIndianState,
  resolveGstPlaceOfSupply,
  SELLER_CONFIG,
} from '@/lib/invoicing';
import {
  createRazorpayOrderSchema,
  isFdeDiagnosticScope,
  isQuoteExpired,
  isScopeCommerciallyLocked,
  normalizeDiscovery,
} from '@/lib/clientOrder';
import {
  buildPricingSnapshot,
  calculateMilestoneBreakdown,
  getSettlementFxRate,
  normalizePaymentStructure,
  recalculateCanonicalScopeQuote,
  type PromoDiscountInfo,
} from '@/lib/pricing';
import { getActivePricingCatalog } from '@/lib/pricingCatalog';
import { recordPromoRedemptionServer, validatePromoCodeServer } from '@/lib/promo';

function getInternationalPaymentPayload(isUSD: boolean) {
  if (!isUSD || !SELLER_CONFIG.internationalPayment?.achAccount) {
    return undefined;
  }
  return {
    method: 'wise_swift',
    instructions: 'Direct USD Wise Business ACH or SWIFT wire transfers accepted for zero-fee settlement under Indian export LUT guidelines.',
    wireDetails: SELLER_CONFIG.internationalPayment,
  };
}

export async function POST(req: Request) {
  try {
    const KEY_ID = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || '';
    const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';

    let payload: Record<string, unknown>;
    try {
      payload = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const parseResult = createRazorpayOrderSchema.safeParse(payload);
    if (!parseResult.success) {
      return NextResponse.json({ error: parseResult.error.message }, { status: 400 });
    }

    const { scopeCode, invoiceId, invoiceNumber } = parseResult.data;

    const verifiedEmail = await getVerifiedSessionEmail(req);
    if (!verifiedEmail) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }
    const clientEmail = verifiedEmail.toLowerCase();

    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    // Direct invoice payment flow
    if (invoiceId || invoiceNumber) {
      let invoiceQuery = supabase
        .from('invoices')
        .select('*')
        .eq('customer_email', clientEmail);

      if (invoiceId) {
        invoiceQuery = invoiceQuery.eq('id', invoiceId);
      } else if (invoiceNumber) {
        invoiceQuery = invoiceQuery.eq('invoice_number', invoiceNumber);
      }

      const { data: invoice, error: invLookupErr } = await invoiceQuery.maybeSingle();

      if (invLookupErr) {
        console.error('Could not load requested invoice:', invLookupErr);
        return NextResponse.json({ error: 'Could not load invoice.' }, { status: 500 });
      }

      if (!invoice) {
        return NextResponse.json({ error: 'Invoice was not found.' }, { status: 404 });
      }

      if (invoice.payment_status === 'paid') {
        return NextResponse.json({ error: 'Invoice has already been paid.' }, { status: 409 });
      }
      if (invoice.payment_status !== 'pending' && invoice.payment_status !== 'issued') {
        return NextResponse.json(
          { error: `Invoice cannot be paid in status '${invoice.payment_status}'.` },
          { status: 409 }
        );
      }

      const originalCurrency = invoice.currency || 'INR';
      const isUSD = originalCurrency === 'USD';
      const rawTotal = Number(invoice.amount || 0);

      if (rawTotal <= 0) {
        return NextResponse.json({ error: 'Invalid invoice amount.' }, { status: 400 });
      }

      const fxRate = getSettlementFxRate();
      const preferNative = !parseResult.data.forceInr;
      const targetCurrency = (isUSD && preferNative) ? 'USD' : 'INR';
      let amountInSubunits = targetCurrency === 'USD'
        ? Math.max(100, Math.round(rawTotal * 100))
        : Math.max(100, Math.round((isUSD ? rawTotal * fxRate : rawTotal) * 100));

      if (!KEY_ID || !KEY_SECRET) {
        return NextResponse.json({ error: 'Razorpay API credentials not configured on server.' }, { status: 500 });
      }

      const authHeader = 'Basic ' + Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64');
      let razorpayRes: Response | null = null;
      let finalCurrency = targetCurrency;

      const callRazorpayInvoice = async (curr: string, amt: number) => {
        return fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
          },
          body: JSON.stringify({
            amount: amt,
            currency: curr,
            receipt: (invoice.invoice_number || invoice.id).slice(0, 40),
            payment_capture: 1,
            notes: {
              invoice_id: invoice.id,
              invoice_number: invoice.invoice_number,
              customer_email: clientEmail,
              customer_name: invoice.customer_name || 'Client',
              original_currency: originalCurrency,
              milestone_type: invoice.milestone_type || 'custom',
            },
          }),
        });
      };

      try {
        razorpayRes = await callRazorpayInvoice(targetCurrency, amountInSubunits);
        if (!razorpayRes.ok && targetCurrency === 'USD') {
          const errText = await razorpayRes.clone().text().catch(() => '');
          if (errText.toLowerCase().includes('currency') || razorpayRes.status === 400) {
            console.warn('Razorpay USD order failed, falling back to converted INR order:', errText);
            finalCurrency = 'INR';
            amountInSubunits = Math.max(100, Math.round(rawTotal * fxRate * 100));
            razorpayRes = await callRazorpayInvoice(finalCurrency, amountInSubunits);
          }
        }
      } catch (fetchErr) {
        console.warn('Razorpay server fetch offline:', fetchErr);
        return NextResponse.json({ error: 'Unable to reach Razorpay servers.' }, { status: 502 });
      }

      if (!razorpayRes || !razorpayRes.ok) {
        const errText = razorpayRes ? await razorpayRes.text() : 'No response';
        console.error('Razorpay create order API error for invoice:', errText);
        return NextResponse.json({ error: 'Failed to initialize Razorpay order.' }, { status: 500 });
      }

      const orderData = await razorpayRes.json();
      await supabase.from('invoices').update({ razorpay_order_id: orderData.id }).eq('id', invoice.id);

      return NextResponse.json({
        orderId: orderData.id,
        amount: orderData.amount,
        currency: orderData.currency || finalCurrency,
        keyId: KEY_ID,
        convertedFromUSD: isUSD && (orderData.currency === 'INR' || finalCurrency === 'INR'),
        exchangeRate: isUSD && (orderData.currency === 'INR' || finalCurrency === 'INR') ? fxRate : undefined,
        internationalPayment: getInternationalPaymentPayload(isUSD),
      });
    }

    if (!scopeCode) {
      return NextResponse.json({ error: 'Either scopeCode or invoiceId must be provided.' }, { status: 400 });
    }

    // Read scope strictly from database to prevent client-side price tampering
    let scope: {
      id?: string;
      scope_code?: string;
      client_id?: string;
      client_email?: string;
      base_engine?: string;
      features?: string[];
      brand_asset?: string;
      maintenance_plan?: string;
      metadata?: Record<string, unknown>;
      currency?: string;
      total_cost_inr?: number;
      total_cost_usd?: number;
      company_name?: string;
      payment_structure?: string;
      signed_at?: string | null;
      sow_hash?: string | null;
      valid_until?: string | null;
      onboarding_checklist?: Record<string, unknown>;
      deposit_paid?: boolean;
      beta_paid?: boolean;
      balance_paid?: boolean;
      is_fully_paid?: boolean;
      parent_scope_id?: string | null;
      discovery?: unknown;
    } | null = null;

    try {
      const { data, error } = await supabase
        .from('client_scopes')
        .select('*')
        .eq('scope_code', scopeCode)
        .eq('client_email', clientEmail)
        .maybeSingle();

      if (error) {
        console.error('Could not load the requested payment scope:', error);
        return NextResponse.json({ error: 'Could not load payment scope.' }, { status: 500 });
      }

      scope = data;
    } catch (dbErr) {
      console.warn('Supabase lookup warning in create-razorpay-order:', dbErr);
    }

    if (!scope) {
      return NextResponse.json(
        { error: 'Payment scope was not found.' },
        { status: 404 }
      );
    }

    // M11: persist a validated Indian billing state on the client profile and
    // resolve the GST place of supply from it (never hardcode Delhi).
    const requestedBillingState = parseResult.data.billingState || null;
    let resolvedBillingState: string | null = requestedBillingState;
    if (requestedBillingState) {
      try {
        const { error: billingStateStoreErr } = await supabase
          .from('clients')
          .upsert(
            {
              email: clientEmail,
              billing_state: requestedBillingState,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'email' }
          );
        if (billingStateStoreErr) {
          console.warn('Could not persist client billing state:', billingStateStoreErr);
        }
      } catch (billingStoreErr) {
        console.warn('Client billing state persistence warning:', billingStoreErr);
      }
    }

    if (!resolvedBillingState) {
      try {
        const { data: clientProfile } = await supabase
          .from('clients')
          .select('billing_state')
          .eq('email', clientEmail)
          .maybeSingle();
        resolvedBillingState = normalizeIndianState(
          (clientProfile as { billing_state?: unknown } | null)?.billing_state
        );
      } catch (billingLookupErr) {
        console.warn('Client billing state lookup warning:', billingLookupErr);
      }
    }

    if (!resolvedBillingState) {
      const scopeMetadata = (scope.metadata && typeof scope.metadata === 'object'
        ? scope.metadata
        : {}) as Record<string, unknown>;
      const metadataBillingAddress = scopeMetadata.billing_address;
      resolvedBillingState =
        normalizeIndianState(scopeMetadata.billing_state) ||
        normalizeIndianState(scopeMetadata.billingState) ||
        (metadataBillingAddress && typeof metadataBillingAddress === 'object'
          ? normalizeIndianState((metadataBillingAddress as { state?: unknown }).state)
          : null);
    }
    const gstPlaceOfSupply = resolveGstPlaceOfSupply(resolvedBillingState);

    const reqMilestoneType =
      parseResult.data.milestoneType ||
      (parseResult.data.isBalancePayment ? 'balance' : 'deposit');
    const isBetaPayment = reqMilestoneType === 'beta';
    const isBalancePayment = reqMilestoneType === 'balance';
    const targetPaymentStructure = normalizePaymentStructure(scope.payment_structure);

    if (isBetaPayment) {
      if (targetPaymentStructure !== '40/30/30') {
        return NextResponse.json(
          { error: 'Mid-sprint beta milestone is only applicable to 40/30/30 milestone schedules.' },
          { status: 400 }
        );
      }
      if (!scope.deposit_paid) {
        return NextResponse.json(
          { error: 'Upfront deposit must be paid prior to settling the staging beta milestone.' },
          { status: 400 }
        );
      }
      if (scope.beta_paid) {
        return NextResponse.json(
          { error: 'Staging beta milestone has already been recorded for this scope.' },
          { status: 409 }
        );
      }
      if (scope.balance_paid) {
        return NextResponse.json(
          { error: 'Final balance has already been recorded for this scope.' },
          { status: 409 }
        );
      }
    } else if (isBalancePayment) {
      if (!scope.deposit_paid) {
        return NextResponse.json(
          { error: 'Upfront deposit must be paid prior to settling the final balance.' },
          { status: 400 }
        );
      }
      if (targetPaymentStructure === '40/30/30' && !scope.beta_paid) {
        return NextResponse.json(
          { error: 'Mid-sprint 30% staging beta milestone must be settled before the final delivery balance.' },
          { status: 400 }
        );
      }
      if (scope.balance_paid) {
        return NextResponse.json(
          { error: 'Final balance has already been recorded for this scope.' },
          { status: 409 }
        );
      }
    } else {
      if (scope.deposit_paid) {
        return NextResponse.json(
          { error: 'Deposit has already been recorded for this scope.' },
          { status: 409 }
        );
      }
      if (isQuoteExpired(scope)) {
        return NextResponse.json(
          {
            error: 'This quote has expired. Please request a refreshed quote before paying the deposit.',
            code: 'QUOTE_EXPIRED',
          },
          { status: 410 }
        );
      }
    }

    const hasServerRecordedSignature = Boolean(
      typeof scope.signed_at === 'string' &&
        scope.signed_at.trim() &&
        typeof scope.sow_hash === 'string' &&
        scope.sow_hash.trim()
    );
    if (!hasServerRecordedSignature) {
      return NextResponse.json(
        {
          error: 'Please accept and sign the Statement of Work before initiating payment.',
          code: 'SOW_SIGNATURE_REQUIRED',
        },
        { status: 400 }
      );
    }

    const originalCurrency = scope.currency || 'INR';
    const isUSD = originalCurrency === 'USD';
    const fxRate = getSettlementFxRate();
    const isLockedScope = isScopeCommerciallyLocked(scope);
    const isLinkedPilotScope = Boolean(scope.parent_scope_id);
    const catalog = await getActivePricingCatalog();

    // Resolve canonical catalog totals first. Non-linked scopes whose engine does
    // not exist in the active catalog must never fall back to stored/client totals.
    const canonicalBase = recalculateCanonicalScopeQuote(
      {
        baseEngineTitle: scope.base_engine,
        selectedFeatures: Array.isArray(scope.features) ? scope.features : [],
        brandAssetOption: scope.brand_asset,
        maintenancePlan: scope.maintenance_plan,
        paymentStructure: targetPaymentStructure,
        promoCode: null,
        fallbackINR: Number(scope.total_cost_inr || 0),
        fallbackUSD: Number(scope.total_cost_usd || 0),
      },
      catalog
    );

    if (!canonicalBase.matched && !isLinkedPilotScope) {
      return NextResponse.json(
        {
          error:
            'This scope uses an unrecognized engine and cannot be checked out. Please request a refreshed quote.',
          code: 'PRICING_CATALOG_MISMATCH',
        },
        { status: 400 }
      );
    }

    const storedPromo =
      (scope.metadata?.promoCode as PromoDiscountInfo | undefined) ??
      (scope.metadata?.appliedPromoCode as PromoDiscountInfo | undefined) ??
      null;

    // Re-validate stored promo against live promo_codes before issuing unpaid scope payment orders
    let verifiedPromo: PromoDiscountInfo | null = storedPromo;
    if (!scope.deposit_paid && storedPromo?.code) {
      const postBundleSubtotal = isUSD
        ? (canonicalBase.grossTotalUSD ?? canonicalBase.totalUSD)
        : (canonicalBase.grossTotalINR ?? canonicalBase.totalINR);

      const livePromoCheck = await validatePromoCodeServer({
        code: storedPromo.code,
        currency: isUSD ? 'USD' : 'INR',
        subtotal: postBundleSubtotal,
      });

      if (!livePromoCheck.valid) {
        return NextResponse.json(
          {
            error: livePromoCheck.error,
            code: 'PROMO_NO_LONGER_VALID',
            promoCode: storedPromo.code,
          },
          { status: 409 }
        );
      }
      verifiedPromo = livePromoCheck.promo;
    }

    // Recalculate canonical quote from the active catalog for drafts and drift detection
    const canonical = recalculateCanonicalScopeQuote(
      {
        baseEngineTitle: scope.base_engine,
        selectedFeatures: Array.isArray(scope.features) ? scope.features : [],
        brandAssetOption: scope.brand_asset,
        maintenancePlan: scope.maintenance_plan,
        paymentStructure: targetPaymentStructure,
        promoCode: verifiedPromo,
        fallbackINR: Number(scope.total_cost_inr || 0),
        fallbackUSD: Number(scope.total_cost_usd || 0),
      },
      catalog
    );

    const hasStoredTotal =
      Number(scope.total_cost_inr || 0) > 0 || Number(scope.total_cost_usd || 0) > 0;

    let verifiedInr: number;
    let verifiedUsd: number;

    if ((isLockedScope || isLinkedPilotScope) && hasStoredTotal) {
      verifiedInr = Number(scope.total_cost_inr || 0);
      verifiedUsd = Number(scope.total_cost_usd || 0);
    } else if (canonical.matched) {
      verifiedInr = canonical.totalINR;
      verifiedUsd = canonical.totalUSD;
    } else {
      verifiedInr = Number(scope.total_cost_inr || canonical.totalINR || 0);
      verifiedUsd = Number(scope.total_cost_usd || canonical.totalUSD || 0);
    }

    const rawTotal = isUSD ? verifiedUsd : verifiedInr;
    const hasVerifiedZeroPromo = Boolean(verifiedPromo && rawTotal === 0);

    if (rawTotal <= 0 && !hasVerifiedZeroPromo) {
      return NextResponse.json({ error: 'Invalid scope cost amount.' }, { status: 400 });
    }

    const isDiagnosticScope = isFdeDiagnosticScope({
      base_engine: scope.base_engine,
      discovery: normalizeDiscovery(scope.discovery),
    });

    if (isDiagnosticScope && (isBetaPayment || isBalancePayment)) {
      return NextResponse.json(
        { error: 'Diagnostic scopes use a single 100% upfront fee — no separate beta or balance milestone applies.' },
        { status: 400 }
      );
    }

    const isThreePart = targetPaymentStructure === '40/30/30';
    const breakdown = calculateMilestoneBreakdown(
      verifiedInr,
      verifiedUsd,
      isUSD ? 'USD' : 'INR',
      targetPaymentStructure
    );

    let percentageText: string;
    let milestoneName: string;
    let itemDescription: string;
    let depositAmount: number;
    const milestoneType = isDiagnosticScope
      ? 'full'
      : isBetaPayment
        ? 'beta'
        : isBalancePayment
          ? 'balance'
          : targetPaymentStructure === '100%'
            ? 'full'
            : 'deposit';

    if (isDiagnosticScope) {
      depositAmount = isUSD ? verifiedUsd : verifiedInr;
      percentageText = '100%';
      milestoneName = '100% Upfront Problem Diagnosis Fee';
      itemDescription = `100% upfront 48-hour problem diagnosis fee (credited toward pilot within 30 days) for scope ${scopeCode}`;
    } else if (isBetaPayment) {
      depositAmount = breakdown.beta;
      percentageText = '30%';
      milestoneName = '30% Staging Beta Milestone';
      itemDescription = `30% staging beta review milestone for project scope ${scopeCode}`;
    } else if (isBalancePayment) {
      depositAmount = breakdown.balance;
      percentageText = isThreePart ? '30%' : '50%';
      milestoneName = `${percentageText} Final Milestone Balance`;
      itemDescription = `${percentageText} final balance settlement for project scope ${scopeCode}`;
    } else {
      depositAmount = breakdown.deposit;
      percentageText = isThreePart ? '40%' : '50%';
      milestoneName = `${percentageText} Scope Deposit & Development Lock`;
      itemDescription = `${percentageText} deposit lock for project scope ${scopeCode}`;
    }

    // H10: Atomically claim the promo redemption slot before any order writes or
    // Razorpay order creation. Concurrent last-use checkouts must not all settle
    // discounted/zero-cost while only one redemption can be recorded.
    if (verifiedPromo?.code && !scope.deposit_paid) {
      const promoRedemption = await recordPromoRedemptionServer({
        supabaseClient: supabase,
        code: verifiedPromo.code,
        scopeId: scope.id || null,
        scopeCode,
        clientEmail,
        currency: originalCurrency,
        discountAmountINR: verifiedPromo.discountAmountINR,
        discountAmountUSD: verifiedPromo.discountAmountUSD,
        source: depositAmount <= 0 ? 'zero_cost' : 'webhook',
      });
      if (!promoRedemption.redeemed) {
        return NextResponse.json(
          {
            error: 'Promo code is no longer available for redemption.',
            code: 'PROMO_NO_LONGER_VALID',
            promoCode: verifiedPromo.code,
          },
          { status: 409 }
        );
      }
    }

    // Non-blocking drift telemetry if live catalog prices diverged after contract sign-off
    if (
      (isLockedScope || isLinkedPilotScope) &&
      hasStoredTotal &&
      isLockedScope &&
      canonical.matched &&
      (canonical.totalINR !== verifiedInr || canonical.totalUSD !== verifiedUsd)
    ) {
      try {
        await supabase.from('pricing_drift_events').insert({
          scope_id: scope.id || null,
          scope_code: scopeCode,
          signed_total_inr: verifiedInr,
          signed_total_usd: verifiedUsd,
          catalog_total_inr: canonical.totalINR,
          catalog_total_usd: canonical.totalUSD,
          catalog_version: catalog.version ?? null,
          context: reqMilestoneType,
        });
      } catch {
        // Non-blocking audit log
      }
    }

    // Authenticated Zero-Cost Settlement (100% / zero-balance promo or zero residual final balance)
    // Signature was already enforced above from server-recorded signed_at + sow_hash.
    if (depositAmount <= 0 && verifiedPromo) {
      const nowIso = new Date().toISOString();
      const zeroSnapshot = canonical.quote
        ? buildPricingSnapshot(canonical.quote, {
            catalogVersion: catalog.version ?? 0,
            catalogChecksum: catalog.checksum,
          })
        : undefined;

      const scopeUpdateFields: Record<string, unknown> = isBetaPayment
        ? {
            beta_paid: true,
            beta_amount_inr: 0,
            beta_amount_usd: 0,
            beta_paid_at: nowIso,
            beta_payment_id: 'PROMO_ZERO_COST',
            delivery_stage: 'staging',
            status: 'Staging Beta Settled (Promo) — Ready for QA',
            updated_at: nowIso,
          }
        : isBalancePayment
          ? {
              balance_paid: true,
              is_fully_paid: true,
              balance_amount_inr: 0,
              balance_amount_usd: 0,
              balance_paid_at: nowIso,
              final_payment_id: 'PROMO_ZERO_COST',
              delivery_stage: 'live',
              status: 'Project Settled — Production Live',
              updated_at: nowIso,
            }
          : {
              deposit_paid: true,
              beta_paid: true,
              balance_paid: true,
              is_fully_paid: true,
              total_cost_inr: verifiedInr,
              total_cost_usd: verifiedUsd,
              ...(zeroSnapshot ? { pricing_snapshot: zeroSnapshot } : {}),
              metadata: {
                ...(scope.metadata || {}),
                promoCode: verifiedPromo,
              },
              delivery_stage: 'engineering',
              status: 'Zero-Cost Scope Confirmed — In Development',
              updated_at: nowIso,
            };

      let settledError: { message?: string } | null = null;
      let wonZeroRace = true;
      if (scope.id) {
        const updateQuery = supabase.from('client_scopes').update(scopeUpdateFields).eq('id', scope.id);
        const lockCol = isBetaPayment ? 'beta_paid' : isBalancePayment ? 'balance_paid' : 'deposit_paid';
        if (typeof (updateQuery as unknown as { eq?: unknown }).eq === 'function') {
          const cas = (updateQuery as unknown as {
            eq: (c: string, v: unknown) => {
              select?: (cols: string) => Promise<{ data?: Array<{ id?: string }> | null; error: { message?: string } | null }>;
            };
          }).eq(lockCol, false);
          const casRes = typeof cas.select === 'function'
            ? await cas.select('id')
            : await (cas as unknown as Promise<{ data?: Array<{ id?: string }> | null; error: { message?: string } | null }>);
          settledError = casRes?.error ?? null;
          if (Array.isArray(casRes?.data) && casRes.data.length === 0) {
            wonZeroRace = false;
          }
        } else {
          const res = await (updateQuery as unknown as Promise<{ error: { message?: string } | null }>);
          settledError = res?.error ?? null;
        }
      }

      if (settledError) {
        return NextResponse.json({ error: 'Could not confirm zero-cost milestone settlement.' }, { status: 500 });
      }

      const invSuffix = isBetaPayment ? 'BETA' : isBalancePayment ? 'BAL' : 'ZERO';
      const zeroInvoiceNumber = `INV-${scopeCode}-${invSuffix}-${Date.now().toString(36).slice(-4).toUpperCase()}`;

      if (wonZeroRace) {
        try {
          await supabase.from('invoices').insert({
            invoice_number: zeroInvoiceNumber,
            scope_id: scope?.id || null,
            client_id: scope?.client_id || null,
            customer_name: scope?.company_name || 'Valued Client',
            customer_email: clientEmail,
            place_of_supply: gstPlaceOfSupply,
            is_gst: false,
            line_items: [
              {
                name: `${milestoneName} (100% Promo: ${verifiedPromo.code})`,
                description: itemDescription,
                sac_hsn: '998314',
                rate: 0,
                quantity: 1,
                tax_rate: 0,
                tax_type: 'inclusive',
              },
            ],
            tax_breakup: { cgst: 0, sgst: 0, igst: 0, total_tax: 0 },
            milestone_name: milestoneName,
            milestone_type: milestoneType,
            amount: 0,
            amount_paid: 0,
            currency: originalCurrency,
            payment_status: 'paid',
            razorpay_payment_id: 'PROMO_ZERO_COST',
            paid_at: nowIso,
            issue_date: nowIso,
            created_at: nowIso,
            updated_at: nowIso,
          });
        } catch (invErr) {
          console.warn('Zero-cost invoice ledger insert warning:', invErr);
        }
      }

      return NextResponse.json({
        zeroCostSettled: true,
        alreadySettled: !wonZeroRace,
        invoiceNumber: zeroInvoiceNumber,
        scopeCode,
        currency: originalCurrency,
        amount: 0,
        message: 'Milestone confirmed at zero balance via promo code.',
      });
    }

    // Support native USD if international cards/currency is enabled, with fallback to INR
    const targetCurrency = (isUSD && !payload.forceInr) ? 'USD' : 'INR';
    let finalCurrency = targetCurrency;
    let amountInSubunits = targetCurrency === 'USD'
      ? Math.max(100, Math.round(depositAmount * 100))
      : Math.max(100, Math.round((isUSD ? depositAmount * fxRate : depositAmount) * 100));

    // Only apply GST breakup when SELLER_CONFIG.gstin is configured
    const hasSellerGstin = Boolean(SELLER_CONFIG.gstin?.trim());
    const invoiceCalc = calculateInvoiceTotals({
      currency: originalCurrency,
      place_of_supply: hasSellerGstin ? gstPlaceOfSupply : undefined,
      billing_state: hasSellerGstin ? resolvedBillingState || undefined : undefined,
      line_items: [
        {
          name: isDiagnosticScope
            ? `Problem Diagnosis Fee (100%) — ${scope.company_name || scopeCode}`
            : isBetaPayment
              ? `Beta Staging Milestone (30%) — ${scope.company_name || scopeCode}`
              : isBalancePayment
                ? `Final Balance (${percentageText}) — ${scope.company_name || scopeCode}`
                : `Scope Deposit (${percentageText}) — ${scope.company_name || scopeCode}`,
          description: itemDescription,
          sac_hsn: '998314',
          rate: depositAmount,
          quantity: 1,
          tax_rate: originalCurrency === 'INR' && hasSellerGstin ? 18 : 0,
          tax_type: 'inclusive',
        },
      ],
    });

    if (!KEY_ID || !KEY_SECRET) {
      return NextResponse.json({ error: 'Razorpay API credentials not configured on server.' }, { status: 500 });
    }

    // H14: Prepare/update the invoice ledger row BEFORE creating the Razorpay
    // order so its id and number can be embedded in immutable order notes.
    // Even if a second checkout tab overwrites invoices.razorpay_order_id,
    // webhooks can still resolve the captured payment via notes.invoice_id.
    const milestonePattern = isDiagnosticScope
      ? '%diagnosis%'
      : isBetaPayment
        ? '%beta%'
        : isBalancePayment
          ? '%balance%'
          : '%deposit%';
    const existingPendingInvoice = async (): Promise<{
      id: string;
      invoice_number?: string | null;
    } | null> => {
      if (!supabase || !scope?.id) return null;
      try {
        const { data: existingInv } = await supabase
          .from('invoices')
          .select('id, payment_status, milestone_name, invoice_number')
          .eq('scope_id', scope.id)
          .eq('payment_status', 'pending')
          .ilike('milestone_name', milestonePattern)
          .maybeSingle();
        if (existingInv?.id && existingInv.payment_status === 'pending') {
          return {
            id: existingInv.id,
            invoice_number:
              typeof existingInv.invoice_number === 'string' ? existingInv.invoice_number : null,
          };
        }
      } catch {}
      return null;
    };

    const invSuffix = isDiagnosticScope ? '100' : isBetaPayment ? 'BETA' : isBalancePayment ? 'BAL' : (isThreePart ? '40' : '50');
    let scopeInvoiceRef: { id: string; invoice_number: string } | null = null;
    const pendingInvoice = await existingPendingInvoice();
    if (pendingInvoice) {
      const invoiceNumber =
        pendingInvoice.invoice_number?.trim() ||
        `INV-${scopeCode}-${invSuffix}-${String(pendingInvoice.id).replace(/[^A-Za-z0-9]/g, '').slice(-4).toUpperCase()}`;
      const { error: invoiceUpdateError } = await supabase
        .from('invoices')
        .update({
          invoice_number: invoiceNumber,
          is_gst: invoiceCalc.is_gst,
          line_items: invoiceCalc.line_items,
          tax_breakup: invoiceCalc.tax_breakup,
          milestone_name: milestoneName,
          milestone_type: milestoneType,
          amount: invoiceCalc.grand_total,
          currency: originalCurrency,
          place_of_supply: gstPlaceOfSupply,
          updated_at: new Date().toISOString(),
        })
        .eq('id', pendingInvoice.id);
      if (invoiceUpdateError) {
        console.error('Invoice ledger update error:', invoiceUpdateError);
        return NextResponse.json({ error: 'Could not prepare invoice ledger.' }, { status: 500 });
      }
      scopeInvoiceRef = { id: pendingInvoice.id, invoice_number: invoiceNumber };
    } else {
      const newInvoiceId = crypto.randomUUID();
      const newInvoiceNumber = `INV-${scopeCode}-${invSuffix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const nowIso = new Date().toISOString();
      const { error: invoiceInsertError } = await supabase.from('invoices').insert({
        id: newInvoiceId,
        invoice_number: newInvoiceNumber,
        scope_id: scope?.id || null,
        client_id: scope?.client_id || null,
        customer_name: scope?.company_name || 'Valued Client',
        customer_email: clientEmail,
        place_of_supply: gstPlaceOfSupply,
        is_gst: invoiceCalc.is_gst,
        line_items: invoiceCalc.line_items,
        tax_breakup: invoiceCalc.tax_breakup,
        milestone_name: milestoneName,
        milestone_type: milestoneType,
        amount: invoiceCalc.grand_total,
        currency: originalCurrency,
        payment_status: 'pending',
        razorpay_order_id: '',
        issue_date: nowIso,
        due_date: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
        expiry_date: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
        created_at: nowIso,
        updated_at: nowIso,
      });
      if (invoiceInsertError) {
        console.error('Invoice ledger insert error:', invoiceInsertError);
        return NextResponse.json({ error: 'Could not prepare invoice ledger.' }, { status: 500 });
      }
      scopeInvoiceRef = { id: newInvoiceId, invoice_number: newInvoiceNumber };
    }

    // Call Razorpay Order API
    const authHeader = 'Basic ' + Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64');
    const callRazorpayScope = async (curr: string, amt: number) => {
      return fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
        },
        body: JSON.stringify({
          amount: amt,
          currency: curr,
          receipt: scopeCode,
          payment_capture: 1,
          notes: {
            invoice_id: scopeInvoiceRef!.id,
            invoice_number: scopeInvoiceRef!.invoice_number,
            scope_code: scopeCode,
            client_email: clientEmail,
            company_name: scope.company_name || 'My Custom Project',
            original_currency: originalCurrency,
            original_amount: depositAmount,
            milestone_type: milestoneType,
          },
        }),
      });
    };

    let razorpayRes: Response | null = null;
    try {
      razorpayRes = await callRazorpayScope(targetCurrency, amountInSubunits);
      if (!razorpayRes.ok && targetCurrency === 'USD') {
        const errText = await razorpayRes.clone().text().catch(() => '');
        if (errText.toLowerCase().includes('currency') || razorpayRes.status === 400) {
          console.warn('Razorpay USD scope order failed, falling back to converted INR order:', errText);
          finalCurrency = 'INR';
          amountInSubunits = Math.max(100, Math.round(depositAmount * fxRate * 100));
          razorpayRes = await callRazorpayScope(finalCurrency, amountInSubunits);
        }
      }
    } catch (fetchErr) {
      console.warn('Razorpay server fetch offline:', fetchErr);
      return NextResponse.json({ error: 'Unable to reach Razorpay servers.' }, { status: 502 });
    }

    if (!razorpayRes || !razorpayRes.ok) {
      const errText = razorpayRes ? await razorpayRes.text() : 'No response';
      console.error('Razorpay create order API error:', errText);
      return NextResponse.json({ error: 'Failed to initialize Razorpay order.' }, { status: 500 });
    }

    const orderData = await razorpayRes.json();
    const { error: invoiceLinkError } = await supabase
      .from('invoices')
      .update({ razorpay_order_id: orderData.id, updated_at: new Date().toISOString() })
      .eq('id', scopeInvoiceRef.id);
    if (invoiceLinkError) {
      // Notes carry invoice_id/invoice_number, so settlement can still resolve
      // this invoice even if attaching the latest order id fails.
      console.warn('Could not attach Razorpay order id to invoice:', invoiceLinkError);
    }

    return NextResponse.json({
      orderId: orderData.id,
      amount: orderData.amount,
      currency: orderData.currency || finalCurrency,
      keyId: KEY_ID,
      convertedFromUSD: isUSD && (orderData.currency === 'INR' || finalCurrency === 'INR'),
      exchangeRate: isUSD && (orderData.currency === 'INR' || finalCurrency === 'INR') ? fxRate : undefined,
      internationalPayment: getInternationalPaymentPayload(isUSD),
    });
  } catch (err: unknown) {
    console.error('Create Razorpay Order API error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
