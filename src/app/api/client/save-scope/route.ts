import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { isAdminEmail } from '@/lib/auth';
import {
  sendAdminScopeSavedNotification,
  sendAdminOnboardingCompletedNotification,
  sendClientMilestoneStageAdvancedNotification,
  sendAdminDiscoveryBriefConfirmedNotification,
  sendClientDiagnosisReadyNotification,
  sendClientFdePhaseAdvancedNotification,
} from '@/lib/emailNotification';
import { shouldSendClientEmail } from '@/lib/notificationPreferences';
import {
  checkFdePhaseGuard,
  isQuoteExpired,
  normalizeDiscovery,
  normalizeStringList,
  saveScopeSchema,
  validateDiscoveryBrief,
  type ClientScope,
  type DiscoveryBrief,
} from '@/lib/clientOrder';
import { isOnboardingChecklistComplete } from '@/lib/onboardingChecklist';
import {
  buildPricingSnapshot,
  normalizePaymentStructure,
  recalculateCanonicalScopeQuote,
  type PricingSnapshot,
  type PromoDiscountInfo,
} from '@/lib/pricing';
import { getActivePricingCatalog } from '@/lib/pricingCatalog';
import { recordPromoRedemptionServer, validatePromoCodeServer } from '@/lib/promo';

