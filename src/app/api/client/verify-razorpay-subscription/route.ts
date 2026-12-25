import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { supabase } from '@/data/supabase';
import {
  getCanonicalSubscriptionPlans,
  type SubscriptionPlanSpec,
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

interface BoundScopeRow {
  id?: string | null;
  scope_code?: string | null;
  client_email?: string | null;
}

interface BoundSubscriptionRow {
  tenant_id?: string | null;
  razorpay_subscription_id?: string | null;
  plan_tier?: string | null;
  is_active?: boolean | null;
  current_period_end?: string | null;
}

interface ExistingInvoiceRow {
  id?: string | null;
  payment_status?: string | null;
}

export async function POST(req: Request) {
  try {
    const KEY_ID = (process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID || '').trim();
    const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';
    const payload = await req.json().catch(() => ({}));
    const razorpaySubscriptionId =
      typeof payload?.razorpaySubscriptionId === 'string' ? payload.razorpaySubscriptionId.trim() : '';
    const razorpayPaymentId =
      typeof payload?.razorpayPaymentId === 'string' ? payload.razorpayPaymentId.trim() : '';
    const razorpaySignature =
      typeof payload?.razorpaySignature === 'string' ? payload.razorpaySignature.trim() : '';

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

    if (!KEY_SECRET || !KEY_ID) {
      return NextResponse.json(
        { error: 'Razorpay credentials not configured on server.' },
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
      // H6: never log HMAC signatures (expected or provided).
      console.warn('Razorpay subscription signature mismatch');
      return NextResponse.json(
        { error: 'Subscription payment signature verification failed.' },
        { status: 400 }
      );
    }

    const authHeader = `Basic ${Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64')}`;
    const sessionEmail = String(sessionUser.email || '').trim().toLowerCase();

    // 1. Authoritatively load the subscription from Razorpay.
    let subRes: Response;
    try {
      subRes = await fetch(
        `https://api.razorpay.com/v1/subscriptions/${encodeURIComponent(razorpaySubscriptionId)}`,
        {
          method: 'GET',
          headers: { Authorization: authHeader },
        }
      );
    } catch {
      console.warn('Razorpay subscription verification fetch failed');
      return NextResponse.json(
        { error: 'Unable to verify subscription with Razorpay gateway.' },
        { status: 502 }
      );
    }

    if (!subRes.ok) {
      return NextResponse.json(
        { error: 'Unable to verify subscription status with Razorpay.' },
        { status: 400 }
      );
    }

    const subData = (await subRes.json().catch(() => null)) as Record<string, unknown> | null;
    if (!subData || typeof subData !== 'object' || Array.isArray(subData)) {
      return NextResponse.json(
        { error: 'Unable to verify subscription status with Razorpay.' },
        { status: 400 }
      );
    }
    if (String(subData.id || '') !== razorpaySubscriptionId) {
      return NextResponse.json(
        { error: 'Razorpay subscription response did not match the requested subscription.' },
        { status: 400 }
      );
    }

    const notes = (
      subData.notes && typeof subData.notes === 'object' && !Array.isArray(subData.notes)
        ? subData.notes
        : {}
    ) as Record<string, unknown>;
    const verifiedNotesEmail =
      typeof notes.client_email === 'string' ? notes.client_email.trim().toLowerCase() : '';
    const verifiedStatus =
      typeof subData.status === 'string' ? subData.status.trim().toLowerCase() : '';
    const paidCountRaw = Number(subData.paid_count);
    const currentEndRaw = Number(subData.current_end);
    const verifiedScopeCode =
      typeof notes.scope_code === 'string' ? notes.scope_code.trim() : '';
    const verifiedSubType =
      typeof notes.subscription_type === 'string'
        ? notes.subscription_type.trim().toLowerCase()
        : '';
    const notesPlanHint = typeof notes.plan_id === 'string' ? notes.plan_id.trim() : '';
    const razorpayPlanId = typeof subData.plan_id === 'string' ? subData.plan_id.trim() : '';

    // H6: unique ownership binding. Guest subscriptions and missing/mismatched
    // emails are never claimable.
    if (
      !verifiedNotesEmail ||
      verifiedNotesEmail === 'guest@prateeq.in' ||
      verifiedNotesEmail !== sessionEmail
    ) {
      return NextResponse.json(
        { error: 'Forbidden: subscription belongs to another account.' },
        { status: 403 }
      );
    }

    // H6: only an active, already-charged subscription may activate a workspace.
    if (verifiedStatus !== 'active') {
      return NextResponse.json(
        { error: 'Subscription is not active and cannot activate a workspace.' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(paidCountRaw) || paidCountRaw < 1) {
      return NextResponse.json(
        { error: 'Subscription has not been charged and cannot activate a workspace.' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(currentEndRaw) || currentEndRaw <= 0) {
      return NextResponse.json(
        { error: 'Unable to verify subscription period with Razorpay.' },
        { status: 400 }
      );
    }
    const verifiedPeriodEndMs = currentEndRaw * 1000;
    if (verifiedPeriodEndMs <= Date.now()) {
      return NextResponse.json(
        { error: 'Subscription period has expired and cannot activate a workspace.' },
        { status: 400 }
      );
    }
    const verifiedCurrentPeriodEnd = new Date(verifiedPeriodEndMs).toISOString();

    // 2. Authoritatively load the Razorpay plan the subscription is billed on.
    if (!razorpayPlanId) {
      return NextResponse.json(
        { error: 'Unable to verify subscription plan with Razorpay.' },
        { status: 400 }
      );
    }
    let planRes: Response;
    try {
      planRes = await fetch(
        `https://api.razorpay.com/v1/plans/${encodeURIComponent(razorpayPlanId)}`,
        {
          method: 'GET',
          headers: { Authorization: authHeader },
        }
      );
    } catch {
      console.warn('Razorpay subscription plan verification fetch failed');
      return NextResponse.json(
        { error: 'Unable to verify subscription with Razorpay gateway.' },
        { status: 502 }
      );
    }
    if (!planRes.ok) {
      return NextResponse.json(
        { error: 'Unable to verify subscription plan with Razorpay.' },
        { status: 400 }
      );
    }
    const planData = (await planRes.json().catch(() => null)) as Record<string, unknown> | null;
    if (!planData || typeof planData !== 'object' || Array.isArray(planData)) {
      return NextResponse.json(
        { error: 'Unable to verify subscription plan with Razorpay.' },
        { status: 400 }
      );
    }
    const planItem = (
      planData.item && typeof planData.item === 'object' && !Array.isArray(planData.item)
        ? planData.item
        : {}
    ) as Record<string, unknown>;
    const planAmount = Number(planItem.amount);
    const planCurrency =
      typeof planItem.currency === 'string' ? planItem.currency.trim().toUpperCase() : '';
    if (
      !Number.isFinite(planAmount) ||
      planAmount <= 0 ||
      (planCurrency !== 'INR' && planCurrency !== 'USD')
    ) {
      return NextResponse.json(
        { error: 'Unable to verify subscription plan amount with Razorpay.' },
        { status: 400 }
      );
    }
    const planNotes = (
      planData.notes && typeof planData.notes === 'object' && !Array.isArray(planData.notes)
        ? planData.notes
        : {}
    ) as Record<string, unknown>;
    const planNotesKey = typeof planNotes.plan_key === 'string' ? planNotes.plan_key.trim() : '';

    // 3. Bind the verified Razorpay plan amount/currency to a canonical plan.
    // Client-supplied planId/scopeCode/subscriptionType hints are ignored.
    const careHint =
      verifiedSubType === 'care_plan' ||
      Boolean(verifiedScopeCode) ||
      notesPlanHint.startsWith('care_') ||
      planNotesKey.startsWith('care_');
    const canonicalPlans = await getCanonicalSubscriptionPlans();
    const canonicalList = Object.values(canonicalPlans);
    const resolveCanonicalPlan = (key: string): SubscriptionPlanSpec | null =>
      canonicalPlans[key as keyof typeof canonicalPlans] || null;

    let planSpec: SubscriptionPlanSpec | null = null;
    if (notesPlanHint) {
      const hinted = resolveCanonicalPlan(notesPlanHint);
      if (
        !hinted ||
        hinted.amount !== planAmount ||
        hinted.currency !== planCurrency ||
        (planNotesKey && planNotesKey !== hinted.planKey)
      ) {
        return NextResponse.json(
          { error: 'Subscription plan does not match the charged Razorpay plan amount.' },
          { status: 400 }
        );
      }
      planSpec = hinted;
    } else if (planNotesKey) {
      const noted = resolveCanonicalPlan(planNotesKey);
      if (!noted || noted.amount !== planAmount || noted.currency !== planCurrency) {
        return NextResponse.json(
          { error: 'Subscription plan does not match the charged Razorpay plan amount.' },
          { status: 400 }
        );
      }
      planSpec = noted;
    } else {
      const matches = canonicalList.filter(
        (p) =>
          p.amount === planAmount &&
          p.currency === planCurrency &&
          Boolean(p.isCarePlan) === careHint
      );
      if (matches.length !== 1) {
        return NextResponse.json(
          { error: 'Subscription plan does not match the charged Razorpay plan amount.' },
          { status: 400 }
        );
      }
      planSpec = matches[0];
    }

    if (Boolean(planSpec.isCarePlan) !== careHint) {
      return NextResponse.json(
        { error: 'Subscription plan type does not match verified subscription metadata.' },
        { status: 400 }
      );
    }

    const planTier = planSpec.tier;

    if (!supabase) {
      return NextResponse.json(
        { error: 'Database persistence unavailable.' },
        { status: 503 }
      );
    }

    if (planSpec.isCarePlan) {
      if (!verifiedScopeCode) {
        return NextResponse.json(
          { error: 'Care-plan subscription is not bound to a project scope.' },
          { status: 400 }
        );
      }

      const { data: scopeData, error: scopeErr } = await supabase
        .from('client_scopes')
        .select(
          'id, scope_code, client_id, client_email, company_name, maintenance_plan, currency, maintenance_subscription_id, maintenance_status, maintenance_current_period_end'
        )
        .eq('scope_code', verifiedScopeCode)
        .maybeSingle();
      if (scopeErr) {
        return NextResponse.json(
          { error: 'Could not load the bound project scope.' },
          { status: 500 }
        );
      }
      const targetScope = scopeData as {
        id: string;
        scope_code?: string | null;
        client_id?: string | null;
        client_email?: string | null;
        company_name?: string | null;
        maintenance_plan?: string | null;
        currency?: string | null;
        maintenance_subscription_id?: string | null;
        maintenance_status?: string | null;
        maintenance_current_period_end?: string | null;
      } | null;
      if (!targetScope) {
        return NextResponse.json(
          { error: 'Bound project scope was not found.' },
          { status: 404 }
        );
      }

      const scopeEmail = String(targetScope.client_email || '').trim().toLowerCase();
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

      // H6: a subscription ID may only ever bind to one owned scope.
      const { data: boundScopeData, error: boundScopeErr } = await supabase
        .from('client_scopes')
        .select('id, scope_code, client_email')
        .eq('maintenance_subscription_id', razorpaySubscriptionId)
        .maybeSingle();
      if (boundScopeErr) {
        return NextResponse.json(
          { error: 'Could not verify subscription scope binding.' },
          { status: 500 }
        );
      }
      const boundScope = boundScopeData as BoundScopeRow | null;
      if (boundScope?.id && boundScope.id !== targetScope.id) {
        return NextResponse.json(
          { error: 'Forbidden: subscription is bound to another scope.' },
          { status: 403 }
        );
      }

      const scopeCurrency: 'INR' | 'USD' = targetScope.currency === 'USD' ? 'USD' : 'INR';
      const expectedCareKey = resolveMaintenancePlanKey(
        targetScope.maintenance_plan || '',
        scopeCurrency
      );
      if (planSpec.planKey !== expectedCareKey || planSpec.currency !== scopeCurrency) {
        return NextResponse.json(
          { error: 'Care-plan subscription does not match the scope maintenance plan and currency.' },
          { status: 400 }
        );
      }

      const invoiceRef = razorpayPaymentId || razorpaySubscriptionId;
      const invoiceNumber = `CARE-${invoiceRef.replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase()}`;
      const { data: existingInvoiceData, error: existingInvoiceErr } = await supabase
        .from('invoices')
        .select('id, payment_status')
        .eq('invoice_number', invoiceNumber)
        .maybeSingle();
      if (existingInvoiceErr) {
        return NextResponse.json(
          { error: 'Could not load the care-plan invoice ledger.' },
          { status: 500 }
        );
      }
      const existingInvoice = existingInvoiceData as ExistingInvoiceRow | null;
      const wasAlreadyPaid = existingInvoice?.payment_status === 'paid';

      const scopePeriodEndMs = targetScope.maintenance_current_period_end
        ? new Date(targetScope.maintenance_current_period_end).getTime()
        : Number.NaN;
      const alreadySettled =
        wasAlreadyPaid &&
        targetScope.maintenance_subscription_id === razorpaySubscriptionId &&
        targetScope.maintenance_status === 'active' &&
        Number.isFinite(scopePeriodEndMs) &&
        scopePeriodEndMs >= verifiedPeriodEndMs;
      if (alreadySettled) {
        return NextResponse.json({
          success: true,
          subscriptionType: 'care_plan',
          planTier,
          scopeCode: targetScope.scope_code || verifiedScopeCode,
          currentPeriodEnd: targetScope.maintenance_current_period_end,
          alreadyVerified: true,
          message: 'Monthly maintenance care retainer is already active.',
        });
      }

      const nowIso = new Date().toISOString();
      const currentPeriodEnd = verifiedCurrentPeriodEnd;
      const canonicalMaintPlan =
        planSpec.canonicalName || targetScope.maintenance_plan || planSpec.name;
      const { error: careScopeUpdateErr } = await supabase
        .from('client_scopes')
        .update({
          maintenance_subscription_id: razorpaySubscriptionId,
          maintenance_status: 'active',
          maintenance_current_period_end: currentPeriodEnd,
          maintenance_plan: canonicalMaintPlan,
          updated_at: nowIso,
        })
        .eq('id', targetScope.id);
      if (careScopeUpdateErr) {
        return NextResponse.json(
          { error: 'Could not persist care-plan subscription state.' },
          { status: 500 }
        );
      }

      const amountMajor = Math.round(planSpec.amount / 100);
      try {
        const { error: careInvoiceErr } = await supabase.from('invoices').upsert(
          {
            invoice_number: invoiceNumber,
            client_id: targetScope.client_id || null,
            scope_id: targetScope.id || null,
            customer_name: targetScope.company_name || sessionUser.email.split('@')[0],
            customer_email: sessionUser.email,
            milestone_name: `Maintenance Retainer (${planSpec.name})`,
            milestone_type: 'custom',
            amount: amountMajor,
            currency: planSpec.currency,
            payment_status: 'paid',
            razorpay_order_id: razorpaySubscriptionId,
            razorpay_payment_id: razorpayPaymentId,
            paid_at: nowIso,
            updated_at: nowIso,
          },
          { onConflict: 'invoice_number' }
        );
        if (careInvoiceErr) {
          console.warn('Care plan invoice ledger insert warning:', careInvoiceErr);
        }
      } catch (invErr) {
        console.warn('Care plan invoice ledger insert warning:', invErr);
      }

      if (!wasAlreadyPaid) {
        sendPaymentConfirmationNotifications({
          clientEmail: sessionUser.email,
          clientName: targetScope.company_name || sessionUser.email.split('@')[0],
          scopeCode: targetScope.scope_code || verifiedScopeCode || 'RETAINER',
          projectName: targetScope.company_name || 'Project Care Plan',
          invoiceNumber,
          milestoneName: `Monthly Maintenance Retainer (${planSpec.name})`,
          amount: amountMajor,
          currency: planSpec.currency,
          paymentId: razorpayPaymentId,
        }).catch((err) => console.warn('Care plan payment notification warning:', err));
      }

      return NextResponse.json({
        success: true,
        subscriptionType: 'care_plan',
        planTier,
        scopeCode: targetScope.scope_code || verifiedScopeCode,
        currentPeriodEnd,
        message: 'Monthly maintenance care retainer successfully activated.',
      });
    }

    const nowIso = new Date().toISOString();
    const tokenLimit =
      planTier === 'business' ? 10_000_000 : planTier === 'pro' ? 1_500_000 : 250_000;
    const displayName = sessionUser.email.split('@')[0];
    const workspaceName = `${displayName}'s Workspace`;

    // 1. Resolve existing tenant membership for authenticated user
    const { data: member, error: memberErr } = await supabase
      .from('rag_tenant_members')
      .select('tenant_id')
      .or(`user_id.eq.${sessionUser.id},email.eq.${sessionUser.email}`)
      .limit(1)
      .maybeSingle();
    if (memberErr) {
      return NextResponse.json(
        { error: 'Could not load workspace membership.' },
        { status: 500 }
      );
    }
    const memberTenantId =
      member && typeof member.tenant_id === 'string' ? member.tenant_id : null;

    // 2. Verify the subscription is not already bound to another workspace.
    const { data: boundSubData, error: boundSubErr } = await supabase
      .from('rag_subscriptions')
      .select('tenant_id, razorpay_subscription_id, plan_tier, is_active, current_period_end')
      .eq('razorpay_subscription_id', razorpaySubscriptionId)
      .maybeSingle();
    if (boundSubErr) {
      return NextResponse.json(
        { error: 'Could not verify subscription workspace binding.' },
        { status: 500 }
      );
    }
    const boundSub = boundSubData as BoundSubscriptionRow | null;
    if (boundSub?.tenant_id && boundSub.tenant_id !== memberTenantId) {
      return NextResponse.json(
        { error: 'Forbidden: subscription is bound to another workspace.' },
        { status: 403 }
      );
    }

    const invoiceRef = razorpayPaymentId || razorpaySubscriptionId;
    const invoiceNumber = `RET-${invoiceRef.replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase()}`;
    const { data: existingInvoiceData, error: existingInvoiceErr } = await supabase
      .from('invoices')
      .select('id, payment_status')
      .eq('invoice_number', invoiceNumber)
      .maybeSingle();
    if (existingInvoiceErr) {
      return NextResponse.json(
        { error: 'Could not load subscription invoice ledger.' },
        { status: 500 }
      );
    }
    const existingInvoice = existingInvoiceData as ExistingInvoiceRow | null;
    const wasAlreadyPaid = existingInvoice?.payment_status === 'paid';

    // H6: idempotent repeat verification never re-provisions, rotates keys,
    // re-upserts the paid invoice, touches clients, or re-sends emails.
    const storedSubEndMs = boundSub?.current_period_end
      ? new Date(boundSub.current_period_end).getTime()
      : Number.NaN;
    const alreadySettled =
      wasAlreadyPaid &&
      Boolean(boundSub?.tenant_id) &&
      boundSub?.tenant_id === memberTenantId &&
      boundSub?.is_active === true &&
      boundSub?.plan_tier === planTier &&
      Number.isFinite(storedSubEndMs) &&
      storedSubEndMs >= verifiedPeriodEndMs;
    if (alreadySettled && boundSub?.tenant_id) {
      return NextResponse.json({
        success: true,
        planTier,
        tenantId: boundSub.tenant_id,
        currentPeriodEnd: boundSub.current_period_end || verifiedCurrentPeriodEnd,
        alreadyVerified: true,
        message: 'Subscription already verified and active.',
      });
    }

    // 3. Upsert client record in `clients` so subscriber appears in unified CRM / invoice ledger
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

    let existingApiKey: string | null = null;
    if (memberTenantId) {
      const storedKey = await loadTenantApiKey(memberTenantId);
      existingApiKey = storedKey?.apiKey || null;
    }

    // 4. Provision or reconcile tenant on Retriever OCI backend & ensure API key
    const provisioned = await ensureRetrieverEngineTenant({
      existingTenantId: memberTenantId,
      existingApiKey,
      workspaceName,
      planTier,
    });

    const targetTenantId = provisioned.tenantId;
    const apiKeyHash = provisioned.apiKeyHash || hashSecret(provisioned.apiKey);
    const apiKeyCiphertext = encryptSecret(provisioned.apiKey);

    if (!memberTenantId) {
      const { error: tenantInsertErr } = await supabase.from('rag_tenants').insert({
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
      if (tenantInsertErr) {
        return NextResponse.json(
          { error: 'Could not persist Retriever workspace.' },
          { status: 500 }
        );
      }

      const { error: memberInsertErr } = await supabase.from('rag_tenant_members').insert({
        tenant_id: targetTenantId,
        user_id: sessionUser.id,
        email: sessionUser.email,
        role: 'owner',
        created_at: nowIso,
        updated_at: nowIso,
      });
      if (memberInsertErr) {
        return NextResponse.json(
          { error: 'Could not persist Retriever workspace membership.' },
          { status: 500 }
        );
      }
    } else {
      const tenantsTable = supabase.from('rag_tenants') as unknown as {
        update?: (u: Record<string, unknown>) => { eq?: (col: string, val: string) => Promise<unknown> };
      };
      const updateResult = (await tenantsTable
        .update?.({
          client_id: clientId,
          plan_tier: planTier,
          api_key: '',
          api_key_hash: apiKeyHash,
          api_key_ciphertext: apiKeyCiphertext,
          is_active: true,
          updated_at: nowIso,
        })
        ?.eq?.('tenant_id', targetTenantId)) as { error?: unknown } | undefined;
      if (updateResult?.error) {
        return NextResponse.json(
          { error: 'Could not update Retriever workspace.' },
          { status: 500 }
        );
      }
    }

    const { error: credentialsUpsertErr } = await supabase.from('rag_tenant_credentials').upsert(
      {
        tenant_id: targetTenantId,
        api_key: '',
        api_key_hash: apiKeyHash,
        api_key_ciphertext: apiKeyCiphertext,
        updated_at: nowIso,
      },
      { onConflict: 'tenant_id' }
    );
    if (credentialsUpsertErr) {
      return NextResponse.json(
        { error: 'Could not persist Retriever workspace credentials.' },
        { status: 500 }
      );
    }

    // 5. Upsert subscription ledger
    const currentPeriodEnd = verifiedCurrentPeriodEnd;
    const { error: subscriptionUpsertErr } = await supabase.from('rag_subscriptions').upsert(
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
    if (subscriptionUpsertErr) {
      return NextResponse.json(
        { error: 'Could not persist RAG subscription state.' },
        { status: 500 }
      );
    }

    // 6. Record paid invoice row in `invoices` ledger (idempotent on subscription/payment ref)
    const amountMajor = Math.round(planSpec.amount / 100);
    try {
      const { error: invoiceUpsertErr } = await supabase.from('invoices').upsert(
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
          razorpay_payment_id: razorpayPaymentId,
          paid_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: 'invoice_number' }
      );
      if (invoiceUpsertErr) {
        return NextResponse.json(
          { error: 'Could not record subscription invoice ledger.' },
          { status: 500 }
        );
      }
    } catch (invErr) {
      console.warn('Retriever subscription invoice ledger insert warning:', invErr);
      return NextResponse.json(
        { error: 'Could not record subscription invoice ledger.' },
        { status: 500 }
      );
    }

    // 7. Dispatch Owner Alert + Subscriber Receipt Emails only on first settlement
    if (!wasAlreadyPaid) {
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
    }

    return NextResponse.json({
      success: true,
      planTier,
      tenantId: targetTenantId,
      currentPeriodEnd,
      message: 'Subscription successfully verified and upgraded.',
    });
  } catch (err: unknown) {
    console.error('Verify Razorpay Subscription API error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
