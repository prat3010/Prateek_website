import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { isAdminEmail } from '@/lib/auth';
import { CreateInvoiceInput } from '@/lib/clientOrder';
import {
  buildRazorpayInvoiceLineItems,
  calculateInvoiceTotals,
  generateSequentialInvoiceNumber,
  normalizeIndianState,
} from '@/lib/invoicing';
import { sendClientInvoiceIssuedNotification } from '@/lib/emailNotification';

export async function POST(req: Request) {
  try {
    const clientEmail = await getVerifiedSessionEmail(req);
    if (!clientEmail) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }

    if (!isAdminEmail(clientEmail)) {
      return NextResponse.json(
        { error: 'Forbidden: only studio administrators can issue custom invoices.' },
        { status: 403 }
      );
    }

    const rawPayload = await req.json();
    const payload: CreateInvoiceInput & { notes?: string; terms?: string } = rawPayload;

    if (!payload.customer_name || !payload.customer_email) {
      return NextResponse.json(
        { error: 'Customer Name and Customer Email are required fields.' },
        { status: 400 }
      );
    }

    if (!payload.line_items || payload.line_items.length === 0) {
      return NextResponse.json({ error: 'At least one line item is required.' }, { status: 400 });
    }

    const KEY_ID = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || '';
    const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';

    if (!KEY_ID || !KEY_SECRET) {
      return NextResponse.json(
        { error: 'Razorpay invoice creation failed or keys are not configured.' },
        { status: 502 }
      );
    }

    if (!supabase) {
      return NextResponse.json(
        { error: 'Could not persist invoice ledger: database is not configured.' },
        { status: 500 }
      );
    }

    // M11: validate the Indian billing state / place of supply and compute GST
    // from the normalized state instead of assuming Delhi.
    const invoiceCurrency = (payload.currency || 'INR').toUpperCase();
    const rawBillingState =
      typeof payload.billing_address?.state === 'string' ? payload.billing_address.state.trim() : '';
    const billingCountry =
      typeof payload.billing_address?.country === 'string'
        ? payload.billing_address.country.trim().toLowerCase()
        : '';
    const isIndianBillingAddress = !billingCountry || billingCountry === 'india';
    let normalizedBillingState: string | null = null;
    if (rawBillingState && isIndianBillingAddress) {
      normalizedBillingState = normalizeIndianState(rawBillingState);
      if (!normalizedBillingState) {
        return NextResponse.json(
          { error: 'Invalid billing state: select a valid Indian state or union territory.' },
          { status: 400 }
        );
      }
    }

    const rawPlaceOfSupply =
      typeof payload.place_of_supply === 'string' ? payload.place_of_supply.trim() : '';
    let resolvedPlaceOfSupply: string | null = null;
    if (rawPlaceOfSupply) {
      const normalizedPlace = normalizeIndianState(rawPlaceOfSupply);
      if (normalizedPlace) {
        resolvedPlaceOfSupply = normalizedPlace;
      } else if (invoiceCurrency !== 'INR' || !isIndianBillingAddress) {
        resolvedPlaceOfSupply = rawPlaceOfSupply;
      } else {
        return NextResponse.json(
          { error: 'Invalid place of supply: provide a valid Indian state or union territory.' },
          { status: 400 }
        );
      }
    }
    if (!resolvedPlaceOfSupply) {
      resolvedPlaceOfSupply = normalizedBillingState;
    }

    const normalizedBillingAddress = payload.billing_address
      ? {
          ...payload.billing_address,
          ...(normalizedBillingState ? { state: normalizedBillingState } : {}),
        }
      : payload.billing_address;

    // Calculate itemized invoice totals, tax breakup, and grand total
    const invoiceCalc = calculateInvoiceTotals({
      currency: invoiceCurrency,
      place_of_supply: resolvedPlaceOfSupply || undefined,
      billing_state: normalizedBillingState || undefined,
      billing_address: normalizedBillingAddress,
      line_items: payload.line_items,
    });

    // Persist a validated client billing state on the customer profile when it exists.
    if (normalizedBillingState) {
      try {
        await supabase
          .from('clients')
          .update({
            billing_state: normalizedBillingState,
            updated_at: new Date().toISOString(),
          })
          .eq('email', payload.customer_email.toLowerCase().trim());
      } catch (clientStateErr) {
        console.warn('Client billing state persistence warning in create-razorpay-invoice:', clientStateErr);
      }
    }

    const issueDateIso = payload.issue_date || new Date().toISOString();
    const expiryDateIso = payload.expiry_date || new Date(Date.now() + 14 * 86400 * 1000).toISOString();

    // Notes and terms truncation to max 2048 chars per Razorpay spec
    const customerNotes = (payload.customer_notes || payload.notes || '').slice(0, 2048);
    const termsAndConditions = (payload.terms_and_conditions || payload.terms || '').slice(0, 2048);

    let scopeId: string | null = null;
    let clientId: string | null = null;

    if (payload.scope_code) {
      try {
        const { data: scope } = await supabase
          .from('client_scopes')
          .select('id, client_id')
          .eq('scope_code', payload.scope_code)
          .maybeSingle();

        if (scope) {
          scopeId = scope.id;
          clientId = scope.client_id;
        }
      } catch (err) {
        console.warn('Scope lookup warning in create-razorpay-invoice:', err);
      }
    }

    // M10: Reserve the invoice ledger row (and its unique invoice number)
    // BEFORE creating the hosted Razorpay invoice so notes can embed the
    // immutable invoice_id/invoice_number and concurrent requests retry on
    // unique-number conflicts instead of silently colliding.
    const invoiceId = crypto.randomUUID();
    const MAX_NUMBER_ATTEMPTS = 5;
    let invoiceNumber = '';
    let createdTimestamp = new Date().toISOString();
    let reserved = false;

    for (let attempt = 1; attempt <= MAX_NUMBER_ATTEMPTS; attempt += 1) {
      const candidateNumber = await generateSequentialInvoiceNumber(supabase, 'INV');
      createdTimestamp = new Date().toISOString();
      const candidateRecord = {
        id: invoiceId,
        invoice_number: candidateNumber,
        scope_id: scopeId,
        client_id: clientId,
        customer_name: payload.customer_name.trim(),
        customer_email: payload.customer_email.toLowerCase().trim(),
        customer_phone: payload.customer_phone || null,
        customer_gstin: payload.customer_gstin || null,
        billing_address: normalizedBillingAddress || null,
        shipping_address: payload.shipping_address || normalizedBillingAddress || null,
        place_of_supply: resolvedPlaceOfSupply || null,
        is_gst: invoiceCalc.is_gst,
        line_items: invoiceCalc.line_items,
        tax_breakup: invoiceCalc.tax_breakup,
        milestone_name: payload.milestone_name || 'Project Service Invoice',
        milestone_type: 'custom',
        amount: invoiceCalc.grand_total,
        currency: invoiceCalc.currency,
        payment_status: 'issued',
        razorpay_invoice_id: '',
        payment_url: '',
        issue_date: issueDateIso,
        due_date: expiryDateIso,
        expiry_date: expiryDateIso,
        customer_notes: customerNotes,
        terms_and_conditions: termsAndConditions,
        allow_partial: Boolean(payload.allow_partial),
        created_at: createdTimestamp,
        updated_at: createdTimestamp,
      };

      const { error: insertError } = await supabase.from('invoices').insert(candidateRecord);
      if (!insertError) {
        invoiceNumber = candidateNumber;
        reserved = true;
        break;
      }
      if ((insertError as { code?: string }).code === '23505' && attempt < MAX_NUMBER_ATTEMPTS) {
        continue;
      }
      console.error('Supabase invoice insert error:', insertError);
      return NextResponse.json(
        { error: 'Could not persist invoice ledger record.' },
        { status: 500 }
      );
    }

    if (!reserved) {
      return NextResponse.json(
        { error: 'Could not allocate a unique invoice number.' },
        { status: 500 }
      );
    }

    let razorpayInvoiceId = '';
    let paymentUrl = '';

    try {
      const authHeader = 'Basic ' + Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64');
      const expireByUnix = Math.floor(new Date(expiryDateIso).getTime() / 1000);

      const rzpPayload = {
        type: 'invoice',
        label: 'Invoice',
        invoice_number: invoiceNumber,
        customer: {
          name: payload.customer_name,
          email: payload.customer_email,
          contact: payload.customer_phone || '',
          gstin: payload.customer_gstin || '',
          billing_address: normalizedBillingAddress || {},
          shipping_address: payload.shipping_address || normalizedBillingAddress || {},
        },
        // M10: send tax-inclusive per-unit amounts (paise) whose line totals
        // reconcile to the local grand_total for exclusive-tax items.
        line_items: buildRazorpayInvoiceLineItems(
          invoiceCalc.line_items,
          invoiceCalc.grand_total
        ),
        currency: invoiceCalc.currency,
        expire_by: expireByUnix > 0 ? expireByUnix : undefined,
        notes: {
          invoice_id: invoiceId,
          invoice_number: invoiceNumber,
          scope_code: payload.scope_code || '',
          place_of_supply: resolvedPlaceOfSupply || '',
          milestone_type: 'custom',
        },
        sms_notify: 0,
        email_notify: 0,
        partial_payment: payload.allow_partial ? 1 : 0,
      };

      const res = await fetch('https://api.razorpay.com/v1/invoices', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
        },
        body: JSON.stringify(rzpPayload),
      });

      if (res.ok) {
        const rzpData = await res.json();
        razorpayInvoiceId = rzpData.id || '';
        paymentUrl = rzpData.short_url || rzpData.payment_url || '';
      } else {
        const rzpErr = await res.text();
        console.warn('Razorpay Invoice API create response warning:', rzpErr);
      }
    } catch (rzpErr) {
      console.warn('Razorpay Invoice API create offline/error:', rzpErr);
    }

    if (!razorpayInvoiceId) {
      // No hosted invoice was issued; release the reserved ledger row so the
      // admin can retry cleanly without a dangling issued invoice.
      try {
        await supabase.from('invoices').delete().eq('id', invoiceId);
      } catch (cleanupErr) {
        console.warn('Could not release reserved invoice row after Razorpay failure:', cleanupErr);
      }
      return NextResponse.json(
        { error: 'Razorpay invoice creation failed or keys are not configured.' },
        { status: 502 }
      );
    }

    const updatedTimestamp = new Date().toISOString();
    const { error: issueError } = await supabase
      .from('invoices')
      .update({
        razorpay_invoice_id: razorpayInvoiceId,
        payment_url: paymentUrl,
        payment_status: 'issued',
        updated_at: updatedTimestamp,
      })
      .eq('id', invoiceId);
    if (issueError) {
      console.error('Supabase invoice issue update error:', issueError);
      return NextResponse.json(
        { error: 'Could not finalize invoice ledger record.' },
        { status: 500 }
      );
    }

    const invoiceRecord = {
      id: invoiceId,
      invoice_number: invoiceNumber,
      scope_id: scopeId,
      client_id: clientId,
      customer_name: payload.customer_name.trim(),
      customer_email: payload.customer_email.toLowerCase().trim(),
      customer_phone: payload.customer_phone || null,
      customer_gstin: payload.customer_gstin || null,
      billing_address: normalizedBillingAddress || null,
      shipping_address: payload.shipping_address || normalizedBillingAddress || null,
      place_of_supply: resolvedPlaceOfSupply || null,
      is_gst: invoiceCalc.is_gst,
      line_items: invoiceCalc.line_items,
      tax_breakup: invoiceCalc.tax_breakup,
      milestone_name: payload.milestone_name || 'Project Service Invoice',
      milestone_type: 'custom',
      amount: invoiceCalc.grand_total,
      currency: invoiceCalc.currency,
      payment_status: 'issued',
      razorpay_invoice_id: razorpayInvoiceId,
      payment_url: paymentUrl,
      issue_date: issueDateIso,
      due_date: expiryDateIso,
      expiry_date: expiryDateIso,
      customer_notes: customerNotes,
      terms_and_conditions: termsAndConditions,
      allow_partial: Boolean(payload.allow_partial),
      created_at: createdTimestamp,
      updated_at: updatedTimestamp,
    };

    try {
      await sendClientInvoiceIssuedNotification({
        clientEmail: invoiceRecord.customer_email,
        clientName: invoiceRecord.customer_name,
        invoiceNumber,
        amount: invoiceCalc.grand_total,
        currency: invoiceCalc.currency === 'USD' ? 'USD' : 'INR',
        milestoneName: invoiceRecord.milestone_name,
        paymentUrl,
        dueDate: expiryDateIso.slice(0, 10),
        customerNotes,
        taxAmount: invoiceCalc.is_gst ? invoiceCalc.tax_breakup.total_tax : 0,
        lineItems: invoiceCalc.line_items.map((item) => ({
          description: item.name || item.description || 'Service Item',
          quantity: item.quantity,
          amount: item.rate,
        })),
      });
    } catch (notifyErr) {
      console.warn('Invoice issued email notification failed:', notifyErr);
    }

    return NextResponse.json({
      success: true,
      invoice: invoiceRecord,
      message: `Invoice ${invoiceNumber} created and issued successfully!`,
    });
  } catch (err: unknown) {
    console.error('Create Razorpay Invoice API error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
