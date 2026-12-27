'use client';

import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import type { ClientScope, ScopeChangeOrderEntity } from '@/lib/clientOrder';
import { dbToClientScope } from '@/lib/clientOrder';
import {
  normalizePaymentStructure,
  recalculateCanonicalScopeQuote,
  type PricingCatalog,
  type PromoDiscountInfo,
} from '@/lib/pricing';
import questionnaireDefaults from '@/data/intakeQuestionnaireDefaults.json';

interface UseDashboardScopesProps {
  userEmail?: string | null;
  getAccessToken: () => Promise<string | null>;
  setAuthGateError: (err: boolean) => void;
  catalog?: PricingCatalog;
}

// Storage & Cookie Fallback Reader for Safari ITP protection
const getPendingScopeFromStorage = (): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    const fromLocal = localStorage.getItem('prateeq_pending_scope');
    if (fromLocal) return fromLocal;
  } catch {}
  const match = document.cookie.match(new RegExp('(?:^|; )' + encodeURIComponent('prateeq_pending_scope') + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : null;
};

// Unified reader that extracts a pending scope from storage, cookies, or URL search params
const parsePendingScopeFromStorageOrUrl = (catalog?: PricingCatalog): ClientScope | null => {
  if (typeof window === 'undefined') return null;

  const defaultPlans = (catalog?.maintenancePlans || questionnaireDefaults.maintenancePlans) as Array<{ id: string; name: string }>;
  const defaultSelfPlanName =
    defaultPlans.find((m) => m.id === 'self')?.name || 'Self-Managed (Complimentary 30-Day Warranty)';
  const defaultEngineTitle =
    (catalog?.engines || questionnaireDefaults.engines)?.find((e) => e.id === 'saas')?.title ||
    'Full-Stack SaaS MVP Core Engine';
  const defaultBrandLabel =
    (catalog?.brandAssets || questionnaireDefaults.brandAssets)?.[0]?.label ||
    'All Brand Assets Ready (Figma, Adobe XD, Logo & Copy)';

  // 1. Storage & Cookie inspection
  const raw = getPendingScopeFromStorage();
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const code = parsed.scopeCode || parsed.scope_code || `SCOPE-${Math.floor(10000 + Math.random() * 90000)}`;
      const company = (parsed.companyName || parsed.company_name)?.trim() || 'My Custom Project';
      const phone = parsed.contactPhone || parsed.client_phone || '';
      const matchedEngineById = parsed.baseEngineId
        ? catalog?.engines?.find((e) => e.id === parsed.baseEngineId)?.title
        : undefined;
      const engine = parsed.baseEngineTitle || parsed.base_engine || matchedEngineById || defaultEngineTitle;
      const features = Array.isArray(parsed.selectedFeatures)
        ? parsed.selectedFeatures
        : Array.isArray(parsed.features)
        ? parsed.features
        : [];
      const brand = parsed.brandAssetOption || parsed.brand_asset || defaultBrandLabel;
      const plan = parsed.maintenancePlan || parsed.maintenance_plan || defaultSelfPlanName;
      const curr = parsed.currency === 'USD' ? 'USD' : 'INR';
      const timeline = parsed.timeline || 'Standard Turnaround (2-4 Weeks)';
      const businessKpi = parsed.businessKPI || parsed.business_kpi || '';
      const parsedMeta = (typeof parsed.metadata === 'object' && parsed.metadata ? parsed.metadata : {}) as Record<string, unknown>;
      const resolvedPromo =
        (parsedMeta.promoCode as PromoDiscountInfo | undefined) ||
        (parsedMeta.appliedPromoCode as PromoDiscountInfo | undefined) ||
        (parsed.promoCode as PromoDiscountInfo | undefined) ||
        (parsed.appliedPromoCode as PromoDiscountInfo | undefined) ||
        null;
      const metadata: Record<string, unknown> = {
        ...parsedMeta,
        brandAssetOption: brand,
        maintenancePlan: plan,
        businessKPI: businessKpi,
        designReadiness: parsed.designReadiness || '',
        hostingOwnership: parsed.hostingOwnership || '',
        taxInvoicingPreference: parsed.taxInvoicingPreference || '',
        inspirationLinks: parsed.inspirationLinks || '',
        additionalNotes: parsed.additionalNotes || '',
        ...(resolvedPromo ? { promoCode: resolvedPromo } : {}),
      };

      const canonical = recalculateCanonicalScopeQuote(
        {
          baseEngineTitle: engine,
          selectedFeatures: features,
          brandAssetOption: brand,
          maintenancePlan: plan,
          promoCode: resolvedPromo,
          fallbackINR: Number(parsed.totalCostINR ?? parsed.total_cost_inr) || 0,
          fallbackUSD: Number(parsed.totalCostUSD ?? parsed.total_cost_usd) || 0,
        },
        catalog
      );

      return {
        id: `scope-${Date.now()}`,
        scope_code: code,
        company_name: company,
        client_phone: phone,
        base_engine: engine,
        features,
        brand_asset: brand,
        maintenance_plan: plan,
        total_cost_inr: canonical.totalINR,
        total_cost_usd: canonical.totalUSD,
        currency: curr,
        timeline,
        business_kpi: businessKpi,
        payment_structure: normalizePaymentStructure(parsed.paymentStructure || parsed.payment_structure),
        status: 'Draft Proposal',
        delivery_stage: 'architecture',
        deposit_paid: false,
        beta_paid: false,
        metadata,
        ...(parsed.discovery && typeof parsed.discovery === 'object' ? { discovery: parsed.discovery } : {}),
        created_at: new Date().toISOString(),
      };
    } catch (e) {
      console.warn('Failed to parse pending scope from storage:', e);
    }
  }

  // 2. URL search parameters fallback (Safari ITP / private browsing / fast-pass)
  const searchParams = new URLSearchParams(window.location.search);
  if (searchParams.get('imported') === 'true' || searchParams.get('engine') || searchParams.get('scopeCode')) {
    const engine = searchParams.get('engine') || defaultEngineTitle;
    const features = searchParams.get('features') ? searchParams.get('features')!.split(',').filter(Boolean) : [];
    const curr = searchParams.get('currency') === 'USD' ? 'USD' : 'INR';
    const code = searchParams.get('scopeCode') || `SCOPE-${Math.floor(10000 + Math.random() * 90000)}`;
    const company = searchParams.get('company')?.trim() || 'My Custom Project';
    const brand = searchParams.get('brand') || defaultBrandLabel;
    const plan = searchParams.get('plan') || defaultSelfPlanName;
    const timeline = searchParams.get('timeline') || 'Standard Turnaround (2-4 Weeks)';
    const paymentStructure = searchParams.get('paymentStructure') === '40/30/30' ? '40/30/30' : '50/50';
    const urlPromo = searchParams.get('promo')?.trim().toUpperCase() || '';
    const metadata: Record<string, unknown> = {
      brandAssetOption: brand,
      maintenancePlan: plan,
      ...(urlPromo ? { pendingPromoCode: urlPromo } : {}),
    };

    const canonical = recalculateCanonicalScopeQuote(
      {
        baseEngineTitle: engine,
        selectedFeatures: features,
        brandAssetOption: brand,
        maintenancePlan: plan,
      },
      catalog
    );

    return {
      id: `scope-${Date.now()}`,
      scope_code: code,
      company_name: company,
      client_phone: '',
      base_engine: engine,
      features,
      brand_asset: brand,
      maintenance_plan: plan,
      total_cost_inr: canonical.totalINR,
      total_cost_usd: canonical.totalUSD,
      currency: curr,
      timeline,
      payment_structure: paymentStructure,
      status: 'Draft Proposal',
      delivery_stage: 'architecture',
      deposit_paid: false,
      beta_paid: false,
      metadata,
      created_at: new Date().toISOString(),
    };
  }

  return null;
};

