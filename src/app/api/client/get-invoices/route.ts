import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { getCollaboratorSeatMap } from '@/lib/scopeAccess';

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

      let query = supabase.from('invoices').select('*');
      
      if (clientId) {
        query = query.or(`customer_email.eq.${clientEmail},client_id.eq.${clientId}`);
      } else {
        query = query.eq('customer_email', clientEmail);
      }

      const { data, error } = await query.order('created_at', { ascending: false });

      if (error) {
        console.warn('Get invoices query error:', error);
        return NextResponse.json({ invoices: [] });
      }

      const invoicesList: Array<Record<string, unknown>> = Array.isArray(data) ? [...data] : [];
      const seatMap = await getCollaboratorSeatMap(clientEmail);
      if (seatMap.size > 0) {
        try {
          const scopeInvQuery = supabase.from('invoices').select('*');
          if (typeof (scopeInvQuery as unknown as { in?: unknown }).in === 'function') {
            const { data: sharedInvoices } = await (
              scopeInvQuery as unknown as {
                in: (col: string, vals: string[]) => Promise<{ data: Array<Record<string, unknown>> | null }>;
              }
            ).in('scope_id', Array.from(seatMap.keys()));
            if (Array.isArray(sharedInvoices)) {
              const seenIds = new Set(invoicesList.map((inv) => String(inv.id)));
              for (const inv of sharedInvoices) {
                if (!seenIds.has(String(inv.id))) {
                  invoicesList.push(inv);
                }
              }
            }
          }
        } catch {
          // Non-blocking
        }
      }

      return NextResponse.json({ invoices: invoicesList });
    } catch (dbErr) {
      console.warn('Get invoices DB connection warning:', dbErr);
      return NextResponse.json({ invoices: [] });
    }
  } catch (err: unknown) {
    console.error('Get Invoices API error:', err);
    return NextResponse.json({ invoices: [] });
  }
}
