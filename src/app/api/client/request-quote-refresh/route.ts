import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { isAdminEmail } from '@/lib/auth';
import { sendAdminQuoteRefreshNotification } from '@/lib/emailNotification';

const REFRESH_COOLDOWN_MS = 24 * 60 * 60 * 1000;

interface ScopeRow {
  id: string;
  scope_code: string;
  company_name: string;
  client_email: string;
  deposit_paid?: boolean | null;
  valid_until?: string | null;
  metadata?: Record<string, unknown> | null;
}

export async function POST(req: Request) {
  try {
    const verifiedEmail = await getVerifiedSessionEmail(req);
    if (!verifiedEmail) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }
    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const body = await req.json().catch(() => null);
    const scopeCode = typeof body?.scopeCode === 'string' ? body.scopeCode.trim() : '';
    if (!scopeCode) {
      return NextResponse.json({ error: 'scopeCode is required.' }, { status: 400 });
    }

    const callerEmail = verifiedEmail.toLowerCase();
    const isAdmin = isAdminEmail(callerEmail);

    const { data: scope, error: scopeErr } = await supabase
      .from('client_scopes')
      .select('id, scope_code, company_name, client_email, deposit_paid, valid_until, metadata')
      .eq('scope_code', scopeCode)
      .maybeSingle();

    if (scopeErr) {
      return NextResponse.json({ error: scopeErr.message }, { status: 500 });
    }
    if (!scope) {
      return NextResponse.json({ error: 'Scope not found.' }, { status: 404 });
    }

    const typedScope = scope as ScopeRow;
    if (!isAdmin && (typedScope.client_email || '').trim().toLowerCase() !== callerEmail) {
      return NextResponse.json(
        { error: 'Forbidden: only the scope owner can request a quote refresh.' },
        { status: 403 }
      );
    }
    if (typedScope.deposit_paid) {
      return NextResponse.json(
        { error: 'This scope already has a confirmed deposit.' },
        { status: 400 }
      );
    }

    const currentMeta =
      typedScope.metadata && typeof typedScope.metadata === 'object' ? typedScope.metadata : {};
    const prevReq =
      typeof currentMeta.quoteRefreshRequestedAt === 'string'
        ? currentMeta.quoteRefreshRequestedAt
        : null;
    if (prevReq && !Number.isNaN(Date.parse(prevReq))) {
      const elapsed = Date.now() - Date.parse(prevReq);
      if (elapsed < REFRESH_COOLDOWN_MS) {
        return NextResponse.json(
          { error: 'Quote refresh already requested within the last 24 hours.' },
          { status: 429 }
        );
      }
    }

    const nowIso = new Date().toISOString();
    const updatedMetadata = {
      ...currentMeta,
      quoteRefreshRequestedAt: nowIso,
      quoteRefreshRequestedBy: callerEmail,
    };

    const { error: updateErr } = await supabase
      .from('client_scopes')
      .update({ metadata: updatedMetadata })
      .eq('id', typedScope.id);

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    // Best-effort log in project_messages so the request appears in the async thread.
    try {
      await supabase.from('project_messages').insert({
        scope_id: typedScope.id,
        sender_role: 'client',
        sender_email: callerEmail,
        body: `Requested a quote validity refresh for Scope #${typedScope.scope_code}.`,
      });
    } catch {
      // Non-blocking
    }

    await sendAdminQuoteRefreshNotification({
      scopeCode: typedScope.scope_code,
      companyName: typedScope.company_name,
      clientEmail: typedScope.client_email || callerEmail,
      expiredAt: typedScope.valid_until,
    }).catch((err) => console.warn('Quote refresh alert warning:', err));

    return NextResponse.json({
      success: true,
      requestedAt: nowIso,
      metadata: updatedMetadata,
    });
  } catch (err) {
    console.error('request-quote-refresh error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
