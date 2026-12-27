import questionnaireDefaults from '@/data/intakeQuestionnaireDefaults.json';
import type {
  BaseEngineItem,
  BrandAssetOption,
  FeatureItem,
  GoalArchetype,
  MaintenancePlanOption,
  QuickServiceItem,
} from '@/data/resume';

export type Currency = 'INR' | 'USD';

/** Canonical default USD to INR currency conversion rate across pricing, quoting, and invoicing. */
const USD_TO_INR_RATE = 85;

/** Settlement FX rate (configurable via USD_TO_INR_RATE env with safety floor >= 85). */
export function getSettlementFxRate(): number {
  const envRate = Number(process.env.USD_TO_INR_RATE);
  if (Number.isFinite(envRate) && envRate >= USD_TO_INR_RATE) {
    return envRate;
  }
  return USD_TO_INR_RATE;
}

export interface PricingCatalog {
  version?: number;
  checksum?: string;
  engines: BaseEngineItem[];
  features: FeatureItem[];
  brandAssets: BrandAssetOption[];
  maintenancePlans: MaintenancePlanOption[];
  goals: GoalArchetype[];
  quickServices: QuickServiceItem[];
  timelineOptions?: string[];
  termsAndConditions?: string[];
}

export interface PricingSnapshot {
  catalogVersion: number;
  catalogChecksum?: string;
  engine: { id: string; title: string; tier: string; priceINR: number; priceUSD: number } | null;
  features: Array<{ id: string; label: string; priceINR: number; priceUSD: number }>;
  brandAsset: { id: string; label: string; priceINR: number; priceUSD: number } | null;
  maintenancePlan: { id: string; name: string; priceINR: number; priceUSD: number } | null;
  bundleDiscountPercent: number;
  bundleDiscountAmountINR: number;
  bundleDiscountAmountUSD: number;
  promoCode: PromoDiscountInfo | null;
  promoDiscountAmountINR: number;
  promoDiscountAmountUSD: number;
  grossTotalINR: number;
  grossTotalUSD: number;
  netTotalINR: number;
  netTotalUSD: number;
  settlementFxRate: number;
  quotedAt: string;
}

export const ESTIMATE_DISCLAIMER =
  'All listed prices are starting prices for the stated baseline scope. Final pricing may vary based on ' +
  'functionality, integrations, content volume, data migration, compliance requirements, delivery timeline, ' +
  'third-party dependencies, technical complexity, and project-specific risk. A final line-item quotation and ' +
  'Scoping Specification will be issued before development begins.';


export function formatMoney(amount: number, currency: Currency): string {
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  const formatted = amount.toLocaleString(locale);
  return currency === 'INR' ? `₹${formatted}` : `$${formatted}`;
}

function resolvePromoFxRate(promo: PromoDiscountInfo | null | undefined, fallbackFxRate?: number): number {
  const explicitFx = Number(fallbackFxRate);
  if (Number.isFinite(explicitFx) && explicitFx > 0) return explicitFx;
  const promoFx = Number(promo?.settlementFxRate);
  if (Number.isFinite(promoFx) && promoFx > 0) return promoFx;
  return getSettlementFxRate();
}

/** Formats promo badge summary consistently across scoping, cart, dashboard, and admin. */
export function formatPromoEffectLabel(promo: PromoDiscountInfo, currency: Currency): string {
  if (promo.discountType === 'percentage') {
    return `-${promo.discountValue}%`;
  }
  if (promo.discountType === 'fixed_price') {
    const targetCurr: Currency = promo.promoCurrency === 'USD' ? 'USD' : promo.promoCurrency === 'INR' ? 'INR' : currency;
    const rawTarget = Math.max(0, Math.round(Number(promo.discountValue) || 0));
    const safeFx = resolvePromoFxRate(promo);
    const displayTarget =
      targetCurr === currency
        ? rawTarget
        : currency === 'INR'
          ? Math.round(rawTarget * safeFx)
          : Math.round(rawTarget / safeFx);
    return `Fixed total ${formatMoney(displayTarget, currency)}`;
  }
  const amount = currency === 'INR' ? promo.discountAmountINR : promo.discountAmountUSD;
  return `-${formatMoney(amount, currency)}`;
}

/** Full dual-currency display (primary currency first). */
export function formatPricePair(inr: number, usd: number, currency: Currency): string {
  const inrStr = `₹${inr.toLocaleString('en-IN')}`;
  const usdStr = `$${usd.toLocaleString('en-US')}`;
  return currency === 'INR' ? `${inrStr} / ${usdStr}` : `${usdStr} / ${inrStr}`;
}

/** Existing geo-IP `region` cookie value ('india' | 'global') → currency. Default: 'INR' for India location. */
export function resolveDefaultCurrency(region?: string | null | undefined): Currency {
  if (region === 'global') return 'USD';
  if (region === 'india' || region === 'IN' || region === 'in') return 'INR';

  if (typeof window !== 'undefined' && typeof Intl !== 'undefined') {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      if (tz.includes('Kolkata') || tz.includes('Calcutta') || tz.startsWith('Asia/Kolkata') || tz.startsWith('Asia/Calcutta')) {
        return 'INR';
      }
    } catch {
      // ignore
    }
  }

  return 'INR';
}

export type PromoCurrency = 'ALL' | 'INR' | 'USD';

export interface PromoDiscountInfo {
  code: string;
  discountType: 'percentage' | 'fixed' | 'fixed_price';
  discountValue: number;
  discountAmountINR: number;
  discountAmountUSD: number;
  promoCurrency?: PromoCurrency;
  /** Settlement FX rate used by the server when this promo was validated. */
  settlementFxRate?: number;
}

/**
 * Computes canonical INR & USD promo discounts against post-bundle subtotals.
 * Reused across calcQuote, calcQuickServiceQuote, recalculateCanonicalScopeQuote,
 * and server promo validation so client and server quotes never diverge.
 */
export function computePromoDiscount(
  baseAfterBundleINR: number,
  baseAfterBundleUSD: number,
  promo: PromoDiscountInfo | null | undefined,
  fxRate?: number,
): { discountINR: number; discountUSD: number } {
  const safeBaseINR = Math.max(0, Math.round(Number(baseAfterBundleINR) || 0));
  const safeBaseUSD = Math.max(0, Math.round(Number(baseAfterBundleUSD) || 0));
  if (!promo) return { discountINR: 0, discountUSD: 0 };

  const numericValue = Number(promo.discountValue);
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return { discountINR: 0, discountUSD: 0 };
  }

  const safeFx = resolvePromoFxRate(promo, fxRate);

  if (promo.discountType === 'percentage') {
    const cappedPct = Math.min(100, Math.max(0, numericValue));
    return {
      discountINR: Math.min(safeBaseINR, Math.round((safeBaseINR * cappedPct) / 100)),
      discountUSD: Math.min(safeBaseUSD, Math.round((safeBaseUSD * cappedPct) / 100)),
    };
  }

  if (promo.discountType === 'fixed_price') {
    const targetINR =
      promo.promoCurrency === 'USD'
        ? Math.max(0, Math.round(numericValue * safeFx))
        : Math.max(0, Math.round(numericValue));
    const targetUSD =
      promo.promoCurrency === 'USD'
        ? Math.max(0, Math.round(numericValue))
        : Math.max(0, Math.round(targetINR / safeFx));

    return {
      discountINR: Math.max(0, safeBaseINR - targetINR),
      discountUSD: Math.max(0, safeBaseUSD - targetUSD),
    };
  }

  // 'fixed' off: honor explicit stored INR/USD values when present (including intentional 0),
  // otherwise derive safely from promoCurrency without ever exceeding the base total.
  const rawINR =
    typeof promo.discountAmountINR === 'number' && Number.isFinite(promo.discountAmountINR)
      ? Math.round(promo.discountAmountINR)
      : promo.promoCurrency === 'USD'
        ? Math.round(numericValue * safeFx)
        : Math.round(numericValue);
  const rawUSD =
    typeof promo.discountAmountUSD === 'number' && Number.isFinite(promo.discountAmountUSD)
      ? Math.round(promo.discountAmountUSD)
      : promo.promoCurrency === 'USD'
        ? Math.round(numericValue)
        : Math.round(numericValue / safeFx);

  return {
    discountINR: Math.min(safeBaseINR, Math.max(0, rawINR)),
    discountUSD: Math.min(safeBaseUSD, Math.max(0, rawUSD)),
  };
}

export type PaymentStructure = '50/50' | '40/30/30' | '100%';

export interface MilestoneBreakdown {
  paymentStructure: PaymentStructure;
  deposit: number;
  depositINR: number;
  depositUSD: number;
  beta: number;
  betaINR: number;
  betaUSD: number;
  balance: number;
  balanceINR: number;
  balanceUSD: number;
}

export function normalizePaymentStructure(value?: string | null): PaymentStructure {
  const raw = (value || '').trim();
  if (raw === '40/30/30') return '40/30/30';
  // '100%' is the FDE diagnostic fee. Legacy drafts may carry prose variants such as
  // '100% upfront (after free fit review)'.
  if (raw === '100%' || raw.includes('100%')) return '100%';
  return '50/50';
}

