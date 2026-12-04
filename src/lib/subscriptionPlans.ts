import questionnaireDefaults from '@/data/intakeQuestionnaireDefaults.json';
import retrieverPricingDefaults from '@/data/retrieverPricing.json';
import { formatMoney, type PricingCatalog } from '@/lib/pricing';
import {
  getActivePricingCatalog,
  getActiveRetrieverPricing,
  type RetrieverPricingConfig,
} from '@/lib/pricingCatalog';
import type { MaintenancePlanOption } from '@/data/resume';

export interface SubscriptionPlanSpec {
  planKey:
    | 'starter_inr'
    | 'pro_inr'
    | 'business_inr'
    | 'starter_usd'
    | 'pro_usd'
    | 'business_usd'
    | 'care_basic_inr'
    | 'care_basic_usd'
    | 'care_standard_inr'
    | 'care_standard_usd'
    | 'care_premium_inr'
    | 'care_premium_usd';
  tier: 'starter' | 'pro' | 'business' | 'basic' | 'standard' | 'premium';
  name: string;
  canonicalName?: string;
  description: string;
  amount: number; // paise or cents
  currency: 'INR' | 'USD';
  formattedPrice: string;
  envKey: string;
  isCarePlan?: boolean;
}

export type RetrieverPlanSpec = SubscriptionPlanSpec;

const CARE_TIER_IDS = ['basic', 'standard', 'premium'] as const;
type CareTier = (typeof CARE_TIER_IDS)[number];

const RETRIEVER_TIERS = ['starter', 'pro', 'business'] as const;
type RetrieverTier = (typeof RETRIEVER_TIERS)[number];

