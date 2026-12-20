import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import confetti from 'canvas-confetti';
import type {
  GoalArchetype,
  BaseEngineItem,
  BrandAssetOption,
  MaintenancePlanOption,
  FeatureItem,
  QuickServiceItem,
  ResumeData,
} from '@/data/resume';
import {
  calcQuote,
  calcQuickServiceQuote,
  resolveDefaultCurrency,
  resolveFeatureDependencies,
  findDependentFeatures,
  type Currency,
  type PromoDiscountInfo,
} from '@/lib/pricing';
import type { ParseIntentResponse } from '@/lib/rag-client';
import {
  containsDiscoverySecret,
  type DiscoveryBrief,
  type EngagementMode,
} from '@/lib/clientOrder';
import type { DiagnosticDraftData } from './StepDiagnosticIntake';
import { generateQuestionnairePDF, generateQuestionnairePDFBase64 } from '@/utils/pdfGenerator';
import { useAuth } from '@/context/AuthContext';
import { isAdminEmail, signInWithGoogle } from '@/lib/auth';
import type { User } from '@supabase/supabase-js';

export const normalizeGoalLabel = (s: string): string =>
  s.replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\u{FE00}-\u{FE0F}\u{200D}\s]+/gu, '').trim();

function computePostBundleSubtotal(params: {
  serviceType: 'full' | 'quick' | 'care' | null;
  currency: Currency;
  quickServices: QuickServiceItem[];
  selectedQuickServices: string[];
  grossTotalINR: number;
  grossTotalUSD: number;
  bundleDiscountAmountINR?: number;
  bundleDiscountAmountUSD?: number;
}): number {
  if (params.serviceType === 'quick') {
    return params.currency === 'INR'
      ? params.quickServices
          .filter((s) => params.selectedQuickServices.includes(s.id))
          .reduce((sum, s) => sum + s.priceINR, 0)
      : params.quickServices
          .filter((s) => params.selectedQuickServices.includes(s.id))
          .reduce((sum, s) => sum + s.priceUSD, 0);
  }
  return Math.max(
    0,
    params.currency === 'INR'
      ? params.grossTotalINR - (params.bundleDiscountAmountINR || 0)
      : params.grossTotalUSD - (params.bundleDiscountAmountUSD || 0)
  );
}

async function requestPromoValidation(
  code: string,
  currency: Currency,
  subtotal: number
): Promise<{ ok: true; promo: PromoDiscountInfo } | { ok: false; error: string }> {
  try {
    const res = await fetch('/api/scoping/validate-promo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, currency, subtotal }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.valid) {
      return {
        ok: true,
        promo: {
          code: data.code,
          discountType: data.discountType,
          discountValue: data.discountValue,
          discountAmountINR: data.discountAmountINR,
          discountAmountUSD: data.discountAmountUSD,
          promoCurrency: data.promoCurrency,
        },
      };
    }
    return {
      ok: false,
      error: typeof data.error === 'string' ? data.error : 'Invalid or expired promo code.',
    };
  } catch {
    return { ok: false, error: 'Failed to validate promo code.' };
  }
}

export interface IntakePreset {
  goalId?: string;
  engineId?: string;
  engagementMode?: EngagementMode;
  serviceType?: 'full' | 'quick' | 'care';
  quickServiceId?: string;
  featureIds?: string[];
  brandId?: string;
  careId?: string;
  currency?: 'INR' | 'USD';
  paymentStructure?: '50/50' | '40/30/30';
  promoCode?: string;
}

export interface IntakeFormData {
  companyName: string;
  contactEmail: string;
  targetClientEmail?: string;
  contactPhone: string;
  projectGoal: string;
  businessKPI: string;
  projectStartType: 'greenfield' | 'legacy_rebuild';
  designReadiness: 'figma_ready' | 'needs_design_system' | 'needs_copywriting';
  hostingOwnership: 'client_owned' | 'needs_setup';
  taxInvoicingPreference: 'standard' | 'corporate_gst';
  targetAudience: string;
  selectedBaseEngineId: string;
  selectedFeatures: string[];
  selectedBrandAssetId: string;
  selectedMaintenanceId: string;
  paymentStructure: '50/50' | '40/30/30';
  timeline: string;
  additionalNotes: string;
  agreedToTerms: boolean;
}

export const GOAL_CATEGORIES: { id: 'all' | 'websites' | 'saas' | 'ai_widgets'; label: string; ids: string[] }[] = [
  { id: 'all', label: 'All Archetypes', ids: [] },
  { id: 'websites', label: 'Websites & Stores', ids: ['landing_page', 'business_multipage', 'ecommerce', 'booking_appointments'] },
  { id: 'saas', label: 'SaaS & Apps', ids: ['saas_app', 'lms_portal', 'crm_admin'] },
  { id: 'ai_widgets', label: 'AI & Custom Tools', ids: ['ai_rag_app', 'autonomous_agents', 'voice_ai_agent_app', 'vision_ocr_saas', 'standalone_voice_bot', 'standalone_chatbot', 'ai_strategy_consulting', 'custom'] },
];

export const FEATURE_CATEGORIES = [
  {
    id: 'security_infra',
    title: 'Security, Auth & Core Infrastructure',
    description: 'User access control, administration center, and data migration pipelines',
    featureIds: ['auth', 'admin', 'migration'],
  },
  {
    id: 'commerce_billing',
    title: 'Commerce, Booking & Monetization',
    description: 'Payment gateway integration, AI credit ledgers, referral attribution, online scheduling, store, and courses',
    featureIds: ['payments', 'credits_ledger', 'referral_affiliate', 'booking', 'commerce', 'lms'],
  },
  {
    id: 'ai_automation',
    title: 'AI Knowledge Base & Workflows',
    description: 'Vector search (RAG), autonomous AI agents, voice AI, vision OCR, automated emails, CRM tracking, and webhooks',
    featureIds: ['ai_rag', 'ai_agents', 'ai_voice_agent', 'ai_vision_ocr', 'email', 'crm', 'integrations'],
  },
  {
    id: 'engagement_cx',
    title: 'Content, Mobile & CX Localization',
    description: 'Headless blog CMS, installable PWA shell, multi-language localization, and video streaming',
    featureIds: ['cms', 'pwa', 'i18n', 'video'],
  },
];

export const QUICK_CATEGORIES: { id: string; label: string; categories: readonly string[] }[] = [
  { id: 'all', label: 'All Services', categories: [] },
  { id: 'ai', label: 'AI & Chatbots', categories: ['ai', 'AI & Intelligence'] },
  { id: 'integration', label: 'Integrations & Payments', categories: ['integration', 'email', 'Integrations & Payments'] },
  { id: 'performance', label: 'Speed & SEO', categories: ['performance', 'Optimization & Growth', 'Security & Infrastructure'] },
];

