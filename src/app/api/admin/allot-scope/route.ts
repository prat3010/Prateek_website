import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { isAdminEmail } from '@/lib/auth';
import { normalizeAuthOrigin } from '@/lib/authCallback';
import { sendClientScopeAllotmentNotification } from '@/lib/emailNotification';

function isAlreadyRegisteredError(err: { message?: string; status?: number } | null | undefined): boolean {
  if (!err) return false;
  if (err.status === 422) return true;
  const msg = err.message || '';
  return /already\s*(been\s*)?registered|already\s*exists|duplicate/i.test(msg);
}

export async function POST(req: Request) {
  try {
    const verifiedEmail = await getVerifiedSessionEmail(req);
    if (!verifiedEmail) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }
    if (!isAdminEmail(verifiedEmail)) {
      return NextResponse.json({ error: 'Forbidden: admin access required.' }, { status: 403 });
    }
    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }

    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      return NextResponse.json({ error: 'Payload must be a JSON object.' }, { status: 400 });
    }

    const body = rawBody as Record<string, unknown>;
    const scopeCode = typeof body.scopeCode === 'string' ? body.scopeCode.trim() : '';
    const targetEmail =
      typeof body.targetEmail === 'string' ? body.targetEmail.trim().toLowerCase() : '';
    const sendInvite = body.sendInvite !== false;

    if (!scopeCode) {
      return NextResponse.json({ error: 'scopeCode is required.' }, { status: 400 });
    }
    if (!targetEmail || !targetEmail.includes('@') || /\s/.test(targetEmail)) {
      return NextResponse.json(
        { error: 'targetEmail must be a valid email address containing @.' },
        { status: 400 }
      );
    }

    let resolvedValidUntil: string | null | undefined;
    if (body.validUntil === null) {
      resolvedValidUntil = null;
    } else if (typeof body.validUntil === 'string' && body.validUntil.trim()) {
      const parsedDate = new Date(body.validUntil.trim());
      if (Number.isNaN(parsedDate.getTime())) {
        return NextResponse.json({ error: 'validUntil must be a valid date.' }, { status: 400 });
      }
      resolvedValidUntil = body.validUntil.trim();
    }

    const { data: scope, error: scopeErr } = await supabase
      .from('client_scopes')
      .select(
        'id, scope_code, client_id, client_email, company_name, base_engine, total_cost_inr, total_cost_usd, currency, valid_until, signed_at, sow_hash, deposit_paid, beta_paid, balance_paid'
      )
      .eq('scope_code', scopeCode)
      .maybeSingle();

    if (scopeErr) {
      console.warn('Allot scope lookup error:', scopeErr);
      return NextResponse.json({ error: scopeErr.message }, { status: 500 });
    }
    if (!scope) {
      return NextResponse.json({ error: `Scope #${scopeCode} not found.` }, { status: 404 });
    }

    const isSignedOrPaid = Boolean(
      scope.signed_at ||
        (scope.sow_hash && String(scope.sow_hash).trim()) ||
        scope.deposit_paid ||
        scope.beta_paid ||
        scope.balance_paid
    );
    if (isSignedOrPaid) {
      return NextResponse.json(
        {
          error:
            'Cannot re-allot a signed or deposit/milestone-paid scope. Handle live contract transfers manually.',
        },
        { status: 409 }
      );
    }

    // Rebind ownership in `clients` + `client_scopes.client_id` without ever deleting previous `clients` rows.
    let targetClientId: string | null = null;
    try {
      const { data: existingClient } = await supabase
        .from('clients')
        .select('id')
        .eq('email', targetEmail)
        .maybeSingle();

      if (existingClient?.id) {
        targetClientId = String(existingClient.id);
      } else {
        const { data: createdClient } = await supabase
          .from('clients')
          .insert({
            email: targetEmail,
            company_name: scope.company_name || 'My Custom Project',
            phone: '',
          })
          .select('id')
          .maybeSingle();
        targetClientId = createdClient?.id ? String(createdClient.id) : null;
      }
    } catch (clientErr) {
      console.warn('Allot scope client upsert warning:', clientErr);
      targetClientId = null;
    }

    const updateFields: Record<string, unknown> = {
      client_email: targetEmail,
      client_id: targetClientId,
      updated_at: new Date().toISOString(),
    };
    if (resolvedValidUntil !== undefined) {
      updateFields.valid_until = resolvedValidUntil;
    }

    const { error: updateErr } = await supabase
      .from('client_scopes')
      .update(updateFields)
      .eq('id', scope.id);

    if (updateErr) {
      console.warn('Allot scope update error:', updateErr);
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    let stagingUrl = '';
    let productionUrl = '';
    try {
      const { data: delivRow } = await supabase
        .from('project_deliverables')
        .select('staging_url, production_url')
        .eq('scope_id', scope.id)
        .maybeSingle();
      stagingUrl = typeof delivRow?.staging_url === 'string' ? delivRow.staging_url : '';
      productionUrl = typeof delivRow?.production_url === 'string' ? delivRow.production_url : '';
    } catch {
      // Non-fatal: deliverables preview links are optional in the invite email.
    }

    let inviteSent = false;
    let confirmUrl = '';

    if (sendInvite) {
      const origin = normalizeAuthOrigin(new URL(req.url).origin);

      const { error: createErr } = await supabase.auth.admin.createUser({
        email: targetEmail,
        email_confirm: true,
      });
      if (createErr && !isAlreadyRegisteredError(createErr)) {
        console.warn('Allot scope createUser error:', createErr);
        return NextResponse.json(
          { error: createErr.message || 'Failed to provision client auth account.' },
          { status: 500 }
        );
      }

      const { data: linkData, error: linkErr } = await supabase.auth.admin.generateLink({
        type: 'magiclink',
        email: targetEmail,
        options: {
          redirectTo: `${origin}/dashboard?setup_password=1`,
        },
      });
      if (linkErr) {
        console.warn('Allot scope generateLink error:', linkErr);
        return NextResponse.json(
          { error: linkErr.message || 'Failed to generate magic-link invitation.' },
          { status: 500 }
        );
      }

      const hashedToken = linkData?.properties?.hashed_token;
      confirmUrl = hashedToken
        ? `${origin}/auth/confirm?token_hash=${encodeURIComponent(hashedToken)}&type=magiclink&next=${encodeURIComponent('/dashboard?setup_password=1')}`
        : linkData?.properties?.action_link ||
          `${origin}/login?redirect_to=${encodeURIComponent('/dashboard?setup_password=1')}`;

      inviteSent = await sendClientScopeAllotmentNotification({
        clientEmail: targetEmail,
        companyName: String(scope.company_name || 'Your Project'),
        scopeCode,
        baseEngineTitle: typeof scope.base_engine === 'string' ? scope.base_engine : undefined,
        totalCostINR: Number(scope.total_cost_inr || 0),
        totalCostUSD: Number(scope.total_cost_usd || 0),
        currency: typeof scope.currency === 'string' ? scope.currency : 'INR',
        validUntil:
          resolvedValidUntil !== undefined
            ? resolvedValidUntil
            : typeof scope.valid_until === 'string'
              ? scope.valid_until
              : null,
        stagingUrl: stagingUrl || undefined,
        productionUrl: productionUrl || undefined,
        inviteUrl: confirmUrl,
      });
    }

    return NextResponse.json({
      success: true,
      scopeCode,
      targetEmail,
      clientId: targetClientId,
      validUntil:
        resolvedValidUntil !== undefined
          ? resolvedValidUntil
          : typeof scope.valid_until === 'string'
            ? scope.valid_until
            : null,
      inviteSent,
      ...(confirmUrl ? { confirmUrl } : {}),
    });
  } catch (err: unknown) {
    console.error('Allot Scope API error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