export function calculateMilestoneBreakdown(
  netTotalINR: number,
  netTotalUSD: number,
  currency: Currency,
  paymentStructure?: string | null
): MilestoneBreakdown {
  const normalized = normalizePaymentStructure(paymentStructure);
  const safeINR = Math.max(0, Math.round(netTotalINR));
  const safeUSD = Math.max(0, Math.round(netTotalUSD));

  const depositRate = normalized === '40/30/30' ? 0.4 : normalized === '100%' ? 1 : 0.5;
  const depositINR = Math.round(safeINR * depositRate);
  const depositUSD = Math.round(safeUSD * depositRate);
  const betaINR = normalized === '40/30/30' ? Math.round(safeINR * 0.3) : 0;
  const betaUSD = normalized === '40/30/30' ? Math.round(safeUSD * 0.3) : 0;
  const balanceINR = Math.max(0, safeINR - depositINR - betaINR);
  const balanceUSD = Math.max(0, safeUSD - depositUSD - betaUSD);

  return {
    paymentStructure: normalized,
    deposit: currency === 'INR' ? depositINR : depositUSD,
    depositINR,
    depositUSD,
    beta: currency === 'INR' ? betaINR : betaUSD,
    betaINR,
    betaUSD,
    balance: currency === 'INR' ? balanceINR : balanceUSD,
    balanceINR,
    balanceUSD,
  };
}

export interface QuoteSelection {
  engineId: string;
  featureIds: string[];
  brandAssetId?: string;
  maintenancePlanId?: string;
  promoCode?: PromoDiscountInfo | null;
  paymentStructure?: PaymentStructure | string;
}

export interface QuoteLineItem {
  label: string;
  priceINR: number;
  priceUSD: number;
}

export interface QuoteResult {
  currency: Currency;
  engine: BaseEngineItem | null;
  features: FeatureItem[];
  brandAsset: BrandAssetOption | null;
  maintenancePlan: MaintenancePlanOption | null;
  enginePrice: number;
  featuresPrice: number;
  brandPrice: number;
  maintenancePrice: number;
  enginePriceINR: number;
  enginePriceUSD: number;
  featuresPriceINR: number;
  featuresPriceUSD: number;
  brandPriceINR: number;
  brandPriceUSD: number;
  maintenancePriceINR: number;
  maintenancePriceUSD: number;
  /** Volume bundle discount tier applied on features (0, 5, or 10) */
  bundleDiscountPercent: number;
  bundleDiscountAmountINR: number;
  bundleDiscountAmountUSD: number;
  /** Promo code discount applied */
  promoDiscount: PromoDiscountInfo | null;
  promoDiscountAmountINR: number;
  promoDiscountAmountUSD: number;
  /** Gross build total (engine + features + brand) before discounts */
  grossTotal: number;
  grossTotalINR: number;
  grossTotalUSD: number;
  /** Net build total after all discounts */
  netTotal: number;
  netTotalINR: number;
  netTotalUSD: number;
  /** Total build in active currency (maps to netTotal for backward compatibility) */
  total: number;
  totalINR: number;
  totalUSD: number;
  /** Selected milestone split schedule */
  paymentStructure: PaymentStructure;
  /** Upfront deposit (50% in 50/50, 40% in 40/30/30) */
  deposit: number;
  depositINR: number;
  depositUSD: number;
  /** Mid-sprint beta / staging tranche (0 in 50/50, 30% in 40/30/30) */
  beta: number;
  betaINR: number;
  betaUSD: number;
  /** Final delivery balance (50% in 50/50, 30% in 40/30/30) */
  balance: number;
  balanceINR: number;
  balanceUSD: number;
  itemized: QuoteLineItem[];
}

export function calcQuote(
  engines: BaseEngineItem[],
  features: FeatureItem[],
  brandAssets: BrandAssetOption[],
  maintenancePlans: MaintenancePlanOption[],
  selection: QuoteSelection,
  currency: Currency,
): QuoteResult {
  const engine = engines.find((e) => e.id === selection.engineId) ?? null;
  const selectedFeatures = features.filter((f) => selection.featureIds.includes(f.id));
  const brandAsset = brandAssets.find((b) => b.id === selection.brandAssetId) ?? null;
  const maintenancePlan = maintenancePlans.find((m) => m.id === selection.maintenancePlanId) ?? null;

  const engineINR = engine?.priceINR ?? 0;
  const engineUSD = engine?.priceUSD ?? 0;
  const featuresINR = selectedFeatures.reduce((sum, f) => sum + f.priceINR, 0);
  const featuresUSD = selectedFeatures.reduce((sum, f) => sum + f.priceUSD, 0);
  const brandINR = brandAsset?.priceINR ?? 0;
  const brandUSD = brandAsset?.priceUSD ?? 0;
  const maintenanceINR = maintenancePlan?.priceINR ?? 0;
  const maintenanceUSD = maintenancePlan?.priceUSD ?? 0;

  const grossTotalINR = engineINR + featuresINR + brandINR;
  const grossTotalUSD = engineUSD + featuresUSD + brandUSD;

  // Volume Bundle Discount (3-5 features = 5%, 6+ features = 10% off features)
  let bundleDiscountPercent = 0;
  if (selectedFeatures.length >= 6) {
    bundleDiscountPercent = 10;
  } else if (selectedFeatures.length >= 3) {
    bundleDiscountPercent = 5;
  }

  const bundleDiscountAmountINR = Math.round((featuresINR * bundleDiscountPercent) / 100);
  const bundleDiscountAmountUSD = Math.round((featuresUSD * bundleDiscountPercent) / 100);

  // Promo Code Discount Calculation
  const promo = selection.promoCode ?? null;
  const baseAfterBundleINR = Math.max(0, grossTotalINR - bundleDiscountAmountINR);
  const baseAfterBundleUSD = Math.max(0, grossTotalUSD - bundleDiscountAmountUSD);
  const { discountINR: promoDiscountAmountINR, discountUSD: promoDiscountAmountUSD } =
    computePromoDiscount(baseAfterBundleINR, baseAfterBundleUSD, promo);

  const netTotalINR = Math.max(0, grossTotalINR - bundleDiscountAmountINR - promoDiscountAmountINR);
  const netTotalUSD = Math.max(0, grossTotalUSD - bundleDiscountAmountUSD - promoDiscountAmountUSD);

  const breakdown = calculateMilestoneBreakdown(
    netTotalINR,
    netTotalUSD,
    currency,
    selection.paymentStructure
  );
  const { paymentStructure, depositINR, depositUSD, betaINR, betaUSD, balanceINR, balanceUSD } = breakdown;

  const netTotal = currency === 'INR' ? netTotalINR : netTotalUSD;
  const grossTotal = currency === 'INR' ? grossTotalINR : grossTotalUSD;
  const deposit = breakdown.deposit;
  const beta = breakdown.beta;
  const balance = breakdown.balance;

  return {
    currency,
    engine,
    features: selectedFeatures,
    brandAsset,
    maintenancePlan,
    enginePrice: currency === 'INR' ? engineINR : engineUSD,
    featuresPrice: currency === 'INR' ? featuresINR : featuresUSD,
    brandPrice: currency === 'INR' ? brandINR : brandUSD,
    maintenancePrice: currency === 'INR' ? maintenanceINR : maintenanceUSD,
    enginePriceINR: engineINR,
    enginePriceUSD: engineUSD,
    featuresPriceINR: featuresINR,
    featuresPriceUSD: featuresUSD,
    brandPriceINR: brandINR,
    brandPriceUSD: brandUSD,
    maintenancePriceINR: maintenanceINR,
    maintenancePriceUSD: maintenanceUSD,
    bundleDiscountPercent,
    bundleDiscountAmountINR,
    bundleDiscountAmountUSD,
    promoDiscount: promo,
    promoDiscountAmountINR,
    promoDiscountAmountUSD,
    grossTotal,
    grossTotalINR,
    grossTotalUSD,
    netTotal,
    netTotalINR,
    netTotalUSD,
    total: netTotal,
    totalINR: netTotalINR,
    totalUSD: netTotalUSD,
    paymentStructure,
    deposit,
    depositINR,
    depositUSD,
    beta,
    betaINR,
    betaUSD,
    balance,
    balanceINR,
    balanceUSD,
    itemized: [
      ...(engine ? [{ label: `${engine.tier}: ${engine.title}`, priceINR: engineINR, priceUSD: engineUSD }] : []),
      ...selectedFeatures.map((f) => ({ label: f.label, priceINR: f.priceINR, priceUSD: f.priceUSD })),
      ...(brandAsset && brandAsset.priceINR > 0
        ? [{ label: brandAsset.label, priceINR: brandINR, priceUSD: brandUSD }]
        : []),
    ],
  };
}

