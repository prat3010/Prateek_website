import { describe, expect, it } from 'vitest';
import questionnaireDefaults from '@/data/intakeQuestionnaireDefaults.json';
import {
  calcQuote,
  calcQuickServiceQuote,
  calculateChangeOrderDelta,
  formatMoney,
  formatPricePair,
  formatPromoEffectLabel,
  packageTotalForArchetype,
  packageTotals,
  resolveDefaultCurrency,
  resolveFeatureDependencies,
  findDependentFeatures,
  calcCascadeRemovalSavings,
  estimateScopeTimeline,
  estimateMonthlyThirdPartyCosts,
  checkTimelineFit,
  mergeChangeOrderIntoScope,
  recalculateCanonicalScopeQuote,
} from '@/lib/pricing';
import type { BaseEngineItem, FeatureItem, BrandAssetOption, MaintenancePlanOption } from '@/data/resume';

const { engines, features, brandAssets, maintenancePlans, goals } = questionnaireDefaults;

describe('formatting helpers', () => {
  it('formatMoney renders INR with Indian grouping', () => {
    expect(formatMoney(320000, 'INR')).toBe('₹3,20,000');
  });

  it('formatMoney renders USD plain', () => {
    expect(formatMoney(4350, 'USD')).toBe('$4,350');
  });

  it('formatPricePair orders by selected currency', () => {
    expect(formatPricePair(30000, 400, 'INR')).toBe('₹30,000 / $400');
    expect(formatPricePair(30000, 400, 'USD')).toBe('$400 / ₹30,000');
  });

  it('formatPricePair groups USD with thousands separators', () => {
    expect(formatPricePair(320000, 4350, 'INR')).toBe('₹3,20,000 / $4,350');
  });

  it('resolveDefaultCurrency maps geo region to currency', () => {
    expect(resolveDefaultCurrency('india')).toBe('INR');
    expect(resolveDefaultCurrency('global')).toBe('USD');
    expect(resolveDefaultCurrency(null)).toBe('INR');
  });
});

describe('engine and feature prices', () => {
  it('landing engine is ₹30,000 / $400', () => {
    const landing = engines.find((e) => e.id === 'landing') as BaseEngineItem;
    expect(landing.priceINR).toBe(30000);
    expect(landing.priceUSD).toBe(400);
  });

  it('multipage engine is ₹55,000 / $750', () => {
    const multipage = engines.find((e) => e.id === 'multipage') as BaseEngineItem;
    expect(multipage.priceINR).toBe(55000);
    expect(multipage.priceUSD).toBe(750);
  });

  it('saas engine is ₹1,75,000 / $2,400', () => {
    const saas = engines.find((e) => e.id === 'saas') as BaseEngineItem;
    expect(saas.priceINR).toBe(175000);
    expect(saas.priceUSD).toBe(2400);
  });

  it('RAG add-on is ₹1,25,000 / $1,700', () => {
    const rag = features.find((f) => f.id === 'ai_rag') as FeatureItem;
    expect(rag.priceINR).toBe(125000);
    expect(rag.priceUSD).toBe(1700);
  });

  it('commerce add-on is ₹75,000 / $1,000 and depends on payments + auth', () => {
    const commerce = features.find((f) => f.id === 'commerce') as FeatureItem;
    expect(commerce.priceINR).toBe(75000);
    expect(commerce.priceUSD).toBe(1000);
    expect(commerce.dependsOn).toEqual(['payments', 'auth']);
  });

  it.each([
    ['pwa', 35000, 450],
    ['i18n', 30000, 400],
    ['integrations', 40000, 550],
    ['video', 65000, 850],
  ] as const)('%s add-on is priced at ₹%i / $%i', (id, inr, usd) => {
    const mod = features.find((f) => f.id === id) as FeatureItem;
    expect(mod.priceINR).toBe(inr);
    expect(mod.priceUSD).toBe(usd);
  });
});

describe('resolveFeatureDependencies', () => {
  it('pulls transitive dependencies for a feature that needs others', () => {
    const deps = resolveFeatureDependencies(['commerce'], features);
    expect(deps).toEqual(['payments', 'auth']);
  });

  it('handles multi-level dependency chains', () => {
    const deps = resolveFeatureDependencies(['lms'], features);
    expect(deps).toContain('payments');
    expect(deps).toContain('auth');
  });

  it('returns nothing for a feature with no dependencies', () => {
    expect(resolveFeatureDependencies(['email'], features)).toEqual([]);
  });

  it('does not duplicate already-selected ids', () => {
    const deps = resolveFeatureDependencies(['commerce', 'payments'], features);
    expect(deps).toEqual(['auth']);
  });
});

