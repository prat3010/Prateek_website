import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { calculateInvoiceTotals, SELLER_CONFIG } from '@/lib/invoicing';
import { createRazorpayOrderSchema, isScopeCommerciallyLocked } from '@/lib/clientOrder';
import {
  calculateMilestoneBreakdown,
  getSettlementFxRate,
  normalizePaymentStructure,
  recalculateCanonicalScopeQuote,
  type PromoDiscountInfo,
} from '@/lib/pricing';
import { getActivePricingCatalog } from '@/lib/pricingCatalog';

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

    const { scopeCode, invoiceId, invoiceNumber, paymentStructure } = parseResult.data;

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
      deposit_paid?: boolean;
      beta_paid?: boolean;
      balance_paid?: boolean;
      is_fully_paid?: boolean;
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

    const reqMilestoneType =
      parseResult.data.milestoneType ||
      (parseResult.data.isBalancePayment ? 'balance' : 'deposit');
    const isBetaPayment = reqMilestoneType === 'beta';
    const isBalancePayment = reqMilestoneType === 'balance';
    const targetPaymentStructure = normalizePaymentStructure(paymentStructure || scope.payment_structure);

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
    }

    if (paymentStructure && targetPaymentStructure !== scope.payment_structure && scope.id) {
      try {
        await supabase
          .from('client_scopes')
          .update({ payment_structure: targetPaymentStructure })
          .eq('id', scope.id);
      } catch (updateErr) {
        console.warn('Failed to update scope payment structure:', updateErr);
      }
    }

    const originalCurrency = scope.currency || 'INR';
    const isUSD = originalCurrency === 'USD';
    const fxRate = getSettlementFxRate();
    const isLockedScope = isScopeCommerciallyLocked(scope);
    const catalog = await getActivePricingCatalog();

    const storedPromo =
      (scope.metadata?.promoCode as PromoDiscountInfo | undefined) ??
      (scope.metadata?.appliedPromoCode as PromoDiscountInfo | undefined) ??
      null;

    // Recalculate canonical quote from the active catalog for drafts and drift detection
    const canonical = recalculateCanonicalScopeQuote(
      {
        baseEngineTitle: scope.base_engine,
        selectedFeatures: Array.isArray(scope.features) ? scope.features : [],
        brandAssetOption: scope.brand_asset,
        maintenancePlan: scope.maintenance_plan,
        promoCode: storedPromo,
        fallbackINR: Number(scope.total_cost_inr || 0),
        fallbackUSD: Number(scope.total_cost_usd || 0),
      },
      catalog
    );

    const hasStoredTotal =
      Number(scope.total_cost_inr || 0) > 0 || Number(scope.total_cost_usd || 0) > 0;

    let verifiedInr: number;
    let verifiedUsd: number;

    if (isLockedScope && hasStoredTotal) {
      verifiedInr = Number(scope.total_cost_inr || 0);
      verifiedUsd = Number(scope.total_cost_usd || 0);

      // Non-blocking drift telemetry if live catalog prices diverged after contract sign-off
      if (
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
    } else {
      verifiedInr = canonical.matched
        ? canonical.totalINR
        : Number(scope.total_cost_inr || canonical.totalINR || 0);
      verifiedUsd = canonical.matched
        ? canonical.totalUSD
        : Number(scope.total_cost_usd || canonical.totalUSD || 0);
    }

    const rawTotal = isUSD ? verifiedUsd : verifiedInr;

    if (rawTotal <= 0) {
      return NextResponse.json({ error: 'Invalid scope cost amount.' }, { status: 400 });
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

    if (isBetaPayment) {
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
      place_of_supply: hasSellerGstin ? 'Delhi' : undefined,
      line_items: [
        {
          name: isBetaPayment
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

    const createInvoiceRecord = async (orderId: string) => {
      if (!supabase) return;
      try {
        const milestonePattern = isBetaPayment
          ? '%beta%'
          : isBalancePayment
            ? '%balance%'
            : '%deposit%';
        // Reuse any existing unpaid invoice for this milestone to avoid duplicate pending rows on modal dismiss
        let existingPendingId: string | null = null;
        if (scope?.id) {
          try {
            const { data: existingInv } = await supabase
              .from('invoices')
              .select('id, payment_status, milestone_name')
              .eq('scope_id', scope.id)
              .eq('payment_status', 'pending')
              .ilike('milestone_name', milestonePattern)
              .maybeSingle();
            if (existingInv?.id && existingInv.payment_status === 'pending') {
              existingPendingId = existingInv.id;
            }
          } catch {}
        }

        if (existingPendingId) {
          await supabase
            .from('invoices')
            .update({
              is_gst: invoiceCalc.is_gst,
              line_items: invoiceCalc.line_items,
              tax_breakup: invoiceCalc.tax_breakup,
              milestone_name: milestoneName,
              amount: invoiceCalc.grand_total,
              currency: originalCurrency,
              razorpay_order_id: orderId,
              updated_at: new Date().toISOString(),
            })
            .eq('id', existingPendingId);
          return;
        }

        const invSuffix = isBetaPayment ? 'BETA' : isBalancePayment ? 'BAL' : (isThreePart ? '40' : '50');
        await supabase.from('invoices').insert({
          invoice_number: `INV-${scopeCode}-${invSuffix}-${orderId.slice(-4).toUpperCase()}`,
          scope_id: scope?.id || null,
          client_id: scope?.client_id || null,
          customer_name: scope?.company_name || 'Valued Client',
          customer_email: clientEmail,
          place_of_supply: 'Delhi',
          is_gst: invoiceCalc.is_gst,
          line_items: invoiceCalc.line_items,
          tax_breakup: invoiceCalc.tax_breakup,
          milestone_name: milestoneName,
          amount: invoiceCalc.grand_total,
          currency: originalCurrency,
          payment_status: 'pending',
          razorpay_order_id: orderId,
          issue_date: new Date().toISOString(),
          due_date: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
          expiry_date: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      } catch (invErr) {
        console.warn('Invoice ledger insert warning:', invErr);
      }
    };

    if (!KEY_ID || !KEY_SECRET) {
      return NextResponse.json({ error: 'Razorpay API credentials not configured on server.' }, { status: 500 });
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
            scope_code: scopeCode,
            client_email: clientEmail,
            company_name: scope.company_name || 'My Custom Project',
            original_currency: originalCurrency,
            original_amount: depositAmount,
            milestone_type: isBetaPayment ? 'beta' : isBalancePayment ? 'balance' : 'deposit',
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
    await createInvoiceRecord(orderData.id);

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