/** Returns feature ids that must be selected because a chosen module depends on them. */
export function resolveFeatureDependencies(
  selectedIds: string[],
  features: FeatureItem[],
): string[] {
  const extra: string[] = [];
  const queue = [...selectedIds];
  const seen = new Set(selectedIds);
  while (queue.length > 0) {
    const id = queue.shift() as string;
    const feature = features.find((f) => f.id === id);
    for (const dep of feature?.dependsOn ?? []) {
      if (!seen.has(dep)) {
        seen.add(dep);
        extra.push(dep);
        queue.push(dep);
      }
    }
  }
  return extra;
}

/** Package total for a goal archetype = recommended engine + compulsory feature modules. */
export function packageTotalForArchetype(
  goal: GoalArchetype,
  engines: BaseEngineItem[],
  features: FeatureItem[],
  currency: Currency,
): number {
  const engine = engines.find((e) => e.id === goal.recommendedEngineId);
  const priceKey = currency === 'INR' ? 'priceINR' : 'priceUSD';
  const enginePrice = engine?.[priceKey] ?? 0;

  // Compulsory labels plus any transitive dependsOn modules they require, so the
  // package total always matches what the Scoping wizard would actually quote.
  const labelIds = features
    .filter((f) => goal.compulsoryFeatureLabels.includes(f.label))
    .map((f) => f.id);
  const requiredIds = new Set([...labelIds, ...resolveFeatureDependencies(labelIds, features)]);
  const featuresPrice = features
    .filter((f) => requiredIds.has(f.id))
    .reduce((sum, f) => sum + f[priceKey], 0);
  return enginePrice + featuresPrice;
}

export function packageTotals(
  goals: GoalArchetype[],
  engines: BaseEngineItem[],
  features: FeatureItem[],
  currency: Currency,
): { goalId: string; total: number }[] {
  return goals.map((goal) => ({
    goalId: goal.id,
    total: packageTotalForArchetype(goal, engines, features, currency),
  }));
}

/**
 * Calculate total for selected quick services (no engine/brand/care),
 * supporting percentage, fixed, and fixed_price promo overrides uniformly.
 */
export function calcQuickServiceQuote(
  quickServices: QuickServiceItem[],
  selectedIds: string[],
  currency: Currency,
  promoCode?: PromoDiscountInfo | null,
  paymentStructure?: PaymentStructure | string,
): {
  total: number;
  totalINR: number;
  totalUSD: number;
  grossTotal: number;
  grossTotalINR: number;
  grossTotalUSD: number;
  promoDiscount: PromoDiscountInfo | null;
  promoDiscountAmountINR: number;
  promoDiscountAmountUSD: number;
  netTotal: number;
  netTotalINR: number;
  netTotalUSD: number;
  paymentStructure: PaymentStructure;
  deposit: number;
  depositINR: number;
  depositUSD: number;
  beta: number;
  betaINR: number;
  betaUSD: number;
  balance: number;
  balanceINR: number;
  balanceUSD: number;
  items: QuickServiceItem[];
} {
  const items = quickServices.filter((s) => selectedIds.includes(s.id));
  const grossTotalINR = items.reduce((sum, s) => sum + s.priceINR, 0);
  const grossTotalUSD = items.reduce((sum, s) => sum + s.priceUSD, 0);
  const promo = promoCode ?? null;
  const { discountINR: promoDiscountAmountINR, discountUSD: promoDiscountAmountUSD } =
    computePromoDiscount(grossTotalINR, grossTotalUSD, promo);
  const netTotalINR = Math.max(0, grossTotalINR - promoDiscountAmountINR);
  const netTotalUSD = Math.max(0, grossTotalUSD - promoDiscountAmountUSD);
  const breakdown = calculateMilestoneBreakdown(netTotalINR, netTotalUSD, currency, paymentStructure);

  return {
    total: currency === 'INR' ? netTotalINR : netTotalUSD,
    totalINR: netTotalINR,
    totalUSD: netTotalUSD,
    grossTotal: currency === 'INR' ? grossTotalINR : grossTotalUSD,
    grossTotalINR,
    grossTotalUSD,
    promoDiscount: promo,
    promoDiscountAmountINR,
    promoDiscountAmountUSD,
    netTotal: currency === 'INR' ? netTotalINR : netTotalUSD,
    netTotalINR,
    netTotalUSD,
    paymentStructure: breakdown.paymentStructure,
    deposit: breakdown.deposit,
    depositINR: breakdown.depositINR,
    depositUSD: breakdown.depositUSD,
    beta: breakdown.beta,
    betaINR: breakdown.betaINR,
    betaUSD: breakdown.betaUSD,
    balance: breakdown.balance,
    balanceINR: breakdown.balanceINR,
    balanceUSD: breakdown.balanceUSD,
    items,
  };
}

/**
 * Finds all currently selected features that depend (directly or transitively) on targetFeatureId.
 * Uses Breadth-First Search (BFS) to traverse the dependency graph.
 */
export function findDependentFeatures(
  targetFeatureId: string,
  selectedFeatureIds: string[],
  allFeatures: FeatureItem[]
): FeatureItem[] {
  const dependentFeatures: FeatureItem[] = [];
  const selectedSet = new Set(selectedFeatureIds.filter((id) => id !== targetFeatureId));
  const queue: string[] = [targetFeatureId];
  const visited = new Set<string>([targetFeatureId]);

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    
    // Find all selected features that declare currentId in their dependsOn array
    for (const f of allFeatures) {
      if (selectedSet.has(f.id) && f.dependsOn && f.dependsOn.includes(currentId)) {
        if (!visited.has(f.id)) {
          visited.add(f.id);
          dependentFeatures.push(f);
          queue.push(f.id); // Add to queue for transitive downstream search
        }
      }
    }
  }

  return dependentFeatures;
}

export interface CascadeRemovalSavingsResult {
  targetFeature: FeatureItem | null;
  dependentFeatures: FeatureItem[];
  totalSavingsINR: number;
  totalSavingsUSD: number;
  totalSavingsFormatted: string;
}

/**
 * Calculates total savings if target feature and all its dependent features are removed.
 */
export function calcCascadeRemovalSavings(
  targetFeatureId: string,
  dependentFeatureIds: string[],
  allFeatures: FeatureItem[],
  currency: Currency
): CascadeRemovalSavingsResult {
  const targetFeature = allFeatures.find((f) => f.id === targetFeatureId) ?? null;
  const dependentFeatures = allFeatures.filter((f) => dependentFeatureIds.includes(f.id));
  
  const allAffected = targetFeature ? [targetFeature, ...dependentFeatures] : dependentFeatures;
  const totalSavingsINR = allAffected.reduce((sum, f) => sum + (f.priceINR || 0), 0);
  const totalSavingsUSD = allAffected.reduce((sum, f) => sum + (f.priceUSD || 0), 0);

  return {
    targetFeature,
    dependentFeatures,
    totalSavingsINR,
    totalSavingsUSD,
    totalSavingsFormatted: formatPricePair(totalSavingsINR, totalSavingsUSD, currency),
  };
}

export interface TimelineEstimateDriver {
  featureName: string;
  category: string;
  addedHoursEstimate: number;
  riskLevel: 'low' | 'medium' | 'high';
}

export interface TimelineEstimateResult {
  hoursP50: number;
  hoursP90: number;
  calendarDaysMin: number;
  calendarDaysMax: number;
  complexityIndex: number;
  recommendedSprintWeeks: string;
  confidenceScore: number;
  topEffortDrivers: TimelineEstimateDriver[];
  riskFactors: string[];
  isFallback?: boolean;
}

/**
 * Deterministic baseline timeline & sprint effort estimator.
 * Matches the Scikit-Learn Gradient Boosting Quantile Regressor in Retriever (Milestone 84),
 * ensuring resilient zero-downtime offline fallback for Scoping Lab and Client Workspace.
 */