export async function POST(req: Request) {
  try {
    let rawJson: unknown;
    try {
      rawJson = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const parseResult = saveScopeSchema.safeParse(rawJson);
    if (!parseResult.success) {
      return NextResponse.json({ error: parseResult.error.message, issues: parseResult.error.issues }, { status: 400 });
    }

    const payload = parseResult.data;
    const rawObj = (rawJson && typeof rawJson === 'object' ? rawJson : {}) as Record<string, unknown>;
    const scopeCode = payload.scopeCode;

    // Canonical client email always comes from the verified session token.
    const verifiedEmail = await getVerifiedSessionEmail(req);
    if (!verifiedEmail) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }
    const sessionEmail = verifiedEmail.toLowerCase();

    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const isAdmin = isAdminEmail(sessionEmail);

    // Check existing in normalized table first so we know ownership & prior state
    const { data: existingScope, error: selectErr } = await supabase
      .from('client_scopes')
      .select(
        'id, scope_code, client_email, company_name, client_phone, base_engine, features, brand_asset, maintenance_plan, total_cost_inr, total_cost_usd, currency, payment_structure, timeline, business_kpi, signed_at, signed_by_email, sow_hash, valid_until, deposit_paid, beta_paid, balance_paid, catalog_version, pricing_snapshot, onboarding_checklist, delivery_stage, blocker_status, discovery, parent_scope_id, metadata'
      )
      .eq('scope_code', scopeCode)
      .maybeSingle();

    if (selectErr) {
      console.warn('Select client_scopes DB error:', selectErr);
      return NextResponse.json({ error: selectErr.message }, { status: 500 });
    }

    if (existingScope && existingScope.client_email && existingScope.client_email.toLowerCase() !== sessionEmail && !isAdmin) {
      return NextResponse.json({ error: 'Forbidden: scope belongs to another account.' }, { status: 403 });
    }

    const clientEmail =
      isAdmin && !existingScope && payload.targetClientEmail
        ? payload.targetClientEmail.trim().toLowerCase()
        : isAdmin && existingScope?.client_email
          ? existingScope.client_email
          : sessionEmail;

    const existingStoredChecklistForSign =
      existingScope?.onboarding_checklist &&
      typeof existingScope.onboarding_checklist === 'object' &&
      !Array.isArray(existingScope.onboarding_checklist)
        ? (existingScope.onboarding_checklist as Record<string, unknown>)
        : {};
    const rawIncomingChecklistForSign =
      (rawObj.onboardingChecklist && typeof rawObj.onboardingChecklist === 'object'
        ? (rawObj.onboardingChecklist as Record<string, unknown>)
        : null) ||
      (rawObj.onboarding_checklist && typeof rawObj.onboarding_checklist === 'object'
        ? (rawObj.onboarding_checklist as Record<string, unknown>)
        : null);
    const incomingSowAccepted = rawIncomingChecklistForSign?.sow_accepted === true;
    // Explicit SOW acceptance (or legacy checklist acceptance) is the sign-off
    // action; signed_at, signed_by_email and sow_hash are always derived server-side.
    const signOffRequested = Boolean(payload.signSow || incomingSowAccepted);

    if (existingScope && !isAdmin && isQuoteExpired(existingScope)) {
      if (signOffRequested) {
        return NextResponse.json(
          {
            error: 'This quote has expired. Contact Prateeq to extend or reissue the scope before signing.',
            code: 'QUOTE_EXPIRED',
          },
          { status: 410 }
        );
      }
    }

    // 1. Ensure Client Profile entity exists in `clients`
    let clientId: string | undefined;
    try {
      const { data: clientRow } = await supabase
        .from('clients')
        .select('id')
        .eq('email', clientEmail)
        .maybeSingle();

      if (clientRow) {
        clientId = clientRow.id;
        if (payload.companyName || payload.contactPhone || payload.billingState) {
          await supabase
            .from('clients')
            .update({
              company_name: payload.companyName || undefined,
              phone: payload.contactPhone || undefined,
              ...(payload.billingState ? { billing_state: payload.billingState } : {}),
              updated_at: new Date().toISOString(),
            })
            .eq('id', clientId);
        }
      } else {
        const { data: newClient } = await supabase
          .from('clients')
          .insert({
            email: clientEmail,
            company_name: payload.companyName || 'My Custom Project',
            phone: payload.contactPhone || '',
            ...(payload.billingState ? { billing_state: payload.billingState } : {}),
          })
          .select('id')
          .maybeSingle();
        clientId = newClient?.id;
      }
    } catch (clientErr) {
      console.warn('Client profile sync warning:', clientErr);
    }

    // 2. Capture any pending FDE lead discovery before marking matching intake_leads converted
    let autoCarriedLeadDiscovery: DiscoveryBrief | undefined;
    let sourceLeadRow: { id: string; discovery?: unknown; company_name?: string; contact_email?: string } | null = null;

    if (isAdmin && !existingScope && payload.sourceLeadId) {
      try {
        const leadRes = await supabase
          .from('intake_leads')
          .select('id, discovery, company_name, contact_email')
          .eq('id', payload.sourceLeadId)
          .maybeSingle();
        if (leadRes?.data) {
          sourceLeadRow = leadRes.data;
          autoCarriedLeadDiscovery = normalizeDiscovery(leadRes.data.discovery);
        }
      } catch {}
    }

    if (!existingScope && !payload.discovery && !autoCarriedLeadDiscovery) {
      try {
        const leadQuery = supabase
          .from('intake_leads')
          .select('id, discovery')
          .eq('contact_email', clientEmail);
        const withStatus =
          typeof (leadQuery as unknown as { in?: unknown }).in === 'function'
            ? (leadQuery as unknown as { in: (col: string, vals: string[]) => Record<string, unknown> }).in('status', ['new', 'draft'])
            : (leadQuery.eq('status', 'draft') as unknown as Record<string, unknown>);
        const withOrder =
          withStatus && typeof withStatus.order === 'function'
            ? (withStatus.order as (col: string, opts: { ascending: boolean }) => Record<string, unknown>)('created_at', { ascending: false })
            : withStatus;
        const withLimit =
          withOrder && typeof withOrder.limit === 'function'
            ? (withOrder.limit as (n: number) => Record<string, unknown>)(1)
            : withOrder;
        if (withLimit && typeof withLimit.maybeSingle === 'function') {
          const { data: pendingLead } = await (withLimit.maybeSingle as () => Promise<{ data?: { discovery?: unknown } | null }>)();
          const norm = normalizeDiscovery(pendingLead?.discovery);
          if (norm?.mode === 'fde') {
            autoCarriedLeadDiscovery = norm;
          }
        }
      } catch {}
    }

    const hasField = (camel: string, snake: string): boolean =>
      rawObj[camel] !== undefined || rawObj[snake] !== undefined;

    const existingStoredChecklist =
      existingStoredChecklistForSign;
    const existingChecklist = hasField('onboardingChecklist', 'onboarding_checklist')
      ? ((payload.onboardingChecklist || {}) as Record<string, unknown>)
      : existingScope
        ? existingStoredChecklist
        : {};
    const onboardingChecklistMerged: Record<string, unknown> = {
      ...existingChecklist,
      ...(payload.designReadiness ? { design_readiness: payload.designReadiness } : {}),
      ...(payload.hostingOwnership ? { hosting_ownership: payload.hostingOwnership } : {}),
      ...(payload.taxInvoicingPreference ? { tax_invoicing_preference: payload.taxInvoicingPreference } : {}),
      ...(payload.inspirationLinks ? { inspiration_links: payload.inspirationLinks } : {}),
    };
    if (payload.inspirationLinks === '') {
      delete onboardingChecklistMerged.inspiration_links;
    }

    const existingMeta = (existingScope?.metadata && typeof existingScope.metadata === 'object'
      ? existingScope.metadata
      : {}) as Record<string, unknown>;
    const rawIncomingMeta = (payload.metadata || {}) as Record<string, unknown>;
    const rawIncomingPromo =
      (rawIncomingMeta.promoCode as Partial<PromoDiscountInfo> | undefined) ??
      (rawIncomingMeta.appliedPromoCode as Partial<PromoDiscountInfo> | undefined) ??
      null;
    const rawExistingPromo =
      (existingMeta.promoCode as Partial<PromoDiscountInfo> | undefined) ??
      (existingMeta.appliedPromoCode as Partial<PromoDiscountInfo> | undefined) ??
      null;
    const incomingPromoCode =
      typeof rawIncomingPromo?.code === 'string'
        ? rawIncomingPromo.code.trim().toUpperCase()
        : isAdmin && !('promoCode' in rawIncomingMeta) && typeof rawExistingPromo?.code === 'string'
          ? rawExistingPromo.code.trim().toUpperCase()
          : '';

    const hasPaidMilestones = Boolean(
      existingScope?.deposit_paid || existingScope?.beta_paid || existingScope?.balance_paid
    );
    const existingHasAnySignature = Boolean(
      existingScope && (existingScope.signed_at || existingScope.sow_hash)
    );
    const isSignedOnly = Boolean(existingScope && !hasPaidMilestones && existingHasAnySignature);
    const shouldResetSignature = Boolean(payload.resetSignature && isSignedOnly);
    const lockedExisting = existingScope
      ? hasPaidMilestones || (isSignedOnly && !shouldResetSignature)
      : false;

    const persistedPaymentStructure =
      lockedExisting && existingScope?.payment_structure && !isAdmin
        ? normalizePaymentStructure(existingScope.payment_structure)
        : hasField('paymentStructure', 'payment_structure')
          ? normalizePaymentStructure(payload.paymentStructure)
          : normalizePaymentStructure(existingScope?.payment_structure || payload.paymentStructure);

    if (shouldResetSignature) {
      const checklistMutable = onboardingChecklistMerged as Record<string, unknown>;
      checklistMutable.sow_accepted = false;
      delete checklistMutable.signed_at;
      delete checklistMutable.signed_by_email;
    }

    // Only an authenticated owner's explicit acceptance signs an unsigned scope;
    // admins can opt in explicitly with signSow, and re-signing requires resetSignature.
    const shouldSignNow = Boolean(
      signOffRequested &&
        !hasPaidMilestones &&
        (shouldResetSignature || !existingHasAnySignature) &&
        (!isAdmin || payload.signSow === true)
    );

    let verifiedCostINR = 0;
    let verifiedCostUSD = 0;
    let resolvedCatalogVersion: number | undefined;
    let pricingSnapshot: PricingSnapshot | null = null;
    let validatedPromo: PromoDiscountInfo | null = null;
    let promoWarning: string | null = null;

    const normalizeList = (arr: unknown): string[] =>
      Array.isArray(arr) ? arr.map((x) => String(x).trim().toLowerCase()).sort() : [];

    const existingEngine = String(existingScope?.base_engine || '').trim().toLowerCase();
    const incomingEngine = String(payload.baseEngineTitle || existingScope?.base_engine || '').trim().toLowerCase();
    const existingBrand = String(existingScope?.brand_asset || '').trim().toLowerCase();
    const incomingBrand = String(payload.brandAssetOption || existingScope?.brand_asset || '').trim().toLowerCase();
    const existingMaint = String(existingScope?.maintenance_plan || '').trim().toLowerCase();
    const incomingMaint = String(payload.maintenancePlan || existingScope?.maintenance_plan || '').trim().toLowerCase();
    const existingCurrency = String(existingScope?.currency || 'INR').toUpperCase();
    const incomingCurrency = String(payload.currency || existingCurrency).toUpperCase();
    const existingPromoCode = String(
      ((existingMeta.promoCode || existingMeta.appliedPromoCode) as { code?: string } | undefined)?.code || ''
    )
      .trim()
      .toUpperCase();

    const existingPaymentStructure = String(existingScope?.payment_structure || '');
    const incomingPaymentStructure = String(payload.paymentStructure || existingScope?.payment_structure || '');

    const commercialSelectionChanged = Boolean(
      existingScope &&
        ((hasField('baseEngineTitle', 'base_engine') && existingEngine && incomingEngine !== existingEngine) ||
          (hasField('selectedFeatures', 'features') &&
            JSON.stringify(normalizeList(payload.selectedFeatures || [])) !==
              JSON.stringify(normalizeList(Array.isArray(existingScope.features) ? existingScope.features : []))) ||
          (hasField('brandAssetOption', 'brand_asset') && existingBrand && incomingBrand !== existingBrand) ||
          (hasField('maintenancePlan', 'maintenance_plan') && existingMaint && incomingMaint !== existingMaint) ||
          (hasField('currency', 'currency') && existingScope.currency && incomingCurrency !== existingCurrency) ||
          (hasField('paymentStructure', 'payment_structure') &&
            existingPaymentStructure &&
            normalizePaymentStructure(existingPaymentStructure) !== normalizePaymentStructure(incomingPaymentStructure)) ||
          (hasField('metadata', 'metadata') && incomingPromoCode !== existingPromoCode))
    );

    const hasCommercialFieldsInRequest =
      hasField('baseEngineTitle', 'base_engine') ||
      hasField('selectedFeatures', 'features') ||
      hasField('brandAssetOption', 'brand_asset') ||
      hasField('maintenancePlan', 'maintenance_plan') ||
      hasField('paymentStructure', 'payment_structure') ||
      hasField('totalCostINR', 'total_cost_inr') ||
      hasField('totalCostUSD', 'total_cost_usd') ||
      hasField('metadata', 'metadata');
    const isUnlockedDiscoveryOnlyUpdate =
      !lockedExisting &&
      Boolean(existingScope) &&
      hasField('discovery', 'discovery') &&
      !hasCommercialFieldsInRequest;
    const hasIncomingPriceOverride =
      hasField('totalCostINR', 'total_cost_inr') || hasField('totalCostUSD', 'total_cost_usd');
    const isAdminLinkedPilotPriceUpdate =
      isAdmin && Boolean(existingScope?.parent_scope_id) && hasIncomingPriceOverride;
    const isPreservingLinkedPilotPricing =
      !lockedExisting &&
      Boolean(existingScope?.parent_scope_id) &&
      !commercialSelectionChanged &&
      !isAdminLinkedPilotPriceUpdate;

    if (lockedExisting && existingScope) {
      const commercialMutationAttempted =
        (hasPaidMilestones && Boolean(payload.resetSignature)) || commercialSelectionChanged;

      if (commercialMutationAttempted && !isAdmin) {
        return NextResponse.json(
          {
            error:
              'This scope is signed or deposit-paid. Commercial modifications require an approved Change Order.',
          },
          { status: 409 }
        );
      }

      verifiedCostINR = Number(existingScope.total_cost_inr) || 0;
      verifiedCostUSD = Number(existingScope.total_cost_usd) || 0;
      resolvedCatalogVersion =
        typeof existingScope.catalog_version === 'number' ? existingScope.catalog_version : undefined;
      pricingSnapshot = (existingScope.pricing_snapshot as PricingSnapshot | null) || null;
      validatedPromo =
        ((existingMeta.promoCode || existingMeta.appliedPromoCode) as PromoDiscountInfo | undefined) || null;
    } else if ((isUnlockedDiscoveryOnlyUpdate || isPreservingLinkedPilotPricing) && existingScope) {
      verifiedCostINR = Number(existingScope.total_cost_inr) || 0;
      verifiedCostUSD = Number(existingScope.total_cost_usd) || 0;
      resolvedCatalogVersion =
        typeof existingScope.catalog_version === 'number' ? existingScope.catalog_version : undefined;
      pricingSnapshot = (existingScope.pricing_snapshot as PricingSnapshot | null) || null;
      validatedPromo =
        ((existingMeta.promoCode || existingMeta.appliedPromoCode) as PromoDiscountInfo | undefined) || null;
    } else {
      const catalog = await getActivePricingCatalog();
      const currency = payload.currency === 'USD' ? 'USD' : 'INR';

      const effectiveFeatures =
        Array.isArray(payload.selectedFeatures) && payload.selectedFeatures.length > 0
          ? payload.selectedFeatures
          : isAdmin && !Array.isArray(rawObj.selectedFeatures) && Array.isArray(existingScope?.features)
            ? existingScope.features
            : payload.selectedFeatures || [];
      const effectiveBrandAsset =
        payload.brandAssetOption || (isAdmin ? existingScope?.brand_asset : undefined);
      const effectiveMaintenancePlan =
        payload.maintenancePlan || (isAdmin ? existingScope?.maintenance_plan : undefined);

      const hasIncomingINR =
        rawObj.totalCostINR !== undefined || rawObj.total_cost_inr !== undefined;
      const hasIncomingUSD =
        rawObj.totalCostUSD !== undefined || rawObj.total_cost_usd !== undefined;
      // Client-submitted totals are untrusted; only admins may set an explicit
      // credited/pilot override. Non-admin totals come solely from the catalog.
      const fallbackINR = isAdmin
        ? hasIncomingINR
          ? Number(payload.totalCostINR) || 0
          : existingScope
            ? Number(existingScope.total_cost_inr) || 0
            : 0
        : 0;
      const fallbackUSD = isAdmin
        ? hasIncomingUSD
          ? Number(payload.totalCostUSD) || 0
          : existingScope
            ? Number(existingScope.total_cost_usd) || 0
            : 0
        : 0;

      // First compute post-bundle subtotal without promo so client cannot forge discount amounts
      const grossCanonical = recalculateCanonicalScopeQuote(
        {
          baseEngineTitle: payload.baseEngineTitle,
          selectedFeatures: effectiveFeatures,
          brandAssetOption: effectiveBrandAsset,
          maintenancePlan: effectiveMaintenancePlan,
          paymentStructure: persistedPaymentStructure,
          promoCode: null,
          fallbackINR,
          fallbackUSD,
        },
        catalog
      );

      if (!grossCanonical.matched && !isAdmin) {
        return NextResponse.json(
          {
            error:
              'Unrecognized base engine. Please select a valid engine from the current pricing catalog.',
            code: 'PRICING_CATALOG_MISMATCH',
          },
          { status: 400 }
        );
      }

      if (incomingPromoCode) {
        const postBundleSubtotal =
          currency === 'USD'
            ? (grossCanonical.grossTotalUSD ?? grossCanonical.totalUSD)
            : (grossCanonical.grossTotalINR ?? grossCanonical.totalINR);
        const promoValidation = await validatePromoCodeServer({
          code: incomingPromoCode,
          currency,
          subtotal: postBundleSubtotal,
        });
        if (promoValidation.valid) {
          validatedPromo = promoValidation.promo;
        } else {
          promoWarning = promoValidation.error;
        }
      }

      const canonical = recalculateCanonicalScopeQuote(
        {
          baseEngineTitle: payload.baseEngineTitle,
          selectedFeatures: effectiveFeatures,
          brandAssetOption: effectiveBrandAsset,
          maintenancePlan: effectiveMaintenancePlan,
          paymentStructure: persistedPaymentStructure,
          promoCode: validatedPromo,
          fallbackINR,
          fallbackUSD,
        },
        catalog
      );

      // Allow admin creating or updating a linked pilot scope (parent_scope_id) to record the credited pilot fee directly
      const isAdminLinkedPilotOverride =
        isAdmin && Boolean(!existingScope ? payload.parentScopeId : existingScope.parent_scope_id);
      verifiedCostINR =
        isAdminLinkedPilotOverride && hasIncomingINR
          ? fallbackINR
          : canonical.matched
            ? canonical.totalINR
            : fallbackINR;
      verifiedCostUSD =
        isAdminLinkedPilotOverride && hasIncomingUSD
          ? fallbackUSD
          : canonical.matched
            ? canonical.totalUSD
            : fallbackUSD;
      resolvedCatalogVersion = typeof catalog.version === 'number' && catalog.version > 0 ? catalog.version : undefined;
      if (canonical.quote) {
        pricingSnapshot = buildPricingSnapshot(canonical.quote, {
          catalogVersion: catalog.version ?? 0,
          catalogChecksum: catalog.checksum,
        });
      }

    }

    const CLIENT_WRITABLE_METADATA_KEYS = new Set([
      'chatSessionId',
      'chatTranscript',
      'promoCode',
      'currency',
      'selectedCurrency',
      'clientNotes',
      'additionalNotes',
      'targetBudget',
      'phase2Notes',
      'source',
      'referrer',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'goalArchetype',
      'goalTitle',
      'quickServiceIds',
      'serviceMode',
      'isQuickService',
      'brandStyle',
      'designReferences',
      'companyWebsite',
      'siteUrl',
      'billingState',
    ]);

    const filteredIncomingMeta: Record<string, unknown> = isAdmin
      ? rawIncomingMeta
      : Object.fromEntries(
          Object.entries(rawIncomingMeta).filter(([key]) => CLIENT_WRITABLE_METADATA_KEYS.has(key))
        );

    const serverOwnedExistingMeta: Record<string, unknown> = isAdmin
      ? {}
      : Object.fromEntries(
          Object.entries(existingMeta).filter(([key]) => !CLIENT_WRITABLE_METADATA_KEYS.has(key))
        );

    const sanitizedMetadata: Record<string, unknown> = {
      ...(lockedExisting || isAdmin || isUnlockedDiscoveryOnlyUpdate || isPreservingLinkedPilotPricing
        ? existingMeta
        : {}),
      ...filteredIncomingMeta,
      ...serverOwnedExistingMeta,
      ...((payload.chatSessionId || typeof rawObj.chatSessionId === 'string')
        ? { chatSessionId: payload.chatSessionId || rawObj.chatSessionId }
        : {}),
      ...((payload.chatTranscript || Array.isArray(rawObj.chatTranscript))
        ? { chatTranscript: payload.chatTranscript || rawObj.chatTranscript }
        : {}),
    };
    delete sanitizedMetadata.appliedPromoCode;
    if (validatedPromo) {
      sanitizedMetadata.promoCode = validatedPromo;
    } else if (!isAdmin || incomingPromoCode || 'promoCode' in rawIncomingMeta) {
      delete sanitizedMetadata.promoCode;
    }
    if (!isAdmin && existingScope?.parent_scope_id) {
      if ('convertedFromDiagnosis' in existingMeta) {
        sanitizedMetadata.convertedFromDiagnosis = existingMeta.convertedFromDiagnosis;
      }
      if ('auditFeeCreditApplied' in existingMeta) {
        sanitizedMetadata.auditFeeCreditApplied = existingMeta.auditFeeCreditApplied;
      }
    }

    // ── Discovery Brief state machine & permission guard ─────────────────────
    const existingDiscovery = normalizeDiscovery(
      (existingScope as Record<string, unknown> | null)?.discovery
    );
    const hasIncomingDiscovery = hasField('discovery', 'discovery') && payload.discovery !== undefined;
    let nextDiscovery: DiscoveryBrief | undefined;
    let shouldNotifyAdminDiscoveryConfirmed = false;
    let shouldNotifyClientDiagnosisReady = false;
    let shouldNotifyClientFdePhaseChanged = false;
    let prevFdePhase = existingDiscovery?.phase || 'diagnosis';

    if (hasIncomingDiscovery && payload.discovery) {
      const incoming = payload.discovery;
      const nowIso = new Date().toISOString();
      const rawDiscoveryObj =
        rawObj.discovery && typeof rawObj.discovery === 'object' && !Array.isArray(rawObj.discovery)
          ? (rawObj.discovery as Record<string, unknown>)
          : {};

      if (isAdmin) {
        const mergedAdmin: DiscoveryBrief = existingDiscovery
          ? {
              ...existingDiscovery,
              mode: 'mode' in rawDiscoveryObj ? incoming.mode : existingDiscovery.mode,
              phase: 'phase' in rawDiscoveryObj ? incoming.phase : existingDiscovery.phase,
              status: 'status' in rawDiscoveryObj ? incoming.status : existingDiscovery.status,
              problem_statement:
                'problem_statement' in rawDiscoveryObj
                  ? incoming.problem_statement
                  : existingDiscovery.problem_statement,
              current_workflow:
                'current_workflow' in rawDiscoveryObj
                  ? incoming.current_workflow
                  : existingDiscovery.current_workflow,
              systems: 'systems' in rawDiscoveryObj ? incoming.systems : existingDiscovery.systems,
              stakeholders:
                'stakeholders' in rawDiscoveryObj
                  ? incoming.stakeholders
                  : existingDiscovery.stakeholders,
              success_metrics:
                'success_metrics' in rawDiscoveryObj
                  ? incoming.success_metrics
                  : existingDiscovery.success_metrics,
              unknowns:
                'unknowns' in rawDiscoveryObj ? incoming.unknowns : existingDiscovery.unknowns,
              assumptions:
                'assumptions' in rawDiscoveryObj
                  ? incoming.assumptions
                  : existingDiscovery.assumptions,
              out_of_scope:
                'out_of_scope' in rawDiscoveryObj
                  ? incoming.out_of_scope
                  : existingDiscovery.out_of_scope,
              ...('desired_outcome' in rawDiscoveryObj && incoming.desired_outcome
                ? { desired_outcome: incoming.desired_outcome }
                : {}),
              ...('diagnosis_summary' in rawDiscoveryObj && incoming.diagnosis_summary
                ? { diagnosis_summary: incoming.diagnosis_summary }
                : {}),
              ...('root_cause' in rawDiscoveryObj && incoming.root_cause
                ? { root_cause: incoming.root_cause }
                : {}),
              ...('options' in rawDiscoveryObj && incoming.options?.length
                ? { options: incoming.options }
                : {}),
              ...('pilot_recommendation' in rawDiscoveryObj && incoming.pilot_recommendation
                ? { pilot_recommendation: incoming.pilot_recommendation }
                : {}),
              ...('evidence_links' in rawDiscoveryObj && incoming.evidence_links?.length
                ? { evidence_links: incoming.evidence_links }
                : {}),
              ...(incoming.diagnosis_ready_at
                ? { diagnosis_ready_at: incoming.diagnosis_ready_at }
                : existingDiscovery.diagnosis_ready_at
                  ? { diagnosis_ready_at: existingDiscovery.diagnosis_ready_at }
                  : {}),
              ...(incoming.confirmed_at
                ? { confirmed_at: incoming.confirmed_at }
                : existingDiscovery.confirmed_at
                  ? { confirmed_at: existingDiscovery.confirmed_at }
                  : {}),
              ...(incoming.confirmed_by_email
                ? { confirmed_by_email: incoming.confirmed_by_email }
                : existingDiscovery.confirmed_by_email
                  ? { confirmed_by_email: existingDiscovery.confirmed_by_email }
                  : {}),
              ...(incoming.pilot_scope_code
                ? { pilot_scope_code: incoming.pilot_scope_code }
                : existingDiscovery.pilot_scope_code
                  ? { pilot_scope_code: existingDiscovery.pilot_scope_code }
                  : {}),
              updated_at: nowIso,
            }
          : {
              ...incoming,
              updated_at: nowIso,
            };

        // Allow admin to intentionally clear optional fields (sent as '', [], or null)
        if ('desired_outcome' in rawDiscoveryObj && !incoming.desired_outcome) {
          delete mergedAdmin.desired_outcome;
        }
        if ('diagnosis_summary' in rawDiscoveryObj && !incoming.diagnosis_summary) {
          delete mergedAdmin.diagnosis_summary;
        }
        if ('root_cause' in rawDiscoveryObj && !incoming.root_cause) {
          delete mergedAdmin.root_cause;
        }
        if ('options' in rawDiscoveryObj && !incoming.options?.length) {
          delete mergedAdmin.options;
        }
        if ('pilot_recommendation' in rawDiscoveryObj && !incoming.pilot_recommendation) {
          delete mergedAdmin.pilot_recommendation;
        }
        if ('evidence_links' in rawDiscoveryObj && !incoming.evidence_links?.length) {
          delete mergedAdmin.evidence_links;
        }

        if (mergedAdmin.mode === 'fde') {
          const guardMissing = checkFdePhaseGuard(mergedAdmin, mergedAdmin.phase);
          if (guardMissing.length > 0) {
            return NextResponse.json(
              {
                error: `Cannot move FDE phase to '${mergedAdmin.phase}' until prerequisites are met.`,
                code: 'FDE_PHASE_GUARD',
                missing: guardMissing,
              },
              { status: 409 }
            );
          }
        }

        if (mergedAdmin.status === 'ready_for_review' && existingDiscovery?.status !== 'ready_for_review') {
          mergedAdmin.diagnosis_ready_at = mergedAdmin.diagnosis_ready_at || nowIso;
          shouldNotifyClientDiagnosisReady = true;
        }
        if (mergedAdmin.status === 'confirmed' && existingDiscovery?.status !== 'confirmed') {
          mergedAdmin.confirmed_at = mergedAdmin.confirmed_at || nowIso;
          mergedAdmin.confirmed_by_email = mergedAdmin.confirmed_by_email || sessionEmail;
        }
        if (
          existingScope &&
          existingDiscovery?.mode === 'fde' &&
          mergedAdmin.mode === 'fde' &&
          mergedAdmin.phase !== existingDiscovery.phase
        ) {
          prevFdePhase = existingDiscovery.phase;
          shouldNotifyClientFdePhaseChanged = true;
        }

        nextDiscovery = mergedAdmin;
      } else {
        // Non-admin (client owner) rules
        if (!existingScope || !existingDiscovery) {
          // New FDE intake submission
          if (incoming.mode === 'fde') {
            const minIssues = validateDiscoveryBrief(incoming, { enforceMinLengths: true });
            if (minIssues.length > 0) {
              return NextResponse.json(
                { error: minIssues.map((i) => `${i.field}: ${i.message}`).join(', '), issues: minIssues },
                { status: 400 }
              );
            }
            if (incoming.status === 'confirmed' || incoming.status === 'ready_for_review') {
              return NextResponse.json(
                {
                  error: 'Discovery brief cannot be confirmed before diagnosis findings are ready.',
                  code: 'DISCOVERY_NOT_READY',
                },
                { status: 409 }
              );
            }
            nextDiscovery = {
              mode: 'fde',
              phase: 'diagnosis',
              status: 'intake',
              problem_statement: incoming.problem_statement,
              current_workflow: incoming.current_workflow,
              ...(incoming.desired_outcome ? { desired_outcome: incoming.desired_outcome } : {}),
              ...(incoming.evidence_links?.length ? { evidence_links: incoming.evidence_links } : {}),
              systems: [],
              stakeholders: [],
              success_metrics: [],
              unknowns: [],
              assumptions: [],
              out_of_scope: [],
              updated_at: nowIso,
            };
          } else {
            nextDiscovery = {
              mode: 'productized',
              phase: 'diagnosis',
              status: 'intake',
              problem_statement: '',
              current_workflow: '',
              systems: [],
              stakeholders: [],
              success_metrics: [],
              unknowns: [],
              assumptions: [],
              out_of_scope: [],
              updated_at: nowIso,
            };
          }
        } else {
          const sameLinks = (a?: string[], b?: string[]): boolean =>
            JSON.stringify(a || []) === JSON.stringify(b || []);
          const coreEditedByClient =
            ('problem_statement' in rawDiscoveryObj &&
              incoming.problem_statement !== existingDiscovery.problem_statement) ||
            ('current_workflow' in rawDiscoveryObj &&
              incoming.current_workflow !== existingDiscovery.current_workflow) ||
            ('desired_outcome' in rawDiscoveryObj &&
              (incoming.desired_outcome || '') !== (existingDiscovery.desired_outcome || '')) ||
            ('evidence_links' in rawDiscoveryObj &&
              !sameLinks(incoming.evidence_links, existingDiscovery.evidence_links)) ||
            ('diagnosis_summary' in rawDiscoveryObj &&
              (incoming.diagnosis_summary || '') !== (existingDiscovery.diagnosis_summary || '')) ||
            ('root_cause' in rawDiscoveryObj &&
              (incoming.root_cause || '') !== (existingDiscovery.root_cause || '')) ||
            (Array.isArray(rawDiscoveryObj.success_metrics) &&
              JSON.stringify(incoming.success_metrics) !== JSON.stringify(existingDiscovery.success_metrics)) ||
            ('pilot_recommendation' in rawDiscoveryObj &&
              JSON.stringify(incoming.pilot_recommendation || null) !==
                JSON.stringify(existingDiscovery.pilot_recommendation || null));

          if (existingDiscovery.status === 'intake') {
            if ('status' in rawDiscoveryObj && (incoming.status === 'confirmed' || incoming.status === 'ready_for_review')) {
              return NextResponse.json(
                {
                  error: 'Discovery brief cannot be confirmed until diagnosis findings are marked ready for review.',
                  code: 'DISCOVERY_NOT_READY',
                },
                { status: 409 }
              );
            }
            const candidateIntake: DiscoveryBrief = {
              ...existingDiscovery,
              problem_statement:
                'problem_statement' in rawDiscoveryObj
                  ? incoming.problem_statement
                  : existingDiscovery.problem_statement,
              current_workflow:
                'current_workflow' in rawDiscoveryObj
                  ? incoming.current_workflow
                  : existingDiscovery.current_workflow,
              ...('desired_outcome' in rawDiscoveryObj && incoming.desired_outcome
                ? { desired_outcome: incoming.desired_outcome }
                : {}),
              ...('evidence_links' in rawDiscoveryObj && incoming.evidence_links?.length
                ? { evidence_links: incoming.evidence_links }
                : {}),
              updated_at: nowIso,
            };
            if ('desired_outcome' in rawDiscoveryObj && !incoming.desired_outcome) {
              delete candidateIntake.desired_outcome;
            }
            if ('evidence_links' in rawDiscoveryObj && !incoming.evidence_links?.length) {
              delete candidateIntake.evidence_links;
            }
            const minIssues = validateDiscoveryBrief(candidateIntake, { enforceMinLengths: true });
            if (minIssues.length > 0) {
              return NextResponse.json(
                { error: minIssues.map((i) => `${i.field}: ${i.message}`).join(', '), issues: minIssues },
                { status: 400 }
              );
            }
            nextDiscovery = candidateIntake;
          } else if (existingDiscovery.status === 'ready_for_review') {
            if ('status' in rawDiscoveryObj && incoming.status === 'intake') {
              return NextResponse.json(
                { error: 'Cannot revert discovery status to intake.', code: 'DISCOVERY_LOCKED' },
                { status: 409 }
              );
            }
            if (coreEditedByClient) {
              return NextResponse.json(
                {
                  error: 'Core brief and diagnosis findings are locked while under review. You can append unknowns, assumptions, or out-of-scope items.',
                  code: 'DISCOVERY_LOCKED',
                },
                { status: 409 }
              );
            }
            const confirmingNow = 'status' in rawDiscoveryObj && incoming.status === 'confirmed';
            nextDiscovery = {
              ...existingDiscovery,
              unknowns: normalizeStringList([...existingDiscovery.unknowns, ...incoming.unknowns], 20, 300),
              assumptions: normalizeStringList([...existingDiscovery.assumptions, ...incoming.assumptions], 20, 300),
              out_of_scope: normalizeStringList([...existingDiscovery.out_of_scope, ...incoming.out_of_scope], 20, 300),
              ...(confirmingNow
                ? { status: 'confirmed', confirmed_at: nowIso, confirmed_by_email: sessionEmail }
                : {}),
              updated_at: nowIso,
            };
            if (confirmingNow) {
              shouldNotifyAdminDiscoveryConfirmed = true;
            }
          } else {
            // confirmed: core fields locked, append-only union on unknowns/assumptions/out_of_scope
            if ('status' in rawDiscoveryObj && incoming.status !== 'confirmed') {
              return NextResponse.json(
                { error: 'Confirmed discovery brief cannot be reverted.', code: 'DISCOVERY_LOCKED' },
                { status: 409 }
              );
            }
            if (coreEditedByClient) {
              return NextResponse.json(
                {
                  error: 'Confirmed brief and findings are locked. Contact Prateek to change core fields, or append unknowns, assumptions, and out-of-scope items.',
                  code: 'DISCOVERY_LOCKED',
                },
                { status: 409 }
              );
            }
            nextDiscovery = {
              ...existingDiscovery,
              unknowns: normalizeStringList([...existingDiscovery.unknowns, ...incoming.unknowns], 20, 300),
              assumptions: normalizeStringList([...existingDiscovery.assumptions, ...incoming.assumptions], 20, 300),
              out_of_scope: normalizeStringList([...existingDiscovery.out_of_scope, ...incoming.out_of_scope], 20, 300),
              updated_at: nowIso,
            };
          }
        }
      }
    } else if (!existingScope && autoCarriedLeadDiscovery) {
      nextDiscovery = {
        ...autoCarriedLeadDiscovery,
        phase: isAdmin ? autoCarriedLeadDiscovery.phase : 'diagnosis',
        status: isAdmin ? autoCarriedLeadDiscovery.status : 'intake',
        updated_at: new Date().toISOString(),
      };
    }

    // 3. Target normalized `client_scopes` table
    const persistedBaseEngine =
      lockedExisting && existingScope?.base_engine
        ? existingScope.base_engine
        : payload.baseEngineTitle ||
          (existingScope?.base_engine && !hasField('baseEngineTitle', 'base_engine')
            ? existingScope.base_engine
            : 'Full-Stack Web Engine');
    const persistedFeatures =
      lockedExisting && Array.isArray(existingScope?.features)
        ? existingScope.features
        : !hasField('selectedFeatures', 'features') && Array.isArray(existingScope?.features)
          ? existingScope.features
          : payload.selectedFeatures || [];
    const persistedBrandAsset =
      lockedExisting && existingScope?.brand_asset
        ? existingScope.brand_asset
        : payload.brandAssetOption ||
          (existingScope?.brand_asset && !hasField('brandAssetOption', 'brand_asset')
            ? existingScope.brand_asset
            : undefined) ||
          'Standard';
    const persistedMaintenancePlan =
      lockedExisting && existingScope?.maintenance_plan
        ? existingScope.maintenance_plan
        : payload.maintenancePlan ||
          (existingScope?.maintenance_plan && !hasField('maintenancePlan', 'maintenance_plan')
            ? existingScope.maintenance_plan
            : undefined) ||
          'Self-Managed (30-Day Warranty)';
    const persistedCurrency =
      lockedExisting && existingScope?.currency
        ? existingScope.currency
        : payload.currency || existingScope?.currency || 'INR';
    // Signature state is derived exclusively server-side from a verified sign-off
    // action; client-supplied signedAt/signedByEmail/sowHash are never persisted.
    let persistedSignedAt: string | null | undefined;
    let persistedSignedByEmail: string | undefined;
    let computedSowHash: string | undefined;
    if (shouldSignNow) {
      const signingTimestamp = new Date().toISOString();
      persistedSignedAt = signingTimestamp;
      persistedSignedByEmail = sessionEmail;
      computedSowHash = crypto
        .createHash('sha256')
        .update(
          JSON.stringify({
            scope_code: scopeCode,
            client_email: clientEmail,
            base_engine: persistedBaseEngine,
            features: persistedFeatures,
            brand_asset: persistedBrandAsset,
            maintenance_plan: persistedMaintenancePlan,
            total_cost_inr: verifiedCostINR,
            total_cost_usd: verifiedCostUSD,
            currency: persistedCurrency,
            payment_structure: persistedPaymentStructure,
            signed_at: signingTimestamp,
            pricing_snapshot: pricingSnapshot,
          })
        )
        .digest('hex');
      onboardingChecklistMerged.sow_accepted = true;
      onboardingChecklistMerged.signed_at = signingTimestamp;
      onboardingChecklistMerged.signed_by_email = sessionEmail;
    } else if (shouldResetSignature) {
      persistedSignedAt = null;
      persistedSignedByEmail = '';
      computedSowHash = '';
      onboardingChecklistMerged.sow_accepted = false;
      delete onboardingChecklistMerged.signed_at;
      delete onboardingChecklistMerged.signed_by_email;
    } else if (existingScope?.signed_at) {
      persistedSignedAt = existingScope.signed_at;
      persistedSignedByEmail = existingScope.signed_by_email || undefined;
      computedSowHash = existingScope.sow_hash || undefined;
      if (onboardingChecklistMerged.sow_accepted === true || existingStoredChecklistForSign.sow_accepted === true) {
        onboardingChecklistMerged.sow_accepted = true;
        if ('signed_at' in onboardingChecklistMerged) {
          onboardingChecklistMerged.signed_at = persistedSignedAt;
        }
        if ('signed_by_email' in onboardingChecklistMerged) {
          onboardingChecklistMerged.signed_by_email = persistedSignedByEmail || '';
        }
      }
      // Preserve stored checklist shape on legacy signed scopes without SOW markers.
    } else {
      persistedSignedAt = undefined;
      persistedSignedByEmail = undefined;
      computedSowHash = undefined;
      // Unsigned scopes cannot self-assert SOW acceptance via checklist fields.
      if (onboardingChecklistMerged.sow_accepted === true) {
        onboardingChecklistMerged.sow_accepted = false;
      }
      delete onboardingChecklistMerged.signed_at;
      delete onboardingChecklistMerged.signed_by_email;
    }

    const scopeData: Record<string, unknown> = {
      scope_code: scopeCode,
      client_id: clientId,
      client_email: clientEmail,
      company_name:
        !hasField('companyName', 'company_name') && existingScope?.company_name
          ? existingScope.company_name
          : payload.companyName || sourceLeadRow?.company_name || 'My Custom Project',
      client_phone:
        !hasField('contactPhone', 'client_phone') && existingScope && typeof existingScope.client_phone === 'string'
          ? existingScope.client_phone
          : payload.contactPhone || '',
      base_engine: persistedBaseEngine,
      features: persistedFeatures,
      brand_asset: persistedBrandAsset,
      maintenance_plan: persistedMaintenancePlan,
      total_cost_inr: verifiedCostINR,
      total_cost_usd: verifiedCostUSD,
      currency: persistedCurrency,
      timeline:
        !hasField('timeline', 'timeline') && existingScope?.timeline
          ? existingScope.timeline
          : payload.timeline || 'Standard Turnaround',
      business_kpi:
        !hasField('businessKPI', 'business_kpi') && existingScope && typeof existingScope.business_kpi === 'string'
          ? existingScope.business_kpi
          : payload.businessKPI || '',
      payment_structure: persistedPaymentStructure,
      signed_at: persistedSignedAt,
      signed_by_email: persistedSignedByEmail,
      onboarding_checklist: onboardingChecklistMerged,
      sow_hash: computedSowHash,
      ...(resolvedCatalogVersion !== undefined ? { catalog_version: resolvedCatalogVersion } : {}),
      ...(pricingSnapshot ? { pricing_snapshot: pricingSnapshot } : {}),
      ...(nextDiscovery ? { discovery: nextDiscovery } : {}),
      metadata: sanitizedMetadata,
      updated_at: new Date().toISOString(),
    };

    if (isAdmin) {
      if (typeof rawObj.deliveryStage === 'string' && rawObj.deliveryStage) {
        scopeData.delivery_stage = rawObj.deliveryStage;
      }
      if (typeof rawObj.status === 'string' && rawObj.status) {
        scopeData.status = rawObj.status;
      }
      if (typeof rawObj.depositPaid === 'boolean') {
        scopeData.deposit_paid = rawObj.depositPaid;
      }
      if (typeof rawObj.betaPaid === 'boolean') {
        scopeData.beta_paid = rawObj.betaPaid;
      }
      if (typeof rawObj.balancePaid === 'boolean') {
        scopeData.balance_paid = rawObj.balancePaid;
      }
      if (typeof rawObj.isFullyPaid === 'boolean') {
        scopeData.is_fully_paid = rawObj.isFullyPaid;
      }
      if (typeof rawObj.maintenanceStatus === 'string') {
        scopeData.maintenance_status = rawObj.maintenanceStatus;
      }
      if (typeof rawObj.maintenanceSubscriptionId === 'string') {
        scopeData.maintenance_subscription_id = rawObj.maintenanceSubscriptionId;
      }
      if (typeof rawObj.maintenanceCurrentPeriodEnd === 'string') {
        scopeData.maintenance_current_period_end = rawObj.maintenanceCurrentPeriodEnd;
      }

      if (hasField('architectureDecisions', 'architecture_decisions')) {
        scopeData.architecture_decisions = payload.architectureDecisions;
      }
      if (hasField('serviceRegistry', 'service_registry')) {
        scopeData.service_registry = payload.serviceRegistry;
      }
      if (hasField('handoverPack', 'handover_pack')) {
        scopeData.handover_pack = payload.handoverPack;
      }
      if (hasField('validUntil', 'valid_until')) {
        scopeData.valid_until = payload.validUntil ?? null;
      }
      if (hasField('parentScopeId', 'parent_scope_id')) {
        scopeData.parent_scope_id = payload.parentScopeId ?? null;
      }
      if (hasField('blockerStatus', 'blocker_status') && payload.blockerStatus) {
        const incomingBlocker = payload.blockerStatus;
        if (incomingBlocker.state === 'clear') {
          scopeData.blocker_status = { state: 'clear' };
        } else {
          const prevBlockerRaw = (existingScope as Record<string, unknown> | null)?.blocker_status;
          const prevBlocker =
            prevBlockerRaw && typeof prevBlockerRaw === 'object' && !Array.isArray(prevBlockerRaw)
              ? (prevBlockerRaw as { state?: string; since?: string })
              : undefined;
          const wasClear = !prevBlocker || !prevBlocker.state || prevBlocker.state === 'clear';
          const since =
            !wasClear && typeof prevBlocker?.since === 'string' && prevBlocker.since
              ? prevBlocker.since
              : new Date().toISOString();
          const reason = incomingBlocker.reason?.trim();
          scopeData.blocker_status = {
            state: incomingBlocker.state,
            ...(reason ? { reason } : {}),
            since,
          };
        }
      }
    }

    let savedScopeId: string | undefined = existingScope?.id;
    const shouldRedeemPromoOnAdminDeposit = Boolean(
      isAdmin &&
        rawObj.depositPaid === true &&
        !existingScope?.deposit_paid &&
        validatedPromo?.code
    );

    if (existingScope) {
      // H10: claim the promo redemption before mutating the scope so a failed
      // redemption aborts with 409 and leaves the scope unpaid/untouched.
      if (shouldRedeemPromoOnAdminDeposit && validatedPromo && existingScope.id) {
        const redemption = await recordPromoRedemptionServer({
          supabaseClient: supabase,
          code: validatedPromo.code,
          scopeId: existingScope.id,
          scopeCode,
          clientEmail,
          currency: String(scopeData.currency || 'INR'),
          discountAmountINR: validatedPromo.discountAmountINR,
          discountAmountUSD: validatedPromo.discountAmountUSD,
          source: 'admin',
        });
        if (!redemption.redeemed) {
          return NextResponse.json(
            {
              error: 'Promo code is no longer available for redemption.',
              code: 'PROMO_NO_LONGER_VALID',
            },
            { status: 409 }
          );
        }
      }

      const { error: updateErr } = await supabase
        .from('client_scopes')
        .update(scopeData)
        .eq('scope_code', scopeCode);

      if (updateErr) {
        console.warn('Update client_scopes DB error:', updateErr);
        return NextResponse.json({ error: updateErr.message }, { status: 500 });
      }
    } else {
      const { data: insertedScope, error: insertErr } = await supabase
        .from('client_scopes')
        .insert({
          ...scopeData,
          status: 'Draft Proposal',
          delivery_stage: 'architecture',
          deposit_paid: false,
          beta_paid: false,
          balance_paid: false,
          is_fully_paid: false,
        })
        .select('id')
        .single();

      if (insertErr) {
        console.warn('Insert client_scopes DB error:', insertErr);
        return NextResponse.json({ error: insertErr.message }, { status: 500 });
      }

      // First-call deliverables upsert and promo redemption depend on this id.
      if (insertedScope?.id) {
        savedScopeId = String(insertedScope.id);
      }

      if (shouldRedeemPromoOnAdminDeposit && validatedPromo && savedScopeId) {
        const redemption = await recordPromoRedemptionServer({
          supabaseClient: supabase,
          code: validatedPromo.code,
          scopeId: savedScopeId,
          scopeCode,
          clientEmail,
          currency: String(scopeData.currency || 'INR'),
          discountAmountINR: validatedPromo.discountAmountINR,
          discountAmountUSD: validatedPromo.discountAmountUSD,
          source: 'admin',
        });
        if (!redemption.redeemed) {
          try {
            const delTable = supabase.from('client_scopes') as unknown as {
              delete?: () => { eq?: (col: string, val: unknown) => Promise<unknown> };
            };
            const delQuery = typeof delTable.delete === 'function' ? delTable.delete() : null;
            if (delQuery && typeof delQuery.eq === 'function') {
              await delQuery.eq('id', savedScopeId);
            }
          } catch {
            // Best-effort rollback of the uncommitted draft scope
          }
          return NextResponse.json(
            {
              error: 'Promo code is no longer available for redemption.',
              code: 'PROMO_NO_LONGER_VALID',
            },
            { status: 409 }
          );
        }
      }
    }

    // Mark matching intake_leads draft/new row(s) as converted only on scope creation or explicit sourceLeadId, after scope write succeeds
    if (sourceLeadRow?.id || !existingScope) {
      try {
        if (sourceLeadRow?.id) {
          await supabase
            .from('intake_leads')
            .update({ status: 'converted' })
            .eq('id', sourceLeadRow.id);
        } else {
          const leadUpdate = supabase
            .from('intake_leads')
            .update({ status: 'converted' })
            .eq('contact_email', clientEmail);
          if (typeof (leadUpdate as unknown as { in?: unknown }).in === 'function') {
            await (leadUpdate as unknown as { in: (col: string, vals: string[]) => Promise<unknown> }).in('status', ['new', 'draft']);
          } else {
            await leadUpdate.eq('status', 'draft');
          }
        }
      } catch {}
    }

    // If admin provided deliverables in payload, upsert into project_deliverables
    // preserving omitted URL columns (e.g., signoff_pdf_url) on partial saves.
    if (isAdmin && rawObj.deliverables && typeof rawObj.deliverables === 'object' && savedScopeId) {
      try {
        const deliv = rawObj.deliverables as Record<string, unknown>;
        let existingDeliv: Record<string, string | null | undefined> | null = null;
        const delivTable = supabase.from('project_deliverables') as unknown as {
          select?: (cols: string) => {
            eq: (col: string, val: string) => {
              maybeSingle?: () => Promise<{
                data: Record<string, string | null | undefined> | null;
                error?: unknown;
              }>;
            };
          };
          upsert: (
            values: Record<string, unknown>,
            opts?: Record<string, unknown>
          ) => Promise<{ error?: { message?: string } | null } | undefined>;
        };

        if (typeof delivTable.select === 'function') {
          const chain = delivTable
            .select('staging_url, production_url, github_repo, figma_url, signoff_pdf_url')
            .eq('scope_id', savedScopeId);
          if (chain && typeof chain.maybeSingle === 'function') {
            const { data: existingRow } = await chain.maybeSingle();
            existingDeliv = existingRow ?? null;
          }
        }

        const pickDelivField = (
          key: 'staging_url' | 'production_url' | 'github_repo' | 'figma_url' | 'signoff_pdf_url'
        ): string => {
          if (typeof deliv[key] === 'string') return deliv[key] as string;
          if (existingDeliv && typeof existingDeliv[key] === 'string') return existingDeliv[key] as string;
          return '';
        };

        const upsertRes = await delivTable.upsert(
          {
            scope_id: savedScopeId,
            staging_url: pickDelivField('staging_url'),
            production_url: pickDelivField('production_url'),
            github_repo: pickDelivField('github_repo'),
            figma_url: pickDelivField('figma_url'),
            signoff_pdf_url: pickDelivField('signoff_pdf_url'),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'scope_id' }
        );
        if (upsertRes?.error) {
          console.warn('Admin deliverables upsert DB error:', upsertRes.error);
        }
      } catch (delivErr) {
        console.warn('Admin deliverables upsert warning:', delivErr);
      }
    }

    // Determine whether to fire admin email notification (avoid spamming on individual checklist toggles)
    const wasChecklistComplete = existingScope
      ? isOnboardingChecklistComplete({
          ...existingScope,
          onboarding_checklist: (existingScope.onboarding_checklist || {}) as Record<string, boolean | string>,
        } as unknown as ClientScope)
      : false;
    const nowChecklistComplete = isOnboardingChecklistComplete({
      ...scopeData,
      onboarding_checklist: onboardingChecklistMerged as Record<string, boolean | string>,
    } as unknown as ClientScope);

    if (!wasChecklistComplete && nowChecklistComplete) {
      const summaryLines = Object.entries(onboardingChecklistMerged)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join('\n');
      sendAdminOnboardingCompletedNotification({
        scopeCode,
        companyName: String(scopeData.company_name),
        clientEmail,
        checklistSummary: summaryLines,
      }).catch((err) => console.warn('Failed to send onboarding completion notification:', err));
    } else {
      const isNewScope = !existingScope;
      const isCommercialChange =
        existingScope &&
        (existingScope.base_engine !== scopeData.base_engine ||
          Number(existingScope.total_cost_inr) !== Number(scopeData.total_cost_inr) ||
          (!existingScope.signed_at && Boolean(scopeData.signed_at)));

      if (isNewScope || isCommercialChange) {
        sendAdminScopeSavedNotification({
          scopeCode,
          companyName: String(scopeData.company_name),
          clientEmail,
          baseEngineTitle: String(scopeData.base_engine),
          totalCostINR: Number(scopeData.total_cost_inr),
          totalCostUSD: Number(scopeData.total_cost_usd),
        }).catch((err) => console.warn('Failed to send admin scope saved notification:', err));
      }
    }

    // Dispatch stage advancement alert to client if operator transitioned delivery stage
    const previousDeliveryStage = (existingScope?.delivery_stage || 'architecture').toLowerCase();
    const newDeliveryStage = (typeof rawObj.deliveryStage === 'string' ? rawObj.deliveryStage : '').toLowerCase();
    const isStageAdvanced = isAdmin && Boolean(newDeliveryStage) && newDeliveryStage !== previousDeliveryStage;

    if (isStageAdvanced && (await shouldSendClientEmail(clientEmail, 'milestone_email'))) {
      const deliv = (rawObj.deliverables && typeof rawObj.deliverables === 'object')
        ? (rawObj.deliverables as Record<string, unknown>)
        : {};
      sendClientMilestoneStageAdvancedNotification({
        clientEmail,
        companyName: String(scopeData.company_name || existingScope?.company_name || scopeCode),
        scopeCode,
        previousStage: previousDeliveryStage,
        newStage: newDeliveryStage,
        stagingUrl: typeof deliv.staging_url === 'string' ? deliv.staging_url : undefined,
        productionUrl: typeof deliv.production_url === 'string' ? deliv.production_url : undefined,
        githubRepo: typeof deliv.github_repo === 'string' ? deliv.github_repo : undefined,
      }).catch((err) => console.warn('Failed to send stage advancement notification:', err));
    }

    if (shouldNotifyAdminDiscoveryConfirmed && nextDiscovery) {
      sendAdminDiscoveryBriefConfirmedNotification({
        scopeCode,
        companyName: String(scopeData.company_name || existingScope?.company_name || scopeCode),
        clientEmail,
        pilotDecision: nextDiscovery.pilot_recommendation?.decision,
        summary: nextDiscovery.pilot_recommendation?.summary,
      }).catch((err) => console.warn('Failed to send discovery confirmed notification:', err));
    }

    if (shouldNotifyClientDiagnosisReady && nextDiscovery && (await shouldSendClientEmail(clientEmail, 'milestone_email'))) {
      sendClientDiagnosisReadyNotification({
        clientEmail,
        companyName: String(scopeData.company_name || existingScope?.company_name || scopeCode),
        scopeCode,
        diagnosisSummary: nextDiscovery.diagnosis_summary,
        pilotDecision: nextDiscovery.pilot_recommendation?.decision,
      }).catch((err) => console.warn('Failed to send diagnosis ready notification:', err));
    }

    if (shouldNotifyClientFdePhaseChanged && nextDiscovery && (await shouldSendClientEmail(clientEmail, 'milestone_email'))) {
      sendClientFdePhaseAdvancedNotification({
        clientEmail,
        companyName: String(scopeData.company_name || existingScope?.company_name || scopeCode),
        scopeCode,
        previousPhase: prevFdePhase,
        newPhase: nextDiscovery.phase,
      }).catch((err) => console.warn('Failed to send FDE phase changed notification:', err));
    }

    return NextResponse.json({
      success: true,
      message: 'Scope brief persisted successfully.',
      ...(promoWarning ? { promoWarning } : {}),
      scope: {
        id: savedScopeId || `scope-${scopeCode}`,
        scope_code: scopeCode,
        total_cost_inr: verifiedCostINR,
        total_cost_usd: verifiedCostUSD,
        signed_at: scopeData.signed_at ?? null,
        signed_by_email: scopeData.signed_by_email ?? '',
        sow_hash: scopeData.sow_hash ?? '',
        ...(payload.billingState ? { billing_state: payload.billingState } : {}),
        metadata: sanitizedMetadata,
        ...(nextDiscovery ? { discovery: nextDiscovery } : existingDiscovery ? { discovery: existingDiscovery } : {}),
        ...(scopeData.parent_scope_id !== undefined
          ? { parent_scope_id: scopeData.parent_scope_id }
          : (existingScope as Record<string, unknown> | null)?.parent_scope_id !== undefined
            ? { parent_scope_id: (existingScope as Record<string, unknown>).parent_scope_id }
            : {}),
        ...(resolvedCatalogVersion !== undefined ? { catalog_version: resolvedCatalogVersion } : {}),
        ...(pricingSnapshot ? { pricing_snapshot: pricingSnapshot } : {}),
      },
    });
  } catch (err: unknown) {
    console.error('Save Scope API error:', err);
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Internal Server Error' }, { status: 500 });
  }
}