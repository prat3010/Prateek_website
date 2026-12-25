import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail, getVerifiedSessionUser } from '@/lib/sessionVerify';
import { isAdminEmail } from '@/lib/auth';
import { deactivateRetrieverEngineTenant } from '@/lib/retrieverProvision';
import { clearStoredTenantKey } from '@/lib/ragTenantKeys';

type CancelTarget =
  | { kind: 'saas'; tenantId: string; subscriptionId: string }
  | { kind: 'care'; scopeCode: string; scopeId: string | null; subscriptionId: string };

function nonEmptyString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export async function POST(req: Request) {
  try {
    const sessionEmail = await getVerifiedSessionEmail(req);
    const sessionUser = await getVerifiedSessionUser(req);

    if (!sessionEmail || !sessionUser) {
      return NextResponse.json(
        { error: 'Unauthorized: valid user session required.' },
        { status: 401 }
      );
    }

    const isAdmin = isAdminEmail(sessionEmail);
    const body = await req.json().catch(() => ({}));
    const subscriptionId = nonEmptyString(body.subscriptionId);
    const tenantId = nonEmptyString(body.tenantId);
    const scopeCode = nonEmptyString(body.scopeCode);
    const cancelImmediately = Boolean(body.cancelImmediately);

    if (!subscriptionId && !tenantId && !scopeCode) {
      return NextResponse.json(
        { error: 'Subscription identifier required (subscriptionId, tenantId, or scopeCode).' },
        { status: 400 }
      );
    }

    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const targets: CancelTarget[] = [];

    // 1. Resolve SaaS subscription strictly from the authorized local row.
    if (tenantId) {
      const { data: member } = await supabase
        .from('rag_tenant_members')
        .select('role')
        .eq('tenant_id', tenantId)
        .or(`user_id.eq.${sessionUser.id},email.eq.${sessionEmail}`)
        .maybeSingle();

      if (!isAdmin && (!member || member.role !== 'owner')) {
        return NextResponse.json(
          { error: 'Forbidden: only workspace owners or admins can cancel subscriptions.' },
          { status: 403 }
        );
      }

      const { data: sub } = await supabase
        .from('rag_subscriptions')
        .select('razorpay_subscription_id')
        .eq('tenant_id', tenantId)
        .maybeSingle();

      const storedSubId = nonEmptyString(sub?.razorpay_subscription_id);
      if (!storedSubId) {
        return NextResponse.json(
          { error: 'No subscription is stored for this workspace.' },
          { status: 404 }
        );
      }
      targets.push({ kind: 'saas', tenantId, subscriptionId: storedSubId });
    }

    // 2. Resolve care-plan subscription strictly from the owned scope row.
    if (scopeCode) {
      const { data: scope } = await supabase
        .from('client_scopes')
        .select('id, scope_code, client_email, maintenance_subscription_id, metadata')
        .eq('scope_code', scopeCode)
        .maybeSingle();

      if (
        !isAdmin &&
        (!scope?.client_email || scope.client_email.toLowerCase() !== sessionEmail.toLowerCase())
      ) {
        return NextResponse.json(
          { error: 'Forbidden: scope belongs to another client account.' },
          { status: 403 }
        );
      }
      if (!scope) {
        return NextResponse.json({ error: 'Scope was not found.' }, { status: 404 });
      }

      const legacyMetadata = (scope.metadata && typeof scope.metadata === 'object'
        ? scope.metadata
        : {}) as Record<string, unknown>;
      const storedSubId =
        nonEmptyString(scope.maintenance_subscription_id) ||
        nonEmptyString(legacyMetadata.razorpay_care_subscription_id);
      if (!storedSubId) {
        return NextResponse.json(
          { error: 'No subscription is stored for this scope.' },
          { status: 404 }
        );
      }
      targets.push({
        kind: 'care',
        scopeCode,
        scopeId: nonEmptyString(scope.id) || null,
        subscriptionId: storedSubId,
      });
    }

    // 2b. Raw subscriptionId is only an index into a locally owned row; the
    // provider subscription ID always comes from that row, never the request.
    if (!tenantId && !scopeCode) {
      const { data: matchingScope } = await supabase
        .from('client_scopes')
        .select('id, scope_code, client_email, maintenance_subscription_id')
        .eq('maintenance_subscription_id', subscriptionId)
        .maybeSingle();

      if (matchingScope) {
        if (
          !isAdmin &&
          (!matchingScope.client_email ||
            matchingScope.client_email.toLowerCase() !== sessionEmail.toLowerCase())
        ) {
          return NextResponse.json(
            { error: 'Forbidden: subscription belongs to another client account.' },
            { status: 403 }
          );
        }
        const storedSubId =
          nonEmptyString(matchingScope.maintenance_subscription_id) || subscriptionId;
        targets.push({
          kind: 'care',
          scopeCode: nonEmptyString(matchingScope.scope_code),
          scopeId: nonEmptyString(matchingScope.id) || null,
          subscriptionId: storedSubId,
        });
      } else {
        const { data: matchingRagSub } = await supabase
          .from('rag_subscriptions')
          .select('tenant_id, razorpay_subscription_id')
          .eq('razorpay_subscription_id', subscriptionId)
          .maybeSingle();

        if (!matchingRagSub?.tenant_id) {
          return NextResponse.json(
            { error: 'Subscription not found.' },
            { status: 404 }
          );
        }

        const { data: member } = await supabase
          .from('rag_tenant_members')
          .select('role')
          .eq('tenant_id', matchingRagSub.tenant_id)
          .or(`user_id.eq.${sessionUser.id},email.eq.${sessionEmail}`)
          .maybeSingle();

        if (!isAdmin && (!member || member.role !== 'owner')) {
          return NextResponse.json(
            { error: 'Forbidden: only workspace owners or admins can cancel subscriptions.' },
            { status: 403 }
          );
        }

        targets.push({
          kind: 'saas',
          tenantId: nonEmptyString(matchingRagSub.tenant_id),
          subscriptionId:
            nonEmptyString(matchingRagSub.razorpay_subscription_id) || subscriptionId,
        });
      }
    }

    if (targets.length === 0) {
      return NextResponse.json({ error: 'Subscription not found.' }, { status: 404 });
    }

    // 3. Cancel at Razorpay first. Local state is only mutated after every
    // provider cancellation returns 2xx; failures abort with no DB writes.
    const KEY_ID = (process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID || '').trim();
    const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET?.trim();

    if (!KEY_ID || !KEY_SECRET) {
      return NextResponse.json(
        { error: 'Razorpay credentials are not configured; subscription cannot be cancelled.' },
        { status: 503 }
      );
    }

    const authHeader = `Basic ${Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64')}`;
    for (const target of targets) {
      try {
        const rzRes = await fetch(
          `https://api.razorpay.com/v1/subscriptions/${encodeURIComponent(target.subscriptionId)}/cancel`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: authHeader,
            },
            body: JSON.stringify({
              cancel_at_cycle_end: cancelImmediately ? 0 : 1,
            }),
          }
        );

        if (!rzRes.ok) {
          console.warn('Razorpay cancel subscription failed:', {
            status: rzRes.status,
            subscriptionId: target.subscriptionId,
          });
          return NextResponse.json(
            {
              error:
                'Razorpay rejected the subscription cancellation. No local changes were made.',
              upstreamStatus: rzRes.status,
            },
            { status: 502 }
          );
        }
      } catch (rzErr) {
        console.warn('Razorpay cancel fetch warning:', rzErr);
        return NextResponse.json(
          {
            error:
              'Could not reach Razorpay to cancel the subscription. No local changes were made.',
          },
          { status: 502 }
        );
      }
    }

    const nowIso = new Date().toISOString();

    // 4. Apply local state transitions only after provider 2xx, then deactivate
    // the engine tenant and revoke its API keys.
    for (const target of targets) {
      if (target.kind === 'saas') {
        const { error: subUpdateError } = await supabase
          .from('rag_subscriptions')
          .update({
            is_active: false,
            updated_at: nowIso,
          })
          .eq('tenant_id', target.tenantId);
        if (subUpdateError) {
          console.warn('RAG subscription cancellation update warning:', subUpdateError);
        }

        const { error: tenantUpdateError } = await supabase
          .from('rag_tenants')
          .update({
            plan_tier: 'starter',
            is_active: false,
            updated_at: nowIso,
          })
          .eq('tenant_id', target.tenantId);
        if (tenantUpdateError) {
          console.warn('RAG tenant cancellation update warning:', tenantUpdateError);
        }

        await clearStoredTenantKey(target.tenantId, nowIso);
        try {
          await deactivateRetrieverEngineTenant({ tenantId: target.tenantId });
        } catch (engineErr) {
          console.warn('Retriever engine tenant deactivation warning:', engineErr);
        }
      } else {
        const { error: scopeUpdateError } = await supabase
          .from('client_scopes')
          .update({
            maintenance_status: 'cancelled',
            updated_at: nowIso,
          })
          .eq('scope_code', target.scopeCode);
        if (scopeUpdateError) {
          console.warn('Care-plan scope cancellation update warning:', scopeUpdateError);
        }
      }
    }

    const primaryTarget = targets[targets.length - 1];
    return NextResponse.json({
      success: true,
      message: 'Subscription successfully cancelled.',
      subscriptionId: primaryTarget.subscriptionId,
      cancelledAt: nowIso,
    });
  } catch (err: unknown) {
    console.error('Cancel subscription route error:', err);
    const msg = err instanceof Error ? err.message : 'Failed to cancel subscription.';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
