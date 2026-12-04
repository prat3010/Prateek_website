import { describe, expect, it, vi, beforeEach } from 'vitest';
import questionnaireDefaults from '@/data/intakeQuestionnaireDefaults.json';
import retrieverPricing from '@/data/retrieverPricing.json';
import {
  buildPricingSnapshot,
  calcQuote,
  calculateChangeOrderDelta,
  matchMaintenancePlan,
  mergeChangeOrderIntoScope,
  recalculateCanonicalScopeQuote,
  validatePricingCatalog,
} from '@/lib/pricing';
import {
  buildCanonicalSubscriptionPlans,
  clearPlanIdCache,
  resolveOrCreateRazorpayPlanId,
  resolvePlanSpec,
} from '@/lib/subscriptionPlans';
import type {
  BaseEngineItem,
  BrandAssetOption,
  FeatureItem,
  MaintenancePlanOption,
} from '@/data/resume';

describe('validatePricingCatalog', () => {
  it('accepts canonical intakeQuestionnaireDefaults.json', () => {
    const res = validatePricingCatalog(questionnaireDefaults);
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it('rejects duplicate IDs, negative prices, and broken dependsOn / recommendedEngineId', () => {
    const broken = structuredClone(questionnaireDefaults);
    broken.engines.push({ ...broken.engines[0] });
    broken.features[0].priceINR = -100;
    broken.features[0].dependsOn = ['nonexistent_mod'];
    broken.goals[0].recommendedEngineId = 'nonexistent_engine';

    const res = validatePricingCatalog(broken);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('duplicate id'))).toBe(true);
    expect(res.errors.some((e) => e.includes('invalid priceINR'))).toBe(true);
    expect(res.errors.some((e) => e.includes('unknown dependsOn'))).toBe(true);
    expect(res.errors.some((e) => e.includes('unknown recommendedEngineId'))).toBe(true);
  });
});

describe('buildPricingSnapshot & calculateChangeOrderDelta', () => {
  it('builds a complete snapshot and computes net CO delta using snapshot unit prices', () => {
    const quote = calcQuote(
      questionnaireDefaults.engines as BaseEngineItem[],
      questionnaireDefaults.features as FeatureItem[],
      questionnaireDefaults.brandAssets as BrandAssetOption[],
      questionnaireDefaults.maintenancePlans as MaintenancePlanOption[],
      {
        engineId: 'landing',
        featureIds: ['auth', 'email'],
        brandAssetId: 'none',
        maintenancePlanId: 'basic',
      },
      'INR'
    );

    const snapshot = buildPricingSnapshot(quote, {
      catalogVersion: 2,
      catalogChecksum: 'abc123',
    });

    expect(snapshot.catalogVersion).toBe(2);
    expect(snapshot.engine?.id).toBe('landing');
    expect(snapshot.features).toHaveLength(2);
    expect(snapshot.netTotalINR).toBe(quote.netTotalINR);

    // Simulate live catalog doubling price of already-contracted 'auth' feature
    const inflatedCatalog = structuredClone(questionnaireDefaults);
    const authFeat = inflatedCatalog.features.find((f) => f.id === 'auth')!;
    authFeat.priceINR = 99999;

    // Adding 'cms' (₹30,000) pushes feature count from 2 -> 3 (triggers 5% bundle discount on features)
    const delta = calculateChangeOrderDelta({
      baseEngineTitle: 'Landing Page Core Engine',
      currentFeatures: ['User Auth & Client Portal (Google/Magic Link)', 'Automated Email Workflows (Resend Transactional)'],
      addedFeatures: ['Headless Blog & CMS Content Management'],
      removedFeatures: [],
      snapshot,
      catalog: inflatedCatalog as unknown as Parameters<typeof calculateChangeOrderDelta>[0]['catalog'],
    });

    expect(delta.matched).toBe(true);
    expect(delta.matchedAddedIds).toEqual(['cms']);
    // Before: 30000 + 25000 + 15000 = 70000
    // After: 30000 + (25000 + 15000 + 30000) * 0.95 = 30000 + 66500 = 96500
    // Delta = 26500 (proves snapshot unit price 25000 for 'auth' was preserved, not 99999)
    expect(delta.deltaINR).toBe(26500);
  });

  it('accounts for removed features in net CO calculation', () => {
    const delta = calculateChangeOrderDelta({
      baseEngineTitle: 'Landing Page Core Engine',
      currentFeatures: ['User Auth & Client Portal (Google/Magic Link)', 'Headless Blog & CMS Content Management'],
      addedFeatures: ['Payment Gateway Integration (Razorpay)'], // +45,000
      removedFeatures: ['Headless Blog & CMS Content Management'], // -30,000
    });

    expect(delta.matched).toBe(true);
    expect(delta.deltaINR).toBe(15000);
  });
});