export function estimateScopeTimeline(
  selection: QuoteSelection,
  allFeatures: FeatureItem[]
): TimelineEstimateResult {
  const engineId = selection.engineId?.toLowerCase() || 'saas';
  const selectedFeatureIds = new Set((selection.featureIds || []).map((id) => id.toLowerCase()));
  const selectedFeatures = allFeatures.filter((f) => selectedFeatureIds.has(f.id.toLowerCase()));

  // Base engine baseline hours
  if (engineId === 'ai_strategy_audit') {
    return {
      hoursP50: 12,
      hoursP90: 16,
      calendarDaysMin: 2,
      calendarDaysMax: 2,
      complexityIndex: 1.5,
      recommendedSprintWeeks: '48-Hour Diagnostic',
      confidenceScore: 0.85,
      topEffortDrivers: [
        { featureName: 'Diagnostic Audit & Blueprint', category: 'Discovery & Architecture', addedHoursEstimate: 12, riskLevel: 'low' },
      ],
      riskFactors: [],
      isFallback: true,
    };
  }

  let baseHours = 24;
  let engineComplexityScore = 2.0;
  if (engineId.includes('landing')) {
    baseHours = 12;
    engineComplexityScore = 1.0;
  } else if (engineId.includes('standalone') || engineId.includes('embed')) {
    baseHours = 20;
    engineComplexityScore = 2.5;
  } else if (engineId.includes('saas')) {
    baseHours = 42;
    engineComplexityScore = 4.0;
  }

  // Feature category tallies & hour contributions
  let authHours = 0;
  let dbHours = 0;
  let aiHours = 0;
  let voiceHours = 0;
  let paymentHours = 0;
  let adminHours = 0;
  let functionalHours = 0;

  const drivers: TimelineEstimateDriver[] = [];
  const riskFactors: string[] = [];

  for (const f of selectedFeatures) {
    const fid = f.id.toLowerCase();
    const name = f.label || f.id;

    if (fid.includes('voice') || fid.includes('webrtc') || /(?:^|_)call(?:s|_|$)/.test(fid)) {
      voiceHours += 22;
      drivers.push({ featureName: name, category: 'Real-Time / Voice AI', addedHoursEstimate: 22, riskLevel: 'high' });
    } else if (
      fid.includes('vector') ||
      /(?:^|_)rag(?:_|$)/.test(fid) ||
      /(?:^|_)agents?(?:_|$)/.test(fid) ||
      fid.includes('vision') ||
      /(?:^|_)ocr(?:_|$)/.test(fid) ||
      /(?:^|_)ai(?:_|$)/.test(fid)
    ) {
      aiHours += 16;
      drivers.push({ featureName: name, category: 'AI / RAG / Vector', addedHoursEstimate: 16, riskLevel: 'high' });
    } else if (fid === 'lms' || fid === 'video') {
      functionalHours += 18;
      drivers.push({ featureName: name, category: 'Media & Course Platform', addedHoursEstimate: 18, riskLevel: 'medium' });
    } else if (fid === 'booking') {
      functionalHours += 12;
      drivers.push({ featureName: name, category: 'Booking & Scheduling', addedHoursEstimate: 12, riskLevel: 'medium' });
    } else if (fid === 'credits_ledger' || fid === 'referral_affiliate') {
      paymentHours += 10;
      drivers.push({ featureName: name, category: 'Credits & Attribution', addedHoursEstimate: 10, riskLevel: 'medium' });
    } else if (fid.includes('auth') || fid.includes('rbac') || fid.includes('portal') || fid.includes('login')) {
      authHours += 8;
      drivers.push({ featureName: name, category: 'Auth & Security', addedHoursEstimate: 8, riskLevel: 'medium' });
    } else if (
      fid.includes('database') ||
      fid.includes('postgres') ||
      fid.includes('storage') ||
      fid.includes('cache') ||
      fid.includes('migration')
    ) {
      dbHours += 6.5;
      drivers.push({ featureName: name, category: 'Database & Storage', addedHoursEstimate: 6.5, riskLevel: 'medium' });
    } else if (
      /(?:^|_)pay(?:ment|ments|_|$)/.test(fid) ||
      fid.includes('commerce') ||
      fid.includes('razorpay') ||
      fid.includes('stripe') ||
      fid.includes('billing') ||
      fid.includes('invoice')
    ) {
      paymentHours += 10;
      drivers.push({ featureName: name, category: 'Payment & Commerce', addedHoursEstimate: 10, riskLevel: 'medium' });
    } else if (fid.includes('admin') || fid.includes('crm') || fid.includes('cms') || fid.includes('blog') || fid.includes('dashboard')) {
      adminHours += 7.5;
      drivers.push({ featureName: name, category: 'Admin & Operations', addedHoursEstimate: 7.5, riskLevel: 'low' });
    } else {
      functionalHours += 5;
      drivers.push({ featureName: name, category: 'Functional Module', addedHoursEstimate: 5, riskLevel: 'low' });
    }
  }

  // Dependency coupling
  let depth = 1;
  if (authHours > 0) depth += 1;
  if (dbHours > 0 || paymentHours > 0 || adminHours > 0 || functionalHours > 0) depth += 1;
  if (aiHours > 0 || voiceHours > 0) depth += 1;

  // Brand complexity — matches actual catalog IDs ('ready', 'copy', 'scratch') plus legacy aliases
  let brandMultiplier = 1.0;
  if (selection.brandAssetId) {
    const bid = selection.brandAssetId.toLowerCase();
    if (bid === 'scratch' || bid.includes('complete') || bid.includes('enterprise')) {
      brandMultiplier = 1.20;
    } else if (bid === 'copy' || bid.includes('essential') || bid.includes('motion')) {
      brandMultiplier = 1.08;
    } else if (bid === 'ready') {
      brandMultiplier = 1.0;
    }
  }

  const moduleHours = authHours + dbHours + aiHours + voiceHours + paymentHours + adminHours + functionalHours;
  const depthMultiplier = 1.0 + (depth - 1) * 0.10;
  const rawP50 = (baseHours + moduleHours) * depthMultiplier * brandMultiplier;
  const hoursP50 = Math.round(Math.max(10, rawP50) * 10) / 10;
  const hoursP90 = Math.round(Math.max(hoursP50 * 1.25, rawP50 * 1.30) * 10) / 10;

  // Complexity index (1.0 to 5.0)
  const totalFeatures = selectedFeatures.length;
  let compScore = 1.0 + (engineComplexityScore * 0.4) + (totalFeatures * 0.15) + (depth * 0.20) + ((aiHours > 0 ? 0.35 : 0)) + ((voiceHours > 0 ? 0.50 : 0));
  compScore = Math.min(5.0, Math.max(1.0, Math.round(compScore * 10) / 10));

  // Calendar days
  const calendarDaysMin = Math.max(3, Math.ceil(hoursP50 / 5.5));
  const calendarDaysMax = Math.max(calendarDaysMin + 2, Math.ceil(hoursP90 / 4.0));

  // Uncapped sprint label reflecting true scope duration
  let recommendedSprintWeeks = '1 Week Sprint';
  if (calendarDaysMax <= 7) {
    recommendedSprintWeeks = '1 Week Sprint';
  } else if (calendarDaysMax <= 14) {
    recommendedSprintWeeks = '1 to 2 Weeks Sprint';
  } else if (calendarDaysMax <= 21) {
    recommendedSprintWeeks = '2 to 3 Weeks Sprint';
  } else if (calendarDaysMax <= 28) {
    recommendedSprintWeeks = '3 to 4 Weeks Sprint';
  } else if (calendarDaysMax <= 42) {
    recommendedSprintWeeks = '4 to 6 Weeks Sprint';
  } else if (calendarDaysMax <= 56) {
    recommendedSprintWeeks = '6 to 8 Weeks Sprint';
  } else {
    const minWeeks = Math.max(1, Math.ceil(calendarDaysMin / 7));
    const maxWeeks = Math.max(minWeeks + 1, Math.ceil(calendarDaysMax / 7));
    recommendedSprintWeeks = `${minWeeks} to ${maxWeeks} Weeks Sprint`;
  }

  // Risk warnings
  if (voiceHours > 0) {
    riskFactors.push('Real-Time WebRTC / Voice AI integration introduces audio stream latency variance (+18-24h)');
  }
  if (aiHours >= 30) {
    riskFactors.push('Multi-model AI & Vector RAG pipelines require rigorous evaluation testbeds (+14-20h)');
  }
  if (depth >= 4) {
    riskFactors.push('Deep architectural DAG coupling requires staged milestone integration gates');
  }

  drivers.sort((a, b) => b.addedHoursEstimate - a.addedHoursEstimate);

  return {
    hoursP50,
    hoursP90,
    calendarDaysMin,
    calendarDaysMax,
    complexityIndex: compScore,
    recommendedSprintWeeks,
    confidenceScore: 0.65,
    topEffortDrivers: drivers.slice(0, 5),
    riskFactors,
    isFallback: true,
  };
}

export interface MonthlyThirdPartyCostItem {
  label: string;
  providers: string;
  minINR: number;
  maxINR: number;
  minUSD: number;
  maxUSD: number;
}

export interface MonthlyThirdPartyCostEstimate {
  items: MonthlyThirdPartyCostItem[];
  totalMinINR: number;
  totalMaxINR: number;
  totalMinUSD: number;
  totalMaxUSD: number;
}

interface ThirdPartyCostRule {
  ids: string[];
  label: string;
  providers: string;
  minINR: number;
  maxINR: number;
  minUSD: number;
  maxUSD: number;
}

const thirdPartyRunningCostRules = questionnaireDefaults.thirdPartyRunningCosts as {
  engines: ThirdPartyCostRule[];
  features: ThirdPartyCostRule[];
};

function toMonthlyThirdPartyCostItem(rule: ThirdPartyCostRule): MonthlyThirdPartyCostItem {
  return {
    label: rule.label,
    providers: rule.providers,
    minINR: rule.minINR,
    maxINR: rule.maxINR,
    minUSD: rule.minUSD,
    maxUSD: rule.maxUSD,
  };
}

/**
 * Estimates indicative ongoing monthly third-party infrastructure & API costs
 * paid directly by the client to upstream vendors (never billed inside build fees).
 * Rates live in intakeQuestionnaireDefaults.json (`thirdPartyRunningCosts`).
 */