function parsePriceAmount(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const cleaned = String(raw || '').replace(/[^0-9.]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export function buildCanonicalSubscriptionPlans(
  maintenancePlans: MaintenancePlanOption[],
  retrieverPricing: RetrieverPricingConfig
): Record<SubscriptionPlanSpec['planKey'], SubscriptionPlanSpec> {
  const plans = {} as Record<SubscriptionPlanSpec['planKey'], SubscriptionPlanSpec>;

  // 1. Retriever SaaS Plans (from Retriever config / retrieverPricing.json)
  for (const currKey of ['inr', 'usd'] as const) {
    const currency: 'INR' | 'USD' = currKey === 'inr' ? 'INR' : 'USD';
    const group = retrieverPricing[currKey];
    for (const tier of RETRIEVER_TIERS) {
      const planKey = `${tier}_${currKey}` as `${RetrieverTier}_${typeof currKey}`;
      const match =
        group?.plans?.find(
          (p) => p.tier === tier || p.id.toLowerCase().includes(tier) || p.name.toLowerCase() === tier
        ) || group?.plans?.[0];
      const unitAmount = match?.priceNumeric ?? parsePriceAmount(match?.price);
      const amountSubunits = Math.round(unitAmount * 100);
      const tierTitle = tier.charAt(0).toUpperCase() + tier.slice(1);
      plans[planKey] = {
        planKey,
        tier,
        name: `Retriever ${tierTitle} (${currency} Monthly)`,
        description: `Retriever AI RAG Engine — ${tierTitle} Plan (${match?.summary || match?.description || ''})`,
        amount: amountSubunits,
        currency,
        formattedPrice: formatMoney(unitAmount, currency),
        envKey: match?.envKey || `RAZORPAY_PLAN_${tier.toUpperCase()}_${currency}`,
      };
    }
  }

  // 2. Maintenance Care Plans (from active catalog maintenancePlans)
  for (const tier of CARE_TIER_IDS) {
    const planObj = maintenancePlans.find(
      (m) => m.id.toLowerCase() === tier || m.name.toLowerCase().includes(tier)
    );
    const priceINR = planObj?.priceINR ?? 0;
    const priceUSD = planObj?.priceUSD ?? 0;
    const sla = planObj?.responseTime ? ` (${planObj.responseTime})` : '';
    const descBase = planObj?.laymanDescription || `${planObj?.name || tier} Care Plan`;

    for (const currency of ['INR', 'USD'] as const) {
      const currLower = currency.toLowerCase() as 'inr' | 'usd';
      const planKey = `care_${tier}_${currLower}` as `care_${CareTier}_${typeof currLower}`;
      const unitAmount = currency === 'INR' ? priceINR : priceUSD;
      plans[planKey] = {
        planKey,
        tier,
        name: `${planObj?.name || `${tier} Care Plan`} (${currency} Monthly)`,
        canonicalName: planObj?.name || `${tier.charAt(0).toUpperCase() + tier.slice(1)} Care Plan`,
        description: `${descBase}${sla}`,
        amount: Math.round(unitAmount * 100),
        currency,
        formattedPrice: formatMoney(unitAmount, currency),
        envKey: `RAZORPAY_PLAN_CARE_${tier.toUpperCase()}_${currency}`,
        isCarePlan: true,
      };
    }
  }

  return plans;
}

export function resolvePlanSpec(
  rawPlanId: string,
  catalog?: Pick<PricingCatalog, 'maintenancePlans'>,
  retrieverPricing?: RetrieverPricingConfig
): SubscriptionPlanSpec {
  const maintenancePlans = (catalog?.maintenancePlans ||
    questionnaireDefaults.maintenancePlans) as MaintenancePlanOption[];
  const retPricing = retrieverPricing || (retrieverPricingDefaults as RetrieverPricingConfig);
  const plansMap = buildCanonicalSubscriptionPlans(maintenancePlans, retPricing);

  const lower = (rawPlanId || '').toLowerCase().trim();
  const isUsd = lower.includes('usd');

  if (
    lower.startsWith('care_') ||
    lower.includes('care') ||
    lower.includes('retainer') ||
    lower.includes('sla') ||
    lower.includes('basic') ||
    lower.includes('standard') ||
    lower.includes('premium')
  ) {
    if (lower.includes('premium') || lower.includes('sla') || lower.includes('ai')) {
      return isUsd ? plansMap.care_premium_usd : plansMap.care_premium_inr;
    }
    if (lower.includes('standard')) {
      return isUsd ? plansMap.care_standard_usd : plansMap.care_standard_inr;
    }
    return isUsd ? plansMap.care_basic_usd : plansMap.care_basic_inr;
  }

  if (lower.includes('business') || lower.includes('enterprise')) {
    return isUsd ? plansMap.business_usd : plansMap.business_inr;
  }
  if (lower.includes('pro') || lower.includes('growth')) {
    return isUsd ? plansMap.pro_usd : plansMap.pro_inr;
  }
  return isUsd ? plansMap.starter_usd : plansMap.starter_inr;
}

export async function getCanonicalSubscriptionPlans(): Promise<
  Record<SubscriptionPlanSpec['planKey'], SubscriptionPlanSpec>
> {
  const [catalog, retrieverPricing] = await Promise.all([
    getActivePricingCatalog(),
    getActiveRetrieverPricing(),
  ]);
  const maintenancePlans = (catalog?.maintenancePlans ||
    questionnaireDefaults.maintenancePlans) as MaintenancePlanOption[];
  const retPricing = retrieverPricing || (retrieverPricingDefaults as RetrieverPricingConfig);
  return buildCanonicalSubscriptionPlans(maintenancePlans, retPricing);
}

export async function resolvePlanSpecAsync(rawPlanId: string): Promise<SubscriptionPlanSpec> {
  const [catalog, retrieverPricing] = await Promise.all([
    getActivePricingCatalog(),
    getActiveRetrieverPricing(),
  ]);
  return resolvePlanSpec(rawPlanId, catalog, retrieverPricing);
}

const planIdCache = new Map<string, string>();

export function clearPlanIdCache(): void {
  planIdCache.clear();
}

export async function resolveOrCreateRazorpayPlanId(
  rawPlanId: string,
  spec: SubscriptionPlanSpec,
  authHeader: string
): Promise<string> {
  // 1. Caller passed a real Razorpay generated plan ID — verify amount & currency match spec
  if (/^plan_[A-Za-z0-9]{14}$/.test(rawPlanId)) {
    try {
      const checkRes = await fetch(`https://api.razorpay.com/v1/plans/${rawPlanId}`, {
        method: 'GET',
        headers: { Authorization: authHeader },
      });
      if (checkRes.ok) {
        const planData = await checkRes.json().catch(() => null);
        if (
          planData?.id &&
          Number(planData?.item?.amount) === spec.amount &&
          String(planData?.item?.currency || '').toUpperCase() === spec.currency
        ) {
          return planData.id;
        }
        console.warn(
          `Ignoring mismatched caller plan ID ${rawPlanId}: expected ${spec.currency} ${spec.amount}, got ${planData?.item?.currency} ${planData?.item?.amount}`
        );
      }
    } catch {
      // Fall through to canonical resolution/creation
    }
  }

  const cacheKey = `${spec.planKey}:${spec.amount}:${spec.currency}`;
  const cached = planIdCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  // 2. Check environment variable override ONLY if Razorpay confirms amount & currency match
  const envOverride = process.env[spec.envKey]?.trim();
  if (envOverride && /^plan_[A-Za-z0-9]{14}$/.test(envOverride)) {
    try {
      const checkRes = await fetch(`https://api.razorpay.com/v1/plans/${envOverride}`, {
        method: 'GET',
        headers: { Authorization: authHeader },
      });
      if (checkRes.ok) {
        const planData = await checkRes.json().catch(() => null);
        if (
          planData?.id &&
          Number(planData?.item?.amount) === spec.amount &&
          String(planData?.item?.currency || '').toUpperCase() === spec.currency
        ) {
          planIdCache.set(cacheKey, planData.id);
          return planData.id;
        }
        console.warn(
          `Ignoring stale ${spec.envKey}=${envOverride}: expected ${spec.currency} ${spec.amount}, got ${planData?.item?.currency} ${planData?.item?.amount}`
        );
      }
    } catch {
      // Proceed to list/auto-create lookup
    }
  }

  // 3. Query existing Razorpay plans matching (plan_key, amount, currency)
  const listRes = await fetch('https://api.razorpay.com/v1/plans?count=100', {
    method: 'GET',
    headers: { Authorization: authHeader },
  });

  if (listRes.ok) {
    const listData = await listRes.json().catch(() => ({}));
    const items: Array<{
      id?: string;
      period?: string;
      interval?: number;
      item?: { name?: string; amount?: number; currency?: string };
      notes?: Record<string, string>;
    }> = Array.isArray(listData?.items) ? listData.items : [];

    const match = items.find(
      (p) =>
        p.id &&
        p.period === 'monthly' &&
        Number(p.item?.amount) === spec.amount &&
        (p.item?.currency || '').toUpperCase() === spec.currency &&
        (p.notes?.plan_key === spec.planKey || p.item?.name === spec.name)
    );

    if (match?.id) {
      planIdCache.set(cacheKey, match.id);
      return match.id;
    }
  }

  // 4. Auto-create the monthly plan in Razorpay
  const createPlanRes = await fetch('https://api.razorpay.com/v1/plans', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader,
    },
    body: JSON.stringify({
      period: 'monthly',
      interval: 1,
      item: {
        name: spec.name,
        amount: spec.amount,
        currency: spec.currency,
        description: spec.description,
      },
      notes: {
        plan_key: spec.planKey,
        tier: spec.tier,
        source: 'prateeq_website',
      },
    }),
  });

  if (!createPlanRes.ok) {
    const errText = await createPlanRes.text();
    throw new Error(`Razorpay plan auto-creation failed (${createPlanRes.status}): ${errText}`);
  }

  const createdPlan = await createPlanRes.json();
  if (createdPlan?.id) {
    planIdCache.set(cacheKey, createdPlan.id);
    return createdPlan.id;
  }

  throw new Error('Razorpay plan auto-creation did not return a plan ID.');
}