const getInitialScopes = (catalog?: PricingCatalog): ClientScope[] => {
  const pending = parsePendingScopeFromStorageOrUrl(catalog);
  return pending ? [pending] : [];
};

export function useDashboardScopes({
  userEmail,
  getAccessToken,
  setAuthGateError,
  catalog,
}: UseDashboardScopesProps) {
  const [scopes, setScopes] = useState<ClientScope[]>(() => getInitialScopes(catalog));
  const [scopeChangeOrders, setScopeChangeOrders] = useState<Record<string, ScopeChangeOrderEntity[]>>({});
  const [isLoading, setIsLoading] = useState(() => Boolean(userEmail));

  const clearPendingScopeFromStorage = (): void => {
    if (typeof window === 'undefined') return;
    try { localStorage.removeItem('prateeq_pending_scope'); } catch {}
    document.cookie = 'prateeq_pending_scope=; path=/; max-age=0; SameSite=Lax;';
  };

  const saveScopeToDatabase = useCallback(
    async (
      updatedScope: ClientScope & { resetSignature?: boolean; signSow?: boolean }
    ): Promise<boolean> => {
      if (!userEmail) return false;
      const accessToken = await getAccessToken();
      if (!accessToken) {
        setAuthGateError(true);
        return false;
      }
      try {
        const res = await fetch('/api/client/save-scope', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            scopeCode: updatedScope.scope_code,
            companyName: updatedScope.company_name || 'My Custom Project',
            contactPhone: updatedScope.client_phone || '',
            ...(updatedScope.billing_state ? { billingState: updatedScope.billing_state } : {}),
            baseEngineTitle: updatedScope.base_engine,
            selectedFeatures: updatedScope.features,
            brandAssetOption: updatedScope.brand_asset,
            maintenancePlan: updatedScope.maintenance_plan,
            totalCostINR: updatedScope.total_cost_inr,
            totalCostUSD: updatedScope.total_cost_usd,
            currency: updatedScope.currency,
            timeline: updatedScope.timeline,
            businessKPI: updatedScope.business_kpi || '',
            paymentStructure: updatedScope.payment_structure || '50/50',
            signSow: Boolean(updatedScope.signSow),
            resetSignature: Boolean(updatedScope.resetSignature),
            onboardingChecklist: updatedScope.onboarding_checklist || {},
            retrieverTenantId: updatedScope.retriever_tenant_id,
            metadata: updatedScope.metadata || {},
            inspirationLinks: updatedScope.inspiration_links,
            ...(updatedScope.discovery ? { discovery: updatedScope.discovery } : {}),
          }),
        });
        if (res.status === 401) {
          setAuthGateError(true);
          return false;
        }
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          if (typeof data.promoWarning === 'string' && data.promoWarning.trim()) {
            toast.warning(`Promo notice: ${data.promoWarning}`);
          }
          if (data.scope?.id) {
            setScopes((prev) =>
              prev.map((s) =>
                s.scope_code === updatedScope.scope_code
                  ? {
                      ...s,
                      id: data.scope.id,
                      total_cost_inr: data.scope.total_cost_inr ?? s.total_cost_inr,
                      total_cost_usd: data.scope.total_cost_usd ?? s.total_cost_usd,
                      signed_at: 'signed_at' in data.scope ? (data.scope.signed_at ?? undefined) : s.signed_at,
                      signedAt: 'signed_at' in data.scope ? (data.scope.signed_at ?? undefined) : s.signedAt,
                      signed_by_email:
                        'signed_by_email' in data.scope ? (data.scope.signed_by_email ?? undefined) : s.signed_by_email,
                      signedByEmail:
                        'signed_by_email' in data.scope ? (data.scope.signed_by_email ?? undefined) : s.signedByEmail,
                      sow_hash: 'sow_hash' in data.scope ? (data.scope.sow_hash ?? undefined) : s.sow_hash,
                      metadata: 'metadata' in data.scope && data.scope.metadata ? data.scope.metadata : s.metadata,
                      ...('billing_state' in data.scope && data.scope.billing_state
                        ? { billing_state: data.scope.billing_state }
                        : {}),
                      pricing_snapshot:
                        'pricing_snapshot' in data.scope ? data.scope.pricing_snapshot : s.pricing_snapshot,
                      catalog_version:
                        'catalog_version' in data.scope ? data.scope.catalog_version : s.catalog_version,
                      discovery:
                        'discovery' in data.scope && data.scope.discovery ? data.scope.discovery : s.discovery,
                      parent_scope_id:
                        'parent_scope_id' in data.scope ? data.scope.parent_scope_id : s.parent_scope_id,
                    }
                  : s
              )
            );
          }
          return true;
        }
        const errJson = await res.json().catch(() => null);
        if (errJson && typeof errJson.error === 'string' && errJson.error.trim()) {
          toast.error(errJson.error.trim());
        }
        return false;
      } catch (err) {
        console.warn('Failed to save scope to database:', err);
        return false;
      }
    },
    [userEmail, getAccessToken, setAuthGateError]
  );

  const loadChangeOrders = useCallback(
    async (scopeCode: string) => {
      const accessToken = await getAccessToken();
      if (!accessToken) return;
      try {
        const res = await fetch(`/api/client/change-orders?scopeCode=${encodeURIComponent(scopeCode)}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (res && res.ok) {
          const data = await res.json().catch(() => null);
          if (data?.changeOrders) {
            setScopeChangeOrders((prev) => ({ ...prev, [scopeCode]: data.changeOrders }));
          }
        }
      } catch (err) {
        console.warn('Failed to load change orders:', err);
      }
    },
    [getAccessToken]
  );

  // Fetch client's persisted scopes from Supabase DB.
  // Returns the DB-truth scopes so payment confirmation can poll them.
  const refreshScopes = useCallback(
    async (options?: { silent?: boolean }): Promise<ClientScope[] | null> => {
      if (!userEmail) return null;
      if (!options?.silent) setIsLoading(true);
      const accessToken = await getAccessToken();
      if (!accessToken) {
        setIsLoading(false);
        return null;
      }

      try {
        const res = await fetch('/api/client/get-scopes', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (res.status === 401) {
          setAuthGateError(true);
          setIsLoading(false);
          return null;
        }
        const data = await res.json();
        if (!data?.scopes) {
          setIsLoading(false);
          return null;
        }

        const dbScopes: ClientScope[] = data.scopes.map(dbToClientScope);

        dbScopes.forEach((s) => {
          loadChangeOrders(s.scope_code);
        });

        const freshPendingScope = parsePendingScopeFromStorageOrUrl(catalog);
        const pendingCode = String(freshPendingScope?.metadata?.pendingPromoCode || '').trim();
        let resolvedPendingScope = freshPendingScope;
        if (freshPendingScope && pendingCode && !freshPendingScope.metadata?.promoCode) {
          try {
            const sub =
              freshPendingScope.currency === 'USD'
                ? freshPendingScope.total_cost_usd
                : freshPendingScope.total_cost_inr;
            const promoRes = await fetch('/api/scoping/validate-promo', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                code: pendingCode,
                currency: freshPendingScope.currency === 'USD' ? 'USD' : 'INR',
                subtotal: sub,
              }),
            });
            const promoJson = await promoRes.json().catch(() => null);
            const cleanMeta = { ...(freshPendingScope.metadata || {}) };
            delete cleanMeta.pendingPromoCode;
            if (promoRes.ok && promoJson?.valid) {
              const appliedPromoObj: PromoDiscountInfo = {
                code: promoJson.code,
                discountType: promoJson.discountType,
                discountValue: Number(promoJson.discountValue) || 0,
                discountAmountINR: Number(promoJson.discountAmountINR) || 0,
                discountAmountUSD: Number(promoJson.discountAmountUSD) || 0,
                promoCurrency: promoJson.promoCurrency,
              };
              const recalc = recalculateCanonicalScopeQuote(
                {
                  baseEngineTitle: freshPendingScope.base_engine,
                  selectedFeatures: freshPendingScope.features,
                  brandAssetOption: freshPendingScope.brand_asset,
                  maintenancePlan: freshPendingScope.maintenance_plan,
                  promoCode: appliedPromoObj,
                  fallbackINR: freshPendingScope.total_cost_inr,
                  fallbackUSD: freshPendingScope.total_cost_usd,
                },
                catalog
              );
              resolvedPendingScope = {
                ...freshPendingScope,
                total_cost_inr: recalc.totalINR,
                total_cost_usd: recalc.totalUSD,
                metadata: { ...cleanMeta, promoCode: appliedPromoObj },
              };
            } else {
              resolvedPendingScope = { ...freshPendingScope, metadata: cleanMeta };
            }
          } catch {
            // Non-blocking fallback
          }
        }

        setScopes((prev) => {
          const existingCodes = new Set(dbScopes.map((s) => s.scope_code));
          const scopesToPersist: ClientScope[] = [];

          if (resolvedPendingScope && !existingCodes.has(resolvedPendingScope.scope_code)) {
            scopesToPersist.push(resolvedPendingScope);
          }

          prev.forEach((s) => {
            if (!existingCodes.has(s.scope_code) && !scopesToPersist.some((p) => p.scope_code === s.scope_code)) {
              scopesToPersist.push(s);
            }
          });

          const merged = [...scopesToPersist, ...dbScopes];

          scopesToPersist.forEach((scopeToPersist) => {
            void saveScopeToDatabase(scopeToPersist);
          });

          if (scopesToPersist.length > 0 || (resolvedPendingScope && existingCodes.has(resolvedPendingScope.scope_code))) {
            clearPendingScopeFromStorage();
          }

          return merged;
        });

        return dbScopes;
      } catch (err) {
        console.warn('Failed to fetch client scopes from Supabase:', err);
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    [userEmail, getAccessToken, saveScopeToDatabase, loadChangeOrders, setAuthGateError, catalog]
  );

  // Initial load only. Later refreshes (payment polling) call refreshScopes directly.
  useEffect(() => {
    if (!userEmail) return;
    void Promise.resolve().then(() => refreshScopes());
  }, [userEmail, refreshScopes]);

  const handleDeleteScope = async (scopeCode: string) => {
    const accessToken = await getAccessToken();
    if (!accessToken) return;

    setScopes((prev) => prev.filter((s) => s.scope_code !== scopeCode));

    // Clear pending scope from storage if it matches the deleted scope to prevent zombie resurrection
    try {
      const raw = localStorage.getItem('prateeq_pending_scope');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.scopeCode === scopeCode || parsed.scope_code === scopeCode) {
          clearPendingScopeFromStorage();
        }
      }
    } catch {}

    try {
      const res = await fetch(`/api/client/delete-scope?scopeCode=${encodeURIComponent(scopeCode)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) {
        toast.success(`Draft Scope #${scopeCode} deleted successfully.`);
      } else {
        const errJson = await res.json().catch(() => ({}));
        toast.error(`Delete failed: ${errJson.error || 'Could not delete scope'}`);
      }
    } catch (err) {
      console.warn('Delete scope failed:', err);
      toast.error('Network error while deleting scope.');
    }
  };

  const updateScope = async (
    updatedScope: ClientScope & { resetSignature?: boolean; signSow?: boolean }
  ): Promise<boolean> => {
    let previousScopes: ClientScope[] = [];
    setScopes((prev) => {
      previousScopes = prev;
      return prev.map((s) => (s.id === updatedScope.id ? updatedScope : s));
    });
    const ok = await saveScopeToDatabase(updatedScope);
    if (!ok) {
      setScopes(previousScopes);
    }
    return ok;
  };

  return {
    scopes,
    setScopes,
    scopeChangeOrders,
    isLoading: Boolean(userEmail) && isLoading,
    saveScopeToDatabase,
    loadChangeOrders,
    refreshScopes,
    handleDeleteScope,
    updateScope,
  };
}