export function estimateMonthlyThirdPartyCosts(
  engineId: string,
  featureIds: string[]
): MonthlyThirdPartyCostEstimate {
  const normalizedEngineId = (engineId || '').toLowerCase();
  const fset = new Set(featureIds.map((id) => id.toLowerCase()));
  const items: MonthlyThirdPartyCostItem[] = [];

  if (normalizedEngineId === 'ai_strategy_audit') {
    return { items: [], totalMinINR: 0, totalMaxINR: 0, totalMinUSD: 0, totalMaxUSD: 0 };
  }

  const { engines: engineRules, features: featureRules } = thirdPartyRunningCostRules;
  const engineRule =
    engineRules.find((rule) => rule.ids.includes(normalizedEngineId)) ??
    engineRules.find((rule) => rule.ids.includes('*'));
  if (engineRule) {
    items.push(toMonthlyThirdPartyCostItem(engineRule));
  }

  for (const rule of featureRules) {
    if (rule.ids.some((id) => fset.has(id))) {
      items.push(toMonthlyThirdPartyCostItem(rule));
    }
  }

  return {
    items,
    totalMinINR: items.reduce((s, i) => s + i.minINR, 0),
    totalMaxINR: items.reduce((s, i) => s + i.maxINR, 0),
    totalMinUSD: items.reduce((s, i) => s + i.minUSD, 0),
    totalMaxUSD: items.reduce((s, i) => s + i.maxUSD, 0),
  };
}

/**
 * Checks whether the buyer's selected target timeline option is shorter than
 * the deterministic scope estimate so expectations are aligned before submission.
 */
export function checkTimelineFit(
  selectedTimeline: string,
  estimate: TimelineEstimateResult
): { isTight: boolean; selectedMaxDays: number | null; warning: string | null } {
  if (!selectedTimeline) return { isTight: false, selectedMaxDays: null, warning: null };
  const rangeMatch = selectedTimeline.match(/(\d+)\s*(?:[–-]|to)\s*(\d+)\s*(?:week|wk)s?/i);
  const singleMatch = !rangeMatch ? selectedTimeline.match(/(\d+)\s*(?:week|wk)s?/i) : null;
  const maxWeeks = rangeMatch
    ? Number.parseInt(rangeMatch[2], 10)
    : singleMatch
      ? Number.parseInt(singleMatch[1], 10)
      : null;

  if (!maxWeeks || !Number.isFinite(maxWeeks)) {
    return { isTight: false, selectedMaxDays: null, warning: null };
  }

  const selectedMaxDays = maxWeeks * 7;
  if (estimate.calendarDaysMin > selectedMaxDays) {
    return {
      isTight: true,
      selectedMaxDays,
      warning: `This scope is estimated at ${estimate.recommendedSprintWeeks} (${estimate.calendarDaysMin}–${estimate.calendarDaysMax} days), which exceeds "${selectedTimeline}". Consider trimming Phase 1 modules or choosing a longer delivery window.`,
    };
  }
  return { isTight: false, selectedMaxDays, warning: null };
}

export interface CanonicalScopeQuoteInput {
  baseEngineTitle?: string;
  selectedFeatures?: string[];
  brandAssetOption?: string;
  maintenancePlan?: string;
  paymentStructure?: PaymentStructure | string;
  promoCode?: PromoDiscountInfo | null;
  fallbackINR?: number;
  fallbackUSD?: number;
}

export interface CanonicalScopeQuoteResult {
  totalINR: number;
  totalUSD: number;
  grossTotalINR?: number;
  grossTotalUSD?: number;
  maintenanceINR: number;
  maintenanceUSD: number;
  matched: boolean;
  quote?: QuoteResult;
}

/**
 * Validates a raw pricing catalog payload for structural and referential integrity.
 */
export function validatePricingCatalog(raw: unknown): {
  valid: boolean;
  errors: string[];
  catalog: PricingCatalog | null;
} {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, errors: ['Catalog must be a JSON object.'], catalog: null };
  }

  const obj = raw as Record<string, unknown>;
  const requiredSections = ['engines', 'features', 'brandAssets', 'maintenancePlans', 'goals', 'quickServices'] as const;
  for (const sec of requiredSections) {
    if (!Array.isArray(obj[sec])) {
      errors.push(`Section '${sec}' must be an array.`);
    }
  }
  if (errors.length > 0) {
    return { valid: false, errors, catalog: null };
  }

  const priceSections = ['engines', 'features', 'brandAssets', 'maintenancePlans', 'quickServices'] as const;
  for (const sec of priceSections) {
    const items = obj[sec] as Array<Record<string, unknown>>;
    const seen = new Set<string>();
    for (const item of items) {
      const id = typeof item?.id === 'string' ? item.id.trim() : '';
      if (!id) {
        errors.push(`Section '${sec}' contains an item missing a non-empty 'id'.`);
        continue;
      }
      if (seen.has(id)) {
        errors.push(`Section '${sec}' contains duplicate id '${id}'.`);
      }
      seen.add(id);

      for (const pk of ['priceINR', 'priceUSD'] as const) {
        const val = item[pk];
        if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
          errors.push(`Section '${sec}' item '${id}' has invalid ${pk}: ${String(val)}`);
        }
      }
    }
  }

  const engineIds = new Set((obj.engines as Array<{ id: string }>).map((e) => e.id));
  const featureIds = new Set((obj.features as Array<{ id: string }>).map((f) => f.id));

  for (const feat of obj.features as Array<{ id: string; dependsOn?: unknown }>) {
    if (Array.isArray(feat.dependsOn)) {
      for (const dep of feat.dependsOn) {
        if (typeof dep !== 'string' || !featureIds.has(dep)) {
          errors.push(`Feature '${feat.id}' references unknown dependsOn '${String(dep)}'.`);
        }
      }
    }
  }

  for (const goal of obj.goals as Array<{ id?: string; recommendedEngineId?: unknown }>) {
    if (typeof goal.recommendedEngineId !== 'string' || !engineIds.has(goal.recommendedEngineId)) {
      errors.push(`Goal '${String(goal.id)}' references unknown recommendedEngineId '${String(goal.recommendedEngineId)}'.`);
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors, catalog: null };
  }

  return {
    valid: true,
    errors: [],
    catalog: raw as PricingCatalog,
  };
}

/**
 * Builds an immutable pricing snapshot from a QuoteResult for storage on client_scopes.
 */
export function buildPricingSnapshot(
  quote: QuoteResult,
  meta: { catalogVersion?: number; catalogChecksum?: string; quotedAt?: string } = {}
): PricingSnapshot {
  return {
    catalogVersion: meta.catalogVersion ?? 0,
    catalogChecksum: meta.catalogChecksum,
    engine: quote.engine
      ? {
          id: quote.engine.id,
          title: quote.engine.title,
          tier: quote.engine.tier,
          priceINR: quote.enginePriceINR,
          priceUSD: quote.enginePriceUSD,
        }
      : null,
    features: quote.features.map((f) => ({
      id: f.id,
      label: f.label,
      priceINR: f.priceINR,
      priceUSD: f.priceUSD,
    })),
    brandAsset: quote.brandAsset
      ? {
          id: quote.brandAsset.id,
          label: quote.brandAsset.label,
          priceINR: quote.brandPriceINR,
          priceUSD: quote.brandPriceUSD,
        }
      : null,
    maintenancePlan: quote.maintenancePlan
      ? {
          id: quote.maintenancePlan.id,
          name: quote.maintenancePlan.name,
          priceINR: quote.maintenancePriceINR,
          priceUSD: quote.maintenancePriceUSD,
        }
      : null,
    bundleDiscountPercent: quote.bundleDiscountPercent,
    bundleDiscountAmountINR: quote.bundleDiscountAmountINR,
    bundleDiscountAmountUSD: quote.bundleDiscountAmountUSD,
    promoCode: quote.promoDiscount,
    promoDiscountAmountINR: quote.promoDiscountAmountINR,
    promoDiscountAmountUSD: quote.promoDiscountAmountUSD,
    grossTotalINR: quote.grossTotalINR,
    grossTotalUSD: quote.grossTotalUSD,
    netTotalINR: quote.netTotalINR,
    netTotalUSD: quote.netTotalUSD,
    settlementFxRate: getSettlementFxRate(),
    quotedAt: meta.quotedAt || new Date().toISOString(),
  };
}

export function matchFeatureFromList(raw: string, list: FeatureItem[]): FeatureItem | undefined {
  const lower = raw.toLowerCase().trim();
  if (!lower) return undefined;
  return list.find(
    (f) =>
      f.id.toLowerCase() === lower ||
      f.label.toLowerCase() === lower ||
      lower.includes(f.label.toLowerCase()) ||
      f.label.toLowerCase().includes(lower)
  );
}

export function matchQuickServiceFromList(
  raw: string,
  list: QuickServiceItem[]
): QuickServiceItem | undefined {
  const lower = raw.toLowerCase().trim();
  if (!lower) return undefined;
  return (
    list.find((q) => q.id.toLowerCase() === lower || q.label.toLowerCase() === lower) ||
    list.find(
      (q) => lower.includes(q.label.toLowerCase()) || q.label.toLowerCase().includes(lower)
    )
  );
}

