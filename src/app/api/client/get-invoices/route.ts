import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { getCollaboratorSeatMap } from '@/lib/scopeAccess';
import { CLIENT_INVOICE_COLUMNS } from '@/lib/clientSafeRows';

export async function GET(req: Request) {
  try {
    const verifiedEmail = await getVerifiedSessionEmail(req);
    if (!verifiedEmail) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }
    const clientEmail = verifiedEmail.toLowerCase();

    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    try {
      // Fetch client record ID for double mapping
      let clientId: string | null = null;
      try {
        const { data: client } = await supabase
          .from('clients')
          .select('id')
          .eq('email', clientEmail)
          .maybeSingle();
        if (client) clientId = client.id;
      } catch (clientErr) {
        console.warn('Client lookup error in get-invoices:', clientErr);
      }

      let query = supabase.from('invoices').select(CLIENT_INVOICE_COLUMNS);

      if (clientId) {
        query = query.or(`customer_email.eq.${clientEmail},client_id.eq.${clientId}`);
      } else {
        query = query.eq('customer_email', clientEmail);
      }

      const { data, error } = await query.order('created_at', { ascending: false });

      if (error) {
        console.error('Get invoices query error:', error);
        return NextResponse.json({ error: 'Failed to load invoices.' }, { status: 500 });
      }

      const invoicesList: Array<Record<string, unknown>> = Array.isArray(data)
        ? [...(data as unknown as Array<Record<string, unknown>>)]
        : [];
      const seatMap = await getCollaboratorSeatMap(clientEmail);
      if (seatMap.size > 0) {
        try {
          const scopeInvQuery = supabase.from('invoices').select(CLIENT_INVOICE_COLUMNS);
          if (typeof (scopeInvQuery as unknown as { in?: unknown }).in === 'function') {
            const { data: sharedInvoices, error: sharedError } = await (
              scopeInvQuery as unknown as {
                in: (
                  col: string,
                  vals: string[]
                ) => Promise<{
                  data: Array<Record<string, unknown>> | null;
                  error?: { message?: string } | null;
                }>;
              }
            ).in('scope_id', Array.from(seatMap.keys()));
            if (sharedError) {
              console.error('Get shared invoices query error:', sharedError);
              return NextResponse.json({ error: 'Failed to load invoices.' }, { status: 500 });
            }
            if (Array.isArray(sharedInvoices)) {
              const seenIds = new Set(invoicesList.map((inv) => String(inv.id)));
              for (const inv of sharedInvoices) {
                if (!seenIds.has(String(inv.id))) {
                  invoicesList.push(inv);
                }
              }
            }
          }
        } catch (sharedErr) {
          console.error('Get shared invoices DB error:', sharedErr);
          return NextResponse.json({ error: 'Failed to load invoices.' }, { status: 500 });
        }
      }

      return NextResponse.json({ invoices: invoicesList });
    } catch (dbErr) {
      console.error('Get invoices DB error:', dbErr);
      return NextResponse.json({ error: 'Failed to load invoices.' }, { status: 500 });
    }
  } catch (err: unknown) {
    console.error('Get Invoices API error:', err);
    return NextResponse.json({ error: 'Failed to load invoices.' }, { status: 500 });
  }
}