export function useIntakeFormState(
  resumeData: ResumeData | null,
  initialPreset: IntakePreset | null,
  user: User | null,
  isNoir: boolean
) {
  const { getAccessToken } = useAuth();
  const intakeConfig = resumeData?.intake;

  const goals = useMemo(() => {
    return intakeConfig?.goals?.length ? intakeConfig.goals : [];
  }, [intakeConfig]);

  const engines = useMemo(() => {
    return intakeConfig?.engines?.length ? intakeConfig.engines : [];
  }, [intakeConfig]);

  const features = useMemo(() => {
    return intakeConfig?.features?.length ? intakeConfig.features : [];
  }, [intakeConfig]);

  const brandAssets = useMemo(() => {
    return intakeConfig?.brandAssets?.length ? intakeConfig.brandAssets : [];
  }, [intakeConfig]);

  const maintenancePlans = useMemo(() => {
    return intakeConfig?.maintenancePlans?.length ? intakeConfig.maintenancePlans : [];
  }, [intakeConfig]);

  const quickServices = useMemo(() => {
    return intakeConfig?.quickServices?.length ? intakeConfig.quickServices : [];
  }, [intakeConfig]);

  const initialGoal = useMemo(() => {
    if (initialPreset?.goalId) {
      return goals.find((g: GoalArchetype) => g.id === initialPreset.goalId) || null;
    }
    return null;
  }, [initialPreset, goals]);

  const initialEngine = useMemo(() => {
    if (initialPreset?.engineId) {
      return engines.find((e: BaseEngineItem) => e.id === initialPreset.engineId) || null;
    }
    return null;
  }, [initialPreset, engines]);

  const initialArchetype = useMemo(() => initialGoal || goals[0] || {
    id: 'business_multipage',
    label: 'Multi-Page Business Website',
    description: 'Corporate platform with CMS and analytics.',
    recommendedEngineId: 'engine_multipage',
    compulsoryFeatureLabels: ['Admin CMS Center'],
    primaryOutcome: 'Increase inbound conversion',
  }, [initialGoal, goals]);

  const initialEngineObj = initialEngine || engines.find((e: BaseEngineItem) => e.id === initialArchetype.recommendedEngineId) || engines[0];

  /** Resolve a feature label to its ID. */
  const labelToId = useCallback((label: string) => {
    return features.find((f: FeatureItem) => f.label === label)?.id;
  }, [features]);

  /** Resolve compulsory labels → IDs, merge with any deep-link preset IDs. */
  const initialFeatureIds = useMemo(() => {
    const compulsoryIds = initialArchetype.compulsoryFeatureLabels
      .map((label: string) => features.find((f: FeatureItem) => f.label === label)?.id)
      .filter(Boolean) as string[];

    if (initialPreset?.featureIds && initialPreset.featureIds.length > 0) {
      const merged = new Set([...initialPreset.featureIds, ...compulsoryIds]);
      return Array.from(merged);
    }
    return compulsoryIds;
  }, [initialPreset, features, initialArchetype]);

  const [currentStep, setCurrentStep] = useState(() => (initialPreset?.serviceType === 'care' ? 4 : 1));
  const [engagementMode, setEngagementMode] = useState<EngagementMode>(() =>
    initialPreset?.engagementMode === 'fde' ? 'fde' : 'productized'
  );
  const [diagnosticData, setDiagnosticData] = useState<DiagnosticDraftData>({
    problemStatement: '',
    currentWorkflow: '',
    desiredOutcome: '',
    evidenceLinksText: '',
  });
  const [serviceType, setServiceType] = useState<'full' | 'quick' | 'care' | null>(() =>
    initialPreset?.engagementMode === 'fde'
      ? 'full'
      : initialPreset?.serviceType === 'care'
        ? 'full'
        : initialPreset?.serviceType || null
  );
  const [currency, setCurrencyState] = useState<Currency>(() => initialPreset?.currency || resolveDefaultCurrency(null));
  const [selectedQuickServices, setSelectedQuickServices] = useState<string[]>(() =>
    initialPreset?.quickServiceId ? [initialPreset.quickServiceId] : []
  );
  const [quickStep, setQuickStep] = useState(initialPreset?.quickServiceId ? 2 : 1);
  const [quickFormData, setQuickFormData] = useState({
    companyName: '',
    contactEmail: user?.email || '',
    contactPhone: '',
    siteUrl: '',
    additionalNotes: '',
    agreedToTerms: false,
  });
  const [selectedGoalCategory, setSelectedGoalCategory] = useState<'all' | 'websites' | 'saas' | 'ai_widgets'>('all');
  const [selectedQuickCategory, setSelectedQuickCategory] = useState<'all' | 'ai' | 'integration' | 'performance'>('all');
  const [showEngineOverride, setShowEngineOverride] = useState(false);
  const [showMobileFormula, setShowMobileFormula] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [emailSubmitAttempted, setEmailSubmitAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [activePopoverId, setActivePopoverId] = useState<string | null>(null);
  const [popoverAnchor, setPopoverAnchor] = useState<{ x: number; y: number } | null>(null);
  const [lockedHintId, setLockedHintId] = useState<string | null>(null);
  const [recaptchaUnavailable, setRecaptchaUnavailable] = useState(false);

  const injectRecaptchaScript = useCallback((forceReload = false) => {
    const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;
    if (!siteKey || typeof document === 'undefined') return;
    const existing = document.getElementById('recaptcha-script');
    if (existing) {
      if (!forceReload) return;
      existing.remove();
    }
    const script = document.createElement('script');
    script.id = 'recaptcha-script';
    script.src = `https://www.google.com/recaptcha/api.js?render=${siteKey}`;
    script.async = true;
    script.onload = () => setRecaptchaUnavailable(false);
    script.onerror = () => setRecaptchaUnavailable(true);
    document.head.appendChild(script);
  }, []);

  useEffect(() => {
    injectRecaptchaScript(false);
  }, [injectRecaptchaScript]);

  const loadRecaptchaScript = useCallback((forceReload = false) => {
    if (forceReload) {
      setRecaptchaUnavailable(false);
    }
    injectRecaptchaScript(forceReload);
  }, [injectRecaptchaScript]);

  const executeRecaptcha = useCallback(async (action: string): Promise<string | undefined> => {
    const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;
    if (!siteKey || typeof window === 'undefined' || recaptchaUnavailable) {
      return undefined;
    }

    if (!window.grecaptcha) {
      injectRecaptchaScript(false);
      const deadline = Date.now() + 2500;
      while (!window.grecaptcha && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 100));
      }
    }

    if (!window.grecaptcha) {
      setRecaptchaUnavailable(true);
      return undefined;
    }

    try {
      return await new Promise<string>((resolve) => {
        window.grecaptcha!.ready(() => {
          window.grecaptcha!.execute(siteKey, { action })
            .then((token) => resolve(token))
            .catch(() => {
              setRecaptchaUnavailable(true);
              resolve('');
            });
        });
      });
    } catch (rcErr) {
      console.warn('reCAPTCHA execution warning:', rcErr);
      setRecaptchaUnavailable(true);
      return undefined;
    }
  }, [recaptchaUnavailable, injectRecaptchaScript]);

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [appliedPromo, setAppliedPromo] = useState<PromoDiscountInfo | null>(() => {
    if (typeof window === 'undefined' || initialPreset?.engineId || initialPreset?.featureIds) {
      return null;
    }
    try {
      const stored = localStorage.getItem('prateeq_pending_scope');
      if (stored) {
        const parsed = JSON.parse(stored) as Record<string, unknown>;
        const meta = (parsed?.metadata || {}) as Record<string, unknown>;
        const rawPromo = (meta.promoCode || parsed?.promoCode || parsed?.appliedPromoCode) as
          | PromoDiscountInfo
          | undefined;
        if (rawPromo && typeof rawPromo.code === 'string' && rawPromo.code.trim()) {
          return rawPromo;
        }
      }
    } catch {
      // Ignore corrupt localStorage payload
    }
    return null;
  });
  const [cascadeState, setCascadeState] = useState<{ targetFeature: FeatureItem; dependentFeatures: FeatureItem[] } | null>(null);
  const [chatSessionId, setChatSessionId] = useState<string | null>(() => {
    if (typeof document !== 'undefined') {
      const match = document.cookie.match(/(?:^|; )prateeq_chat_session_id=([^;]*)/);
      return match ? decodeURIComponent(match[1]) : null;
    }
    return null;
  });
  const [chatTranscript, setChatTranscript] = useState<
    Array<{ role: string; content: string; timestamp?: string }>
  >([]);

  const [formData, setFormData] = useState<IntakeFormData>(() => {
    let restoredBaseEngineId = initialEngineObj.id;
    let restoredFeatures = initialFeatureIds;
    let restoredBrandId = initialPreset?.brandId || brandAssets[0]?.id || 'ready';
    let restoredMaintenanceId = initialPreset?.careId || '';
    let restoredPaymentStructure: '50/50' | '40/30/30' =
      initialPreset?.paymentStructure === '40/30/30' ? '40/30/30' : '50/50';
    let restoredCompany = user?.user_metadata?.full_name || '';
    let restoredGoal = normalizeGoalLabel(initialArchetype.label);
    let restoredKpi = normalizeGoalLabel(initialArchetype.primaryOutcome || initialArchetype.description);

    if (typeof window !== 'undefined' && !initialPreset?.engineId && !initialPreset?.featureIds) {
      try {
        const stored = localStorage.getItem('prateeq_pending_scope');
        if (stored) {
          const parsed = JSON.parse(stored);
          const meta = (parsed.metadata || {}) as Record<string, unknown>;

          if ((parsed.paymentStructure || parsed.payment_structure) === '40/30/30') {
            restoredPaymentStructure = '40/30/30';
          }

          // Match engine
          const rawEngine = (parsed.selectedBaseEngineId || meta.selectedEngineId || parsed.baseEngineTitle || parsed.base_engine || '') as string;
          const foundEngine = engines.find((e: BaseEngineItem) => e.id === rawEngine || e.title.toLowerCase() === rawEngine.toLowerCase());
          if (foundEngine) restoredBaseEngineId = foundEngine.id;

          // Match features
          const rawFeatIds = (meta.selectedFeatureIds || []) as string[];
          const rawFeatLabels = (parsed.selectedFeatures || parsed.features || []) as string[];
          const foundFeats: string[] = [];

          rawFeatIds.forEach((fid: string) => {
            if (features.some((f: FeatureItem) => f.id === fid) && !foundFeats.includes(fid)) {
              foundFeats.push(fid);
            }
          });

          rawFeatLabels.forEach((fl: string) => {
            const fObj = features.find((f: FeatureItem) => f.id === fl || f.label.toLowerCase() === fl.toLowerCase());
            if (fObj && !foundFeats.includes(fObj.id)) {
              foundFeats.push(fObj.id);
            }
          });

          if (foundFeats.length > 0) restoredFeatures = foundFeats;

          // Match brand
          const rawBrand = (parsed.selectedBrandAssetId || parsed.brandAssetOption || parsed.brand_asset || '') as string;
          const foundBrand = brandAssets.find((b: BrandAssetOption) => b.id === rawBrand || b.label.toLowerCase() === rawBrand.toLowerCase());
          if (foundBrand) restoredBrandId = foundBrand.id;

          // Match care
          const rawCare = (parsed.selectedMaintenanceId || parsed.maintenancePlan || parsed.maintenance_plan || '') as string;
          const foundCare = maintenancePlans.find((m: MaintenancePlanOption) => m.id === rawCare || m.name.toLowerCase() === rawCare.toLowerCase());
          if (foundCare) restoredMaintenanceId = foundCare.id;

          if (parsed.companyName || parsed.company_name) {
            restoredCompany = (parsed.companyName || parsed.company_name) as string;
          }
          if (parsed.projectGoal) {
            const rawGoal = String(parsed.projectGoal);
            const cleanGoal = normalizeGoalLabel(rawGoal);
            const matchedGoal = goals.find(
              (g: GoalArchetype) =>
                g.label === rawGoal ||
                g.id === rawGoal ||
                normalizeGoalLabel(g.label) === cleanGoal
            );
            restoredGoal = matchedGoal ? normalizeGoalLabel(matchedGoal.label) : cleanGoal;
            if (matchedGoal && !parsed.businessKPI && !parsed.business_kpi) {
              restoredKpi = normalizeGoalLabel(matchedGoal.primaryOutcome || matchedGoal.description);
            }
          }
          if (parsed.businessKPI || parsed.business_kpi) {
            restoredKpi = normalizeGoalLabel(String(parsed.businessKPI || parsed.business_kpi));
          }
        }
      } catch {}
    }

    return {
      companyName: restoredCompany,
      contactEmail: user?.email || '',
      targetClientEmail: '',
      contactPhone: '',
      projectGoal: restoredGoal,
      businessKPI: restoredKpi,
      projectStartType: 'greenfield',
      designReadiness: 'figma_ready',
      hostingOwnership: 'client_owned',
      taxInvoicingPreference: 'standard',
      targetAudience: '',
      selectedBaseEngineId: restoredBaseEngineId,
      selectedFeatures: restoredFeatures,
      selectedBrandAssetId: restoredBrandId,
      selectedMaintenanceId: restoredMaintenanceId,
      paymentStructure: restoredPaymentStructure,
      timeline: 'Standard (3–4 weeks)',
      additionalNotes: '',
      agreedToTerms: false,
    };
  });

  const triggerLockedHint = useCallback((id: string) => {
    setLockedHintId(id);
    setTimeout(() => {
      setLockedHintId((prev) => (prev === id ? null : prev));
    }, 2800);
  }, []);

  // Auto-close popovers on window scroll (Issue 4.2)
  useEffect(() => {
    if (!activePopoverId) return;
    const handleScroll = () => {
      setActivePopoverId(null);
      setPopoverAnchor(null);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [activePopoverId]);

  const currentArchetype = useMemo(() => {
    const target = normalizeGoalLabel(formData.projectGoal);
    return goals.find((g: GoalArchetype) => g.label === formData.projectGoal || g.id === formData.projectGoal || normalizeGoalLabel(g.label) === target) || initialArchetype;
  }, [goals, formData.projectGoal, initialArchetype]);

  const selectedEngine = useMemo(() => {
    return engines.find((e: BaseEngineItem) => e.id === formData.selectedBaseEngineId) || initialEngineObj;
  }, [engines, formData.selectedBaseEngineId, initialEngineObj]);

  const shouldSkipBrandStep = useMemo(() => {
    return currentArchetype?.skipBrandAssets ?? false;
  }, [currentArchetype]);

  const autoMaintenancePlanId = useMemo(() => {
    const pickPlan = (...candidates: string[]) =>
      candidates.find((id) => maintenancePlans.some((p: MaintenancePlanOption) => p.id === id)) ||
      candidates[0];

    const selectedFeatureObjs = features.filter((f: FeatureItem) =>
      formData.selectedFeatures.includes(f.id)
    );
    const hasPremiumFeature = selectedFeatureObjs.some(
      (f: FeatureItem) => f.recommendedMaintenanceId === 'premium'
    );
    const hasStandardFeature = selectedFeatureObjs.some(
      (f: FeatureItem) => f.recommendedMaintenanceId === 'standard'
    );

    if (
      hasPremiumFeature ||
      selectedEngine.id === 'saas' ||
      selectedEngine.id === 'engine_saas' ||
      selectedEngine.id === 'engine_ai_saas'
    ) {
      return pickPlan('premium', 'scale');
    }
    if (
      hasStandardFeature ||
      selectedEngine.id === 'multipage' ||
      selectedEngine.id === 'engine_multipage' ||
      selectedEngine.id === 'engine_ecommerce'
    ) {
      return pickPlan('standard', 'growth');
    }
    if (
      selectedEngine.id === 'ai_strategy_audit' ||
      selectedEngine.id === 'standalone_embed'
    ) {
      return pickPlan('self', 'basic', 'essential');
    }
    return pickPlan('basic', 'essential');
  }, [selectedEngine, features, formData.selectedFeatures, maintenancePlans]);

  const activeMaintenancePlan = useMemo(() => {
    const targetId = formData.selectedMaintenanceId || autoMaintenancePlanId;
    return maintenancePlans.find((p: MaintenancePlanOption) => p.id === targetId) || maintenancePlans[1];
  }, [formData.selectedMaintenanceId, autoMaintenancePlanId, maintenancePlans]);

  const totalCost = useMemo(() => {
    const brandOpt = brandAssets.find((b: BrandAssetOption) => b.id === formData.selectedBrandAssetId) || brandAssets[0] || { label: 'Included', priceINR: 0, priceUSD: 0 };
    const featureObjs = features.filter((f: FeatureItem) => formData.selectedFeatures.includes(f.id));
    const featureIds = featureObjs.map((f: FeatureItem) => f.id);

    const quote = calcQuote(
      engines,
      features,
      brandAssets,
      maintenancePlans,
      {
        engineId: selectedEngine.id,
        featureIds,
        brandAssetId: formData.selectedBrandAssetId,
        maintenancePlanId: formData.selectedMaintenanceId || autoMaintenancePlanId,
        promoCode: appliedPromo,
        paymentStructure: formData.paymentStructure,
      },
      currency
    );

    return {
      ...quote,
      featuresINR: quote.featuresPriceINR,
      featuresUSD: quote.featuresPriceUSD,
      brandOpt: {
        label: quote.brandAsset?.label || brandOpt?.label || 'Included',
        priceINR: quote.brandPriceINR,
        priceUSD: quote.brandPriceUSD,
      },
    };
  }, [engines, features, brandAssets, maintenancePlans, selectedEngine.id, formData.selectedFeatures, formData.selectedBrandAssetId, formData.selectedMaintenanceId, formData.paymentStructure, autoMaintenancePlanId, appliedPromo, currency]);

  const applyPromoCode = useCallback(
    async (code: string, targetCurrency?: Currency): Promise<{ ok: boolean; error?: string }> => {
      const effectiveCurrency = targetCurrency ?? currency;
      const postBundleSubtotal = computePostBundleSubtotal({
        serviceType,
        currency: effectiveCurrency,
        quickServices,
        selectedQuickServices,
        grossTotalINR: totalCost.grossTotalINR,
        grossTotalUSD: totalCost.grossTotalUSD,
        bundleDiscountAmountINR: totalCost.bundleDiscountAmountINR,
        bundleDiscountAmountUSD: totalCost.bundleDiscountAmountUSD,
      });
      const result = await requestPromoValidation(code, effectiveCurrency, postBundleSubtotal);
      if (result.ok) {
        setAppliedPromo(result.promo);
        return { ok: true };
      }
      return { ok: false, error: result.error };
    },
    [
      currency,
      serviceType,
      quickServices,
      selectedQuickServices,
      totalCost.grossTotalINR,
      totalCost.grossTotalUSD,
      totalCost.bundleDiscountAmountINR,
      totalCost.bundleDiscountAmountUSD,
    ]
  );

  const removePromoCode = useCallback(() => {
    setAppliedPromo(null);
  }, []);

  const setCurrency = useCallback(
    (nextCurr: Currency) => {
      setCurrencyState(nextCurr);
      if (!appliedPromo) return;
      if (appliedPromo.promoCurrency && appliedPromo.promoCurrency !== 'ALL' && appliedPromo.promoCurrency !== nextCurr) {
        const clearedCode = appliedPromo.code;
        const requiredCurr = appliedPromo.promoCurrency;
        setAppliedPromo(null);
        toast.info(`Promo "${clearedCode}" only applies in ${requiredCurr} and was cleared.`);
        return;
      }
      void applyPromoCode(appliedPromo.code, nextCurr).then((res) => {
        if (!res.ok) {
          const clearedCode = appliedPromo.code;
          setAppliedPromo(null);
          if (res.error) {
            toast.info(`Promo "${clearedCode}" cleared: ${res.error}`);
          }
        }
      });
    },
    [appliedPromo, applyPromoCode]
  );

  const presetPromoHydratedRef = useRef(false);
  useEffect(() => {
    const presetCode = initialPreset?.promoCode;
    if (presetPromoHydratedRef.current || !presetCode || appliedPromo) return;
    let cancelled = false;
    let settled = false;
    presetPromoHydratedRef.current = true;
    const effectiveCurrency = initialPreset?.currency || currency;
    const postBundleSubtotal = computePostBundleSubtotal({
      serviceType,
      currency: effectiveCurrency,
      quickServices,
      selectedQuickServices,
      grossTotalINR: totalCost.grossTotalINR,
      grossTotalUSD: totalCost.grossTotalUSD,
      bundleDiscountAmountINR: totalCost.bundleDiscountAmountINR,
      bundleDiscountAmountUSD: totalCost.bundleDiscountAmountUSD,
    });
    void requestPromoValidation(presetCode, effectiveCurrency, postBundleSubtotal).then((res) => {
      settled = true;
      if (!cancelled && res.ok) {
        setAppliedPromo(res.promo);
      }
    });
    return () => {
      cancelled = true;
      if (!settled) {
        presetPromoHydratedRef.current = false;
      }
    };
  }, [
    initialPreset?.promoCode,
    initialPreset?.currency,
    appliedPromo,
    currency,
    serviceType,
    quickServices,
    selectedQuickServices,
    totalCost.grossTotalINR,
    totalCost.grossTotalUSD,
    totalCost.bundleDiscountAmountINR,
    totalCost.bundleDiscountAmountUSD,
  ]);

  const removeFeature = useCallback((featureId: string) => {
    setFormData((prev) => ({
      ...prev,
      selectedFeatures: prev.selectedFeatures.filter((id) => id !== featureId),
    }));
  }, []);

  const addFeature = useCallback((featureId: string) => {
    setFormData((prev) => {
      const resolved = resolveFeatureDependencies([featureId], features);
      const set = new Set([...prev.selectedFeatures, featureId, ...resolved]);
      return { ...prev, selectedFeatures: Array.from(set) };
    });
  }, [features]);

  const requestRemoveFeature = useCallback((featureId: string) => {
    const targetFeature = features.find((f: FeatureItem) => f.id === featureId);
    if (!targetFeature) return false;

    const dependentFeatures = findDependentFeatures(featureId, formData.selectedFeatures, features);
    if (dependentFeatures.length > 0) {
      setCascadeState({ targetFeature, dependentFeatures });
      return false;
    }

    // No dependents - remove directly with single-item undo toast
    removeFeature(featureId);
    toast(`Removed ${targetFeature.label}`, {
      action: {
        label: 'Undo',
        onClick: () => addFeature(featureId),
      },
    });
    return true;
  }, [features, formData.selectedFeatures, removeFeature, addFeature]);

  const confirmCascadeRemoval = useCallback(() => {
    if (!cascadeState) return;

    const target = cascadeState.targetFeature;
    const removedIds = [target.id, ...cascadeState.dependentFeatures.map((f) => f.id)];

    setFormData((prev) => ({
      ...prev,
      selectedFeatures: prev.selectedFeatures.filter((id) => !removedIds.includes(id)),
    }));

    setCascadeState(null);

    toast(`Removed ${target.label} and ${cascadeState.dependentFeatures.length} dependent module(s)`, {
      action: {
        label: 'Undo',
        onClick: () => {
          setFormData((prev) => ({
            ...prev,
            selectedFeatures: Array.from(new Set([...prev.selectedFeatures, ...removedIds])),
          }));
        },
      },
    });
  }, [cascadeState]);

  const cancelCascadeRemoval = useCallback(() => {
    setCascadeState(null);
  }, []);

  const quickQuote = useMemo(() => {
    return calcQuickServiceQuote(
      quickServices,
      selectedQuickServices,
      currency,
      appliedPromo,
      formData.paymentStructure
    );
  }, [quickServices, selectedQuickServices, currency, appliedPromo, formData.paymentStructure]);

  const [generatedScopeCode] = useState(() => {
    if (typeof document !== 'undefined') {
      const match = document.cookie.match(/(?:^|; )prateeq_pending_scope_code=([^;]*)/);
      if (match && match[1]?.trim()) {
        return decodeURIComponent(match[1].trim());
      }
    }
    return `SCOPE-${Math.floor(10000 + Math.random() * 90000)}`;
  });

  const auditEngine = useMemo(
    () => engines.find((e: BaseEngineItem) => e.id === 'ai_strategy_audit') || null,
    [engines]
  );

  const parseEvidenceLinks = useCallback((rawText: string): string[] => {
    return rawText
      .split(/[\n,]+/)
      .map((line) => line.trim())
      .filter((line) => {
        if (!line) return false;
        try {
          const parsed = new URL(line);
          return parsed.protocol === 'https:' || parsed.protocol === 'http:';
        } catch {
          return false;
        }
      })
      .slice(0, 5);
  }, []);

  const buildDiagnosticDiscovery = useCallback((): DiscoveryBrief => {
    const links = parseEvidenceLinks(diagnosticData.evidenceLinksText);
    const desired = diagnosticData.desiredOutcome.trim();
    return {
      mode: 'fde',
      phase: 'diagnosis',
      status: 'intake',
      problem_statement: diagnosticData.problemStatement.trim(),
      current_workflow: diagnosticData.currentWorkflow.trim(),
      ...(desired ? { desired_outcome: desired } : {}),
      ...(links.length > 0 ? { evidence_links: links } : {}),
      systems: [],
      stakeholders: [],
      success_metrics: [],
      unknowns: [],
      assumptions: [],
      out_of_scope: [],
    };
  }, [diagnosticData, parseEvidenceLinks]);

  const validateDiagnosticStep1 = useCallback((): boolean => {
    const ps = diagnosticData.problemStatement.trim();
    const cw = diagnosticData.currentWorkflow.trim();
    const allText = `${ps}\n${cw}\n${diagnosticData.desiredOutcome}\n${diagnosticData.evidenceLinksText}`;
    if (containsDiscoverySecret(allText)) {
      setErrorMsg('Please remove any API keys, tokens, or database URLs before continuing.');
      return false;
    }
    if (ps.length < 20) {
      setErrorMsg('Please describe what is slow, manual, or broken in at least 20 characters.');
      return false;
    }
    if (cw.length < 20) {
      setErrorMsg('Please describe how this work happens today in at least 20 characters.');
      return false;
    }
    const rawLinks = diagnosticData.evidenceLinksText
      .split(/[\n,]+/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (rawLinks.length > 5) {
      setErrorMsg('Please include at most 5 evidence links.');
      return false;
    }
    for (const l of rawLinks) {
      try {
        const parsed = new URL(l);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          setErrorMsg('Evidence links must start with https:// or http://.');
          return false;
        }
      } catch {
        setErrorMsg(`Invalid link URL: ${l}. Use https:// links only.`);
        return false;
      }
    }
    setErrorMsg('');
    return true;
  }, [diagnosticData]);

  const enterDiagnosticMode = useCallback(() => {
    setEngagementMode('fde');
    setCurrentStep(1);
    setErrorMsg('');
    setFormData((prev) => ({
      ...prev,
      projectGoal: '48-Hour Problem Diagnosis',
      selectedBaseEngineId: 'ai_strategy_audit',
      selectedFeatures: [],
      selectedBrandAssetId: brandAssets[0]?.id || 'ready',
      selectedMaintenanceId: 'none',
    }));
    setServiceType('full');
  }, [brandAssets]);

  const buildQuestionnaireData = useCallback(() => {
    if (engagementMode === 'fde') {
      const discovery = buildDiagnosticDiscovery();
      const feeINR = auditEngine?.priceINR ?? 20000;
      const feeUSD = auditEngine?.priceUSD ?? 300;
      return {
        companyName: formData.companyName || 'Problem Diagnosis Brief',
        contactEmail: formData.contactEmail || user?.email || '',
        contactPhone: formData.contactPhone || '',
        projectGoal: '48-Hour Problem Diagnosis',
        businessKPI: discovery.desired_outcome || 'Diagnose root cause & recommend 1-workflow pilot',
        targetAudience: 'Internal Operations / Problem Brief',
        projectCategory: '48-Hour Problem Diagnosis',
        features: [],
        assetsStatus: 'Not Applicable (Problem Diagnosis)',
        totalBuildCostINR: feeINR,
        totalBuildCostUSD: feeUSD,
        grossTotalINR: feeINR,
        grossTotalUSD: feeUSD,
        maintenanceCostINR: 0,
        maintenanceCostUSD: 0,
        selectedBaseEngineId: 'ai_strategy_audit',
        baseEngineTitle: '48-Hour Problem Diagnosis',
        baseEnginePriceINR: feeINR,
        baseEnginePriceUSD: feeUSD,
        selectedFeatures: [],
        brandAssetOption: 'Not Applicable',
        brandAssetPriceINR: 0,
        brandAssetPriceUSD: 0,
        maintenancePlan: 'Self-Managed (30-Day Warranty)',
        maintenancePriceINR: 0,
        maintenancePriceUSD: 0,
        paymentStructure: '100% upfront (after free fit review)',
        totalCostINR: feeINR,
        totalCostUSD: feeUSD,
        timeline: '48 hours after fit review',
        discovery,
        additionalNotes: discovery.problem_statement,
      };
    }
    const selectedFeatureLabels = features
      .filter((f: FeatureItem) => formData.selectedFeatures.includes(f.id))
      .map((f: FeatureItem) => f.label);
    return {
      companyName: formData.companyName || 'My Custom Project',
      contactEmail: formData.contactEmail || user?.email || '',
      contactPhone: formData.contactPhone || '',
      projectGoal: formData.projectGoal,
      businessKPI: formData.businessKPI,
      targetAudience: formData.targetAudience,
      projectCategory: selectedEngine.title,
      features: selectedFeatureLabels,
      assetsStatus: totalCost.brandOpt.label,
      totalBuildCostINR: totalCost.totalINR,
      totalBuildCostUSD: totalCost.totalUSD,
      grossTotalINR: totalCost.grossTotalINR,
      grossTotalUSD: totalCost.grossTotalUSD,
      bundleDiscountPercent: totalCost.bundleDiscountPercent,
      bundleDiscountAmountINR: totalCost.bundleDiscountAmountINR,
      bundleDiscountAmountUSD: totalCost.bundleDiscountAmountUSD,
      promoCode: appliedPromo,
      promoDiscountAmountINR: totalCost.promoDiscountAmountINR,
      promoDiscountAmountUSD: totalCost.promoDiscountAmountUSD,
      maintenanceCostINR: activeMaintenancePlan.priceINR,
      maintenanceCostUSD: activeMaintenancePlan.priceUSD,
      selectedBaseEngineId: formData.selectedBaseEngineId,
      baseEngineTitle: selectedEngine.title,
      baseEnginePriceINR: selectedEngine.priceINR,
      baseEnginePriceUSD: selectedEngine.priceUSD,
      selectedFeatures: selectedFeatureLabels,
      brandAssetOption: totalCost.brandOpt.label,
      brandAssetPriceINR: totalCost.brandOpt.priceINR,
      brandAssetPriceUSD: totalCost.brandOpt.priceUSD,
      maintenancePlan: activeMaintenancePlan.name,
      maintenancePriceINR: activeMaintenancePlan.priceINR,
      maintenancePriceUSD: activeMaintenancePlan.priceUSD,
      paymentStructure: formData.paymentStructure,
      totalCostINR: totalCost.totalINR,
      totalCostUSD: totalCost.totalUSD,
      timeline: formData.timeline,
      additionalNotes: [
        formData.contactEmail ? `[Contact Email: ${formData.contactEmail}]` : '',
        formData.contactPhone ? `[Contact Phone: ${formData.contactPhone}]` : '',
        formData.targetAudience ? `[Target Audience: ${formData.targetAudience}]` : '',
        formData.businessKPI ? `[Target KPI: ${formData.businessKPI}]` : '',
        formData.projectStartType === 'legacy_rebuild' ? '[Context: Legacy Rebuild]' : '',
        formData.hostingOwnership === 'needs_setup' ? '[Cloud Setup Requested]' : '',
        formData.taxInvoicingPreference === 'corporate_gst' ? '[GST/Corporate Invoicing Required]' : '',
        formData.additionalNotes,
      ].filter(Boolean).join(' | '),
    };
  }, [engagementMode, buildDiagnosticDiscovery, auditEngine, formData, user, selectedEngine, totalCost, activeMaintenancePlan, features, appliedPromo]);

  const handleDownloadPDF = useCallback(async () => {
    setGeneratingPdf(true);
    try {
      await generateQuestionnairePDF(resumeData, buildQuestionnaireData(), isNoir, currency);
      try {
        confetti({ particleCount: 80, spread: 65, origin: { y: 0.6 } });
      } catch {}
      toast.success('Commercial Proposal Generated!', {
        description: 'Your custom scoping brief PDF is ready and downloading.',
      });
    } catch (pdfErr) {
      console.warn('PDF generation warning:', pdfErr);
      toast.error('Failed to generate PDF. Please try again.');
    } finally {
      setGeneratingPdf(false);
    }
  }, [resumeData, buildQuestionnaireData, isNoir, currency]);

  const buildQuickServiceData = useCallback(() => {
    const selectedServiceObjs = quickServices.filter((s: QuickServiceItem) => selectedQuickServices.includes(s.id));
    const serviceLabels = selectedServiceObjs.map((s: QuickServiceItem) => s.label);
    const quote = calcQuickServiceQuote(
      quickServices,
      selectedQuickServices,
      currency,
      appliedPromo,
      formData.paymentStructure
    );
    const engineTitle = `Quick Service: ${serviceLabels.join(', ') || 'Custom Tasks'}`;
    const effectiveEmail = quickFormData.contactEmail.trim() || user?.email || '';
    const effectivePhone = quickFormData.contactPhone.trim();
    return {
      companyName: quickFormData.companyName.trim() || 'Quick Service Order',
      contactEmail: effectiveEmail,
      contactPhone: effectivePhone,
      projectGoal: 'Quick Service Integration',
      businessKPI: 'Fast-Track Engineering Turnaround',
      targetAudience: quickFormData.siteUrl ? `Existing Property (${quickFormData.siteUrl})` : 'Existing Web Property',
      projectCategory: engineTitle,
      features: serviceLabels,
      assetsStatus: 'Not Applicable (Existing Site)',
      totalBuildCostINR: quote.totalINR,
      totalBuildCostUSD: quote.totalUSD,
      grossTotalINR: quote.grossTotalINR,
      grossTotalUSD: quote.grossTotalUSD,
      promoCode: appliedPromo,
      promoDiscountAmountINR: quote.promoDiscountAmountINR,
      promoDiscountAmountUSD: quote.promoDiscountAmountUSD,
      maintenanceCostINR: 0,
      maintenanceCostUSD: 0,
      selectedBaseEngineId: 'quick_service',
      baseEngineTitle: engineTitle,
      baseEnginePriceINR: 0,
      baseEnginePriceUSD: 0,
      selectedFeatures: serviceLabels,
      brandAssetOption: 'Not Applicable (Existing Site)',
      brandAssetPriceINR: 0,
      brandAssetPriceUSD: 0,
      maintenancePlan: 'Self-Managed (30-Day Warranty)',
      maintenancePriceINR: 0,
      maintenancePriceUSD: 0,
      totalCostINR: quote.totalINR,
      totalCostUSD: quote.totalUSD,
      timeline: selectedServiceObjs[0]?.turnaround || '3–7 days',
      additionalNotes: [
        effectiveEmail ? `[Contact Email: ${effectiveEmail}]` : '',
        effectivePhone ? `[Contact Phone: ${effectivePhone}]` : '',
        quickFormData.siteUrl ? `[Site URL: ${quickFormData.siteUrl}]` : '',
        quickFormData.additionalNotes,
      ].filter(Boolean).join(' | '),
    };
  }, [quickServices, selectedQuickServices, quickFormData, currency, user, appliedPromo, formData.paymentStructure]);

  const handleDownloadQuickPDF = useCallback(async () => {
    setGeneratingPdf(true);
    try {
      await generateQuestionnairePDF(resumeData, buildQuickServiceData(), isNoir, currency);
      try {
        confetti({ particleCount: 80, spread: 65, origin: { y: 0.6 } });
      } catch {}
      toast.success('Commercial Proposal Generated!', {
        description: 'Your quick service proposal PDF is ready and downloading.',
      });
    } catch (pdfErr) {
      console.warn('Quick PDF generation warning:', pdfErr);
      toast.error('Failed to generate PDF. Please try again.');
    } finally {
      setGeneratingPdf(false);
    }
  }, [resumeData, buildQuickServiceData, isNoir, currency]);

  const handleCopyShareableUrl = useCallback(() => {
    if (typeof window === 'undefined') return;
    const targetGoal = normalizeGoalLabel(formData.projectGoal);
    const selectedGoalObj = goals.find((g: GoalArchetype) => g.label === formData.projectGoal || g.id === formData.projectGoal || normalizeGoalLabel(g.label) === targetGoal);

    const params = new URLSearchParams();
    params.set('type', serviceType || 'full');
    if (formData.selectedBaseEngineId) params.set('engine', formData.selectedBaseEngineId);
    if (selectedGoalObj) params.set('goal', selectedGoalObj.id);
    if (formData.selectedFeatures.length > 0) params.set('features', formData.selectedFeatures.join(','));
    if (formData.selectedBrandAssetId) params.set('brand', formData.selectedBrandAssetId);
    if (formData.selectedMaintenanceId) params.set('care', formData.selectedMaintenanceId);
    if (formData.paymentStructure === '40/30/30') params.set('split', '40/30/30');
    if (appliedPromo?.code) params.set('promo', appliedPromo.code);
    params.set('currency', currency);

    const shareableUrl = `${window.location.origin}/scoping?${params.toString()}`;
    navigator.clipboard.writeText(shareableUrl);
    toast.success('Shareable Custom Quote URL copied!', {
      description: 'Anyone with this link can view and load your exact configuration.',
    });
  }, [goals, formData, serviceType, currency, appliedPromo]);

  const togglePopover = useCallback((e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (activePopoverId === id) {
      setActivePopoverId(null);
      setPopoverAnchor(null);
    } else {
      const rect = e.currentTarget.getBoundingClientRect();
      const maxLeft = typeof window !== 'undefined' ? Math.max(12, window.innerWidth - 332) : rect.left;
      const clampedX = typeof window !== 'undefined'
        ? Math.max(12, Math.min(rect.left, maxLeft))
        : rect.left;
      setActivePopoverId(id);
      setPopoverAnchor({ x: clampedX, y: rect.bottom + 6 });
    }
  }, [activePopoverId]);

  const handleGoalChange = useCallback((newGoalLabel: string) => {
    const targetGoal = normalizeGoalLabel(newGoalLabel);
    const matched = goals.find(
      (g: GoalArchetype) =>
        g.label === newGoalLabel ||
        g.id === newGoalLabel ||
        normalizeGoalLabel(g.label) === targetGoal
    );
    const archetype = matched || goals[0];
    const canonicalGoalLabel = matched ? normalizeGoalLabel(matched.label) : (targetGoal || newGoalLabel);
    const newEngineId = archetype.recommendedEngineId;
    const autoOutcome = normalizeGoalLabel(archetype.primaryOutcome || archetype.description);

    const formerCompulsoryIds = new Set(
      currentArchetype.compulsoryFeatureLabels
        .map((label: string) => labelToId(label))
        .filter(Boolean) as string[]
    );
    const newCompulsoryIds = new Set(
      archetype.compulsoryFeatureLabels
        .map((label: string) => labelToId(label))
        .filter(Boolean) as string[]
    );
    const toRemove = Array.from(formerCompulsoryIds).filter((id) => !newCompulsoryIds.has(id));

    setFormData((prev: IntakeFormData) => {
      const cleanedIds = prev.selectedFeatures.filter((id) => !toRemove.includes(id));
      const mergedIds = new Set([...cleanedIds, ...Array.from(newCompulsoryIds)]);
      const extraIds = resolveFeatureDependencies(Array.from(mergedIds), features);
      extraIds.forEach((id: string) => mergedIds.add(id));

      return {
        ...prev,
        projectGoal: canonicalGoalLabel,
        businessKPI: autoOutcome,
        selectedBaseEngineId: newEngineId,
        selectedFeatures: Array.from(mergedIds),
        selectedBrandAssetId: archetype.skipBrandAssets ? brandAssets[0]?.id || 'ready' : prev.selectedBrandAssetId,
      };
    });
  }, [goals, currentArchetype, features, brandAssets, labelToId]);

  const applyBlueprint = useCallback((blueprint: ParseIntentResponse) => {
    const targetArchetype = normalizeGoalLabel(blueprint.archetypeId || '');
    const matchedGoal = goals.find((g: GoalArchetype) => g.id === blueprint.archetypeId) ||
                        goals.find((g: GoalArchetype) => g.label === blueprint.archetypeId) ||
                        goals.find((g: GoalArchetype) => normalizeGoalLabel(g.label) === targetArchetype) ||
                        goals[0];

    if (matchedGoal) {
      const websites = ['landing_page', 'business_multipage', 'ecommerce', 'booking_appointments'];
      const saas = ['saas_app', 'lms_portal', 'crm_admin'];
      const aiWidgets = ['ai_rag_app', 'autonomous_agents', 'voice_ai_agent_app', 'vision_ocr_saas', 'standalone_voice_bot', 'standalone_chatbot', 'ai_strategy_consulting', 'custom'];

      if (websites.includes(matchedGoal.id)) setSelectedGoalCategory('websites');
      else if (saas.includes(matchedGoal.id)) setSelectedGoalCategory('saas');
      else if (aiWidgets.includes(matchedGoal.id)) setSelectedGoalCategory('ai_widgets');
      else setSelectedGoalCategory('all');
    }

    const compulsoryIds = matchedGoal?.compulsoryFeatureLabels
      ? (matchedGoal.compulsoryFeatureLabels
          .map((label: string) => labelToId(label))
          .filter(Boolean) as string[])
      : [];

    const isExplicitPhase1 = Boolean(blueprint.featureIds && blueprint.featureIds.length > 0);
    const baseFeatureIds = isExplicitPhase1
      ? Array.from(new Set(blueprint.featureIds))
      : Array.from(new Set([...compulsoryIds, ...(blueprint.featureIds || [])]));
    const extraDeps = resolveFeatureDependencies(baseFeatureIds, features);
    const resolvedFeatureIds = Array.from(new Set([...baseFeatureIds, ...extraDeps]));
    const validFeatureIds = resolvedFeatureIds.filter((id) => features.some((f: FeatureItem) => f.id === id));
    const autoOutcome = normalizeGoalLabel(matchedGoal?.primaryOutcome || matchedGoal?.description || '');

    setFormData((prev: IntakeFormData) => ({
      ...prev,
      projectGoal: matchedGoal ? normalizeGoalLabel(matchedGoal.label) : prev.projectGoal,
      businessKPI: autoOutcome || prev.businessKPI,
      selectedBaseEngineId: blueprint.baseEngineId || prev.selectedBaseEngineId,
      selectedFeatures: validFeatureIds,
      selectedBrandAssetId: matchedGoal?.skipBrandAssets
        ? brandAssets[0]?.id || 'ready'
        : (blueprint.brandAssetId || prev.selectedBrandAssetId),
      selectedMaintenanceId: blueprint.maintenancePlanId || prev.selectedMaintenanceId,
      timeline: blueprint.suggestedTimeline || prev.timeline,
    }));
  }, [goals, features, brandAssets, labelToId]);

  const trimmedAdminTargetEmail = useMemo(() => {
    if (!isAdminEmail(user?.email)) return '';
    return (formData.targetClientEmail || '').trim().toLowerCase();
  }, [user?.email, formData.targetClientEmail]);

  const persistPendingScope = useCallback(
    (payload: Record<string, unknown>) => {
      if (typeof window === 'undefined') return;
      if (trimmedAdminTargetEmail) {
        try {
          localStorage.removeItem('prateeq_pending_scope');
        } catch {}
        document.cookie = 'prateeq_pending_scope=; path=/; max-age=0; SameSite=Lax;';
        return;
      }
      try {
        localStorage.setItem('prateeq_pending_scope', JSON.stringify(payload));
      } catch {}
      document.cookie = `prateeq_pending_scope=${encodeURIComponent(JSON.stringify(payload))}; path=/; max-age=86400; SameSite=Lax;`;
    },
    [trimmedAdminTargetEmail]
  );

  const buildScopePayload = useCallback(() => {
    if (engagementMode === 'fde') {
      const discovery = buildDiagnosticDiscovery();
      const feeINR = auditEngine?.priceINR ?? 20000;
      const feeUSD = auditEngine?.priceUSD ?? 300;
      return {
        scopeCode: generatedScopeCode,
        companyName: formData.companyName || 'Problem Diagnosis Brief',
        contactEmail: trimmedAdminTargetEmail || formData.contactEmail || user?.email || '',
        ...(trimmedAdminTargetEmail ? { targetClientEmail: trimmedAdminTargetEmail } : {}),
        contactPhone: formData.contactPhone || '',
        projectGoal: '48-Hour Problem Diagnosis',
        businessKPI: discovery.desired_outcome || '',
        baseEngineId: 'ai_strategy_audit',
        baseEngineTitle: '48-Hour Problem Diagnosis',
        selectedFeatures: [],
        brandAssetOption: 'Not Applicable',
        maintenancePlan: 'Self-Managed (30-Day Warranty)',
        paymentStructure: '50/50',
        totalCostINR: feeINR,
        totalCostUSD: feeUSD,
        currency,
        timeline: '48 hours after fit review',
        discovery,
        metadata: {
          engagementMode: 'fde',
        },
      };
    }
    return {
      scopeCode: generatedScopeCode,
      companyName: formData.companyName || 'My Custom Project',
      contactEmail: trimmedAdminTargetEmail || formData.contactEmail || user?.email || '',
      ...(trimmedAdminTargetEmail ? { targetClientEmail: trimmedAdminTargetEmail } : {}),
      contactPhone: formData.contactPhone || '',
      projectGoal: formData.projectGoal,
      businessKPI: formData.businessKPI,
      baseEngineId: selectedEngine.id,
      projectStartType: formData.projectStartType === 'legacy_rebuild' ? 'Legacy Refactor' : 'Greenfield',
      designReadiness: formData.designReadiness,
      hostingOwnership: formData.hostingOwnership,
      taxInvoicingPreference: formData.taxInvoicingPreference,
      targetAudience: formData.targetAudience,
      baseEngineTitle: selectedEngine.title,
      selectedFeatures: features
        .filter((f: FeatureItem) => formData.selectedFeatures.includes(f.id))
        .map((f: FeatureItem) => f.label),
      brandAssetOption: totalCost.brandOpt.label,
      maintenancePlan: activeMaintenancePlan.name,
      paymentStructure: formData.paymentStructure,
      totalCostINR: totalCost.totalINR,
      totalCostUSD: totalCost.totalUSD,
      currency,
      timeline: formData.timeline,
      chatSessionId: chatSessionId || undefined,
      chatTranscript: chatTranscript.length > 0 ? chatTranscript : undefined,
      metadata: {
        promoCode: appliedPromo,
        promoDiscountAmountINR: totalCost.promoDiscountAmountINR,
        promoDiscountAmountUSD: totalCost.promoDiscountAmountUSD,
        bundleDiscountPercent: totalCost.bundleDiscountPercent,
        bundleDiscountAmountINR: totalCost.bundleDiscountAmountINR,
        bundleDiscountAmountUSD: totalCost.bundleDiscountAmountUSD,
        chatSessionId: chatSessionId || undefined,
        chatTranscript: chatTranscript.length > 0 ? chatTranscript : undefined,
      },
    };
  }, [engagementMode, buildDiagnosticDiscovery, auditEngine, formData, user, generatedScopeCode, selectedEngine, features, totalCost, activeMaintenancePlan, currency, appliedPromo, chatSessionId, chatTranscript, trimmedAdminTargetEmail]);

  // Auto-persist scoping discovery draft to intake_leads when chat transcript has messages
  const lastSavedTranscriptLengthRef = useRef(0);
  useEffect(() => {
    if (!chatTranscript || chatTranscript.length === 0) {
      lastSavedTranscriptLengthRef.current = 0;
      return;
    }
    if (chatTranscript.length === lastSavedTranscriptLengthRef.current) return;

    // Only sync if there is at least 1 user message and 1 assistant message
    const hasUser = chatTranscript.some((m) => m.role === 'user');
    const hasAssistant = chatTranscript.some((m) => m.role === 'assistant' && m.content.trim().length > 0);
    if (!hasUser || !hasAssistant) return;

    const debounceTimer = setTimeout(async () => {
      try {
        lastSavedTranscriptLengthRef.current = chatTranscript.length;
        const payload = buildScopePayload();
        await fetch('/api/client/intake-draft', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      } catch {
        // Silently catch background draft persistence error
      }
    }, 2000);

    return () => clearTimeout(debounceTimer);
  }, [chatTranscript, buildScopePayload]);

  const getDashboardRedirectUrl = useCallback((payload: {
    scopeCode: string;
    companyName?: string;
    baseEngineTitle?: string;
    currency?: string;
    totalCostINR?: number;
    totalCostUSD?: number;
    selectedFeatures?: string[];
    brandAssetOption?: string;
    maintenancePlan?: string;
    paymentStructure?: string;
    timeline?: string;
    promoCode?: string | null;
  }) => {
    const params = new URLSearchParams({
      imported: 'true',
      scopeCode: payload.scopeCode,
      company: payload.companyName || 'My Custom Project',
      engine: payload.baseEngineTitle || 'Full-Stack Web Engine',
      currency: payload.currency || 'INR',
      costINR: String(payload.totalCostINR || 0),
      costUSD: String(payload.totalCostUSD || 0),
    });
    if (payload.selectedFeatures && payload.selectedFeatures.length > 0) {
      params.set('features', payload.selectedFeatures.join(','));
    }
    if (payload.brandAssetOption) params.set('brand', payload.brandAssetOption);
    if (payload.maintenancePlan) params.set('plan', payload.maintenancePlan);
    if (payload.paymentStructure === '40/30/30') params.set('paymentStructure', payload.paymentStructure);
    if (payload.timeline) params.set('timeline', payload.timeline);
    const resolvedPromoCode = payload.promoCode || appliedPromo?.code;
    if (resolvedPromoCode) params.set('promo', resolvedPromoCode);
    return `/dashboard?${params.toString()}`;
  }, [appliedPromo?.code]);

  const buildQuickScopePayload = useCallback(() => {
    const quote = calcQuickServiceQuote(
      quickServices,
      selectedQuickServices,
      currency,
      appliedPromo,
      formData.paymentStructure
    );
    const selectedServiceObjs = quickServices.filter((s: QuickServiceItem) => selectedQuickServices.includes(s.id));
    const serviceLabels = selectedServiceObjs.map((s: QuickServiceItem) => s.label);
    const effectiveEmail = trimmedAdminTargetEmail || quickFormData.contactEmail.trim() || user?.email || '';
    const effectivePhone = quickFormData.contactPhone.trim();

    return {
      scopeCode: generatedScopeCode,
      companyName: quickFormData.companyName.trim() || 'Quick Service Order',
      contactEmail: effectiveEmail,
      ...(trimmedAdminTargetEmail ? { targetClientEmail: trimmedAdminTargetEmail } : {}),
      contactPhone: effectivePhone,
      clientPhone: effectivePhone,
      projectGoal: 'Quick Service Integration',
      baseEngineId: 'quick_service',
      baseEngineTitle: `Quick Service: ${serviceLabels.join(', ')}`,
      selectedFeatures: serviceLabels,
      brandAssetOption: 'Not Applicable (Existing Site)',
      maintenancePlan: 'Self-Managed (30-Day Warranty)',
      totalCostINR: quote.totalINR,
      totalCostUSD: quote.totalUSD,
      currency,
      timeline: selectedServiceObjs[0]?.turnaround || '3–7 days',
      businessKPI: 'Quick Service Integration',
      paymentStructure: '50/50',
      inspirationLinks: quickFormData.siteUrl || '',
      additionalNotes: quickFormData.additionalNotes || '',
      metadata: {
        ...(appliedPromo ? { promoCode: appliedPromo } : {}),
        promoDiscountAmountINR: quote.promoDiscountAmountINR,
        promoDiscountAmountUSD: quote.promoDiscountAmountUSD,
      },
    };
  }, [quickServices, selectedQuickServices, currency, generatedScopeCode, quickFormData, user, appliedPromo, formData.paymentStructure, trimmedAdminTargetEmail]);

  const handleProceedToDashboard = useCallback(() => {
    if (trimmedAdminTargetEmail) {
      window.location.href = '/admin';
      return;
    }
    const scopePayload = serviceType === 'quick' ? buildQuickScopePayload() : buildScopePayload();
    persistPendingScope(scopePayload);
    const redirectUrl = getDashboardRedirectUrl({
      ...scopePayload,
      promoCode: appliedPromo?.code,
    });
    if (user?.email) {
      window.location.href = redirectUrl;
    } else {
      window.location.href = `/login?redirect_to=${encodeURIComponent(redirectUrl)}`;
    }
  }, [trimmedAdminTargetEmail, serviceType, buildQuickScopePayload, buildScopePayload, persistPendingScope, getDashboardRedirectUrl, user, appliedPromo?.code]);

  const handleQuickFastPass = useCallback(async () => {
    if (selectedQuickServices.length === 0) return;
    setSubmitAttempted(true);
    if (!quickFormData.agreedToTerms) {
      setErrorMsg('Please accept the standard commercial terms before using Fast-Pass.');
      toast.error('Please accept the standard commercial terms before using Fast-Pass.');
      if (typeof document !== 'undefined') {
        requestAnimationFrame(() => {
          const checkbox = document.getElementById('quick-agreed-to-terms');
          checkbox?.focus();
          checkbox?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        });
      }
      return;
    }
    setErrorMsg('');
    setSubmitting(true);
    try {
      const quickScopePayload = buildQuickScopePayload();

      persistPendingScope(quickScopePayload);

      try {
        await fetch('/api/client/intake-draft', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(quickScopePayload),
        });
      } catch (draftErr) {
        console.warn('Quick service fast-pass draft API warning:', draftErr);
      }

      const redirectUrl = getDashboardRedirectUrl(quickScopePayload);
      await signInWithGoogle(redirectUrl);
    } catch (err) {
      console.error('Quick fast-pass error:', err);
      setSubmitting(false);
    }
  }, [selectedQuickServices.length, quickFormData.agreedToTerms, buildQuickScopePayload, persistPendingScope, getDashboardRedirectUrl]);

  const handleFastPass = useCallback(async () => {
    setSubmitAttempted(true);
    if (engagementMode !== 'fde' && !formData.agreedToTerms) {
      setErrorMsg('Please accept the standard commercial terms before using Fast-Pass.');
      toast.error('Please accept the standard commercial terms before using Fast-Pass.');
      if (typeof document !== 'undefined') {
        requestAnimationFrame(() => {
          const checkbox = document.getElementById('intake-agreed-to-terms');
          checkbox?.focus();
          checkbox?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        });
      }
      return;
    }
    if (engagementMode === 'fde') {
      if (!validateDiagnosticStep1()) {
        setCurrentStep(1);
        if (typeof document !== 'undefined') {
          requestAnimationFrame(() => {
            const targetId = diagnosticData.problemStatement.trim().length < 20
              ? 'diag-problem-statement'
              : 'diag-current-workflow';
            const input = document.getElementById(targetId);
            input?.focus();
            input?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
          });
        }
        return;
      }
    } else if (!formData.targetAudience || formData.targetAudience.trim().length < 2) {
      const msg = 'Please specify a target audience persona or industry in Step 1 before submitting.';
      setErrorMsg(msg);
      toast.error(msg);
      setCurrentStep(1);
      if (typeof document !== 'undefined') {
        requestAnimationFrame(() => {
          const input = document.getElementById('intake-target-audience');
          input?.focus();
          input?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      }
      return;
    }
    setErrorMsg('');
    setSubmitting(true);
    try {
      const scopePayload = buildScopePayload();
      persistPendingScope(scopePayload);

      try {
        await fetch('/api/client/intake-draft', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(scopePayload),
        });
      } catch (draftErr) {
        console.warn('Fast-pass intake draft API warning:', draftErr);
      }

      const redirectUrl = getDashboardRedirectUrl(scopePayload);
      await signInWithGoogle(redirectUrl);
    } catch (err) {
      console.error('Fast-pass error:', err);
      setSubmitting(false);
    }
  }, [engagementMode, validateDiagnosticStep1, diagnosticData.problemStatement, formData.agreedToTerms, formData.targetAudience, buildScopePayload, persistPendingScope, getDashboardRedirectUrl]);

  const validateStep1 = useCallback((): boolean => {
    if (engagementMode === 'fde') {
      return validateDiagnosticStep1();
    }
    if (!formData.targetAudience || formData.targetAudience.trim().length < 2) {
      setErrorMsg('Please specify a target audience persona or industry in Step 1 before proceeding.');
      return false;
    }
    setErrorMsg('');
    return true;
  }, [engagementMode, validateDiagnosticStep1, formData.targetAudience]);

  const handleSubmitOnline = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitAttempted(true);

    if (engagementMode === 'fde') {
      if (!validateDiagnosticStep1()) {
        setCurrentStep(1);
        if (typeof document !== 'undefined') {
          requestAnimationFrame(() => {
            const targetId = diagnosticData.problemStatement.trim().length < 20
              ? 'diag-problem-statement'
              : 'diag-current-workflow';
            const input = document.getElementById(targetId);
            input?.focus();
            input?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
          });
        }
        return;
      }
    } else if (!formData.targetAudience || formData.targetAudience.trim().length < 2) {
      setErrorMsg('Please specify a target audience persona or industry in Step 1 before submitting.');
      setCurrentStep(1);
      if (typeof document !== 'undefined') {
        requestAnimationFrame(() => {
          const input = document.getElementById('intake-target-audience');
          input?.focus();
          input?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        });
      }
      return;
    }

    setEmailSubmitAttempted(true);
    const effectiveEmail = (user?.email || formData.contactEmail || '').trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!user && (!effectiveEmail || !emailRegex.test(effectiveEmail))) {
      setErrorMsg('Please enter a valid contact email address (e.g., founder@company.com) so I can send your fixed quote.');
      if (typeof document !== 'undefined') {
        requestAnimationFrame(() => {
          const input = document.getElementById('intake-contact-email');
          input?.focus();
          input?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        });
      }
      return;
    }

    if (trimmedAdminTargetEmail && !emailRegex.test(trimmedAdminTargetEmail)) {
      const msg = 'Please enter a valid target client email address (e.g., founder@company.com) to allot this scope.';
      setErrorMsg(msg);
      toast.error(msg);
      if (typeof document !== 'undefined') {
        requestAnimationFrame(() => {
          const input = document.getElementById('intake-target-client-email');
          input?.focus();
          input?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        });
      }
      return;
    }

    if (engagementMode !== 'fde' && !formData.agreedToTerms) {
      setErrorMsg('Please accept the commercial terms below before sending your brief.');
      if (typeof document !== 'undefined') {
        requestAnimationFrame(() => {
          const checkbox = document.getElementById('intake-agreed-to-terms');
          checkbox?.focus();
          checkbox?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        });
      }
      return;
    }

    setErrorMsg('');
    setSubmitting(true);

    try {
      const scopePayload = buildScopePayload();

      if (!trimmedAdminTargetEmail) {
        persistPendingScope(scopePayload);
      }

      try {
        await fetch('/api/client/intake-draft', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(scopePayload),
        });
      } catch (draftErr) {
        console.warn('Intake draft API warning:', draftErr);
      }

      const recaptchaToken = await executeRecaptcha('submit_scope');

      const pdfBase64 = await generateQuestionnairePDFBase64(
        resumeData,
        buildQuestionnaireData(),
        isNoir,
        currency
      ).then((res) => res.base64).catch(() => undefined);

      let scopeSavedToCloud = false;
      if (user?.email) {
        let saveFailedMessage = '';
        try {
          const accessToken = await getAccessToken();
          const saveRes = await fetch('/api/client/save-scope', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
            },
            body: JSON.stringify({
              ...(trimmedAdminTargetEmail
                ? { targetClientEmail: trimmedAdminTargetEmail }
                : { clientEmail: user.email }),
              ...scopePayload,
            }),
          });
          if (!saveRes.ok) {
            const errBody = await saveRes.json().catch(() => null);
            saveFailedMessage =
              errBody && typeof errBody.error === 'string' && errBody.error.trim()
                ? errBody.error.trim()
                : `Failed to save scope (status ${saveRes.status}).`;
          } else {
            scopeSavedToCloud = true;
          }
        } catch (saveErr) {
          console.warn('Save scope API warning:', saveErr);
          saveFailedMessage = saveErr instanceof Error ? saveErr.message : 'Network error saving scope.';
        }

        if (saveFailedMessage) {
          if (trimmedAdminTargetEmail) {
            setErrorMsg(`Could not allot scope to ${trimmedAdminTargetEmail}: ${saveFailedMessage}`);
            toast.error(`Could not allot scope: ${saveFailedMessage}`);
            return;
          }
          toast.warning?.('Scope saved locally but cloud sync failed. It will be retried when you visit the dashboard.');
        } else if (trimmedAdminTargetEmail) {
          persistPendingScope(scopePayload);
        }
      }

      let contactOk = false;
      let contactErrorDetail = '';
      try {
        const contactRes = await fetch('/api/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: formData.companyName || user?.user_metadata?.full_name || 'Client',
            email: effectiveEmail,
            message: `[Interactive Scoping Brief Created — ${generatedScopeCode}]`,
            recaptchaToken,
            pdfAttachment: pdfBase64
              ? { content: pdfBase64, filename: `${generatedScopeCode}-Scoping-Brief.pdf` }
              : undefined,
            attachmentBase64: pdfBase64,
            attachmentFileName: `${generatedScopeCode}-Scoping-Brief.pdf`,
          }),
        });
        if (contactRes.ok) {
          contactOk = true;
        } else {
          const errBody = await contactRes.json().catch(() => null);
          contactErrorDetail =
            errBody && typeof errBody.error === 'string' && errBody.error.trim()
              ? errBody.error.trim()
              : `status ${contactRes.status}`;
        }
      } catch (contactErr) {
        contactErrorDetail = contactErr instanceof Error ? contactErr.message : 'network error';
      }

      if (!contactOk) {
        if (trimmedAdminTargetEmail && scopeSavedToCloud) {
          setErrorMsg(
            `Scope allotted and saved to ${trimmedAdminTargetEmail}, but sending the notification email failed (${contactErrorDetail}). You can send their workspace invite directly from /admin.`
          );
          toast.error('Scope saved to client account, but email dispatch failed.');
        } else {
          setErrorMsg(
            `Your scope draft was saved locally, but sending your brief failed (${contactErrorDetail}). Please try again or reach me directly via the contact form.`
          );
          toast.error('Could not send your brief. Please try again.');
        }
        return;
      }

      try {
        confetti({ particleCount: 120, spread: 80, origin: { y: 0.5 } });
      } catch {}
      toast.success(
        engagementMode === 'fde' ? 'Your problem brief is in.' : 'Your brief is with me.',
        {
          description:
            engagementMode === 'fde'
              ? "I'll review fit within 24 hours and reply with next steps (async, or an optional 15–20 min unpacking session if helpful)."
              : "I'll review your scope personally and reply within 24 hours.",
        }
      );

      setSubmittedEmail(trimmedAdminTargetEmail || effectiveEmail);
      setSubmitted(true);
    } catch (err: unknown) {
      console.error('Intake form submission error:', err);
      setErrorMsg('Something went wrong during submission. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }, [engagementMode, validateDiagnosticStep1, diagnosticData.problemStatement, formData, user, generatedScopeCode, currency, executeRecaptcha, resumeData, buildQuestionnaireData, isNoir, getAccessToken, buildScopePayload, persistPendingScope, trimmedAdminTargetEmail]);

  const handleQuickSubmit = useCallback(async () => {
    if (selectedQuickServices.length === 0) return;
    setSubmitAttempted(true);

    const effectiveEmail = (user?.email || quickFormData.contactEmail || '').trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!user && (!effectiveEmail || !emailRegex.test(effectiveEmail))) {
      setErrorMsg('Please enter a valid contact email address (e.g., founder@company.com) or use 1-Click Google Fast-Pass.');
      if (typeof document !== 'undefined') {
        requestAnimationFrame(() => {
          const input = document.getElementById('quick-contact-email');
          input?.focus();
          input?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        });
      }
      return;
    }

    if (trimmedAdminTargetEmail && !emailRegex.test(trimmedAdminTargetEmail)) {
      const msg = 'Please enter a valid target client email address (e.g., founder@company.com) to allot this scope.';
      setErrorMsg(msg);
      toast.error(msg);
      if (typeof document !== 'undefined') {
        requestAnimationFrame(() => {
          const input = document.getElementById('intake-target-client-email');
          input?.focus();
          input?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        });
      }
      return;
    }

    if (!quickFormData.agreedToTerms) {
      setErrorMsg('Please accept the standard commercial terms before submitting.');
      if (typeof document !== 'undefined') {
        requestAnimationFrame(() => {
          const checkbox = document.getElementById('quick-agreed-to-terms');
          checkbox?.focus();
          checkbox?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        });
      }
      return;
    }

    setErrorMsg('');
    setSubmitting(true);
    try {
      const quickScopePayload = buildQuickScopePayload();

      if (!trimmedAdminTargetEmail) {
        persistPendingScope(quickScopePayload);
      }

      try {
        await fetch('/api/client/intake-draft', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(quickScopePayload),
        });
      } catch (draftErr) {
        console.warn('Quick service intake draft API warning:', draftErr);
      }

      const recaptchaToken = await executeRecaptcha('submit_quick_scope');

      const pdfBase64 = await generateQuestionnairePDFBase64(
        resumeData,
        buildQuickServiceData(),
        isNoir,
        currency
      ).then((res) => res.base64).catch(() => undefined);

      let quickScopeSavedToCloud = false;
      if (user?.email) {
        let saveFailedMessage = '';
        try {
          const accessToken = await getAccessToken();
          const saveRes = await fetch('/api/client/save-scope', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
            },
            body: JSON.stringify({
              ...(trimmedAdminTargetEmail
                ? { targetClientEmail: trimmedAdminTargetEmail }
                : { clientEmail: user.email }),
              ...quickScopePayload,
            }),
          });
          if (!saveRes.ok) {
            const errBody = await saveRes.json().catch(() => null);
            saveFailedMessage =
              errBody && typeof errBody.error === 'string' && errBody.error.trim()
                ? errBody.error.trim()
                : `Failed to save scope (status ${saveRes.status}).`;
          } else {
            quickScopeSavedToCloud = true;
          }
        } catch (saveErr) {
          console.warn('Quick service save scope API warning:', saveErr);
          saveFailedMessage = saveErr instanceof Error ? saveErr.message : 'Network error saving scope.';
        }

        if (saveFailedMessage) {
          if (trimmedAdminTargetEmail) {
            setErrorMsg(`Could not allot scope to ${trimmedAdminTargetEmail}: ${saveFailedMessage}`);
            toast.error(`Could not allot scope: ${saveFailedMessage}`);
            return;
          }
          toast.warning?.('Scope saved locally but cloud sync failed. It will be retried when you visit the dashboard.');
        } else if (trimmedAdminTargetEmail) {
          persistPendingScope(quickScopePayload);
        }
      }

      let contactOk = false;
      let contactErrorDetail = '';
      try {
        const contactRes = await fetch('/api/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: quickFormData.companyName.trim() || user?.user_metadata?.full_name || 'Quick Service Client',
            email: effectiveEmail,
            message: `[Quick Service Scoping Brief Created — ${generatedScopeCode}]`,
            recaptchaToken,
            pdfAttachment: pdfBase64
              ? { content: pdfBase64, filename: `${generatedScopeCode}-Quick-Service-Brief.pdf` }
              : undefined,
            attachmentBase64: pdfBase64,
            attachmentFileName: `${generatedScopeCode}-Quick-Service-Brief.pdf`,
          }),
        });
        if (contactRes.ok) {
          contactOk = true;
        } else {
          const errBody = await contactRes.json().catch(() => null);
          contactErrorDetail =
            errBody && typeof errBody.error === 'string' && errBody.error.trim()
              ? errBody.error.trim()
              : `status ${contactRes.status}`;
        }
      } catch (contactErr) {
        contactErrorDetail = contactErr instanceof Error ? contactErr.message : 'network error';
      }

      if (!contactOk) {
        if (trimmedAdminTargetEmail && quickScopeSavedToCloud) {
          setErrorMsg(
            `Scope allotted and saved to ${trimmedAdminTargetEmail}, but sending the notification email failed (${contactErrorDetail}). You can send their workspace invite directly from /admin.`
          );
          toast.error('Scope saved to client account, but email dispatch failed.');
        } else {
          setErrorMsg(
            `Your scope draft was saved locally, but sending your brief failed (${contactErrorDetail}). Please try again or reach me directly via the contact form.`
          );
          toast.error('Could not send your brief. Please try again.');
        }
        return;
      }

      try {
        confetti({ particleCount: 100, spread: 70, origin: { y: 0.5 } });
      } catch {}
      toast.success('Your brief is with me.', {
        description: "I'll review your scope personally and reply within 24 hours.",
      });

      setSubmittedEmail(trimmedAdminTargetEmail || effectiveEmail);
      setSubmitted(true);
    } catch (err: unknown) {
      console.error('Quick service submit error:', err);
      setErrorMsg('Something went wrong during submission. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }, [quickFormData, selectedQuickServices.length, currency, generatedScopeCode, user, executeRecaptcha, resumeData, buildQuickServiceData, buildQuickScopePayload, persistPendingScope, isNoir, getAccessToken, trimmedAdminTargetEmail]);

  return {
    goals,
    engines,
    features,
    brandAssets,
    maintenancePlans,
    quickServices,
    currentStep,
    setCurrentStep,
    engagementMode,
    setEngagementMode,
    diagnosticData,
    setDiagnosticData,
    validateDiagnosticStep1,
    enterDiagnosticMode,
    auditEngine,
    serviceType,
    setServiceType,
    currency,
    setCurrency,
    selectedQuickServices,
    setSelectedQuickServices,
    quickStep,
    setQuickStep,
    quickFormData,
    setQuickFormData,
    selectedGoalCategory,
    setSelectedGoalCategory,
    selectedQuickCategory,
    setSelectedQuickCategory,
    showEngineOverride,
    setShowEngineOverride,
    showMobileFormula,
    setShowMobileFormula,
    submitted,
    setSubmitted,
    submittedEmail,
    submitAttempted,
    setSubmitAttempted,
    emailSubmitAttempted,
    setEmailSubmitAttempted,
    submitting,
    generatingPdf,
    errorMsg,
    setErrorMsg,
    validateStep1,
    activePopoverId,
    setActivePopoverId,
    popoverAnchor,
    setPopoverAnchor,
    lockedHintId,
    triggerLockedHint,
    recaptchaUnavailable,
    setRecaptchaUnavailable,
    loadRecaptchaScript,
    formData,
    setFormData,
    currentArchetype,
    selectedEngine,
    shouldSkipBrandStep,
    autoMaintenancePlanId,
    activeMaintenancePlan,
    totalCost,
    quickQuote,
    generatedScopeCode,
    isCartOpen,
    setIsCartOpen,
    appliedPromo,
    applyPromoCode,
    removePromoCode,
    removeFeature,
    addFeature,
    cascadeState,
    setCascadeState,
    requestRemoveFeature,
    confirmCascadeRemoval,
    cancelCascadeRemoval,
    buildQuestionnaireData,
    buildScopePayload,
    getDashboardRedirectUrl,
    buildQuickServiceData,
    handleDownloadPDF,
    handleDownloadQuickPDF,
    handleCopyShareableUrl,
    togglePopover,
    handleGoalChange,
    applyBlueprint,
    handleSubmitOnline,
    handleQuickSubmit,
    handleFastPass,
    handleQuickFastPass,
    handleProceedToDashboard,
    isAdminTargetAllotment: Boolean(trimmedAdminTargetEmail),
    chatSessionId,
    setChatSessionId,
    chatTranscript,
    setChatTranscript,
  };
}