export function matchMaintenancePlan(
  raw: string,
  list: MaintenancePlanOption[]
): MaintenancePlanOption | undefined {
  const lower = (raw || '').toLowerCase().trim();
  if (!lower) return undefined;
  return list.find(
    (m) =>
      m.id.toLowerCase() === lower ||
      m.name.toLowerCase() === lower ||
      (lower.length > 3 && m.name.toLowerCase().includes(lower)) ||
      (lower.includes('self') && m.id === 'self') ||
      (lower.includes('warranty') && m.id === 'self') ||
      (lower.includes('premium') && m.id === 'premium') ||
      (lower.includes('sla') && m.id === 'premium') ||
      (lower.includes('standard') && m.id === 'standard') ||
      (lower.includes('basic') && m.id === 'basic')
  );
}

export interface ChangeOrderDeltaInput {
  baseEngineTitle?: string;
  currentFeatures?: string[];
  addedFeatures?: string[];
  removedFeatures?: string[];
  brandAssetOption?: string;
  maintenancePlan?: string;
  promoCode?: PromoDiscountInfo | null;
  snapshot?: PricingSnapshot | null;
  catalog?: PricingCatalog;
}

export interface ChangeOrderDeltaResult {
  deltaINR: number;
  deltaUSD: number;
  matchedAddedIds: string[];
  matchedRemovedIds: string[];
  matched: boolean;
}

/**
 * Calculates net Change Order price delta accounting for added features, removed features,
 * bundle discounts, and existing snapshot unit prices where available.
 */
export function calculateChangeOrderDelta(
  input: ChangeOrderDeltaInput
): ChangeOrderDeltaResult {
  const activeCatalog: PricingCatalog = input.catalog ?? (questionnaireDefaults as unknown as PricingCatalog);
  const catalogFeatures = activeCatalog.features || [];

  // Prefer snapshot prices for already-contracted features, live catalog for new features
  const snapshotFeatureMap = new Map(
    (input.snapshot?.features || []).map((f) => [f.id, f])
  );
  const mergedFeatures: FeatureItem[] = catalogFeatures.map((cf) => {
    const snap = snapshotFeatureMap.get(cf.id);
    return snap
      ? { ...cf, priceINR: snap.priceINR, priceUSD: snap.priceUSD }
      : cf;
  });

  const rawEngine = (input.baseEngineTitle || input.snapshot?.engine?.title || '').trim();
  const isQuickService =
    rawEngine.toLowerCase().startsWith('quick service') ||
    rawEngine.toLowerCase() === 'quick_service' ||
    input.snapshot?.engine?.id === 'quick_service';

  if (isQuickService) {
    const rawQuickServices =
      activeCatalog.quickServices || (questionnaireDefaults.quickServices as QuickServiceItem[]) || [];
    const mergedQuickServices: QuickServiceItem[] = rawQuickServices.map((qs) => {
      const snap = snapshotFeatureMap.get(qs.id);
      return snap ? { ...qs, priceINR: snap.priceINR, priceUSD: snap.priceUSD } : qs;
    });
    const currQuickIds = Array.from(
      new Set(
        (input.currentFeatures || [])
          .map((s) => matchQuickServiceFromList(s, mergedQuickServices)?.id)
          .filter((id): id is string => Boolean(id))
      )
    );
    const addQuickIds = Array.from(
      new Set(
        (input.addedFeatures || [])
          .map((s) => matchQuickServiceFromList(s, mergedQuickServices)?.id)
          .filter((id): id is string => typeof id === 'string' && !currQuickIds.includes(id))
      )
    );
    const remQuickIds = Array.from(
      new Set(
        (input.removedFeatures || [])
          .map((s) => matchQuickServiceFromList(s, mergedQuickServices)?.id)
          .filter((id): id is string => typeof id === 'string' && currQuickIds.includes(id))
      )
    );

    if (addQuickIds.length === 0 && remQuickIds.length === 0) {
      return { deltaINR: 0, deltaUSD: 0, matchedAddedIds: [], matchedRemovedIds: [], matched: false };
    }

    const rawPromo = input.promoCode ?? input.snapshot?.promoCode ?? null;
    const promo = rawPromo?.discountType === 'fixed_price' ? null : rawPromo;
    const beforeQuick = calcQuickServiceQuote(mergedQuickServices, currQuickIds, 'INR', promo);
    const nextQuickIds = Array.from(
      new Set([...currQuickIds.filter((id) => !remQuickIds.includes(id)), ...addQuickIds])
    );
    const afterQuick = calcQuickServiceQuote(mergedQuickServices, nextQuickIds, 'INR', promo);
    return {
      deltaINR: Math.max(0, afterQuick.netTotalINR - beforeQuick.netTotalINR),
      deltaUSD: Math.max(0, afterQuick.netTotalUSD - beforeQuick.netTotalUSD),
      matchedAddedIds: addQuickIds,
      matchedRemovedIds: remQuickIds,
      matched: true,
    };
  }

  const currentIds = Array.from(
    new Set(
      (input.currentFeatures || [])
        .map((s) => matchFeatureFromList(s, mergedFeatures)?.id)
        .filter((id): id is string => Boolean(id))
    )
  );
  const addedIds = Array.from(
    new Set(
      (input.addedFeatures || [])
        .map((s) => matchFeatureFromList(s, mergedFeatures)?.id)
        .filter((id): id is string => typeof id === 'string' && !currentIds.includes(id))
    )
  );
  const removedIds = Array.from(
    new Set(
      (input.removedFeatures || [])
        .map((s) => matchFeatureFromList(s, mergedFeatures)?.id)
        .filter((id): id is string => typeof id === 'string' && currentIds.includes(id))
    )
  );

  if (addedIds.length === 0 && removedIds.length === 0) {
    return { deltaINR: 0, deltaUSD: 0, matchedAddedIds: [], matchedRemovedIds: [], matched: false };
  }

  const matchedEngine = activeCatalog.engines.find(
    (e) =>
      e.id.toLowerCase() === rawEngine.toLowerCase() ||
      e.title.toLowerCase() === rawEngine.toLowerCase() ||
      (rawEngine.length > 3 && (rawEngine.toLowerCase().includes(e.title.toLowerCase()) || e.title.toLowerCase().includes(rawEngine.toLowerCase())))
  );

  if (matchedEngine) {
    const enginesWithSnapshot = activeCatalog.engines.map((e) =>
      input.snapshot?.engine && e.id === input.snapshot.engine.id
        ? { ...e, priceINR: input.snapshot.engine.priceINR, priceUSD: input.snapshot.engine.priceUSD }
        : e
    );
    const rawBrand = (input.brandAssetOption || input.snapshot?.brandAsset?.label || '').trim();
    const matchedBrand =
      activeCatalog.brandAssets.find(
        (b) => b.id.toLowerCase() === rawBrand.toLowerCase() || b.label.toLowerCase() === rawBrand.toLowerCase()
      ) || activeCatalog.brandAssets[0];

    // Fixed-price overrides cap the initial contracted package only; post-deposit Change Order
    // add-ons are billed at standard catalog (or percentage/fixed-off) rates.
    const rawPromo = input.promoCode ?? input.snapshot?.promoCode ?? null;
    const promo = rawPromo?.discountType === 'fixed_price' ? null : rawPromo;
    const beforeQuote = calcQuote(
      enginesWithSnapshot,
      mergedFeatures,
      activeCatalog.brandAssets,
      activeCatalog.maintenancePlans,
      {
        engineId: matchedEngine.id,
        featureIds: currentIds,
        brandAssetId: matchedBrand?.id,
        promoCode: promo,
      },
      'INR'
    );

    const nextFeatureIds = Array.from(
      new Set([
        ...currentIds.filter((id) => !removedIds.includes(id)),
        ...addedIds,
        ...resolveFeatureDependencies(addedIds, mergedFeatures),
      ])
    );

    const afterQuote = calcQuote(
      enginesWithSnapshot,
      mergedFeatures,
      activeCatalog.brandAssets,
      activeCatalog.maintenancePlans,
      {
        engineId: matchedEngine.id,
        featureIds: nextFeatureIds,
        brandAssetId: matchedBrand?.id,
        promoCode: promo,
      },
      'INR'
    );

    return {
      deltaINR: Math.max(0, afterQuote.netTotalINR - beforeQuote.netTotalINR),
      deltaUSD: Math.max(0, afterQuote.netTotalUSD - beforeQuote.netTotalUSD),
      matchedAddedIds: addedIds,
      matchedRemovedIds: removedIds,
      matched: true,
    };
  }

  const addedSumINR = addedIds.reduce((s, id) => s + (mergedFeatures.find((f) => f.id === id)?.priceINR || 0), 0);
  const addedSumUSD = addedIds.reduce((s, id) => s + (mergedFeatures.find((f) => f.id === id)?.priceUSD || 0), 0);
  const removedSumINR = removedIds.reduce((s, id) => s + (mergedFeatures.find((f) => f.id === id)?.priceINR || 0), 0);
  const removedSumUSD = removedIds.reduce((s, id) => s + (mergedFeatures.find((f) => f.id === id)?.priceUSD || 0), 0);

  return {
    deltaINR: Math.max(0, addedSumINR - removedSumINR),
    deltaUSD: Math.max(0, addedSumUSD - removedSumUSD),
    matchedAddedIds: addedIds,
    matchedRemovedIds: removedIds,
    matched: true,
  };
}

