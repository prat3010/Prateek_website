import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { supabase } from '@/data/supabase';
import {
  getCanonicalSubscriptionPlans,
  resolvePlanSpecAsync as resolvePlanSpec,
} from '@/lib/subscriptionPlans';
import {
  sendRetrieverSubscriptionNotifications,
  sendPaymentConfirmationNotifications,
} from '@/lib/emailNotification';
import { ensureRetrieverEngineTenant } from '@/lib/retrieverProvision';
import { loadTenantApiKey } from '@/lib/ragTenantKeys';
import { encryptSecret, hashSecret } from '@/lib/secretBox';
import { resolveMaintenancePlanKey } from '@/lib/clientOrder';
import { getVerifiedSessionUser } from '@/lib/sessionVerify';

export async function POST(req: Request) {
  try {
    const KEY_ID = (process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID || '').trim();
    const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';
    const payload = await req.json().catch(() => ({}));
    const {
      razorpaySubscriptionId,
      razorpayPaymentId,
      razorpaySignature,
      planId = 'pro_inr',
    } = payload;

    if (!razorpaySubscriptionId) {
      return NextResponse.json(
        { error: 'Missing required Razorpay subscription identifier.' },
        { status: 400 }
      );
    }

    const sessionUser = await getVerifiedSessionUser(req);
    if (!sessionUser) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }

    if (!KEY_SECRET) {
      return NextResponse.json(
        { error: 'Razorpay secret key not configured on server.' },
        { status: 500 }
      );
    }

    if (!razorpayPaymentId || !razorpaySignature) {
      return NextResponse.json(
        { error: 'Missing payment verification signature fields.' },
        { status: 400 }
      );
    }

    // Razorpay Subscription verification signature string: payment_id|subscription_id
    const expectedSignature = crypto
      .createHmac('sha256', KEY_SECRET)
      .update(`${razorpayPaymentId}|${razorpaySubscriptionId}`)
      .digest('hex');

    const expBuf = Buffer.from(expectedSignature, 'utf-8');
    const sigBuf = Buffer.from(razorpaySignature, 'utf-8');

    if (
      expBuf.byteLength !== sigBuf.byteLength ||
      !crypto.timingSafeEqual(expBuf, sigBuf)
    ) {
      console.warn('Razorpay subscription signature mismatch:', {
        expectedSignature,
        razorpaySignature,
      });
      return NextResponse.json(
        { error: 'Subscription payment signature verification failed.' },
        { status: 400 }
      );
    }

    // Authoritatively bind verified subscription plan from Razorpay when credentials are configured.
    // Client-supplied scopeCode/subscriptionType hints are ignored for binding decisions.
    let verifiedPlanIdentifier = String(planId || 'pro_inr');
    let verifiedScopeCode = '';
    let verifiedSubType = '';
    let verifiedNotesEmail = '';
    let notesExplicitPlanHint = '';
    let verifiedStatus = '';
    let verifiedCurrentEndSeconds: number | null = null;

    if (KEY_ID && KEY_SECRET) {
      const authHeader = `Basic ${Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64')}`;
      try {
        const subRes = await fetch(
          `https://api.razorpay.com/v1/subscriptions/${encodeURIComponent(String(razorpaySubscriptionId))}`,
          {
            method: 'GET',
            headers: { Authorization: authHeader },
          }
        );

        if (!subRes.ok) {
          return NextResponse.json(
            { error: 'Unable to verify subscription status with Razorpay.' },
            { status: 400 }
          );
        }

        const subData = await subRes.json().catch(() => null);
        if (subData && typeof subData === 'object') {
          const notes = (subData.notes && typeof subData.notes === 'object' ? subData.notes : {}) as Record<string, string>;
          verifiedNotesEmail = typeof notes.client_email === 'string'
            ? notes.client_email.trim().toLowerCase()
            : '';
          notesExplicitPlanHint = String(notes.plan_id || notes.tier || '').trim();
          verifiedStatus =
            typeof (subData as { status?: unknown }).status === 'string'
              ? String((subData as { status?: unknown }).status).trim().toLowerCase()
              : '';
          const currentEndRaw = Number((subData as { current_end?: unknown }).current_end);
          if (Number.isFinite(currentEndRaw) && currentEndRaw > 0) {
            verifiedCurrentEndSeconds = currentEndRaw;
          }
          if (
            notes.client_email &&
            notes.client_email !== 'guest@prateeq.in' &&
            notes.client_email.toLowerCase() !== sessionUser.email.toLowerCase()
          ) {
            return NextResponse.json(
              { error: 'Forbidden: subscription belongs to another account.' },
              { status: 403 }
            );
          }

          if (notes.scope_code) verifiedScopeCode = notes.scope_code;
          if (notes.subscription_type) verifiedSubType = notes.subscription_type;

          const careHint =
            verifiedSubType === 'care_plan' ||
            Boolean(verifiedScopeCode) ||
            String(notes.plan_id || '').startsWith('care_');

          if (notes.plan_id) {
            verifiedPlanIdentifier = notes.plan_id;
          } else if (subData.plan_id) {
            const planRes = await fetch(
              `https://api.razorpay.com/v1/plans/${encodeURIComponent(String(subData.plan_id))}`,
              { method: 'GET', headers: { Authorization: authHeader } }
            ).catch(() => null);
            let resolvedFromPlan = false;
            if (planRes?.ok) {
              const rzpPlan = await planRes.json().catch(() => null);
              const notePlanKey = rzpPlan?.notes?.plan_key ? String(rzpPlan.notes.plan_key) : '';
              const rzpAmount = Number(rzpPlan?.item?.amount);
              const rzpCurrency = String(rzpPlan?.item?.currency || '').toUpperCase();
              const allPlans = await getCanonicalSubscriptionPlans();
              const matchedPlan =
                (notePlanKey
                  ? Object.values(allPlans).find((p) => p.planKey === notePlanKey)
                  : undefined) ||
                Object.values(allPlans).find(
                  (p) =>
                    p.amount === rzpAmount &&
                    p.currency === rzpCurrency &&
                    Boolean(p.isCarePlan) === careHint
                ) ||
                Object.values(allPlans).find(
                  (p) => p.amount === rzpAmount && p.currency === rzpCurrency
                );
              if (matchedPlan) {
                verifiedPlanIdentifier = matchedPlan.planKey;
                resolvedFromPlan = true;
              }
            }
            if (!resolvedFromPlan && notes.tier) {
              verifiedPlanIdentifier = notes.tier;
            }
          } else if (notes.tier) {
            verifiedPlanIdentifier = notes.tier;
          }
        }
      } catch (fetchErr) {
        console.warn('Razorpay subscription verification fetch failed:', fetchErr);
        return NextResponse.json(
          { error: 'Unable to verify subscription with Razorpay gateway.' },
          { status: 502 }
        );
      }
    }

    const verifiedPeriodEndMs =
      verifiedCurrentEndSeconds !== null ? verifiedCurrentEndSeconds * 1000 : null;
    if (verifiedStatus && ['cancelled', 'halted', 'paused', 'expired', 'completed'].includes(verifiedStatus)) {
      return NextResponse.json(
        { error: 'Subscription is not active and cannot activate a workspace.' },
        { status: 400 }
      );
    }
    if (verifiedPeriodEndMs !== null && verifiedPeriodEndMs <= Date.now()) {
      return NextResponse.json(
        { error: 'Subscription period has expired and cannot activate a workspace.' },
        { status: 400 }
      );
    }
    const verifiedCurrentPeriodEnd =
      verifiedPeriodEndMs !== null
        ? new Date(verifiedPeriodEndMs).toISOString()
        : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    let planSpec = await resolvePlanSpec(verifiedPlanIdentifier);
    let planTier = planSpec.tier;
    const isCarePlan =
      verifiedSubType === 'care_plan' ||
      Boolean(planSpec.isCarePlan) ||
      Boolean(verifiedScopeCode) ||
      verifiedPlanIdentifier.startsWith('care_');

    if (isCarePlan) {
      if (!supabase) {
        return NextResponse.json(
          { error: 'Database persistence unavailable.' },
          { status: 503 }
        );
      }

      const nowIso = new Date().toISOString();
      const currentPeriodEnd = verifiedCurrentPeriodEnd;

      // H4: care plans are only valid when bound to a real project scope in the
      // Razorpay subscription notes; never guess by email for multi-project clients.
      if (!verifiedScopeCode) {
        return NextResponse.json(
          { error: 'Care-plan subscription is not bound to a project scope.' },
          { status: 400 }
        );
      }

      const { data: targetScope, error: scopeErr } = await supabase
        .from('client_scopes')
        .select('id, scope_code, client_id, client_email, company_name, maintenance_plan, currency')
        .eq('scope_code', verifiedScopeCode)
        .maybeSingle();
      if (scopeErr) {
        return NextResponse.json(
          { error: 'Could not load the bound project scope.' },
          { status: 500 }
        );
      }
      if (!targetScope) {
        return NextResponse.json(
          { error: 'Bound project scope was not found.' },
          { status: 404 }
        );
      }

      const scopeEmail = String(targetScope.client_email || '').trim().toLowerCase();
      const sessionEmail = String(sessionUser.email || '').trim().toLowerCase();
      if (!scopeEmail || scopeEmail !== sessionEmail) {
        return NextResponse.json(
          { error: 'Forbidden: scope belongs to another account.' },
          { status: 403 }
        );
      }
      if (!verifiedNotesEmail || verifiedNotesEmail !== scopeEmail) {
        return NextResponse.json(
          { error: 'Forbidden: subscription notes email does not match the scope owner.' },
          { status: 403 }
        );
      }

      // H4: bind the care plan exactly to the scope's maintenance plan/currency.
      const scopeCurrency: 'INR' | 'USD' = targetScope.currency === 'USD' ? 'USD' : 'INR';
      if (planSpec.isCarePlan) {
        const expectedCareKey = resolveMaintenancePlanKey(targetScope.maintenance_plan || '', scopeCurrency);
        if (planSpec.planKey !== expectedCareKey || planSpec.currency !== scopeCurrency) {
          return NextResponse.json(
            { error: 'Care-plan subscription does not match the scope maintenance plan and currency.' },
            { status: 400 }
          );
        }
      } else {
        // A non-care plan with a scopeCode must never be promoted to the scope's care plan.
        if (notesExplicitPlanHint) {
          return NextResponse.json(
            { error: 'Care-plan subscription does not match the scope maintenance plan and currency.' },
            { status: 400 }
          );
        }
        const fallbackCareKey = resolveMaintenancePlanKey(targetScope.maintenance_plan || '', scopeCurrency);
        planSpec = await resolvePlanSpec(fallbackCareKey);
        planTier = planSpec.tier;
      }

      const canonicalMaintPlan =
        planSpec.canonicalName || targetScope.maintenance_plan || planSpec.name;
      await supabase
        .from('client_scopes')
        .update({
          maintenance_subscription_id: razorpaySubscriptionId,
          maintenance_status: 'active',
          maintenance_current_period_end: currentPeriodEnd,
          maintenance_plan: canonicalMaintPlan,
          updated_at: nowIso,
        })
        .eq('id', targetScope.id);

      const invoiceRef = razorpayPaymentId || razorpaySubscriptionId;
      const invoiceNumber = `CARE-${invoiceRef.replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase()}`;
      const amountMajor = Math.round(planSpec.amount / 100);

      try {
        await supabase.from('invoices').upsert(
          {
            invoice_number: invoiceNumber,
            client_id: targetScope?.client_id || null,
            scope_id: targetScope?.id || null,
            customer_name: sessionUser.email.split('@')[0],
            customer_email: sessionUser.email,
            milestone_name: `Maintenance Retainer (${planSpec.name})`,
            milestone_type: 'custom',
            amount: amountMajor,
            currency: planSpec.currency,
            payment_status: 'paid',
            razorpay_order_id: razorpaySubscriptionId,
            razorpay_payment_id: razorpayPaymentId || razorpaySubscriptionId,
            paid_at: nowIso,
            updated_at: nowIso,
          },
          { onConflict: 'invoice_number' }
        );
      } catch (invErr) {
        console.warn('Care plan invoice ledger insert warning:', invErr);
      }

      sendPaymentConfirmationNotifications({
        clientEmail: sessionUser.email,
        clientName: targetScope?.company_name || sessionUser.email.split('@')[0],
        scopeCode: targetScope?.scope_code || verifiedScopeCode || 'RETAINER',
        projectName: targetScope?.company_name || 'Project Care Plan',
        invoiceNumber,
        milestoneName: `Monthly Maintenance Retainer (${planSpec.name})`,
        amount: amountMajor,
        currency: planSpec.currency,
        paymentId: razorpayPaymentId || razorpaySubscriptionId,
      }).catch((err) => console.warn('Care plan payment notification warning:', err));

      return NextResponse.json({
        success: true,
        subscriptionType: 'care_plan',
        planTier,
        scopeCode: targetScope?.scope_code || verifiedScopeCode,
        currentPeriodEnd,
        message: 'Monthly maintenance care retainer successfully activated.',
      });
    }

    if (!supabase) {
      return NextResponse.json(
        { error: 'Database persistence unavailable.' },
        { status: 503 }
      );
    }

    const nowIso = new Date().toISOString();
    const tokenLimit =
      planTier === 'business' ? 10_000_000 : planTier === 'pro' ? 1_500_000 : 250_000;
    const displayName = sessionUser.email.split('@')[0];
    const workspaceName = `${displayName}'s Workspace`;

    // 1. Upsert client record in `clients` so subscriber appears in unified CRM / invoice ledger
    let clientId: string | null = null;
    try {
      const { data: clientData } = await supabase
        .from('clients')
        .upsert(
          {
            email: sessionUser.email,
            full_name: displayName,
            company_name: workspaceName,
            notes: `[Retriever SaaS: ${planTier.toUpperCase()}]`,
            updated_at: nowIso,
          },
          { onConflict: 'email' }
        )
        .select('id')
        .maybeSingle();
      if (clientData?.id) {
        clientId = clientData.id;
      }
    } catch (clientErr) {
      console.warn('Retriever subscription client upsert warning:', clientErr);
    }

    // 2. Resolve existing tenant membership for authenticated user
    const { data: member } = await supabase
      .from('rag_tenant_members')
      .select('tenant_id')
      .or(`user_id.eq.${sessionUser.id},email.eq.${sessionUser.email}`)
      .limit(1)
      .maybeSingle();

    let existingApiKey: string | null = null;
    if (member?.tenant_id) {
      const storedKey = await loadTenantApiKey(member.tenant_id);
      existingApiKey = storedKey?.apiKey || null;
    }

    // 3. Provision or reconcile tenant on Retriever OCI backend & ensure API key
    const provisioned = await ensureRetrieverEngineTenant({
      existingTenantId: member?.tenant_id || null,
      existingApiKey,
      workspaceName,
      planTier,
    });

    const targetTenantId = provisioned.tenantId;
    const apiKeyHash = provisioned.apiKeyHash || hashSecret(provisioned.apiKey);
    const apiKeyCiphertext = encryptSecret(provisioned.apiKey);

    if (!member?.tenant_id) {
      await supabase.from('rag_tenants').insert({
        tenant_id: targetTenantId,
        client_id: clientId,
        name: workspaceName,
        plan_tier: planTier,
        api_key: '',
        api_key_hash: apiKeyHash,
        api_key_ciphertext: apiKeyCiphertext,
        is_active: true,
        created_at: nowIso,
        updated_at: nowIso,
      });

      await supabase.from('rag_tenant_members').insert({
        tenant_id: targetTenantId,
        user_id: sessionUser.id,
        email: sessionUser.email,
        role: 'owner',
        created_at: nowIso,
        updated_at: nowIso,
      });
    } else {
      const tenantsTable = supabase.from('rag_tenants') as unknown as {
        update?: (u: Record<string, unknown>) => { eq?: (col: string, val: string) => Promise<unknown> };
      };
      await tenantsTable
        .update?.({
          client_id: clientId,
          plan_tier: planTier,
          api_key: '',
          api_key_hash: apiKeyHash,
          api_key_ciphertext: apiKeyCiphertext,
          is_active: true,
          updated_at: nowIso,
        })
        ?.eq?.('tenant_id', targetTenantId);
    }

    await supabase.from('rag_tenant_credentials').upsert(
      {
        tenant_id: targetTenantId,
        api_key: '',
        api_key_hash: apiKeyHash,
        api_key_ciphertext: apiKeyCiphertext,
        updated_at: nowIso,
      },
      { onConflict: 'tenant_id' }
    );

    // 4. Upsert subscription ledger
    const currentPeriodEnd = verifiedCurrentPeriodEnd;
    await supabase.from('rag_subscriptions').upsert(
      {
        client_id: clientId,
        tenant_id: targetTenantId,
        razorpay_subscription_id: razorpaySubscriptionId,
        plan_tier: planTier,
        monthly_token_limit: tokenLimit,
        api_key_hash: provisioned.apiKeyHash,
        is_active: true,
        current_period_end: currentPeriodEnd,
        updated_at: nowIso,
      },
      { onConflict: 'tenant_id' }
    );

    // 5. Record paid invoice row in `invoices` ledger (idempotent on subscription/payment ref)
    try {
      const invoiceRef = razorpayPaymentId || razorpaySubscriptionId;
      const invoiceNumber = `RET-${invoiceRef.replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase()}`;
      const amountMajor = Math.round(planSpec.amount / 100);
      await supabase.from('invoices').upsert(
        {
          invoice_number: invoiceNumber,
          client_id: clientId,
          customer_name: displayName,
          customer_email: sessionUser.email,
          milestone_name: `Retriever ${planTier.toUpperCase()} Monthly Subscription`,
          milestone_type: 'custom',
          amount: amountMajor,
          currency: planSpec.currency,
          payment_status: 'paid',
          razorpay_order_id: razorpaySubscriptionId,
          razorpay_payment_id: razorpayPaymentId || razorpaySubscriptionId,
          paid_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: 'invoice_number' }
      );
    } catch (invErr) {
      console.warn('Retriever subscription invoice ledger insert warning:', invErr);
    }

    // 6. Dispatch Owner Alert + Subscriber Receipt Emails via Resend
    await sendRetrieverSubscriptionNotifications({
      subscriberEmail: sessionUser.email,
      subscriberName: displayName,
      planTier,
      amountFormatted: planSpec.formattedPrice,
      subscriptionId: razorpaySubscriptionId,
      paymentId: razorpayPaymentId,
      tenantId: targetTenantId,
      monthlyTokenLimit: tokenLimit,
    }).catch((err) => console.warn('Retriever subscription notification warning:', err));

    return NextResponse.json({
      success: true,
      planTier,
      tenantId: targetTenantId,
      apiKey: provisioned.apiKey,
      message: 'Subscription successfully verified and upgraded.',
    });
  } catch (err: unknown) {
    console.error('Verify Razorpay Subscription API error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
