import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail, getVerifiedSessionUser } from '@/lib/sessionVerify';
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
    const isCarePlan = Boolean(planSpec.isCarePlan || scopeCode || rawPlanId.startsWith('care_'));

    const sessionUser = await getVerifiedSessionUser(req);
    const clientEmail = sessionUser?.email || (await getVerifiedSessionEmail(req));
    const isDev = process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test';

    if (!clientEmail && !isDev) {
      return NextResponse.json(
        { error: 'Unauthorized: You must be signed in to start or upgrade a subscription.' },
        { status: 401 }
      );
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
            client_email: clientEmail || 'guest@prateeq.in',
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
