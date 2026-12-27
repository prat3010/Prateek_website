import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail, getVerifiedSessionUser } from '@/lib/sessionVerify';
import { resolveMaintenancePlanKey } from '@/lib/clientOrder';
import {
  resolveOrCreateRazorpayPlanId,
  resolvePlanSpec,
  resolvePlanSpecAsync,
  type RetrieverPlanSpec,
  type SubscriptionPlanSpec,
} from '@/lib/subscriptionPlans';

export { resolvePlanSpec, type SubscriptionPlanSpec, type RetrieverPlanSpec };

export async function POST(req: Request) {
  try {
    const KEY_ID = (process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID || '').trim();
    const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';
    const payload = await req.json().catch(() => ({}));
    const rawPlanId = (payload.planId as string) || 'starter_inr';
    const scopeCode = (payload.scopeCode as string) || '';
    const totalCount = Number(payload.totalCount) || 12;
    const planSpec = await resolvePlanSpecAsync(rawPlanId);
    const isCarePlan = Boolean(planSpec.isCarePlan || rawPlanId.startsWith('care_'));

    const sessionUser = await getVerifiedSessionUser(req);
    const clientEmail = sessionUser?.email || (await getVerifiedSessionEmail(req));
    const allowLocalBypass =
      process.env.ALLOW_LOCAL_UNAUTH_SUBSCRIPTION === 'true' &&
      process.env.NODE_ENV === 'development';

    if (!clientEmail && !allowLocalBypass) {
      return NextResponse.json(
        { error: 'Unauthorized: You must be signed in to start or upgrade a subscription.' },
        { status: 401 }
      );
    }

    // H4: Care-plan subscriptions must be bound to a scope owned by the
    // verified session user, and the purchased plan/currency must match that
    // scope. Non-care plans may never attach to a scope via scopeCode.
    if (isCarePlan || scopeCode) {
      if (!isCarePlan) {
        return NextResponse.json(
          { error: 'scopeCode is only valid for care-plan subscriptions.' },
          { status: 400 }
        );
      }
      if (!scopeCode) {
        return NextResponse.json(
          { error: 'Care-plan subscriptions require a scopeCode.' },
          { status: 400 }
        );
      }
      if (!clientEmail) {
        return NextResponse.json(
          { error: 'Unauthorized: a verified client session is required for care-plan subscriptions.' },
          { status: 401 }
        );
      }
      if (!supabase) {
        return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
      }

      const { data: ownedScope, error: scopeErr } = await supabase
        .from('client_scopes')
        .select('id, scope_code, client_email, maintenance_plan, currency')
        .eq('scope_code', scopeCode)
        .maybeSingle();
      if (scopeErr) {
        console.error('Could not load scope for care-plan ownership check:', scopeErr);
        return NextResponse.json({ error: 'Could not verify scope ownership.' }, { status: 500 });
      }
      if (!ownedScope) {
        return NextResponse.json({ error: 'Scope was not found.' }, { status: 404 });
      }

      const scopeEmail = String(ownedScope.client_email || '').trim().toLowerCase();
      const callerEmail = String(clientEmail || '').trim().toLowerCase();
      if (!scopeEmail || scopeEmail !== callerEmail) {
        return NextResponse.json(
          { error: 'Forbidden: scope belongs to another account.' },
          { status: 403 }
        );
      }

      const scopeCurrency: 'INR' | 'USD' = ownedScope.currency === 'USD' ? 'USD' : 'INR';
      const expectedPlanKey = resolveMaintenancePlanKey(ownedScope.maintenance_plan || '', scopeCurrency);
      if (planSpec.planKey !== expectedPlanKey || planSpec.currency !== scopeCurrency) {
        return NextResponse.json(
          { error: 'Care-plan subscription must match the scope maintenance plan and currency.' },
          { status: 400 }
        );
      }
    }

    // The tenant is always derived from the verified session's membership rows.
    // A client-supplied tenantId must never be trusted or forwarded to Razorpay notes.
    let targetTenantId = '';
    if (!isCarePlan && clientEmail && supabase) {
      const { data: member } = await supabase
        .from('rag_tenant_members')
        .select('tenant_id')
        .eq('email', clientEmail)
        .limit(1)
        .maybeSingle();
      if (member?.tenant_id) {
        targetTenantId = member.tenant_id;
      }
    }

    if (!KEY_ID || !KEY_SECRET) {
      return NextResponse.json({ error: 'Razorpay API credentials not configured on server.' }, { status: 500 });
    }

    const authHeader = `Basic ${Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64')}`;

    try {
      const razorpayPlanId = await resolveOrCreateRazorpayPlanId(rawPlanId, planSpec, authHeader);

      const response = await fetch('https://api.razorpay.com/v1/subscriptions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
        },
        body: JSON.stringify({
          plan_id: razorpayPlanId,
          total_count: totalCount,
          quantity: 1,
          customer_notify: 1,
          notes: {
            client_email: clientEmail || '',
            tenant_id: isCarePlan ? '' : targetTenantId,
            scope_code: scopeCode,
            subscription_type: isCarePlan ? 'care_plan' : 'retriever_saas',
            plan_id: planSpec.planKey,
            tier: planSpec.tier,
            formatted_price: planSpec.formattedPrice,
            source: 'prateeq_website',
          },
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        console.error('Razorpay create subscription API error:', errText);
        return NextResponse.json({ error: 'Failed to initialize Razorpay subscription plan.' }, { status: 500 });
      }

      const subData = await response.json();

      return NextResponse.json({
        subscriptionId: subData.id,
        planId: planSpec.planKey,
        razorpayPlanId: subData.plan_id,
        tier: planSpec.tier,
        subscriptionType: isCarePlan ? 'care_plan' : 'retriever_saas',
        scopeCode,
        status: subData.status,
        keyId: KEY_ID,
      });
    } catch (fetchErr) {
      console.warn('Razorpay subscription fetch warning:', fetchErr);
      return NextResponse.json({ error: 'Unable to connect to Razorpay subscription gateway.' }, { status: 502 });
    }
  } catch (err) {
    console.error('Create Razorpay Subscription API error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