describe('calcQuote', () => {
  const selection = {
    engineId: 'multipage',
    featureIds: ['email'],
    brandAssetId: 'copy',
    maintenancePlanId: 'standard',
  };

  it('totals engine + feature + brand in INR', () => {
    const quote = calcQuote(engines, features, brandAssets, maintenancePlans, selection, 'INR');
    expect(quote.enginePriceINR).toBe(55000);
    expect(quote.featuresPriceINR).toBe(15000);
    expect(quote.brandPriceINR).toBe(15000);
    expect(quote.totalINR).toBe(55000 + 15000 + 15000);
    expect(quote.total).toBe(quote.totalINR);
    expect(quote.currency).toBe('INR');
  });

  it('reports the same totals in USD', () => {
    const quote = calcQuote(engines, features, brandAssets, maintenancePlans, selection, 'USD');
    expect(quote.enginePriceUSD).toBe(750);
    expect(quote.featuresPriceUSD).toBe(200);
    expect(quote.brandPriceUSD).toBe(200);
    expect(quote.totalUSD).toBe(750 + 200 + 200);
    expect(quote.total).toBe(quote.totalUSD);
  });

  it('resolves maintenance plan and exposes maintenance price', () => {
    const quote = calcQuote(engines, features, brandAssets, maintenancePlans, selection, 'INR');
    expect(quote.maintenancePlan?.id).toBe('standard');
    expect(quote.maintenancePriceINR).toBe(10000);
    expect(quote.maintenancePriceUSD).toBe(140);
  });

  it('never includes brand in itemized totals when brand price is zero', () => {
    const noBrand = calcQuote(
      engines,
      features,
      brandAssets,
      maintenancePlans,
      { ...selection, brandAssetId: 'none' },
      'INR',
    );
    expect(noBrand.brandPriceINR).toBe(0);
    expect(noBrand.itemized.every((i) => i.priceINR > 0)).toBe(true);
  });
});

describe('goal archetype package totals', () => {
  const expected: Record<string, { inr: number; usd: number }> = {
    landing_page: { inr: 45000, usd: 600 },
    business_multipage: { inr: 70000, usd: 950 },
    ecommerce: { inr: 215000, usd: 2900 },
    booking_appointments: { inr: 190000, usd: 2600 },
    saas_app: { inr: 320000, usd: 4350 },
    lms_portal: { inr: 360000, usd: 4900 },
    crm_admin: { inr: 335000, usd: 4550 },
    ai_rag_app: { inr: 400000, usd: 5450 },
    standalone_chatbot: { inr: 140000, usd: 1900 },
  };

  it.each(Object.entries(expected))(
    'package total for %s is ₹%i / $%i',
    (goalId, totals) => {
      const goal = goals.find((g) => g.id === goalId)!;
      expect(packageTotalForArchetype(goal, engines, features, 'INR')).toBe(totals.inr);
      expect(packageTotalForArchetype(goal, engines, features, 'USD')).toBe(totals.usd);
    },
  );

  it('packageTotals returns one entry per goal', () => {
    const totals = packageTotals(goals, engines, features, 'INR');
    expect(totals).toHaveLength(goals.length);
    expect(new Set(totals.map((t) => t.goalId)).size).toBe(goals.length);
  });

  it('booking package total auto-includes the auth dependency of booking module', () => {
    const booking = goals.find((g) => g.id === 'booking_appointments')!;
    // multipage + booking + payments + email are compulsory; auth arrives via dependsOn.
    expect(packageTotalForArchetype(booking, engines, features, 'INR')).toBe(190000);
  });

  it('custom reference archetype stays engine-only', () => {
    const custom = goals.find((g) => g.id === 'custom');
    if (!custom) return;
    expect(packageTotalForArchetype(custom, engines, features, 'INR')).toBe(
      engines.find((e) => e.id === custom.recommendedEngineId)?.priceINR ?? 0,
    );
  });
});

