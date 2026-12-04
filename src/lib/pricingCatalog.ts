import crypto from 'crypto';
import questionnaireDefaults from '@/data/intakeQuestionnaireDefaults.json';
import retrieverPricingDefaults from '@/data/retrieverPricing.json';
import { validatePricingCatalog, type PricingCatalog } from '@/lib/pricing';

async function getSupabaseClient() {
  try {
    const mod = await import('@/data/supabase');
    return mod.supabase;
  } catch {
    return null;
  }
}

export interface RetrieverPlanItem {
  id: string;
  tier: 'starter' | 'pro' | 'business';
  name: string;
  price: string;
  priceNumeric?: number;
  period: string;
  popular: boolean;
  description: string;
  summary?: string;
  features: string[];
  cta: string;
  planId?: string;
  envKey?: string;
}

export interface RetrieverCurrencyGroup {
  currency: string;
  symbol: string;
  plans: RetrieverPlanItem[];
}

export interface RetrieverLicenseTier {
  id: string;
  name: string;
  priceINR: number;
  priceUSD: number;
}

export interface RetrieverPricingConfig {
  inr: RetrieverCurrencyGroup;
  usd: RetrieverCurrencyGroup;
  licenses?: RetrieverLicenseTier[];
}

export function computeCatalogChecksum(catalog: PricingCatalog): string {
  const canonical = JSON.stringify({
    engines: catalog.engines,
    features: catalog.features,
    brandAssets: catalog.brandAssets,
    maintenancePlans: catalog.maintenancePlans,
    goals: catalog.goals,
    quickServices: catalog.quickServices,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function getFallbackCatalog(): PricingCatalog {
  const base = questionnaireDefaults as unknown as PricingCatalog;
  return {
    ...base,
    version: 0,
    checksum: computeCatalogChecksum(base),
  };
}

async function fetchActivePricingCatalogUncached(): Promise<PricingCatalog> {
  const fallback = getFallbackCatalog();
  const supabase = await getSupabaseClient();
  if (!supabase) {
    return fallback;
  }

  try {
    const query = supabase
      .from('pricing_catalog_versions')
      .select('version, catalog_json, checksum_sha256')
      .eq('status', 'active')
      .order('version', { ascending: false })
      .limit(1);

    const { data, error } = await (typeof query.maybeSingle === 'function'
      ? query.maybeSingle()
      : Promise.resolve({ data: null, error: null }));

    if (error || !data || !data.catalog_json) {
      return fallback;
    }

    const validation = validatePricingCatalog(data.catalog_json);
    if (!validation.valid || !validation.catalog) {
      console.warn('Active pricing_catalog_versions failed validation, using fallback:', validation.errors);
      return fallback;
    }

    return {
      ...fallback,
      ...validation.catalog,
      version: Number(data.version) || 1,
      checksum: String(data.checksum_sha256 || computeCatalogChecksum(validation.catalog)),
    };
  } catch {
    return fallback;
  }
}

let cachedCatalogFn: (() => Promise<PricingCatalog>) | null = null;

/**
 * Returns the active pricing catalog from Supabase `pricing_catalog_versions`
 * (cached with `pricing-catalog` tag), falling back safely to the bundled JSON.
 */
export async function getActivePricingCatalog(): Promise<PricingCatalog> {
  if (process.env.VITEST || process.env.NODE_ENV === 'test') {
    return fetchActivePricingCatalogUncached();
  }
  try {
    if (!cachedCatalogFn) {
      const { unstable_cache } = await import('next/cache');
      cachedCatalogFn = unstable_cache(
        fetchActivePricingCatalogUncached,
        ['active-pricing-catalog'],
        { tags: ['pricing-catalog', 'portfolio-data'] }
      );
    }
    return await cachedCatalogFn();
  } catch {
    return fetchActivePricingCatalogUncached();
  }
}

function parseNumericPrice(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const cleaned = String(raw || '').replace(/[^0-9.]/g, '');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeRetrieverGroup(
  group: Partial<RetrieverCurrencyGroup> | undefined,
  fallbackGroup: RetrieverCurrencyGroup
): RetrieverCurrencyGroup {
  const plans = Array.isArray(group?.plans) && group.plans.length > 0 ? group.plans : fallbackGroup.plans;
  return {
    currency: group?.currency || fallbackGroup.currency,
    symbol: group?.symbol || fallbackGroup.symbol,
    plans: plans.map((p, idx) => {
      const fbPlan =
        fallbackGroup.plans.find(
          (fb) =>
            (p.id && fb.id.toLowerCase() === p.id.toLowerCase()) ||
            (p.tier && fb.tier === p.tier) ||
            (p.name && fb.name.toLowerCase() === p.name.toLowerCase())
        ) ||
        fallbackGroup.plans[idx] ||
        fallbackGroup.plans[0];
      const numeric = p.priceNumeric ?? (parseNumericPrice(p.price) || fbPlan?.priceNumeric || 0);
      return {
        ...fbPlan,
        ...p,
        priceNumeric: numeric,
        planId: p.planId || p.id || fbPlan?.planId,
      };
    }),
  };
}

async function fetchActiveRetrieverPricingUncached(): Promise<RetrieverPricingConfig> {
  const fallback = retrieverPricingDefaults as RetrieverPricingConfig;
  const apiUrl = (process.env.RETRIEVER_API_URL || 'https://rag.prateeq.in').replace(/\/$/, '');

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`${apiUrl}/v1/config/pricing`, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    }).finally(() => clearTimeout(timer));

    if (!res.ok) {
      return fallback;
    }

    const data = await res.json().catch(() => null);
    if (!data || !data.inr || !data.usd) {
      return fallback;
    }

    return {
      inr: normalizeRetrieverGroup(data.inr, fallback.inr),
      usd: normalizeRetrieverGroup(data.usd, fallback.usd),
      licenses: Array.isArray(data.licenses) ? data.licenses : fallback.licenses,
    };
  } catch {
    return fallback;
  }
}

let cachedRetrieverPricingFn: (() => Promise<RetrieverPricingConfig>) | null = null;

/**
 * Resolves live Retriever SaaS pricing from Retriever's `/v1/config/pricing` endpoint
 * with a short cache and bundled `retrieverPricing.json` fallback.
 */
export async function getActiveRetrieverPricing(): Promise<RetrieverPricingConfig> {
  if (process.env.VITEST || process.env.NODE_ENV === 'test') {
    return retrieverPricingDefaults as RetrieverPricingConfig;
  }
  try {
    if (!cachedRetrieverPricingFn) {
      const { unstable_cache } = await import('next/cache');
      cachedRetrieverPricingFn = unstable_cache(
        fetchActiveRetrieverPricingUncached,
        ['active-retriever-pricing'],
        { revalidate: 300, tags: ['pricing-catalog', 'retriever-pricing'] }
      );
    }
    return await cachedRetrieverPricingFn();
  } catch {
    return retrieverPricingDefaults as RetrieverPricingConfig;
  }
}
