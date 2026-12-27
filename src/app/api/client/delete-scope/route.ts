import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    let scopeCode = searchParams.get('scopeCode');

    if (!scopeCode) {
      try {
        const body = await req.json();
        scopeCode = body.scopeCode;
      } catch {}
    }

    if (!scopeCode) {
      return NextResponse.json({ error: 'Missing scopeCode parameter' }, { status: 400 });
    }

    // Verify session identity before checking persistence availability
    const clientEmail = await getVerifiedSessionEmail(req);
    if (!clientEmail) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }

    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    // Look up scope to verify ownership, payment status, and signature state
    const { data: scope, error: scopeLookupError } = await supabase
      .from('client_scopes')
      .select('id, scope_code, client_email, deposit_paid, signed_at, sow_hash')
      .eq('scope_code', scopeCode)
      .maybeSingle();

    if (scopeLookupError) {
      console.error('Delete scope lookup error:', scopeLookupError);
      return NextResponse.json({ error: 'Failed to load scope proposal.' }, { status: 500 });
    }

    if (!scope) {
      return NextResponse.json({ error: 'Scope proposal not found' }, { status: 404 });
    }

    if (!scope.client_email || scope.client_email.toLowerCase() !== clientEmail.toLowerCase()) {
      return NextResponse.json({ error: 'Forbidden: scope belongs to another account' }, { status: 403 });
    }

    if (scope.deposit_paid) {
      return NextResponse.json(
        { error: 'Forbidden: Paid scopes in active engineering cannot be deleted.' },
        { status: 400 }
      );
    }

    if (scope.signed_at || scope.sow_hash) {
      return NextResponse.json(
        { error: 'Conflict: Signed scopes cannot be deleted.' },
        { status: 409 }
      );
    }

    if (scope.id) {
      const [{ data: linkedInvoices, error: invoiceLookupError }, { data: linkedChangeOrders, error: coLookupError }] =
        await Promise.all([
          supabase.from('invoices').select('id').eq('scope_id', scope.id).limit(1),
          supabase.from('scope_change_orders').select('id').eq('scope_id', scope.id).limit(1),
        ]);

      if (invoiceLookupError || coLookupError) {
        console.error('Delete scope dependency lookup error:', {
          invoiceLookupError,
          coLookupError,
        });
        return NextResponse.json({ error: 'Failed to verify scope commercial records.' }, { status: 500 });
      }

      if (Array.isArray(linkedInvoices) && linkedInvoices.length > 0) {
        return NextResponse.json(
          { error: 'Conflict: Scopes with linked invoices cannot be deleted.' },
          { status: 409 }
        );
      }

      if (Array.isArray(linkedChangeOrders) && linkedChangeOrders.length > 0) {
        return NextResponse.json(
          { error: 'Conflict: Scopes with change orders cannot be deleted.' },
          { status: 409 }
        );
      }
    }

    // Perform deletion from normalized client_scopes table (fail loudly on DB error)
    const { error: scopeDeleteError } = await supabase
      .from('client_scopes')
      .delete()
      .eq('scope_code', scopeCode);

    if (scopeDeleteError) {
      console.error('Delete client_scopes error:', scopeDeleteError);
      return NextResponse.json({ error: 'Failed to delete scope proposal.' }, { status: 500 });
    }

    const { error: leadDeleteError } = await supabase
      .from('intake_leads')
      .delete()
      .eq('scope_code', scopeCode);

    if (leadDeleteError) {
      console.error('Delete intake_leads error:', leadDeleteError);
      return NextResponse.json({ error: 'Scope deleted but draft lead cleanup failed.' }, { status: 500 });
    }

    const response = NextResponse.json({
      success: true,
      message: `Scope proposal ${scopeCode} deleted successfully.`,
    });

    response.cookies.set('prateeq_pending_scope_code', '', {
      path: '/',
      maxAge: 0,
      sameSite: 'lax',
    });

    return response;
  } catch (err: unknown) {
    console.error('Delete Scope API error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