describe('volume bundle discounts, promo codes, and deposit split', () => {
  it('applies 0% bundle discount for 1-2 features', () => {
    const quote = calcQuote(engines, features, brandAssets, maintenancePlans, {
      engineId: 'landing',
      featureIds: ['email', 'crm'],
      brandAssetId: 'none',
      maintenancePlanId: 'essential',
    }, 'INR');

    expect(quote.bundleDiscountPercent).toBe(0);
    expect(quote.bundleDiscountAmountINR).toBe(0);
    // Landing (30k) + Email (15k) + CRM (60k) = 105,000
    expect(quote.grossTotalINR).toBe(105000);
    expect(quote.netTotalINR).toBe(105000);
    expect(quote.depositINR).toBe(52500);
    expect(quote.balanceINR).toBe(52500);
  });

  it('applies 5% Growth Stack discount for 3-5 features', () => {
    const quote = calcQuote(engines, features, brandAssets, maintenancePlans, {
      engineId: 'multipage',
      featureIds: ['auth', 'admin', 'email'], // 3 features (25k + 75k + 15k = 115k)
      brandAssetId: 'none',
      maintenancePlanId: 'essential',
    }, 'INR');

    expect(quote.bundleDiscountPercent).toBe(5);
    // Features total = 115,000. 5% discount = 5,750
    expect(quote.bundleDiscountAmountINR).toBe(5750);
    // Gross = 55,000 + 115,000 = 170,000. Net = 170,000 - 5,750 = 164,250
    expect(quote.grossTotalINR).toBe(170000);
    expect(quote.netTotalINR).toBe(164250);
    expect(quote.depositINR).toBe(82125);
    expect(quote.balanceINR).toBe(82125);
  });

  it('applies 10% Full Suite discount for 6+ features', () => {
    const quote = calcQuote(engines, features, brandAssets, maintenancePlans, {
      engineId: 'saas',
      featureIds: ['auth', 'admin', 'payments', 'email', 'crm', 'ai_rag'], // 6 features
      brandAssetId: 'none',
      maintenancePlanId: 'essential',
    }, 'INR');

    expect(quote.bundleDiscountPercent).toBe(10);
    expect(quote.bundleDiscountAmountINR).toBeGreaterThan(0);
    expect(quote.netTotalINR).toBe(quote.grossTotalINR - quote.bundleDiscountAmountINR);
  });

  it('applies percentage promo code on top of bundle discount', () => {
    const quote = calcQuote(engines, features, brandAssets, maintenancePlans, {
      engineId: 'landing',
      featureIds: ['email', 'crm'],
      brandAssetId: 'none',
      maintenancePlanId: 'essential',
      promoCode: {
        code: 'PRATEEQ10',
        discountType: 'percentage',
        discountValue: 10,
        discountAmountINR: 0,
        discountAmountUSD: 0,
      },
    }, 'INR');

    // Gross = 105,000. 10% promo = 10,500. Net = 94,500
    expect(quote.grossTotalINR).toBe(105000);
    expect(quote.promoDiscountAmountINR).toBe(10500);
    expect(quote.netTotalINR).toBe(94500);
    expect(quote.depositINR).toBe(47250);
    expect(quote.balanceINR).toBe(47250);
  });
});

describe('findDependentFeatures (transitive BFS graph resolution)', () => {
  it('finds direct dependents (crm depends on auth)', () => {
    const selectedIds = ['auth', 'crm', 'email'];
    const dependents = findDependentFeatures('auth', selectedIds, features as FeatureItem[]);
    expect(dependents.map((d) => d.id)).toContain('crm');
    expect(dependents.map((d) => d.id)).not.toContain('email');
  });

  it('finds dependents of payments (commerce & booking depend on payments and auth)', () => {
    const selectedIds = ['auth', 'payments', 'commerce', 'booking', 'email'];
    const dependents = findDependentFeatures('payments', selectedIds, features as FeatureItem[]);
    const depIds = dependents.map((d) => d.id);
    expect(depIds).toContain('commerce');
    expect(depIds).toContain('booking');
    expect(depIds).not.toContain('email');
    expect(depIds).not.toContain('auth');
  });

  it('returns empty array if no selected feature depends on target', () => {
    const selectedIds = ['auth', 'email', 'pwa'];
    const dependents = findDependentFeatures('email', selectedIds, features as FeatureItem[]);
    expect(dependents).toEqual([]);
  });
});

