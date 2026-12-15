'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useLenis } from 'lenis/react';


import { X, Sparkles, Sliders, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import Portal from '@/components/ui/Portal';
import { DependencyCascadeModal } from '@/components/Intake/DependencyCascadeModal';
import intakeDefaults from '@/data/intakeQuestionnaireDefaults.json';
import {
  calcQuote,
  calcQuickServiceQuote,
  calculateChangeOrderDelta,
  findDependentFeatures,
  formatPromoEffectLabel,
  matchMaintenancePlan,
  matchQuickServiceFromList,
  resolveFeatureDependencies,
  formatPricePair,
  type Currency,
  type PricingCatalog,
  type PricingSnapshot,
  type PromoDiscountInfo,
} from '@/lib/pricing';
import type {
  BaseEngineItem,
  BrandAssetOption,
  FeatureItem,
  MaintenancePlanOption,
  QuickServiceItem,
} from '@/data/resume';
import type { ClientScope } from '@/lib/clientOrder';
import NumberFlow from '@number-flow/react';
import styles from '@/app/dashboard/dashboard.module.css';

interface ScopeEditorModalProps {
  scope: ClientScope | null;
  isOpen: boolean;
  catalog?: Pick<PricingCatalog, 'engines' | 'features' | 'brandAssets' | 'maintenancePlans'> &
    Partial<Pick<PricingCatalog, 'quickServices'>>;
  onClose: () => void;
  onSaveDraft: (updatedScope: ClientScope & { resetSignature?: boolean }) => Promise<boolean | void>;
  onSubmitChangeOrder: (
    scope: ClientScope,
    addedFeatures: string[],
    removedFeatures: string[],
    deltaINR: number,
    deltaUSD: number
  ) => Promise<void>;
  isSubmittingChangeOrder: boolean;
}

export function isQuickServiceScope(scope: ClientScope): boolean {
  const raw = (scope.base_engine || '').toLowerCase().trim();
  const metaEngine =
    typeof scope.metadata?.engineId === 'string'
      ? scope.metadata.engineId.toLowerCase().trim()
      : typeof scope.metadata?.baseEngineId === 'string'
      ? scope.metadata.baseEngineId.toLowerCase().trim()
      : '';
  const snapEngine =
    typeof (scope.pricing_snapshot as { engine?: { id?: string } } | null)?.engine?.id === 'string'
      ? (scope.pricing_snapshot as { engine?: { id?: string } }).engine!.id!.toLowerCase().trim()
      : '';
  return (
    raw.startsWith('quick service') ||
    raw === 'quick_service' ||
    metaEngine === 'quick_service' ||
    snapEngine === 'quick_service'
  );
}

export function getInitialEngine(
  scope: ClientScope,
  engines: BaseEngineItem[] = intakeDefaults.engines as BaseEngineItem[]
): string {
  if (isQuickServiceScope(scope)) {
    return 'quick_service';
  }
  const raw = (scope.base_engine || '').toLowerCase().trim();
  const matched =
    engines.find(
      (e) =>
        e.id.toLowerCase() === raw ||
        e.title.toLowerCase() === raw ||
        (raw.length > 0 && raw.includes(e.title.toLowerCase()))
    ) || engines[1] || engines[0];
  return matched?.id || 'multipage';
}

export function getInitialFeatures(
  scope: ClientScope,
  features: FeatureItem[] = intakeDefaults.features as FeatureItem[],
  quickServices: QuickServiceItem[] = (intakeDefaults.quickServices || []) as QuickServiceItem[]
): string[] {
  if (isQuickServiceScope(scope)) {
    const scopeFeatures = Array.isArray(scope.features)
      ? scope.features.filter((f) => typeof f === 'string' && f.trim().length > 0)
      : [];
    if (scopeFeatures.length > 0) {
      return Array.from(
        new Set(
          scopeFeatures
            .map((featStr) => matchQuickServiceFromList(featStr, quickServices)?.id)
            .filter((id): id is string => Boolean(id))
        )
      );
    }
    const rawMetaIds = Array.isArray(scope.metadata?.quickServiceIds)
      ? (scope.metadata.quickServiceIds as string[])
      : Array.isArray(scope.metadata?.featureIds)
      ? (scope.metadata.featureIds as string[])
      : [];
    const lowerMetaIds = new Set(rawMetaIds.map((id) => String(id).toLowerCase().trim()));
    return quickServices
      .filter((qs) => lowerMetaIds.has(qs.id.toLowerCase()))
      .map((qs) => qs.id);
  }
  return features
    .filter((f) =>
      scope.features.some((featStr) => {
        const lower = featStr.toLowerCase().trim();
        return (
          lower === f.id.toLowerCase() ||
          lower === f.label.toLowerCase() ||
          (lower.length > 0 &&
            (lower.includes(f.label.toLowerCase()) || f.label.toLowerCase().includes(lower)))
        );
      })
    )
    .map((f) => f.id);
}

export function getInitialBrand(
  scope: ClientScope,
  brandAssets: BrandAssetOption[] = intakeDefaults.brandAssets as BrandAssetOption[]
): string {
  const raw = (scope.brand_asset || '').toLowerCase().trim();
  const matched =
    brandAssets.find(
      (b) =>
        b.id.toLowerCase() === raw ||
        b.label.toLowerCase() === raw ||
        (raw.length > 0 && b.label.toLowerCase().includes(raw))
    ) || brandAssets[0];
  return matched?.id || 'ready';
}

export function getInitialMaintenance(
  scope: ClientScope,
  maintenancePlans: MaintenancePlanOption[] = intakeDefaults.maintenancePlans as MaintenancePlanOption[]
): string {
  const matched =
    matchMaintenancePlan(scope.maintenance_plan || '', maintenancePlans) ||
    maintenancePlans.find((m) => m.id === 'self') ||
    maintenancePlans[0];
  return matched?.id || 'self';
}

export function ScopeEditorModal(props: ScopeEditorModalProps) {
  if (!props.isOpen || !props.scope) return null;
  return <ScopeEditorModalInner key={props.scope.id} {...props} scope={props.scope} />;
}

function ScopeEditorModalInner({
  scope,
  catalog,
  onClose,
  onSaveDraft,
  onSubmitChangeOrder,
  isSubmittingChangeOrder,
}: ScopeEditorModalProps & { scope: ClientScope }) {
  const activeEngines = useMemo(
    () =>
      (catalog?.engines?.length
        ? catalog.engines
        : intakeDefaults.engines) as BaseEngineItem[],
    [catalog]
  );
  const activeFeatures = useMemo(
    () =>
      (catalog?.features?.length
        ? catalog.features
        : intakeDefaults.features) as FeatureItem[],
    [catalog]
  );
  const activeBrandAssets = useMemo(
    () =>
      (catalog?.brandAssets?.length
        ? catalog.brandAssets
        : intakeDefaults.brandAssets) as BrandAssetOption[],
    [catalog]
  );
  const activeMaintenancePlans = useMemo(
    () =>
      (catalog?.maintenancePlans?.length
        ? catalog.maintenancePlans
        : intakeDefaults.maintenancePlans) as MaintenancePlanOption[],
    [catalog]
  );
  const activeQuickServices = useMemo(
    () =>
      (catalog?.quickServices?.length
        ? catalog.quickServices
        : intakeDefaults.quickServices || []) as QuickServiceItem[],
    [catalog]
  );
  const isInitialQuickService = useMemo(() => isQuickServiceScope(scope), [scope]);

  const isSignedUnpaid = Boolean(
    (scope.signed_at || scope.signedAt || scope.sow_hash) && !scope.deposit_paid
  );

  const [custEngineId, setCustEngineId] = useState<string>(() =>
    getInitialEngine(scope, activeEngines)
  );
  const [custFeatureIds, setCustFeatureIds] = useState<string[]>(() =>
    getInitialFeatures(scope, activeFeatures, activeQuickServices)
  );
  const [custBrandId, setCustBrandId] = useState<string>(() =>
    getInitialBrand(scope, activeBrandAssets)
  );
  const [custMaintenanceId, setCustMaintenanceId] = useState<string>(() =>
    getInitialMaintenance(scope, activeMaintenancePlans)
  );

  const [custCurrency, setCustCurrency] = useState<Currency>(() => (scope.currency === 'USD' ? 'USD' : 'INR') as Currency);
  const [custPromoCode, setCustPromoCode] = useState<PromoDiscountInfo | null>(
    () =>
      ((scope.metadata?.promoCode || scope.metadata?.appliedPromoCode) as
        | PromoDiscountInfo
        | undefined) || null
  );
  const [promoInput, setPromoInput] = useState('');
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoMessage, setPromoMessage] = useState<string | null>(null);

  // Dependency Cascade Modal State
  const [cascadeTarget, setCascadeTarget] = useState<FeatureItem | null>(null);
  const [cascadeDependents, setCascadeDependents] = useState<FeatureItem[]>([]);
  const [isSavingDraft, setIsSavingDraft] = useState(false);

  const modalRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const lastActiveElementRef = useRef<HTMLElement | null>(null);
  const lenis = useLenis();

  // Prevent background scrolling while modal is open and isolate from Lenis
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    lenis?.stop();

    return () => {
      document.body.style.overflow = originalOverflow;
      lenis?.start();
    };
  }, [lenis]);

  // Focus trapping and Escape key management (WCAG 2.1 AA)
  useEffect(() => {
    lastActiveElementRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 50);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }

      if (e.key === 'Tab' && modalRef.current) {
        const focusable = modalRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      lastActiveElementRef.current?.focus?.();
    };
  }, [onClose]);

  const changeOrderPreview = useMemo(() => {
    if (!scope.deposit_paid) return null;
    const isQuick = custEngineId === 'quick_service' || isInitialQuickService;
    const baselineFeatureIds = getInitialFeatures(scope, activeFeatures, activeQuickServices);
    const addedIds = custFeatureIds.filter((id) => !baselineFeatureIds.includes(id));
    const removedIds = baselineFeatureIds.filter((id) => !custFeatureIds.includes(id));
    const lookupList: Array<{ id: string; label: string }> = isQuick ? activeQuickServices : activeFeatures;
    const addedLabels = addedIds.map((id) => lookupList.find((f) => f.id === id)?.label || id);
    const removedLabels = removedIds.map((id) => lookupList.find((f) => f.id === id)?.label || id);
    const coDelta = calculateChangeOrderDelta({
      baseEngineTitle: scope.base_engine,
      currentFeatures: scope.features,
      addedFeatures: addedLabels,
      removedFeatures: removedLabels,
      brandAssetOption: scope.brand_asset,
      maintenancePlan: scope.maintenance_plan,
      promoCode: custPromoCode,
      snapshot: (scope.pricing_snapshot as PricingSnapshot | null) || null,
      catalog: {
        engines: activeEngines,
        features: activeFeatures,
        brandAssets: activeBrandAssets,
        maintenancePlans: activeMaintenancePlans,
        goals: [],
        quickServices: activeQuickServices,
      },
    });
    return {
      hasChanges: addedIds.length > 0 || removedIds.length > 0,
      addedLabels,
      removedLabels,
      deltaINR: coDelta.deltaINR,
      deltaUSD: coDelta.deltaUSD,
    };
  }, [
    scope,
    custEngineId,
    isInitialQuickService,
    activeFeatures,
    activeQuickServices,
    activeEngines,
    activeBrandAssets,
    activeMaintenancePlans,
    custFeatureIds,
    custPromoCode,
  ]);


  const isEmptyQuickSelection = custEngineId === 'quick_service' && custFeatureIds.length === 0;

  const custQuote = useMemo(() => {
    const snap = scope.deposit_paid ? (scope.pricing_snapshot as PricingSnapshot | null | undefined) : null;
    const snapFeatMap = new Map((snap?.features || []).map((f) => [f.id, f]));
    const quoteQuickServices = snap
      ? activeQuickServices.map((qs) => {
          const sf = snapFeatMap.get(qs.id);
          return sf ? { ...qs, priceINR: sf.priceINR, priceUSD: sf.priceUSD } : qs;
        })
      : activeQuickServices;
    const quoteFeatures = snap
      ? activeFeatures.map((f) => {
          const sf = snapFeatMap.get(f.id);
          return sf ? { ...f, priceINR: sf.priceINR, priceUSD: sf.priceUSD } : f;
        })
      : activeFeatures;
    const quoteEngines = snap?.engine
      ? activeEngines.map((e) =>
          e.id === snap.engine!.id
            ? { ...e, priceINR: snap.engine!.priceINR, priceUSD: snap.engine!.priceUSD }
            : e
        )
      : activeEngines;
    const quoteBrandAssets = snap?.brandAsset
      ? activeBrandAssets.map((b) =>
          b.id === snap.brandAsset!.id
            ? { ...b, priceINR: snap.brandAsset!.priceINR, priceUSD: snap.brandAsset!.priceUSD }
            : b
        )
      : activeBrandAssets;

    if (custEngineId === 'quick_service') {
      const qQuote = calcQuickServiceQuote(
        quoteQuickServices,
        custFeatureIds,
        custCurrency,
        custPromoCode,
        scope.payment_structure
      );
      const selectedItems = qQuote.items;
      const engineTitle =
        selectedItems.length === 1
          ? `Quick Service: ${selectedItems[0].label}`
          : selectedItems.length > 1
          ? `Quick Service: ${selectedItems.length} Add-On Modules`
          : scope.base_engine || 'Quick Service Sprint';
      return {
        engine: {
          id: 'quick_service',
          title: engineTitle,
          tier: 'Quick Sprint',
          priceINR: 0,
          priceUSD: 0,
          laymanDescription: 'Standalone Quick Engineering Sprint',
          techSpecs: selectedItems.map((q) => q.techSpecs).filter(Boolean).join('; '),
        },
        features: selectedItems.map((q) => ({
          id: q.id,
          label: q.label,
          priceINR: q.priceINR,
          priceUSD: q.priceUSD,
          laymanDescription: q.laymanDescription,
          techSpecs: q.techSpecs,
        })),
        brandAsset: null,
        maintenancePlan:
          activeMaintenancePlans.find((m) => m.id === custMaintenanceId) || null,
        grossTotalINR: qQuote.grossTotalINR,
        grossTotalUSD: qQuote.grossTotalUSD,
        bundleDiscountPercent: 0,
        bundleDiscountAmountINR: 0,
        bundleDiscountAmountUSD: 0,
        promoDiscountAmountINR: qQuote.promoDiscountAmountINR,
        promoDiscountAmountUSD: qQuote.promoDiscountAmountUSD,
        netTotalINR: qQuote.netTotalINR,
        netTotalUSD: qQuote.netTotalUSD,
      };
    }
    return calcQuote(
      quoteEngines,
      quoteFeatures,
      quoteBrandAssets,
      activeMaintenancePlans,
      {
        engineId: custEngineId,
        featureIds: custFeatureIds,
        brandAssetId: custBrandId,
        maintenancePlanId: custMaintenanceId,
        promoCode: custPromoCode,
      },
      custCurrency
    );
  }, [
    activeEngines,
    activeFeatures,
    activeBrandAssets,
    activeMaintenancePlans,
    activeQuickServices,
    custEngineId,
    custFeatureIds,
    custBrandId,
    custMaintenanceId,
    custPromoCode,
    custCurrency,
    scope.base_engine,
    scope.deposit_paid,
    scope.pricing_snapshot,
    scope.payment_structure,
  ]);

  const handleSelectEngine = (nextEngineId: string) => {
    if (nextEngineId === custEngineId || scope.deposit_paid) return;
    if (nextEngineId === 'quick_service') {
      setCustEngineId('quick_service');
      const validQuickIds = new Set(activeQuickServices.map((q) => q.id));
      const preserved = custFeatureIds.filter((id) => validQuickIds.has(id));
      setCustFeatureIds(
        preserved.length > 0
          ? preserved
          : getInitialFeatures(scope, activeFeatures, activeQuickServices)
      );
      return;
    }
    if (custEngineId === 'quick_service') {
      const validFeatIds = new Set(activeFeatures.map((f) => f.id));
      setCustFeatureIds((prev) => prev.filter((id) => validFeatIds.has(id)));
    }
    setCustEngineId(nextEngineId);
  };

  const handleToggleCustomizerFeature = (featureId: string) => {
    if (custEngineId === 'quick_service') {
      setCustFeatureIds((prev) =>
        prev.includes(featureId) ? prev.filter((id) => id !== featureId) : [...prev, featureId]
      );
      return;
    }
    if (custFeatureIds.includes(featureId)) {
      const dependents = findDependentFeatures(featureId, custFeatureIds, activeFeatures);
      if (dependents.length > 0) {
        const target = activeFeatures.find((f) => f.id === featureId) || null;
        setCascadeTarget(target);
        setCascadeDependents(dependents);
        return;
      }
      setCustFeatureIds((prev) => prev.filter((id) => id !== featureId));
    } else {
      const resolvedExtra = resolveFeatureDependencies([featureId], activeFeatures);
      setCustFeatureIds((prev) => Array.from(new Set([...prev, featureId, ...resolvedExtra])));
    }
  };

  const handleConfirmCascadeRemove = () => {
    if (!cascadeTarget) return;
    const dependentIds = new Set(cascadeDependents.map((d) => d.id));
    dependentIds.add(cascadeTarget.id);
    setCustFeatureIds((prev) => prev.filter((id) => !dependentIds.has(id)));
    setCascadeTarget(null);
    setCascadeDependents([]);
  };

  const validatePromoForCustomizer = async (codeToCheck: string, targetCurrency: Currency) => {
    const trimmed = codeToCheck.trim();
    if (!trimmed) return null;
    const subtotal =
      targetCurrency === 'INR'
        ? Math.max(0, custQuote.grossTotalINR - custQuote.bundleDiscountAmountINR)
        : Math.max(0, custQuote.grossTotalUSD - custQuote.bundleDiscountAmountUSD);
    const res = await fetch('/api/scoping/validate-promo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: trimmed,
        subtotal,
        currency: targetCurrency,
      }),
    });
    const data = await res.json();
    const promoCodeStr = data.code || data.promo?.code;
    if (res.ok && data.valid && promoCodeStr) {
      const nextPromo: PromoDiscountInfo = {
        code: promoCodeStr,
        discountType: data.discountType || data.promo?.discount_type || 'percentage',
        discountValue: Number(data.discountValue ?? data.promo?.discount_value) || 0,
        discountAmountINR: Number(data.discountAmountINR ?? data.promo?.discount_amount_inr) || 0,
        discountAmountUSD: Number(data.discountAmountUSD ?? data.promo?.discount_amount_usd) || 0,
        promoCurrency: data.promoCurrency || data.promo?.currency,
      };
      return { ok: true as const, promo: nextPromo };
    }
    return { ok: false as const, error: String(data.error || 'Invalid promo code') };
  };

  const handleCurrencyChange = (nextCurrency: Currency) => {
    setCustCurrency(nextCurrency);
    if (!custPromoCode) return;
    if (custPromoCode.promoCurrency && custPromoCode.promoCurrency !== 'ALL' && custPromoCode.promoCurrency !== nextCurrency) {
      const removedCode = custPromoCode.code;
      const lockedCurr = custPromoCode.promoCurrency;
      setCustPromoCode(null);
      setPromoMessage(`Promo '${removedCode}' is locked to ${lockedCurr} and was removed.`);
      return;
    }
    if (!scope.deposit_paid) {
      void validatePromoForCustomizer(custPromoCode.code, nextCurrency).then((res) => {
        if (res?.ok) {
          setCustPromoCode(res.promo);
        } else if (res) {
          const removedCode = custPromoCode.code;
          setCustPromoCode(null);
          setPromoMessage(`Promo '${removedCode}' cleared: ${res.error}`);
        }
      });
    }
  };

  const handleValidateCustomizerPromo = async () => {
    if (!promoInput.trim() || scope.deposit_paid) return;
    setPromoLoading(true);
    setPromoMessage(null);
    try {
      const result = await validatePromoForCustomizer(promoInput, custCurrency);
      if (result?.ok) {
        setCustPromoCode(result.promo);
        setPromoInput('');
        setPromoMessage(
          `Promo '${result.promo.code}' applied (${formatPromoEffectLabel(result.promo, custCurrency)})!`
        );
      } else if (result) {
        setPromoMessage(result.error);
      }
    } catch {
      setPromoMessage('Failed to validate promo code.');
    } finally {
      setPromoLoading(false);
    }
  };

  const handleRemoveCustomizerPromo = () => {
    if (scope.deposit_paid) return;
    setCustPromoCode(null);
    setPromoInput('');
    setPromoMessage('Promo code removed. Save draft to update project totals.');
  };

  const handleSave = async () => {
    if (!scope.deposit_paid) {
      if (custEngineId === 'quick_service' && custFeatureIds.length === 0) {
        toast.info('Select at least one quick service sprint item before saving.');
        return;
      }
      setIsSavingDraft(true);
      try {
        const cleanedChecklist: Record<string, boolean | string> | undefined = isSignedUnpaid
          ? (() => {
              const next: Record<string, boolean | string> = {
                ...(scope.onboarding_checklist || {}),
                sow_accepted: false,
              };
              delete next.signed_at;
              delete next.signed_by_email;
              return next;
            })()
          : scope.onboarding_checklist;
        const isQuickMode = custEngineId === 'quick_service';
        const updatedScope: ClientScope & { resetSignature?: boolean } = {
          ...scope,
          base_engine: custQuote.engine?.title || scope.base_engine,
          features: custQuote.features.map((f) => f.label),
          brand_asset: isQuickMode
            ? scope.brand_asset || 'Not Applicable (Existing Site)'
            : custQuote.brandAsset?.label || scope.brand_asset,
          maintenance_plan: isQuickMode
            ? scope.maintenance_plan || 'Self-Managed (30-Day Warranty)'
            : custQuote.maintenancePlan?.name || scope.maintenance_plan,
          total_cost_inr: custQuote.netTotalINR,
          total_cost_usd: custQuote.netTotalUSD,
          currency: custCurrency,
          onboarding_checklist: cleanedChecklist,
          ...(isSignedUnpaid
            ? {
                signed_at: undefined,
                signedAt: undefined,
                signed_by_email: undefined,
                signedByEmail: undefined,
                sow_hash: undefined,
                resetSignature: true,
              }
            : {}),
          metadata: (() => {
            const nextMeta: Record<string, unknown> = {
              ...scope.metadata,
              engineId: custEngineId,
              featureIds: custFeatureIds,
              brandAssetOption: isQuickMode
                ? scope.brand_asset || 'Not Applicable (Existing Site)'
                : custQuote.brandAsset?.label || scope.brand_asset,
              maintenancePlan: isQuickMode
                ? scope.maintenance_plan || 'Self-Managed (30-Day Warranty)'
                : custQuote.maintenancePlan?.name || scope.maintenance_plan,
            };
            if (isQuickMode) {
              nextMeta.quickServiceIds = custFeatureIds;
            } else {
              delete nextMeta.quickServiceIds;
            }
            delete nextMeta.promoCode;
            delete nextMeta.appliedPromoCode;
            if (custPromoCode) {
              nextMeta.promoCode = custPromoCode;
            }
            return nextMeta;
          })(),
        };
        const saved = await onSaveDraft(updatedScope);
        if (saved === false) {
          toast.error('Could not save scope architecture changes. Please verify and try again.');
          return;
        }
        toast.success(
          isSignedUnpaid
            ? 'Prior SOW signature voided and revised draft saved! Please re-sign before paying the deposit.'
            : 'Scope architecture draft saved successfully!'
        );
        onClose();
      } catch (err) {
        console.error('Failed to save scope draft:', err);
        toast.error('Failed to save scope draft changes.');
      } finally {
        setIsSavingDraft(false);
      }
    } else if (changeOrderPreview) {
      if (isEmptyQuickSelection) {
        toast.info('Keep at least one quick service sprint item selected.');
        return;
      }
      if (!changeOrderPreview.hasChanges) {
        toast.info('Select or remove at least one feature module to submit a Change Order.');
        return;
      }
      await onSubmitChangeOrder(
        scope,
        changeOrderPreview.addedLabels,
        changeOrderPreview.removedLabels,
        changeOrderPreview.deltaINR,
        changeOrderPreview.deltaUSD
      );
    }
  };

  return (
    <Portal>
      <div className={styles.modalOverlay} onClick={onClose} role="presentation">
        <div
          ref={modalRef}
          className={`${styles.modalCard} ${styles.customizerModalCard}`}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="scope-editor-modal-title"
          data-lenis-prevent
        >
          <div className={styles.modalHeader}>
            <div className={styles.modalHeaderTitle}>
              <Sliders size={20} className={styles.modalIcon} />
              <div>
                <h3 id="scope-editor-modal-title">
                  {scope.deposit_paid ? 'Submit Scope Change Order' : 'Customize Project Architecture'}
                </h3>
                <p className={styles.modalSubtitle}>
                  {scope.deposit_paid
                    ? 'Modify features on your active sprint. Scope deltas calculate real-time Change Order pricing.'
                    : 'Modify base engine, feature packages, brand assets, and maintenance plans.'}
                </p>
              </div>
            </div>
            <button
              ref={closeBtnRef}
              className={styles.closeBtn}
              onClick={onClose}
              type="button"
              aria-label="Close architecture customizer modal"
            >
              <X size={20} />
            </button>
          </div>

          <div className={styles.customizerBody} data-lenis-prevent>
            {isSignedUnpaid && (
              <div role="status" className={styles.signedUnpaidBanner}>
                <strong>SOW Signed (Deposit Unpaid):</strong> Modifying your architecture stack will void your prior SOW signature so you can review and re-sign the updated agreement before paying the deposit.
              </div>
            )}
            {/* 1. Base Engine */}
            <div className={styles.customizerSection}>
              <h4 className={styles.customizerSectionTitle}>1. Base Architecture Engine</h4>
              <div className={styles.engineGrid}>
                {(isInitialQuickService || custEngineId === 'quick_service') && (
                  <button
                    key="quick_service"
                    type="button"
                    disabled={scope.deposit_paid}
                    className={`${styles.engineOptionCard} ${custEngineId === 'quick_service' ? styles.engineOptionCardActive : ''}`}
                    onClick={() => handleSelectEngine('quick_service')}
                  >
                    <div className={styles.engineOptionHeader}>
                      <span className={styles.engineOptionTitle}>Quick Service Sprint</span>
                      <span className={styles.engineOptionPrice}>Modular Pricing</span>
                    </div>
                    <p className={styles.engineOptionDesc}>
                      Standalone 2–7 day engineering sprint on your existing site without a new core app build.
                    </p>
                  </button>
                )}
                {activeEngines.map((eng) => {
                  const isSelected = custEngineId === eng.id;
                  return (
                    <button
                      key={eng.id}
                      type="button"
                      disabled={scope.deposit_paid}
                      className={`${styles.engineOptionCard} ${isSelected ? styles.engineOptionCardActive : ''}`}
                      onClick={() => handleSelectEngine(eng.id)}
                    >
                      <div className={styles.engineOptionHeader}>
                        <span className={styles.engineOptionTitle}>{eng.title}</span>
                        <span className={styles.engineOptionPrice}>
                          {formatPricePair(eng.priceINR, eng.priceUSD, custCurrency)}
                        </span>
                      </div>
                      <p className={styles.engineOptionDesc}>{eng.laymanDescription}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Features or Quick Service Sprints */}
            <div className={styles.customizerSection}>
              <div className={styles.featuresSectionHeader}>
                <h4 className={styles.customizerSectionTitle}>
                  {custEngineId === 'quick_service'
                    ? '2. Quick Service Sprint Modules'
                    : '2. Architecture Feature Modules'}
                </h4>
                <div className={styles.currencyToggle}>
                  <button
                    type="button"
                    className={`${styles.currencyBtn} ${custCurrency === 'INR' ? styles.currencyBtnActive : ''}`}
                    onClick={() => handleCurrencyChange('INR')}
                  >
                    ₹ INR
                  </button>
                  <button
                    type="button"
                    className={`${styles.currencyBtn} ${custCurrency === 'USD' ? styles.currencyBtnActive : ''}`}
                    onClick={() => handleCurrencyChange('USD')}
                  >
                    $ USD
                  </button>
                </div>
              </div>

              <div className={styles.featuresListGrid}>
                {custEngineId === 'quick_service'
                  ? activeQuickServices.map((qs) => {
                      const isChecked = custFeatureIds.includes(qs.id);
                      return (
                        <label
                          key={qs.id}
                          className={`${styles.featureItemRow} ${isChecked ? styles.featureItemRowActive : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleCustomizerFeature(qs.id)}
                            className={styles.featureCheckbox}
                          />
                          <div className={styles.featureInfo}>
                            <div className={styles.featureLabelRow}>
                              <span className={styles.featureLabel}>{qs.label}</span>
                            </div>
                            <p className={styles.featureDescription}>{qs.laymanDescription}</p>
                          </div>
                          <span className={styles.featureItemPrice}>
                            +{formatPricePair(qs.priceINR, qs.priceUSD, custCurrency)}
                          </span>
                        </label>
                      );
                    })
                  : activeFeatures.map((feat) => {
                      const isChecked = custFeatureIds.includes(feat.id);
                      return (
                        <label
                          key={feat.id}
                          className={`${styles.featureItemRow} ${isChecked ? styles.featureItemRowActive : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleCustomizerFeature(feat.id)}
                            className={styles.featureCheckbox}
                          />
                          <div className={styles.featureInfo}>
                            <div className={styles.featureLabelRow}>
                              <span className={styles.featureLabel}>{feat.label}</span>
                            </div>
                            <p className={styles.featureDescription}>{feat.laymanDescription}</p>
                          </div>
                          <span className={styles.featureItemPrice}>
                            +{formatPricePair(feat.priceINR, feat.priceUSD, custCurrency)}
                          </span>
                        </label>
                      );
                    })}
              </div>
            </div>

            {/* 3. Brand Assets & Maintenance Plans */}
            {!scope.deposit_paid && custEngineId !== 'quick_service' && (
              <div className={styles.customizerSection}>
                <h4 className={styles.customizerSectionTitle}>3. Brand Assets & Care Plan</h4>
                <div className={`${styles.engineGrid} ${styles.brandAssetsGrid}`}>
                  {activeBrandAssets.map((brand) => {
                    const isSelected = custBrandId === brand.id;
                    return (
                      <button
                        key={brand.id}
                        type="button"
                        className={`${styles.engineOptionCard} ${isSelected ? styles.engineOptionCardActive : ''}`}
                        onClick={() => setCustBrandId(brand.id)}
                      >
                        <div className={styles.engineOptionHeader}>
                          <span className={styles.engineOptionTitle}>{brand.label}</span>
                          <span className={styles.engineOptionPrice}>
                            {brand.priceINR === 0
                              ? 'Included'
                              : `+${formatPricePair(brand.priceINR, brand.priceUSD, custCurrency)}`}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className={styles.engineGrid}>
                  {activeMaintenancePlans.map((plan) => {
                    const isSelected = custMaintenanceId === plan.id;
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        className={`${styles.engineOptionCard} ${isSelected ? styles.engineOptionCardActive : ''}`}
                        onClick={() => setCustMaintenanceId(plan.id)}
                      >
                        <div className={styles.engineOptionHeader}>
                          <span className={styles.engineOptionTitle}>{plan.name}</span>
                          <span className={styles.engineOptionPrice}>
                            {plan.priceINR === 0
                              ? '30-Day Warranty'
                              : `${formatPricePair(plan.priceINR, plan.priceUSD, custCurrency)}/mo`}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 4. Promo Code Engine */}
            <div className={styles.customizerSection}>
              <h4 className={styles.customizerSectionTitle}>
                {scope.deposit_paid ? '3. Promo & Referral Code' : '4. Promo & Referral Code'}
              </h4>
              {scope.deposit_paid ? (
                <p className={styles.promoLockedNote}>
                  {custPromoCode
                    ? `Contracted Promo: ${custPromoCode.code} (${formatPromoEffectLabel(custPromoCode, custCurrency)}). Change Orders bill incremental modules at standard catalog rates.`
                    : 'Deposit settled — Change Orders bill incremental modules at standard catalog rates.'}
                </p>
              ) : (
                <>
                  {custPromoCode ? (
                    <div className={styles.promoActivePillRow}>
                      <span className={styles.promoFeedbackText}>
                        Applied: <strong>{custPromoCode.code}</strong> ({formatPromoEffectLabel(custPromoCode, custCurrency)})
                      </span>
                      <button
                        type="button"
                        onClick={handleRemoveCustomizerPromo}
                        className={styles.promoRemoveBtn}
                      >
                        Remove Promo
                      </button>
                    </div>
                  ) : null}
                  <div className={styles.promoInputRow}>
                    <input
                      type="text"
                      placeholder="e.g. VIP20 or FOUNDER"
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                      className={styles.promoInput}
                    />
                    <button
                      type="button"
                      onClick={handleValidateCustomizerPromo}
                      disabled={promoLoading || !promoInput.trim()}
                      className={styles.promoApplyBtn}
                    >
                      {promoLoading ? 'Checking...' : 'Apply Code'}
                    </button>
                  </div>
                  {promoMessage && <p className={styles.promoFeedbackText}>{promoMessage}</p>}
                </>
              )}
            </div>

            {/* 4. Live Quote Summary */}
            <div className={styles.quoteSummaryCard}>
              <div className={styles.quoteSummaryRow}>
                <span>Subtotal</span>
                <span>
                  {custCurrency === 'INR' ? '₹' : '$'}
                  <NumberFlow
                    value={custCurrency === 'INR' ? custQuote.grossTotalINR : custQuote.grossTotalUSD}
                  />
                </span>
              </div>
              {custQuote.bundleDiscountPercent > 0 && (
                <div className={`${styles.quoteSummaryRow} ${styles.discountText}`}>
                  <span>Bundle Discount ({custQuote.bundleDiscountPercent}%)</span>
                  <span>
                    -{custCurrency === 'INR' ? '₹' : '$'}
                    <NumberFlow
                      value={
                        custCurrency === 'INR'
                          ? custQuote.bundleDiscountAmountINR
                          : custQuote.bundleDiscountAmountUSD
                      }
                    />
                  </span>
                </div>
              )}
              {(custQuote.promoDiscountAmountINR > 0 || custQuote.promoDiscountAmountUSD > 0) && (
                <div className={`${styles.quoteSummaryRow} ${styles.discountText}`}>
                  <span>Promo Discount ({custPromoCode?.code})</span>
                  <span>
                    -{custCurrency === 'INR' ? '₹' : '$'}
                    <NumberFlow
                      value={
                        custCurrency === 'INR'
                          ? custQuote.promoDiscountAmountINR
                          : custQuote.promoDiscountAmountUSD
                      }
                    />
                  </span>
                </div>
              )}
              <div className={`${styles.quoteSummaryRow} ${styles.quoteSummaryTotal}`}>
                <span>{scope.deposit_paid ? 'Updated Scope Value' : 'Total Scope Investment'}</span>
                <span className={styles.totalValue}>
                  {custCurrency === 'INR' ? '₹' : '$'}
                  <NumberFlow
                    value={custCurrency === 'INR' ? custQuote.netTotalINR : custQuote.netTotalUSD}
                    locales={custCurrency === 'INR' ? 'en-IN' : 'en-US'}
                  />
                </span>
              </div>
              {changeOrderPreview && (
                <>
                  <div className={styles.quoteSummaryRow}>
                    <span>
                      {isEmptyQuickSelection
                        ? 'Keep at least one quick service sprint module selected'
                        : changeOrderPreview.hasChanges
                        ? `Change Order Net Delta (${changeOrderPreview.addedLabels.length} added, ${changeOrderPreview.removedLabels.length} removed)`
                        : 'Select or remove at least one feature module to create a Change Order'}
                    </span>
                    {changeOrderPreview.hasChanges && !isEmptyQuickSelection && (
                      <strong className={styles.changeOrderPriceDelta}>
                        {custCurrency === 'INR'
                          ? `${changeOrderPreview.deltaINR >= 0 ? '+' : '-'}₹${Math.abs(changeOrderPreview.deltaINR).toLocaleString('en-IN')}`
                          : `${changeOrderPreview.deltaUSD >= 0 ? '+' : '-'}$${Math.abs(changeOrderPreview.deltaUSD).toLocaleString('en-US')}`}
                      </strong>
                    )}
                  </div>

                  {changeOrderPreview.hasChanges && !isEmptyQuickSelection && (
                    <div className={styles.coDiffComparisonCard} aria-label="Change order scope comparison">
                      <div className={styles.coDiffCol}>
                        <span className={styles.coDiffLabel}>Contracted Baseline</span>
                        <strong>{scope.features.length} module(s)</strong>
                      </div>
                      <div className={styles.coDiffCol}>
                        <span className={styles.coDiffLabel}>Proposed Stack</span>
                        <strong>{custFeatureIds.length} module(s)</strong>
                      </div>
                      <div className={styles.coDiffCol}>
                        <span className={styles.coDiffLabel}>Timeline Impact</span>
                        <strong>
                          {changeOrderPreview.addedLabels.length > 2
                            ? '+2 Weeks'
                            : changeOrderPreview.addedLabels.length > 0
                            ? '+1 Week'
                            : 'No Delay'}
                        </strong>
                      </div>
                      <div className={styles.coDiffPillsRow}>
                        {changeOrderPreview.addedLabels.map((label) => (
                          <span key={`add-${label}`} className={styles.coDiffAddPill}>
                            + {label}
                          </span>
                        ))}
                        {changeOrderPreview.removedLabels.map((label) => (
                          <span key={`rem-${label}`} className={styles.coDiffRemovePill}>
                            - {label}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          <div className={styles.modalActions}>
            <button type="button" className={styles.cancelBtn} onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className={styles.confirmBtn}
              onClick={handleSave}
              disabled={
                isSubmittingChangeOrder ||
                isSavingDraft ||
                Boolean(scope.deposit_paid && (isEmptyQuickSelection || (changeOrderPreview && !changeOrderPreview.hasChanges)))
              }
            >
              {isSubmittingChangeOrder ? (
                'Submitting Change Order...'
              ) : isSavingDraft ? (
                'Saving Architecture...'
              ) : scope.deposit_paid ? (
                <>
                  <Sparkles size={16} /> Submit Phase 2 Change Order
                </>
              ) : isSignedUnpaid ? (
                <>
                  <CheckCircle2 size={16} /> Void Signature &amp; Save Revised Draft
                </>
              ) : (
                <>
                  <CheckCircle2 size={16} /> Save Updated Architecture
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {cascadeTarget && (
        <DependencyCascadeModal
          isOpen={Boolean(cascadeTarget)}
          targetFeature={cascadeTarget}
          dependentFeatures={cascadeDependents}
          currency={custCurrency}
          onCancel={() => {
            setCascadeTarget(null);
            setCascadeDependents([]);
          }}
          onConfirmRemoveAll={handleConfirmCascadeRemove}
        />
      )}
    </Portal>
  );
}