/**
 * Recalculates canonical INR and USD scope totals from the active pricing catalog
 * so URL parameters and client POST bodies cannot tamper with commercial quotes.
 */
export function recalculateCanonicalScopeQuote(
  input: CanonicalScopeQuoteInput,
  catalog?: PricingCatalog
): CanonicalScopeQuoteResult {
  const activeCatalog = catalog ?? (questionnaireDefaults as unknown as PricingCatalog);
  const engines = activeCatalog.engines as BaseEngineItem[];
  const features = activeCatalog.features as FeatureItem[];
  const brandAssets = activeCatalog.brandAssets as BrandAssetOption[];
  const maintenancePlans = activeCatalog.maintenancePlans as MaintenancePlanOption[];
  const quickServices = (activeCatalog.quickServices || []) as QuickServiceItem[];

  const rawEngine = (input.baseEngineTitle || '').trim();
  const rawFeatures = Array.isArray(input.selectedFeatures) ? input.selectedFeatures : [];
  const rawBrand = (input.brandAssetOption || '').trim();
  const rawMaint = (input.maintenancePlan || '').trim();

  const resolvedMaintPlan = matchMaintenancePlan(rawMaint, maintenancePlans);
  const defaultMaintINR = resolvedMaintPlan?.priceINR ?? 0;
  const defaultMaintUSD = resolvedMaintPlan?.priceUSD ?? 0;

  if (!rawEngine) {
    return {
      totalINR: Number(input.fallbackINR) || 0,
      totalUSD: Number(input.fallbackUSD) || 0,
      maintenanceINR: defaultMaintINR,
      maintenanceUSD: defaultMaintUSD,
      matched: false,
    };
  }

  // 1. Check Quick Service Package
  if (rawEngine.toLowerCase().startsWith('quick service') || rawEngine.toLowerCase() === 'quick_service') {
    const matchedQuickIds = Array.from(
      new Set(
        rawFeatures
          .map((f) => matchQuickServiceFromList(String(f), quickServices)?.id)
          .filter((id): id is string => Boolean(id))
      )
    );
    const matchedQuickItems = matchedQuickIds
      .map((id) => quickServices.find((qs) => qs.id === id))
      .filter((qs): qs is QuickServiceItem => Boolean(qs));

    if (matchedQuickIds.length > 0) {
      const promo = input.promoCode ?? null;
      const qQuote = calcQuickServiceQuote(
        quickServices,
        matchedQuickIds,
        'INR',
        promo,
        input.paymentStructure
      );
      const grossINR = qQuote.grossTotalINR;
      const grossUSD = qQuote.grossTotalUSD;
      const promoDiscountAmountINR = qQuote.promoDiscountAmountINR;
      const promoDiscountAmountUSD = qQuote.promoDiscountAmountUSD;

      const netINR = qQuote.netTotalINR;
      const netUSD = qQuote.netTotalUSD;

      const quickQuoteResult: QuoteResult = {
        currency: 'INR',
        engine: {
          id: 'quick_service',
          title: rawEngine,
          tier: 'Quick Sprint',
          priceINR: 0,
          priceUSD: 0,
          laymanDescription: 'Standalone Quick Engineering Sprint',
          techSpecs: matchedQuickItems.map((q) => q.techSpecs).filter(Boolean).join('; '),
        },
        features: matchedQuickItems.map((q) => ({
          id: q.id,
          label: q.label,
          priceINR: q.priceINR,
          priceUSD: q.priceUSD,
          laymanDescription: q.laymanDescription,
          techSpecs: q.techSpecs,
        })),
        brandAsset: null,
        maintenancePlan: resolvedMaintPlan ?? null,
        enginePrice: 0,
        featuresPrice: grossINR,
        brandPrice: 0,
        maintenancePrice: defaultMaintINR,
        enginePriceINR: 0,
        enginePriceUSD: 0,
        featuresPriceINR: grossINR,
        featuresPriceUSD: grossUSD,
        brandPriceINR: 0,
        brandPriceUSD: 0,
        maintenancePriceINR: defaultMaintINR,
        maintenancePriceUSD: defaultMaintUSD,
        bundleDiscountPercent: 0,
        bundleDiscountAmountINR: 0,
        bundleDiscountAmountUSD: 0,
        promoDiscount: promo,
        promoDiscountAmountINR,
        promoDiscountAmountUSD,
        grossTotal: grossINR,
        grossTotalINR: grossINR,
        grossTotalUSD: grossUSD,
        netTotal: netINR,
        netTotalINR: netINR,
        netTotalUSD: netUSD,
        total: netINR,
        totalINR: netINR,
        totalUSD: netUSD,
        paymentStructure: qQuote.paymentStructure,
        deposit: qQuote.deposit,
        depositINR: qQuote.depositINR,
        depositUSD: qQuote.depositUSD,
        beta: qQuote.beta,
        betaINR: qQuote.betaINR,
        betaUSD: qQuote.betaUSD,
        balance: qQuote.balance,
        balanceINR: qQuote.balanceINR,
        balanceUSD: qQuote.balanceUSD,
        itemized: matchedQuickItems.map((q) => ({
          label: q.label,
          priceINR: q.priceINR,
          priceUSD: q.priceUSD,
        })),
      };

      return {
        totalINR: netINR,
        totalUSD: netUSD,
        grossTotalINR: grossINR,
        grossTotalUSD: grossUSD,
        maintenanceINR: defaultMaintINR,
        maintenanceUSD: defaultMaintUSD,
        matched: true,
        quote: quickQuoteResult,
      };
    }
  }

  // 2. Match Base Engine from Catalog (including mode-aware diagnostic label alias)
  const rawEngineLower = rawEngine.toLowerCase();
  const isDiagnosticAlias =
    rawEngineLower.includes('48-hour problem diagnosis') ||
    rawEngineLower.includes('problem diagnosis') ||
    rawEngineLower.includes('architecture audit');
  const matchedEngine = engines.find(
    (e) =>
      e.id.toLowerCase() === rawEngineLower ||
      e.title.toLowerCase() === rawEngineLower ||
      rawEngineLower.includes(e.title.toLowerCase()) ||
      e.title.toLowerCase().includes(rawEngineLower) ||
      (isDiagnosticAlias && e.id === 'ai_strategy_audit')
  );

  if (!matchedEngine) {
    return {
      totalINR: Number(input.fallbackINR) || 0,
      totalUSD: Number(input.fallbackUSD) || 0,
      maintenanceINR: defaultMaintINR,
      maintenanceUSD: defaultMaintUSD,
      matched: false,
    };
  }

  const matchedFeatureIds = features
    .filter((f) =>
      rawFeatures.some((featStr) => {
        const lower = featStr.trim().toLowerCase();
        if (!lower) return false;
        return (
          lower === f.id.toLowerCase() ||
          lower === f.label.toLowerCase() ||
          lower.includes(f.label.toLowerCase()) ||
          f.label.toLowerCase().includes(lower)
        );
      })
    )
    .map((f) => f.id);

  const extraDeps = resolveFeatureDependencies(matchedFeatureIds, features);
  const allFeatureIds = Array.from(new Set([...matchedFeatureIds, ...extraDeps]));

  const matchedBrand =
    brandAssets.find(
      (b) =>
        b.id.toLowerCase() === rawBrand.toLowerCase() ||
        b.label.toLowerCase() === rawBrand.toLowerCase() ||
        (rawBrand.length > 3 && b.label.toLowerCase().includes(rawBrand.toLowerCase()))
    ) || brandAssets[0];

  const quote = calcQuote(
    engines,
    features,
    brandAssets,
    maintenancePlans,
    {
      engineId: matchedEngine.id,
      featureIds: allFeatureIds,
      brandAssetId: matchedBrand?.id,
      maintenancePlanId: resolvedMaintPlan?.id,
      promoCode: input.promoCode ?? null,
      paymentStructure: input.paymentStructure,
    },
    'INR'
  );

  return {
    totalINR: quote.netTotalINR,
    totalUSD: quote.netTotalUSD,
    grossTotalINR: Math.max(0, quote.grossTotalINR - quote.bundleDiscountAmountINR),
    grossTotalUSD: Math.max(0, quote.grossTotalUSD - quote.bundleDiscountAmountUSD),
    maintenanceINR: quote.maintenancePriceINR,
    maintenanceUSD: quote.maintenancePriceUSD,
    matched: true,
    quote,
  };
}

/**
 * Merges a settled Change Order into an existing scope:
 * - Resolves transitive `dependsOn` prerequisites for added catalog features
 * - Removes dropped features
 * - Updates total INR/USD and refreshes `pricing_snapshot` cleanly
 */