describe('calcCascadeRemovalSavings', () => {
  it('calculates total savings correctly in INR and USD', () => {
    const targetId = 'auth';
    const dependentIds = ['admin'];
    const savings = calcCascadeRemovalSavings(targetId, dependentIds, features as FeatureItem[], 'INR');
    
    // Auth (25k / $350) + Admin (75k / $1000) = 100k / $1350
    expect(savings.totalSavingsINR).toBe(100000);
    expect(savings.totalSavingsUSD).toBe(1350);
    expect(savings.targetFeature?.id).toBe('auth');
    expect(savings.dependentFeatures.length).toBe(1);
    expect(savings.totalSavingsFormatted).toContain('₹1,00,000');
  });
});

describe('estimateScopeTimeline (Milestone 84 ML Parity)', () => {
  it('calculates realistic P50 and P90 bounds with risk buffer', () => {
    const res = estimateScopeTimeline(
      { engineId: 'landing', featureIds: [], brandAssetId: '', maintenancePlanId: '' },
      features as FeatureItem[]
    );

    expect(res.hoursP50).toBeGreaterThanOrEqual(10);
    expect(res.hoursP90).toBeGreaterThanOrEqual(res.hoursP50 * 1.15);
    expect(res.calendarDaysMax).toBeGreaterThanOrEqual(res.calendarDaysMin);
    expect(res.complexityIndex).toBeGreaterThanOrEqual(1.0);
    expect(res.complexityIndex).toBeLessThanOrEqual(5.0);
    expect(res.isFallback).toBe(true);
  });

  it('monotonically increases effort and complexity when adding complex features', () => {
    const simple = estimateScopeTimeline(
      { engineId: 'landing', featureIds: [], brandAssetId: '', maintenancePlanId: '' },
      features as FeatureItem[]
    );

    const complex = estimateScopeTimeline(
      {
        engineId: 'saas',
        featureIds: ['ai_rag', 'ai_voice_agent', 'auth', 'payments', 'admin'],
        brandAssetId: 'brand_complete',
        maintenancePlanId: 'care_enterprise',
      },
      features as FeatureItem[]
    );

    expect(complex.hoursP50).toBeGreaterThan(simple.hoursP50);
    expect(complex.hoursP90).toBeGreaterThan(simple.hoursP90);
    expect(complex.complexityIndex).toBeGreaterThan(simple.complexityIndex);
    expect(complex.calendarDaysMax).toBeGreaterThan(simple.calendarDaysMax);
    expect(complex.topEffortDrivers.length).toBeGreaterThan(0);
  });

  it('triggers risk factors when high-concurrency voice or multi-model RAG selected', () => {
    const voiceScope = estimateScopeTimeline(
      {
        engineId: 'saas',
        featureIds: ['ai_voice_agent', 'ai_rag'],
        brandAssetId: '',
        maintenancePlanId: '',
      },
      features as FeatureItem[]
    );

    expect(voiceScope.riskFactors.some((rf) => rf.includes('Voice AI') || rf.includes('WebRTC'))).toBe(true);
  });

  it('accurately accounts for functional modules (e.g. pwa, integrations) in hoursP50 and hoursP90', () => {
    const base = estimateScopeTimeline(
      { engineId: 'landing', featureIds: [], brandAssetId: '', maintenancePlanId: '' },
      features as FeatureItem[]
    );

    const withFunctional = estimateScopeTimeline(
      { engineId: 'landing', featureIds: ['pwa'], brandAssetId: '', maintenancePlanId: '' },
      features as FeatureItem[]
    );

    expect(withFunctional.hoursP50).toBeGreaterThan(base.hoursP50);
    expect(withFunctional.hoursP90).toBeGreaterThan(base.hoursP90);
    expect(withFunctional.topEffortDrivers.some((d) => d.category === 'Functional Module')).toBe(true);
  });

  it('applies real catalog brand IDs, categorizes migration as Database & Storage, and does not cap big builds at 3-4 weeks', () => {
    const readyEst = estimateScopeTimeline(
      { engineId: 'saas', featureIds: ['migration'], brandAssetId: 'ready' },
      features as FeatureItem[]
    );
    const copyEst = estimateScopeTimeline(
      { engineId: 'saas', featureIds: ['migration'], brandAssetId: 'copy' },
      features as FeatureItem[]
    );
    const scratchEst = estimateScopeTimeline(
      { engineId: 'saas', featureIds: ['migration'], brandAssetId: 'scratch' },
      features as FeatureItem[]
    );

    expect(readyEst.topEffortDrivers.some((d) => d.category === 'Database & Storage')).toBe(true);
    expect(copyEst.hoursP50).toBeGreaterThan(readyEst.hoursP50);
    expect(scratchEst.hoursP50).toBeGreaterThan(copyEst.hoursP50);
    expect(readyEst.confidenceScore).toBeLessThan(0.8);

    const megaEst = estimateScopeTimeline(
      {
        engineId: 'saas',
        featureIds: ['auth', 'admin', 'payments', 'commerce', 'lms', 'ai_rag', 'ai_voice_agent', 'ai_agents'],
        brandAssetId: 'scratch',
      },
      features as FeatureItem[]
    );
    expect(megaEst.calendarDaysMax).toBeGreaterThan(28);
    expect(megaEst.recommendedSprintWeeks).not.toBe('3 to 4 Weeks Sprint');

    const fit = checkTimelineFit('Fast-Track MVP (2–3 weeks)', megaEst);
    expect(fit.isTight).toBe(true);
    expect(fit.warning).toContain(megaEst.recommendedSprintWeeks);

    const costs = estimateMonthlyThirdPartyCosts('saas', ['ai_rag', 'ai_voice_agent']);
    expect(costs.totalMaxUSD).toBeGreaterThan(costs.totalMinUSD);
    expect(costs.items.some((i) => i.label.includes('Voice AI'))).toBe(true);
  });

  it('does not misclassify email as AI/RAG and classifies commerce under Payment & Commerce', () => {
    const emailEst = estimateScopeTimeline(
      { engineId: 'landing', featureIds: ['email'] },
      features as FeatureItem[]
    );
    expect(emailEst.topEffortDrivers.every((d) => d.category !== 'AI / RAG / Vector')).toBe(true);
    expect(emailEst.topEffortDrivers.some((d) => d.category === 'Functional Module' && d.addedHoursEstimate === 5)).toBe(true);

    const commerceEst = estimateScopeTimeline(
      { engineId: 'multipage', featureIds: ['commerce'] },
      features as FeatureItem[]
    );
    expect(commerceEst.topEffortDrivers.some((d) => d.category === 'Payment & Commerce' && d.addedHoursEstimate === 10)).toBe(true);
  });

  it('handles nullish fixed promo discount amounts without falling back to raw INR integers', () => {
    const q = calcQuote(
      engines as BaseEngineItem[],
      features as FeatureItem[],
      brandAssets as BrandAssetOption[],
      maintenancePlans as MaintenancePlanOption[],
      {
        engineId: 'landing',
        featureIds: ['email'],
        brandAssetId: 'none',
        maintenancePlanId: 'essential',
        promoCode: {
          code: 'ZERO_USD',
          discountType: 'fixed',
          discountValue: 5000,
          discountAmountINR: 5000,
          discountAmountUSD: 0,
        },
      },
      'USD'
    );

    // discountAmountUSD was explicitly 0, so it should be 0, not fall back to discountValue (5000)
    expect(q.promoDiscountAmountUSD).toBe(0);
    expect(q.promoDiscountAmountINR).toBe(5000);
  });

  it('computes 40/30/30 milestone split accurately with remainder-safe balance', () => {
    const q = calcQuote(
      engines as BaseEngineItem[],
      features as FeatureItem[],
      brandAssets as BrandAssetOption[],
      maintenancePlans as MaintenancePlanOption[],
      {
        engineId: 'saas',
        featureIds: ['auth', 'payments'],
        brandAssetId: 'none',
        maintenancePlanId: 'standard',
        paymentStructure: '40/30/30',
      },
      'INR'
    );

    expect(q.paymentStructure).toBe('40/30/30');
    expect(q.depositINR).toBe(Math.round(q.netTotalINR * 0.4));
    expect(q.betaINR).toBe(Math.round(q.netTotalINR * 0.3));
    expect(q.balanceINR).toBe(q.netTotalINR - q.depositINR - q.betaINR);
    expect(q.depositINR + q.betaINR + q.balanceINR).toBe(q.netTotalINR);
    expect(q.depositUSD + q.betaUSD + q.balanceUSD).toBe(q.netTotalUSD);
  });

  it('pins netTotal to ₹5 with fixed_price promo regardless of selected modules and preserves ₹3/₹2 50/50 split', () => {
    const fixedPricePromo = {
      code: 'TESTFIVE',
      discountType: 'fixed_price' as const,
      discountValue: 5,
      discountAmountINR: 0,
      discountAmountUSD: 0,
      promoCurrency: 'INR' as const,
    };

    const q = calcQuote(
      engines as BaseEngineItem[],
      features as FeatureItem[],
      brandAssets as BrandAssetOption[],
      maintenancePlans as MaintenancePlanOption[],
      {
        engineId: 'saas',
        featureIds: ['auth', 'payments', 'ai_rag', 'admin', 'crm', 'email'],
        brandAssetId: 'none',
        maintenancePlanId: 'standard',
        promoCode: fixedPricePromo,
      },
      'INR'
    );

    expect(q.netTotalINR).toBe(5);
    expect(q.depositINR).toBe(3);
    expect(q.balanceINR).toBe(2);
    expect(q.promoDiscountAmountINR).toBe(q.grossTotalINR - q.bundleDiscountAmountINR - 5);
    expect(formatPromoEffectLabel(fixedPricePromo, 'INR')).toBe('Fixed total ₹5');
  });

  it('supports promo discounts in calcQuickServiceQuote and prevents fixed_price from zeroing post-deposit Change Orders', () => {
    const qs = (questionnaireDefaults as unknown as { quickServices: import('@/data/resume').QuickServiceItem[] }).quickServices;
    const firstQuick = qs[0];
    const quickFixedQuote = calcQuickServiceQuote(
      qs,
      [firstQuick.id],
      'INR',
      {
        code: 'TESTFIVE',
        discountType: 'fixed_price',
        discountValue: 5,
        discountAmountINR: 0,
        discountAmountUSD: 0,
        promoCurrency: 'INR',
      }
    );
    expect(quickFixedQuote.grossTotalINR).toBe(firstQuick.priceINR);
    expect(quickFixedQuote.netTotalINR).toBe(5);
    expect(quickFixedQuote.depositINR).toBe(3);

    const coDelta = calculateChangeOrderDelta({
      baseEngineTitle: 'Landing Page Core Engine',
      currentFeatures: [],
      addedFeatures: [features[0].label],
      removedFeatures: [],
      promoCode: {
        code: 'TESTFIVE',
        discountType: 'fixed_price',
        discountValue: 5,
        discountAmountINR: 29995,
        discountAmountUSD: 350,
        promoCurrency: 'INR',
      },
    });
    expect(coDelta.deltaINR).toBeGreaterThan(5);
  });

  it('forwards selected 40/30/30 split and care plan through quick-service pricing and canonical recalculation', () => {
    const qs = (
      questionnaireDefaults as unknown as {
        quickServices: import('@/data/resume').QuickServiceItem[];
      }
    ).quickServices;
    const chatbot = qs.find((q) => q.id === 'chatbot') ?? qs[0];
    const standard = maintenancePlans.find((p: MaintenancePlanOption) => p.id === 'standard')!;

    const quick = calcQuickServiceQuote(qs, [chatbot.id], 'INR', null, '40/30/30');
    expect(quick.paymentStructure).toBe('40/30/30');
    expect(quick.depositINR).toBe(Math.round(quick.netTotalINR * 0.4));
    expect(quick.betaINR).toBe(Math.round(quick.netTotalINR * 0.3));
    expect(quick.depositINR + quick.betaINR + quick.balanceINR).toBe(quick.netTotalINR);

    const canonical = recalculateCanonicalScopeQuote({
      baseEngineTitle: 'Quick Service: AI Chatbot Widget',
      selectedFeatures: [chatbot.label],
      maintenancePlan: standard.name,
      paymentStructure: '40/30/30',
    });
    expect(canonical.matched).toBe(true);
    expect(canonical.totalINR).toBe(chatbot.priceINR);
    expect(canonical.maintenanceINR).toBe(standard.priceINR);
    expect(canonical.maintenanceUSD).toBe(standard.priceUSD);
    expect(canonical.quote?.paymentStructure).toBe('40/30/30');
    expect(canonical.quote?.depositINR).toBe(Math.round(chatbot.priceINR * 0.4));
    expect(canonical.quote?.betaINR).toBe(Math.round(chatbot.priceINR * 0.3));
    expect(canonical.quote?.balanceINR).toBe(
      chatbot.priceINR - canonical.quote!.depositINR - canonical.quote!.betaINR
    );
    expect(canonical.quote?.maintenancePlan?.id).toBe('standard');

    const defaultSplit = recalculateCanonicalScopeQuote({
      baseEngineTitle: 'quick_service',
      selectedFeatures: [chatbot.label],
    });
    expect(defaultSplit.quote?.paymentStructure).toBe('50/50');
    expect(defaultSplit.maintenanceINR).toBe(0);
  });

  it('computes Quick Service Change Order deltas and merges without colliding with standard features', () => {
    const qs = (questionnaireDefaults as unknown as { quickServices: import('@/data/resume').QuickServiceItem[] }).quickServices;
    const chatbot = qs.find((q) => q.id === 'chatbot')!;
    const speedOpt = qs.find((q) => q.id === 'speed_optimization')!;

    const delta = calculateChangeOrderDelta({
      baseEngineTitle: `Quick Service: ${chatbot.label}`,
      currentFeatures: [chatbot.label],
      addedFeatures: [speedOpt.label],
      removedFeatures: [],
    });
    expect(delta.matched).toBe(true);
    expect(delta.matchedAddedIds).toEqual(['speed_optimization']);
    expect(delta.deltaINR).toBe(speedOpt.priceINR);
    expect(delta.deltaUSD).toBe(speedOpt.priceUSD);

    // Unrecognized feature on a Quick Service scope must not false-match standard catalog.features
    const noCrossMatch = calculateChangeOrderDelta({
      baseEngineTitle: 'Quick Service: Payment Gateway Integration',
      currentFeatures: ['Payment Gateway Integration'],
      addedFeatures: ['Non-Existent Module'],
      removedFeatures: [],
    });
    expect(noCrossMatch.matched).toBe(false);
    expect(noCrossMatch.deltaINR).toBe(0);

    const merged = mergeChangeOrderIntoScope({
      scope: {
        base_engine: `Quick Service: ${chatbot.label}`,
        features: [chatbot.label],
        brand_asset: 'Not Applicable (Existing Site)',
        maintenance_plan: 'Self-Managed (30-Day Warranty)',
        total_cost_inr: chatbot.priceINR,
        total_cost_usd: chatbot.priceUSD,
        metadata: { engineId: 'quick_service', quickServiceIds: ['chatbot'], featureIds: ['chatbot'] },
      },
      addedFeatures: [speedOpt.label],
      removedFeatures: [chatbot.label],
      priceDeltaINR: speedOpt.priceINR,
      priceDeltaUSD: speedOpt.priceUSD,
    });
    expect(merged.mergedFeatures).toEqual([speedOpt.label]);
    expect(merged.nextMetadata?.quickServiceIds).toEqual(['speed_optimization']);
    expect(merged.nextMetadata?.featureIds).toEqual(['speed_optimization']);

    // Partial quick-service token resolves 1-to-1 cleanly without fanning out to unrelated items
    const seoAudit = qs.find((q) => q.id === 'seo_audit')!;
    const canonicalSingle = recalculateCanonicalScopeQuote({
      baseEngineTitle: 'quick_service',
      selectedFeatures: ['Audit'],
    });
    expect(canonicalSingle.matched).toBe(true);
    expect(canonicalSingle.quote?.features.map((f) => f.id)).toEqual(['seo_audit']);
    expect(canonicalSingle.totalINR).toBe(seoAudit.priceINR);
  });

  it('uses the server-validated settlement FX rate on promo info for fixed_price conversion', () => {
    const promo = {
      code: 'USD900',
      discountType: 'fixed_price' as const,
      discountValue: 1000,
      discountAmountINR: 0,
      discountAmountUSD: 0,
      promoCurrency: 'USD' as const,
      settlementFxRate: 90,
    };
    const q = calcQuote(
      engines as BaseEngineItem[],
      features as FeatureItem[],
      brandAssets as BrandAssetOption[],
      maintenancePlans as MaintenancePlanOption[],
      {
        engineId: 'saas',
        featureIds: ['auth'],
        brandAssetId: 'none',
        maintenancePlanId: 'standard',
        promoCode: promo,
      },
      'INR'
    );
    const baseINR = q.grossTotalINR - q.bundleDiscountAmountINR;
    const baseUSD = q.grossTotalUSD - q.bundleDiscountAmountUSD;
    expect(q.promoDiscountAmountINR).toBe(Math.max(0, baseINR - 90000));
    expect(q.promoDiscountAmountUSD).toBe(Math.max(0, baseUSD - 1000));
    expect(formatPromoEffectLabel(promo, 'INR')).toBe('Fixed total ₹90,000');
  });
});