describe('subscriptionPlans derivation & Razorpay plan amount verification', () => {
  beforeEach(() => {
    clearPlanIdCache();
    vi.restoreAllMocks();
  });

  it('builds Care and Retriever plans dynamically from catalogs without hardcoded literals', () => {
    const plans = buildCanonicalSubscriptionPlans(
      questionnaireDefaults.maintenancePlans as MaintenancePlanOption[],
      retrieverPricing as Parameters<typeof buildCanonicalSubscriptionPlans>[1]
    );
    const basicPlan = questionnaireDefaults.maintenancePlans.find((m) => m.id === 'basic')!;
    expect(plans.care_basic_inr.amount).toBe(basicPlan.priceINR * 100);
    expect(plans.care_basic_usd.amount).toBe(basicPlan.priceUSD * 100);
    expect(plans.pro_inr.amount).toBe(599900);
    expect(plans.business_usd.amount).toBe(19900);

    expect(resolvePlanSpec('basic').planKey).toBe('care_basic_inr');
    expect(resolvePlanSpec('standard').planKey).toBe('care_standard_inr');
    expect(resolvePlanSpec('premium').planKey).toBe('care_premium_inr');
    expect(resolvePlanSpec('premium_usd').planKey).toBe('care_premium_usd');
  });

  it('ignores stale RAZORPAY_PLAN_* env override when Razorpay plan amount mismatches', async () => {
    vi.stubEnv('RAZORPAY_PLAN_CARE_BASIC_INR', 'plan_StaleOldPrice01');
    const spec = resolvePlanSpec('care_basic_inr');

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/v1/plans/plan_StaleOldPrice01')) {
        return new Response(
          JSON.stringify({
            id: 'plan_StaleOldPrice01',
            item: { amount: 100000, currency: 'INR' }, // Stale ₹1,000 instead of ₹5,000
          }),
          { status: 200 }
        );
      }
      if (url.includes('/v1/plans?count=100')) {
        return new Response(JSON.stringify({ items: [] }), { status: 200 });
      }
      if (url.endsWith('/v1/plans') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 'plan_FreshMatch5000' }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });

    const resolvedId = await resolveOrCreateRazorpayPlanId('care_basic_inr', spec, 'Basic abc');
    expect(resolvedId).toBe('plan_FreshMatch5000');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.razorpay.com/v1/plans',
      expect.objectContaining({ method: 'POST' })
    );
    vi.unstubAllEnvs();
  });

  it('rejects caller-supplied plan_[A-Za-z0-9]{14} ID whose Razorpay amount mismatches spec', async () => {
    const spec = resolvePlanSpec('care_standard_inr');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/v1/plans/plan_TamperedCheap1')) {
        return new Response(
          JSON.stringify({
            id: 'plan_TamperedCheap1',
            item: { amount: 100, currency: 'INR' }, // ₹1 instead of ₹10,000
          }),
          { status: 200 }
        );
      }
      if (url.includes('/v1/plans?count=100')) {
        return new Response(JSON.stringify({ items: [] }), { status: 200 });
      }
      if (url.endsWith('/v1/plans') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 'plan_VerifiedStd001' }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });

    const resolvedId = await resolveOrCreateRazorpayPlanId('plan_TamperedCheap1', spec, 'Basic abc');
    expect(resolvedId).toBe('plan_VerifiedStd001');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.razorpay.com/v1/plans/plan_TamperedCheap1',
      expect.anything()
    );
    vi.unstubAllEnvs();
  });
});

describe('Self-Managed care matching, Quick Service canonical snapshots & Change Order merging', () => {
  it('matches legacy Self-Managed (30-Day Warranty) string to the ₹0 self plan', () => {
    const matched = matchMaintenancePlan(
      'Self-Managed (30-Day Warranty)',
      questionnaireDefaults.maintenancePlans as MaintenancePlanOption[]
    );
    expect(matched?.id).toBe('self');
    expect(matched?.priceINR).toBe(0);
    expect(matched?.priceUSD).toBe(0);
  });

  it('computes quote, promo discount, and gross totals for Quick Services', () => {
    const res = recalculateCanonicalScopeQuote({
      baseEngineTitle: 'Quick Service: SEO Audit',
      selectedFeatures: ['seo_audit'],
      promoCode: {
        code: 'PRATEEQ10',
        discountType: 'percentage',
        discountValue: 10,
        discountAmountINR: 3000,
        discountAmountUSD: 40,
      },
    });
    expect(res.matched).toBe(true);
    expect(res.grossTotalINR).toBe(30000);
    expect(res.totalINR).toBe(27000);
    expect(res.quote?.netTotalINR).toBe(27000);
    expect(res.quote?.promoDiscount?.code).toBe('PRATEEQ10');
  });

  it('mergeChangeOrderIntoScope resolves transitive dependsOn and refreshes pricing_snapshot', () => {
    const merged = mergeChangeOrderIntoScope({
      scope: {
        base_engine: 'Landing Page Core Engine',
        features: ['Automated Email Workflows (Resend Transactional)'],
        brand_asset: 'I Have Everything Ready',
        maintenance_plan: 'Self-Managed (Complimentary 30-Day Warranty)',
        total_cost_inr: 45000,
        total_cost_usd: 550,
      },
      addedFeatures: ['Booking & Appointments Module'],
      removedFeatures: [],
      priceDeltaINR: 105000,
      priceDeltaUSD: 1320,
    });

    expect(merged.mergedFeatures).toEqual(
      expect.arrayContaining([
        'Automated Email Workflows (Resend Transactional)',
        'Booking & Appointments Module',
        'Payment Gateway Integration (Razorpay)',
        'User Auth & Client Portal (Google/Magic Link)',
      ])
    );
    expect(merged.nextSnapshot).not.toBeNull();
    expect(merged.nextTotalINR).toBeGreaterThan(45000);
  });
});