export function mergeChangeOrderIntoScope(input: {
  scope: {
    base_engine?: string;
    features?: unknown;
    brand_asset?: string;
    maintenance_plan?: string;
    payment_structure?: string;
    total_cost_inr?: number | string;
    total_cost_usd?: number | string;
    pricing_snapshot?: PricingSnapshot | null;
    catalog_version?: number;
    metadata?: Record<string, unknown>;
  };
  addedFeatures: string[];
  removedFeatures: string[];
  priceDeltaINR: number;
  priceDeltaUSD: number;
  catalog?: PricingCatalog;
}): {
  mergedFeatures: string[];
  nextTotalINR: number;
  nextTotalUSD: number;
  nextSnapshot: PricingSnapshot | null;
  nextMetadata?: Record<string, unknown>;
} {
  const activeCatalog: PricingCatalog = input.catalog ?? (questionnaireDefaults as unknown as PricingCatalog);
  const catalogFeatures = activeCatalog.features || [];
  const catalogQuickServices =
    activeCatalog.quickServices || (questionnaireDefaults.quickServices as QuickServiceItem[]) || [];

  const prevSnap = input.scope.pricing_snapshot ?? null;
  const scopeMeta = (input.scope.metadata && typeof input.scope.metadata === 'object'
    ? input.scope.metadata
    : {}) as Record<string, unknown>;
  const rawEngine = (input.scope.base_engine || prevSnap?.engine?.title || '').trim();
  const isQuickService =
    rawEngine.toLowerCase().startsWith('quick service') ||
    rawEngine.toLowerCase() === 'quick_service' ||
    prevSnap?.engine?.id === 'quick_service' ||
    scopeMeta.engineId === 'quick_service';

  const currentFeatures = Array.isArray(input.scope.features)
    ? input.scope.features.map((f) => String(f))
    : [];

  const removedRawSet = new Set(
    (input.removedFeatures || []).map((f) => String(f).trim().toLowerCase()).filter(Boolean)
  );

  let mergedFeatures: string[];
  let mergedIdsForMeta: string[] = [];

  if (isQuickService) {
    const removedQuickIdSet = new Set(
      (input.removedFeatures || [])
        .map((f) => matchQuickServiceFromList(String(f), catalogQuickServices)?.id)
        .filter((id): id is string => Boolean(id))
    );

    const survivingFeatures = currentFeatures.filter((featStr) => {
      if (removedRawSet.has(featStr.trim().toLowerCase())) return false;
      const matchedId = matchQuickServiceFromList(featStr, catalogQuickServices)?.id;
      if (matchedId && removedQuickIdSet.has(matchedId)) return false;
      return true;
    });

    const addedQuickIds: string[] = [];
    const customAddedLabels: string[] = [];
    for (const rawAdded of input.addedFeatures || []) {
      const str = String(rawAdded).trim();
      if (!str) continue;
      const matched = matchQuickServiceFromList(str, catalogQuickServices);
      if (matched) {
        if (!addedQuickIds.includes(matched.id)) addedQuickIds.push(matched.id);
      } else {
        customAddedLabels.push(str);
      }
    }

    const addedQuickLabels = addedQuickIds
      .map((id) => catalogQuickServices.find((q) => q.id === id)?.label)
      .filter((lbl): lbl is string => Boolean(lbl));

    mergedFeatures = Array.from(
      new Set([...survivingFeatures, ...addedQuickLabels, ...customAddedLabels])
    );
    mergedIdsForMeta = mergedFeatures
      .map((f) => matchQuickServiceFromList(f, catalogQuickServices)?.id)
      .filter((id): id is string => Boolean(id));
  } else {
    const removedIdSet = new Set(
      (input.removedFeatures || [])
        .map((f) => matchFeatureFromList(String(f), catalogFeatures)?.id)
        .filter((id): id is string => Boolean(id))
    );

    const survivingFeatures = currentFeatures.filter((featStr) => {
      if (removedRawSet.has(featStr.trim().toLowerCase())) return false;
      const matchedId = matchFeatureFromList(featStr, catalogFeatures)?.id;
      if (matchedId && removedIdSet.has(matchedId)) return false;
      return true;
    });

    const addedMatchedIds: string[] = [];
    const customAddedLabels: string[] = [];
    for (const rawAdded of input.addedFeatures || []) {
      const str = String(rawAdded).trim();
      if (!str) continue;
      const matched = matchFeatureFromList(str, catalogFeatures);
      if (matched) {
        if (!addedMatchedIds.includes(matched.id)) addedMatchedIds.push(matched.id);
      } else {
        customAddedLabels.push(str);
      }
    }

    const extraDeps = resolveFeatureDependencies(addedMatchedIds, catalogFeatures);
    const allAddedIds = Array.from(new Set([...addedMatchedIds, ...extraDeps]));
    const addedCatalogLabels = allAddedIds
      .map((id) => catalogFeatures.find((f) => f.id === id)?.label)
      .filter((lbl): lbl is string => Boolean(lbl));

    mergedFeatures = Array.from(
      new Set([...survivingFeatures, ...addedCatalogLabels, ...customAddedLabels])
    );
    mergedIdsForMeta = mergedFeatures
      .map((f) => matchFeatureFromList(f, catalogFeatures)?.id)
      .filter((id): id is string => Boolean(id));
  }

  const nextTotalINR = Math.max(0, (Number(input.scope.total_cost_inr) || 0) + (Number(input.priceDeltaINR) || 0));
  const nextTotalUSD = Math.max(0, (Number(input.scope.total_cost_usd) || 0) + (Number(input.priceDeltaUSD) || 0));

  const snapshotFeatureMap = new Map((prevSnap?.features || []).map((f) => [f.id, f]));
  const mergedFeaturesWithPrices: FeatureItem[] = catalogFeatures.map((cf) => {
    const snap = snapshotFeatureMap.get(cf.id);
    return snap ? { ...cf, priceINR: snap.priceINR, priceUSD: snap.priceUSD } : cf;
  });
  const mergedQuickWithPrices: QuickServiceItem[] = catalogQuickServices.map((qs) => {
    const snap = snapshotFeatureMap.get(qs.id);
    return snap ? { ...qs, priceINR: snap.priceINR, priceUSD: snap.priceUSD } : qs;
  });
  const catalogWithSnapPrices: PricingCatalog = {
    ...activeCatalog,
    engines: activeCatalog.engines.map((e) =>
      prevSnap?.engine && e.id === prevSnap.engine.id
        ? { ...e, priceINR: prevSnap.engine.priceINR, priceUSD: prevSnap.engine.priceUSD }
        : e
    ),
    features: mergedFeaturesWithPrices,
    quickServices: mergedQuickWithPrices,
    brandAssets: activeCatalog.brandAssets.map((b) =>
      prevSnap?.brandAsset && b.id === prevSnap.brandAsset.id
        ? { ...b, priceINR: prevSnap.brandAsset.priceINR, priceUSD: prevSnap.brandAsset.priceUSD }
        : b
    ),
  };

  const promo =
    prevSnap?.promoCode ??
    ((scopeMeta.promoCode || scopeMeta.appliedPromoCode) as PromoDiscountInfo | undefined) ??
    null;

  const canonical = recalculateCanonicalScopeQuote(
    {
      baseEngineTitle: rawEngine || (isQuickService ? 'Quick Service Sprint' : ''),
      selectedFeatures: mergedFeatures,
      brandAssetOption: input.scope.brand_asset || prevSnap?.brandAsset?.label,
      maintenancePlan: input.scope.maintenance_plan || prevSnap?.maintenancePlan?.name,
      paymentStructure: input.scope.payment_structure,
      promoCode: promo,
    },
    catalogWithSnapPrices
  );

  let nextSnapshot: PricingSnapshot | null = prevSnap;
  if (canonical.quote) {
    nextSnapshot = buildPricingSnapshot(canonical.quote, {
      catalogVersion: prevSnap?.catalogVersion ?? input.scope.catalog_version ?? activeCatalog.version ?? 0,
      catalogChecksum: prevSnap?.catalogChecksum ?? activeCatalog.checksum,
    });
    nextSnapshot.netTotalINR = nextTotalINR;
    nextSnapshot.netTotalUSD = nextTotalUSD;
  } else if (prevSnap) {
    nextSnapshot = {
      ...prevSnap,
      netTotalINR: nextTotalINR,
      netTotalUSD: nextTotalUSD,
      quotedAt: new Date().toISOString(),
    };
  }

  let nextMetadata: Record<string, unknown> | undefined;
  if (input.scope.metadata && typeof input.scope.metadata === 'object') {
    const hasIdsInMeta =
      Array.isArray(scopeMeta.quickServiceIds) || Array.isArray(scopeMeta.featureIds);
    if (hasIdsInMeta) {
      nextMetadata = {
        ...scopeMeta,
        ...(Array.isArray(scopeMeta.featureIds) ? { featureIds: mergedIdsForMeta } : {}),
        ...(isQuickService && Array.isArray(scopeMeta.quickServiceIds)
          ? { quickServiceIds: mergedIdsForMeta }
          : {}),
      };
    }
  }

  return {
    mergedFeatures,
    nextTotalINR,
    nextTotalUSD,
    nextSnapshot,
    ...(nextMetadata ? { nextMetadata } : {}),
  };
}

