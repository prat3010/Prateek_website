'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'framer-motion';
import { useLenis } from 'lenis/react';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { isAdminEmail } from '@/lib/auth';
import { recalculateCanonicalScopeQuote, formatMoney, type PaymentStructure, type PricingCatalog } from '@/lib/pricing';
import {
  ShieldCheck,
  Layers,
  CreditCard,
  UserCheck,
  ArrowRight,
  Settings,
  MessageSquare,
  Newspaper,
  Plus,
  CheckCircle2,
  Clock,
  AlertTriangle,
  X,
} from 'lucide-react';
import { calcOnboardingReadiness } from '@/lib/onboardingChecklist';
import { SectionErrorBoundary } from '@/components/ui/ErrorBoundary';
import Portal from '@/components/ui/Portal';
import { generateQuestionnairePDF, generateExecutiveBriefPDF } from '@/utils/pdfGenerator';
import type { ClientScope, InvoiceEntity } from '@/lib/clientOrder';
import { isFdeDiagnosticScope, resolveMaintenancePlanKey } from '@/lib/clientOrder';
import { toast } from 'sonner';

import resumeData from '@/data/resume.json';
import type { ResumeData } from '@/data/resume';
import ClientProjectCopilot from '@/components/ClientDashboard/ClientProjectCopilot';
import { ScopeCard } from '@/components/ClientDashboard/ScopeCard';
import { ScopeEditorModal } from '@/components/ClientDashboard/ScopeEditorModal';
import { SowSignoffModal } from '@/components/ClientDashboard/SowSignoffModal';
import { ProposalSuiteModal } from '@/components/ClientDashboard/ProposalSuiteModal';
import { StagingPreviewModal } from '@/components/ClientDashboard/StagingPreviewModal';
import { InvoiceCreatorModal } from '@/components/ClientDashboard/InvoiceCreatorModal';
import { InvoiceLedgerTable } from '@/components/ClientDashboard/InvoiceLedgerTable';
import { OnboardingChecklistWidget } from '@/components/ClientDashboard/OnboardingChecklistWidget';
import { ProjectMessagesPanel } from '@/components/ClientDashboard/ProjectMessagesPanel';
import { ProjectUpdatesPanel } from '@/components/ClientDashboard/ProjectUpdatesPanel';
import { NotificationPreferencesPanel } from '@/components/ClientDashboard/NotificationPreferencesPanel';
import { ActionRequiredBanner } from '@/components/ClientDashboard/ActionRequiredBanner';
import { CollaboratorsModal } from '@/components/ClientDashboard/CollaboratorsModal';
import { EmailAuthForm } from '@/components/auth/EmailAuthForm';
import { useDashboardScopes } from '@/hooks/dashboard/useDashboardScopes';
import { useDashboardInvoices } from '@/hooks/dashboard/useDashboardInvoices';
import { computeDashboardNextSteps, type DashboardActionItem } from '@/lib/dashboardNextSteps';
import { pollUntil } from '@/lib/paymentPolling';
import styles from './dashboard.module.css';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

export default function ClientDashboardPage() {
  const router = useRouter();
  const lenis = useLenis();
  const cancelModalRef = useRef<HTMLDivElement | null>(null);
  const cancellingScopeCodeRef = useRef<string | null>(null);
  const { user, loading, loginWithGoogle, updatePassword, getAccessToken } = useAuth();
  const { theme } = useTheme();
  const isNoir = theme === 'noir';
  const [liveResumeData, setLiveResumeData] = useState<ResumeData>(
    () => resumeData as unknown as ResumeData
  );

  useEffect(() => {
    let active = true;
    fetch('/api/profile')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && typeof data === 'object' && data.intake) {
          setLiveResumeData(data as ResumeData);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const activeCatalog = React.useMemo<PricingCatalog | undefined>(() => {
    const intake = liveResumeData?.intake;
    if (!intake?.engines || !intake?.features || !intake?.brandAssets || !intake?.maintenancePlans) {
      return undefined;
    }
    return {
      engines: intake.engines,
      features: intake.features,
      brandAssets: intake.brandAssets,
      maintenancePlans: intake.maintenancePlans,
      goals: intake.goals || [],
      quickServices: intake.quickServices || [],
      termsAndConditions: intake.termsAndConditions,
      timelineOptions: intake.timelineOptions,
    };
  }, [liveResumeData]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('demo') === 'true') {
        router.replace('/demo/dashboard');
        return;
      }
    }
    if (!loading && user && isAdminEmail(user.email)) {
      const params =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const hasPreviewOrImport =
        params?.get('preview') === 'client' ||
        params?.get('imported') === 'true' ||
        Boolean(params?.get('scopeCode')) ||
        (typeof window !== 'undefined' && Boolean(localStorage.getItem('prateeq_pending_scope')));
      if (!hasPreviewOrImport) {
        router.replace('/admin');
      }
    }
  }, [user, loading, router]);

  const [pendingScopePreview] = useState<{
    scopeCode?: string;
    companyName?: string;
    baseEngineTitle?: string;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem('prateeq_pending_scope');
      if (raw) return JSON.parse(raw);
    } catch {}
    const match = document.cookie.match(new RegExp('(?:^|; )' + encodeURIComponent('prateeq_pending_scope') + '=([^;]*)'));
    if (match) {
      try { return JSON.parse(decodeURIComponent(match[1])); } catch {}
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get('scopeCode') || params.get('engine')) {
      return {
        scopeCode: params.get('scopeCode') || undefined,
        companyName: params.get('company') || undefined,
        baseEngineTitle: params.get('engine') || undefined,
      };
    }
    return null;
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {

      const params = new URLSearchParams(window.location.search);
      const err = params.get('error_description') || params.get('error');
      if (err) {
        toast.error(`Authentication Notice: ${err}`);
        const url = new URL(window.location.href);
        url.searchParams.delete('error');
        url.searchParams.delete('error_description');
        window.history.replaceState({}, '', url.pathname + (url.search ? url.search : ''));
      }
      const imported = params.get('imported');
      if (imported === 'true') {
        const scopeCode = params.get('scopeCode');
        toast.success(scopeCode ? `Scope ${scopeCode} successfully synced to your workspace!` : 'Scoping brief successfully synced to your workspace!');
        const url = new URL(window.location.href);
        url.searchParams.delete('imported');
        url.searchParams.delete('scopeCode');
        url.searchParams.delete('company');
        url.searchParams.delete('engine');
        url.searchParams.delete('currency');
        url.searchParams.delete('costINR');
        url.searchParams.delete('costUSD');
        url.searchParams.delete('features');
        url.searchParams.delete('brand');
        url.searchParams.delete('plan');
        url.searchParams.delete('timeline');
        url.searchParams.delete('paymentStructure');
        url.searchParams.set('preview', 'client');
        window.history.replaceState({}, '', url.pathname + (url.search ? url.search : ''));
      }
    }
  }, []);

  const [activeTab, setActiveTab] = useState<'scopes' | 'onboarding' | 'updates' | 'messages' | 'invoices' | 'settings'>(() => {
    if (typeof window === 'undefined') return 'scopes';
    const tab = new URLSearchParams(window.location.search).get('tab');
    if (
      tab === 'scopes' ||
      tab === 'onboarding' ||
      tab === 'updates' ||
      tab === 'messages' ||
      tab === 'invoices' ||
      tab === 'settings'
    ) {
      return tab;
    }
    return 'scopes';
  });
  const [initialScopeCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return (
      new URLSearchParams(window.location.search).get('scope')?.trim() ||
      new URLSearchParams(window.location.search).get('scopeCode')?.trim() ||
      null
    );
  });
  const [unreadByScope, setUnreadByScope] = useState<Record<string, number>>({});
  const [authGateError, setAuthGateError] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [cancellingScopeCode, setCancellingScopeCode] = useState<string | null>(null);
  const [confirmCancelSubScope, setConfirmCancelSubScope] = useState<ClientScope | null>(null);
  const [focusedScopeCode, setFocusedScopeCode] = useState<string | null>(initialScopeCode);
  const [showPasswordSetup, setShowPasswordSetup] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('setup_password') === '1';
  });
  const [setupPasswordValue, setSetupPasswordValue] = useState('');
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  const updateDashboardUrlParams = useCallback((patch: Record<string, string | null>) => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === '') {
          url.searchParams.delete(key);
        } else {
          url.searchParams.set(key, value);
        }
      }
      window.history.replaceState({}, '', url.pathname + (url.search ? url.search : ''));
    } catch {}
  }, []);

  const handleSelectDashboardTab = useCallback(
    (tab: 'scopes' | 'onboarding' | 'updates' | 'messages' | 'invoices' | 'settings', scopeCode?: string) => {
      setActiveTab(tab);
      if (scopeCode) {
        setFocusedScopeCode(scopeCode);
        updateDashboardUrlParams({ tab, scope: scopeCode });
      } else {
        updateDashboardUrlParams({ tab });
      }
    },
    [updateDashboardUrlParams]
  );

  const handleSelectScopeCode = useCallback(
    (scopeCode: string) => {
      setFocusedScopeCode(scopeCode);
      updateDashboardUrlParams({ scope: scopeCode });
    },
    [updateDashboardUrlParams]
  );

  const clearSetupPasswordParam = () => {
    setShowPasswordSetup(false);
    setSetupPasswordValue('');
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('setup_password')) {
          url.searchParams.delete('setup_password');
          window.history.replaceState({}, '', url.pathname + (url.search ? url.search : ''));
        }
      } catch {}
    }
  };

  const handleSaveSetupPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (setupPasswordValue.length < 6) {
      toast.error('Please choose a password with at least 6 characters.');
      return;
    }
    if (!updatePassword) {
      toast.error('Password updates are unavailable in this session.');
      return;
    }
    setIsSavingPassword(true);
    try {
      await updatePassword(setupPasswordValue);
      toast.success('Password saved! You can now sign in with Email + Password anytime.');
      clearSetupPasswordParam();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save password.');
    } finally {
      setIsSavingPassword(false);
    }
  };

  const handleCancelSubscription = async (scopeCode: string) => {
    cancellingScopeCodeRef.current = scopeCode;
    setCancellingScopeCode(scopeCode);
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/client/cancel-razorpay-subscription', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ scopeCode }),
      });
      if (res.ok) {
        toast.success('Subscription cancelled successfully.');
        setScopes(prev =>
          prev.map(s => (s.scope_code === scopeCode ? { ...s, maintenance_status: 'cancelled' } : s))
        );
        setConfirmCancelSubScope(null);
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || 'Failed to cancel subscription.');
      }
    } catch {
      toast.error('Network error cancelling subscription.');
    } finally {
      cancellingScopeCodeRef.current = null;
      setCancellingScopeCode(null);
    }
  };

  const lenisRef = useRef(lenis);
  useEffect(() => {
    lenisRef.current = lenis;
  }, [lenis]);

  useEffect(() => {
    if (!confirmCancelSubScope) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    lenisRef.current?.stop();

    const modalEl = cancelModalRef.current;
    const focusableSelector =
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

    const focusTimer = setTimeout(() => {
      modalEl?.querySelector<HTMLElement>(focusableSelector)?.focus();
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !cancellingScopeCodeRef.current) {
        setConfirmCancelSubScope(null);
        return;
      }
      if (e.key === 'Tab' && modalEl) {
        const focusables = Array.from(modalEl.querySelectorAll<HTMLElement>(focusableSelector));
        if (focusables.length === 0) {
          e.preventDefault();
          modalEl.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      lenisRef.current?.start();
      previousFocus?.focus?.();
    };
  }, [confirmCancelSubScope]);

  // Modal States
  const [customizingScope, setCustomizingScope] = useState<ClientScope | null>(null);
  const [signingScope, setSigningScope] = useState<ClientScope | null>(null);
  const [proposalSuiteScope, setProposalSuiteScope] = useState<ClientScope | null>(null);
  const [downloadingPdfFormat, setDownloadingPdfFormat] = useState<'exec' | 'sow' | null>(null);
  const [stagingPreviewScope, setStagingPreviewScope] = useState<ClientScope | null>(null);
  const [collaboratorsScope, setCollaboratorsScope] = useState<ClientScope | null>(null);
  const [refreshingQuoteScopeCode, setRefreshingQuoteScopeCode] = useState<string | null>(null);
  const [isSubmittingChangeOrder, setIsSubmittingChangeOrder] = useState(false);
  const [payingInvoiceId, setPayingInvoiceId] = useState<string | null>(null);
  const [pendingPayment, setPendingPayment] = useState<{
    scopeCode: string;
    milestone: 'deposit' | 'beta' | 'balance';
  } | null>(null);
  const unmountControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    unmountControllerRef.current = controller;
    return () => {
      controller.abort();
    };
  }, []);

  // Scopes & Invoices Data Hooks
  const {
    scopes,
    setScopes,
    scopeChangeOrders,
    isLoading: isScopesLoading,
    saveScopeToDatabase,
    loadChangeOrders,
    refreshScopes,
    handleDeleteScope,
    updateScope,
  } = useDashboardScopes({
    userEmail: user?.email,
    getAccessToken,
    setAuthGateError,
    catalog: activeCatalog,
  });

  const {
    invoices,
    isInvoiceLoading,
    showInvoiceModal,
    setShowInvoiceModal,
    loadInvoices,
    handleDownloadInvoicePdf,
    handleInvoiceCreated,
  } = useDashboardInvoices({
    userEmail: user?.email,
    getAccessToken,
    isNoir,
  });

  useEffect(() => {
    if (!user?.email || scopes.length === 0) return;
    let active = true;
    getAccessToken()
      .then((token) => {
        if (!token) return null;
        return fetch('/api/messages?unread=true', {
          headers: { Authorization: `Bearer ${token}` },
        }).then((r) => (r.ok ? r.json() : null));
      })
      .then((data) => {
        if (active && data && typeof data.byScope === 'object' && data.byScope !== null) {
          setUnreadByScope(data.byScope as Record<string, number>);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.email, scopes.length, getAccessToken]);

  const handleThreadRead = useCallback((scopeCode: string) => {
    setUnreadByScope((prev) => {
      if (!prev[scopeCode]) return prev;
      const next = { ...prev };
      delete next[scopeCode];
      return next;
    });
  }, []);

  const handleRequestQuoteRefresh = async (scope: ClientScope) => {
    setRefreshingQuoteScopeCode(scope.scope_code);
    try {
      const token = await getAccessToken();
      if (!token) {
        toast.error('Please sign in again to request a quote refresh.');
        return;
      }
      const res = await fetch('/api/client/request-quote-refresh', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ scopeCode: scope.scope_code }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error || 'Could not request quote refresh.');
        return;
      }
      setScopes((prev) =>
        prev.map((s) =>
          s.scope_code === scope.scope_code
            ? {
                ...s,
                metadata: data?.metadata || {
                  ...(s.metadata || {}),
                  quoteRefreshRequestedAt: new Date().toISOString(),
                },
              }
            : s
        )
      );
      toast.success(`Quote refresh requested for #${scope.scope_code}. Prateek has been notified.`);
    } catch {
      toast.error('Network error while requesting quote refresh.');
    } finally {
      setRefreshingQuoteScopeCode(null);
    }
  };

  const unreadMessagesCount = Object.values(unreadByScope).reduce((sum, n) => sum + Number(n || 0), 0);

  // Razorpay Checkout Integration
  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if (typeof window === 'undefined') return resolve(false);
      if (window.Razorpay) return resolve(true);

      const existingScript = document.querySelector('script[src*="checkout.razorpay.com"]');
      if (existingScript) {
        existingScript.addEventListener('load', () => resolve(true));
        existingScript.addEventListener('error', () => resolve(false));
        return;
      }

      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  const waitForScopePayment = async (
    scopeCode: string,
    milestone: 'deposit' | 'beta' | 'balance'
  ) => {
    const signal = unmountControllerRef.current?.signal;
    setPendingPayment({ scopeCode, milestone });
    try {
      const outcome = await pollUntil({
        fetchState: () => refreshScopes({ silent: true }),
        isSettled: (freshScopes) => {
          const freshScope = freshScopes?.find((s) => s.scope_code === scopeCode);
          return milestone === 'deposit'
            ? Boolean(freshScope?.deposit_paid)
            : milestone === 'beta'
            ? Boolean(freshScope?.beta_paid)
            : Boolean(freshScope?.balance_paid || freshScope?.is_fully_paid);
        },
        signal,
      });

      if (outcome === 'cancelled') return;

      if (outcome === 'settled') {
        await loadInvoices();
        if (signal?.aborted) return;
        toast.success(
          milestone === 'deposit'
            ? 'Deposit confirmed! Sprint milestone is now unlocked.'
            : milestone === 'beta'
            ? '30% staging beta tranche confirmed. Production launch is next.'
            : 'Final balance confirmed! Your project is cleared for handover.'
        );
        return;
      }

      toast.info(
        'Payment received — the provider is still confirming. Refresh in a minute; the ledger updates only after the signed webhook is processed.'
      );
    } finally {
      if (!signal?.aborted) {
        setPendingPayment((current) =>
          current?.scopeCode === scopeCode && current?.milestone === milestone ? null : current
        );
      }
    }
  };

  const waitForInvoicePayment = async (invoice: InvoiceEntity) => {
    const signal = unmountControllerRef.current?.signal;
    const outcome = await pollUntil({
      fetchState: () => loadInvoices(),
      isSettled: (freshInvoices) => {
        const freshInvoice = freshInvoices?.find(
          (inv) => inv.id === invoice.id || inv.invoice_number === invoice.invoice_number
        );
        return freshInvoice?.payment_status === 'paid';
      },
      signal,
    });

    if (outcome === 'cancelled') return;

    if (outcome === 'settled') {
      const freshScopes = await refreshScopes({ silent: true });
      const activeScopesList = freshScopes || scopes;
      const targetScope =
        activeScopesList.find((s) => s.id && invoice.scope_id && s.id === invoice.scope_id) ||
        activeScopesList.find((s) =>
          (scopeChangeOrders[s.scope_code] || []).some(
            (co) =>
              co.invoice_id === invoice.id ||
              (invoice.milestone_name || '').includes(co.change_order_number)
          )
        );
      if (targetScope) {
        await loadChangeOrders(targetScope.scope_code);
      } else {
        await Promise.all(activeScopesList.map((s) => loadChangeOrders(s.scope_code)));
      }
      toast.success(`Invoice #${invoice.invoice_number} payment confirmed.`);
      return;
    }

    toast.info(
      `Payment received for invoice #${invoice.invoice_number} — still confirming with the provider. Refresh in a minute.`
    );
  };

  const handleRazorpayCheckout = async (
    scope: ClientScope,
    paymentStructure?: PaymentStructure,
    options?: { skipSave?: boolean }
  ) => {
    if (pendingPayment?.scopeCode === scope.scope_code && pendingPayment.milestone === 'deposit') {
      toast.info('Your deposit payment is already being confirmed.');
      return;
    }
    try {
      // Ensure scope is persisted to database before initiating payment
      if (!options?.skipSave) {
        const saved = await saveScopeToDatabase(scope);
        if (!saved) return;
      }

      const isDiagnosticScope = isFdeDiagnosticScope(scope);
      const selectedStructure = isDiagnosticScope
        ? '100%'
        : paymentStructure || scope.payment_structure || '50/50';
      const isThreePart = selectedStructure === '40/30/30';
      const pctText = isDiagnosticScope ? '100%' : isThreePart ? '40%' : '50%';
      const milestoneLabel = isDiagnosticScope ? 'Problem Diagnosis Fee' : `${pctText} Milestone Deposit`;

      const accessToken = await getAccessToken();
      const res = await fetch('/api/client/create-razorpay-order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          scopeCode: scope.scope_code,
          totalCostINR: scope.total_cost_inr,
          totalCostUSD: scope.total_cost_usd,
          currency: scope.currency,
          companyName: scope.company_name,
          paymentStructure: selectedStructure,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        if (res.status === 409 && errJson?.code === 'PROMO_NO_LONGER_VALID') {
          await refreshScopes({ silent: true });
          toast.error(
            `Promo "${errJson.promoCode || ''}" is no longer valid: ${errJson.error}. Open Customize Stack to remove or replace it before checking out.`
          );
          return;
        }
        toast.error(`Order Creation Error: ${errJson.error || 'Failed to initialize payment'}`);
        return;
      }

      const orderData = await res.json();

      if (orderData.zeroCostSettled) {
        await refreshScopes({ silent: true });
        await loadInvoices();
        toast.success(orderData.message || 'Scope confirmed at zero balance via promo code!');
        return;
      }

      const isLoaded = await loadRazorpayScript();
      if (!isLoaded) {
        toast.error('Could not load Razorpay checkout SDK. Please check your network connection.');
        return;
      }

      if (typeof window === 'undefined' || !window.Razorpay) {
        toast.error('Payment gateway script failed to load. Please refresh and try again.');
        return;
      }

      if (orderData.convertedFromUSD) {
        toast.info(
          `International card processing: billed in INR (₹${(orderData.amount / 100).toLocaleString('en-IN')}) via bank conversion.`
        );
      }

      const RazorpayClass = window.Razorpay;
      const rzp = new RazorpayClass({
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency,
        name: 'Prateeq Studio',
        description: `${milestoneLabel} for Scope #${scope.scope_code}`,
        order_id: orderData.orderId,
        handler: async (response: Record<string, string>) => {
          try {
            const token = await getAccessToken();
            const verifyRes = await fetch('/api/client/verify-razorpay-payment', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              body: JSON.stringify({
                scopeCode: scope.scope_code,
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              }),
            });

            if (verifyRes.ok || verifyRes.status === 409) {
              await waitForScopePayment(scope.scope_code, 'deposit');
            } else {
              const verifyData = await verifyRes.json().catch(() => ({}));
              toast.error(
                verifyData?.error || 'Payment signature verification failed. Please contact engineering support.'
              );
            }
          } catch (verErr) {
            console.error('Verification network error:', verErr);
          }
        },
        prefill: {
          name: user?.user_metadata?.full_name || scope.company_name,
          email: user?.email,
          contact: scope.client_phone || '',
        },
        theme: { color: '#00f0ff' },
        modal: {
          ondismiss: () => {
            toast.info('Deposit payment window closed. Scope remains saved in draft.');
          },
        },
      });

      rzp.open();
    } catch (err) {
      console.error('Checkout launch error:', err);
    }
  };

  const launchMilestoneCheckout = async (scope: ClientScope, milestoneType: 'beta' | 'balance') => {
    const isBeta = milestoneType === 'beta';
    if (pendingPayment?.scopeCode === scope.scope_code && pendingPayment.milestone === milestoneType) {
      toast.info('This milestone payment is already being confirmed.');
      return;
    }
    if (isBeta && scope.beta_paid) {
      toast.info('The staging beta tranche for this scope has already been settled.');
      return;
    }
    if (!isBeta && (scope.balance_paid || scope.is_fully_paid)) {
      toast.info('The final balance for this scope has already been settled.');
      return;
    }

    try {
      const isThreePart = scope.payment_structure === '40/30/30';
      const pctText = isBeta ? '30%' : isThreePart ? '30%' : '50%';
      const accessToken = await getAccessToken();
      const res = await fetch('/api/client/create-razorpay-order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          scopeCode: scope.scope_code,
          milestoneType,
          isBalancePayment: !isBeta,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        toast.error(`Order Creation Error: ${errJson.error || 'Failed to initialize milestone payment'}`);
        return;
      }

      const orderData = await res.json();

      if (orderData.zeroCostSettled) {
        await refreshScopes({ silent: true });
        await loadInvoices();
        toast.success(orderData.message || 'Milestone confirmed at zero balance via promo code!');
        return;
      }

      const isLoaded = await loadRazorpayScript();
      if (!isLoaded) {
        toast.error('Could not load Razorpay checkout SDK. Please check your network connection.');
        return;
      }

      if (typeof window === 'undefined' || !window.Razorpay) {
        toast.error('Payment gateway script failed to load. Please refresh and try again.');
        return;
      }

      const RazorpayClass = window.Razorpay;
      const rzp = new RazorpayClass({
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency,
        name: 'Prateeq Studio',
        description: isBeta
          ? `30% Staging Beta Milestone for Scope #${scope.scope_code}`
          : `${pctText} Final Milestone Balance for Scope #${scope.scope_code}`,
        order_id: orderData.orderId,
        handler: async (response: Record<string, string>) => {
          try {
            const token = await getAccessToken();
            const verifyRes = await fetch('/api/client/verify-razorpay-payment', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              body: JSON.stringify({
                scopeCode: scope.scope_code,
                milestoneType,
                isBalancePayment: !isBeta,
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              }),
            });

            if (verifyRes.ok || verifyRes.status === 409) {
              await waitForScopePayment(scope.scope_code, isBeta ? 'beta' : 'balance');
            } else {
              const verifyData = await verifyRes.json().catch(() => ({}));
              toast.error(
                verifyData?.error || 'Payment signature verification failed. Please contact engineering support.'
              );
            }
          } catch (verErr) {
            console.error('Verification network error:', verErr);
          }
        },
        prefill: {
          name: user?.user_metadata?.full_name || scope.company_name,
          email: user?.email,
          contact: scope.client_phone || '',
        },
        theme: { color: '#00f0ff' },
        modal: {
          ondismiss: () => {
            toast.info(isBeta ? 'Staging beta payment window closed.' : 'Balance settlement window closed.');
          },
        },
      });

      rzp.open();
    } catch (err) {
      console.error('Milestone checkout launch error:', err);
    }
  };

  const handlePayBeta = (scope: ClientScope) => launchMilestoneCheckout(scope, 'beta');
  const handlePayBalance = (scope: ClientScope) => launchMilestoneCheckout(scope, 'balance');

  const handleActivateMaintenance = async (scope: ClientScope) => {
    try {
      const isLoaded = await loadRazorpayScript();
      if (!isLoaded) {
        toast.error('Could not load payment checkout gateway. Please check your network connection.');
        return;
      }

      const token = await getAccessToken();
      const curr = (scope.currency === 'USD' ? 'USD' : 'INR') as 'USD' | 'INR';
      const planId = resolveMaintenancePlanKey(scope.maintenance_plan, curr);

      const res = await fetch('/api/client/create-razorpay-subscription', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          planId,
          scopeCode: scope.scope_code,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        toast.error(`Subscription Error: ${errJson.error || 'Failed to initialize care plan subscription'}`);
        return;
      }

      const subData = await res.json();

      if (typeof window === 'undefined' || !window.Razorpay) {
        toast.error('Payment gateway script failed to load. Please refresh and try again.');
        return;
      }

      const RazorpayClass = window.Razorpay;
      const rzp = new RazorpayClass({
        key: subData.keyId,
        subscription_id: subData.subscriptionId,
        name: 'Prateeq Studio',
        description: `Monthly Maintenance Care Retainer for Scope #${scope.scope_code}`,
        handler: async (response: Record<string, string>) => {
          try {
            const verifyRes = await fetch('/api/client/verify-razorpay-subscription', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              body: JSON.stringify({
                scopeCode: scope.scope_code,
                razorpaySubscriptionId: response.razorpay_subscription_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
                planId,
                subscriptionType: 'care_plan',
              }),
            });

            if (verifyRes.ok) {
              const currentPeriodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
              setScopes((prev) =>
                prev.map((s) =>
                  s.id === scope.id
                    ? {
                        ...s,
                        maintenance_subscription_id: response.razorpay_subscription_id,
                        maintenance_status: 'active',
                        maintenance_current_period_end: currentPeriodEnd,
                      }
                    : s
                )
              );
              await loadInvoices();
              toast.success('Monthly maintenance retainer activated! Your SLA guarantee is now active.');
            } else {
              toast.error('Subscription verification failed. Please contact engineering support.');
            }
          } catch (verErr) {
            console.error('Subscription verification network error:', verErr);
          }
        },
        prefill: {
          name: user?.user_metadata?.full_name || scope.company_name,
          email: user?.email,
          contact: scope.client_phone || '',
        },
        theme: { color: '#00f0ff' },
        modal: {
          ondismiss: () => {
            toast.info('Care retainer checkout window closed.');
          },
        },
      });

      rzp.open();
    } catch (err) {
      console.error('Activate maintenance error:', err);
    }
  };

  const handlePayInvoice = async (invoice: InvoiceEntity) => {
    if (invoice.payment_status === 'paid') {
      toast.info('This invoice has already been settled.');
      return;
    }

    if (invoice.payment_url) {
      window.open(invoice.payment_url, '_blank');
      return;
    }

    setPayingInvoiceId(invoice.id);
    try {
      const isLoaded = await loadRazorpayScript();
      if (!isLoaded) {
        toast.error('Could not load Razorpay checkout SDK. Please check your network connection.');
        setPayingInvoiceId(null);
        return;
      }

      const accessToken = await getAccessToken();
      const res = await fetch('/api/client/create-razorpay-order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoice_number,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        toast.error(`Invoice Checkout Error: ${errJson.error || 'Failed to initialize payment'}`);
        setPayingInvoiceId(null);
        return;
      }

      const orderData = await res.json();

      if (typeof window === 'undefined' || !window.Razorpay) {
        toast.error('Payment gateway script failed to load. Please refresh and try again.');
        setPayingInvoiceId(null);
        return;
      }

      const RazorpayClass = window.Razorpay;
      const rzp = new RazorpayClass({
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency,
        name: 'Prateeq Studio',
        description: `Settlement for Invoice #${invoice.invoice_number}`,
        order_id: orderData.orderId,
        handler: async (response: Record<string, string>) => {
          try {
            const token = await getAccessToken();
            const verifyRes = await fetch('/api/client/verify-razorpay-payment', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              body: JSON.stringify({
                invoiceId: invoice.id,
                invoiceNumber: invoice.invoice_number,
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              }),
            });

            if (verifyRes.ok || verifyRes.status === 409) {
              await waitForInvoicePayment(invoice);
            } else {
              const verifyData = await verifyRes.json().catch(() => ({}));
              toast.error(
                verifyData?.error || 'Payment signature verification failed. Please contact engineering support.'
              );
            }
          } catch (verErr) {
            console.error('Invoice verification network error:', verErr);
          } finally {
            if (!unmountControllerRef.current?.signal.aborted) {
              setPayingInvoiceId(null);
            }
          }
        },
        prefill: {
          name: invoice.customer_name || user?.user_metadata?.full_name || '',
          email: invoice.customer_email || user?.email || '',
          contact: invoice.customer_phone || '',
        },
        theme: { color: '#00f0ff' },
        modal: {
          ondismiss: () => {
            setPayingInvoiceId(null);
            toast.info('Invoice payment window closed.');
          },
        },
      });

      rzp.open();
    } catch (checkoutErr) {
      console.error('Invoice payment gateway error:', checkoutErr);
      toast.error('Failed to launch invoice payment gateway.');
      setPayingInvoiceId(null);
    }
  };

  // Change Order Submission
  const handleSubmitChangeOrder = async (
    scope: ClientScope,
    addedFeatures: string[],
    removedFeatures: string[],
    deltaINR: number,
    deltaUSD: number
  ) => {
    setIsSubmittingChangeOrder(true);
    try {
      const accessToken = await getAccessToken();
      const res = await fetch('/api/client/change-orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          scopeCode: scope.scope_code,
          addedFeatures,
          removedFeatures,
          priceDeltaINR: deltaINR,
          priceDeltaUSD: deltaUSD,
          timelineImpact: addedFeatures.length > 2 ? '+2 Weeks' : addedFeatures.length > 0 ? '+1 Week' : 'Standard Delivery',
        }),
      });

      if (res.ok) {
        await loadChangeOrders(scope.scope_code);
        await loadInvoices();
        setCustomizingScope(null);
        toast.success('Phase 2 Change Order submitted and added to Invoices ledger!');
      } else {
        const errData = await res.json().catch(() => ({}));
        toast.error(`Change Order Error: ${errData.error || 'Failed to create change order'}`);
      }
    } catch (err) {
      console.error('Change order submit error:', err);
      toast.error('Failed to submit change order.');
    } finally {
      setIsSubmittingChangeOrder(false);
    }
  };

  // Proposal PDF Suite Downloads
  const handleDownloadExecutiveBrief = async (scope: ClientScope) => {
    try {
      setDownloadingPdfFormat('exec');
      const isNoir = theme === 'noir';
      const currency = (scope.currency === 'USD' ? 'USD' : 'INR') as 'INR' | 'USD';
      const canonicalQuote = recalculateCanonicalScopeQuote(
        {
          baseEngineTitle: scope.base_engine,
          selectedFeatures: scope.features,
          brandAssetOption: scope.brand_asset,
          maintenancePlan: scope.maintenance_plan,
        },
        activeCatalog
      );
      await generateExecutiveBriefPDF(
        liveResumeData,
        {
          companyName: scope.company_name || user?.user_metadata?.full_name || 'Client Scope',
          contactEmail: user?.email || '',
          contactPhone: scope.client_phone || '',
          projectGoal: `${scope.base_engine} Custom Architecture`,
          businessKPI: scope.business_kpi,
          targetAudience: 'Global / Enterprise',
          projectCategory: scope.base_engine,
          features: scope.features,
          assetsStatus: scope.brand_asset,
          maintenancePlan: scope.maintenance_plan,
          maintenanceCostINR: canonicalQuote.maintenanceINR,
          maintenanceCostUSD: canonicalQuote.maintenanceUSD,
          paymentStructure: scope.payment_structure,
          totalBuildCostINR: scope.total_cost_inr,
          totalBuildCostUSD: scope.total_cost_usd,
          timeline: scope.timeline,
        },
        isNoir,
        currency
      );
      setProposalSuiteScope(null);
    } catch (pdfErr) {
      console.error('Executive PDF export error:', pdfErr);
      toast.error('Could not generate Executive Brief PDF.');
    } finally {
      setDownloadingPdfFormat(null);
    }
  };

  const handleDownloadMasterSOW = async (scope: ClientScope) => {
    try {
      setDownloadingPdfFormat('sow');
      const isNoir = theme === 'noir';
      const currency = (scope.currency === 'USD' ? 'USD' : 'INR') as 'INR' | 'USD';
      const canonicalQuote = recalculateCanonicalScopeQuote(
        {
          baseEngineTitle: scope.base_engine,
          selectedFeatures: scope.features,
          brandAssetOption: scope.brand_asset,
          maintenancePlan: scope.maintenance_plan,
        },
        activeCatalog
      );
      await generateQuestionnairePDF(
        liveResumeData,
        {
          companyName: scope.company_name || user?.user_metadata?.full_name || 'Client Scope',
          contactEmail: user?.email || '',
          contactPhone: scope.client_phone || '',
          projectGoal: `${scope.base_engine} Custom Architecture`,
          businessKPI: scope.business_kpi,
          targetAudience: 'Global / Enterprise',
          projectCategory: scope.base_engine,
          features: scope.features,
          assetsStatus: scope.brand_asset,
          maintenancePlan: scope.maintenance_plan,
          maintenanceCostINR: canonicalQuote.maintenanceINR,
          maintenanceCostUSD: canonicalQuote.maintenanceUSD,
          paymentStructure: scope.payment_structure,
          totalBuildCostINR: scope.total_cost_inr,
          totalBuildCostUSD: scope.total_cost_usd,
          timeline: scope.timeline,
        },
        isNoir,
        currency
      );
      setProposalSuiteScope(null);
    } catch (pdfErr) {
      console.error('Master SOW PDF export error:', pdfErr);
      toast.error('Could not generate Master SOW PDF.');
    } finally {
      setDownloadingPdfFormat(null);
    }
  };

  const handleProposalSuiteDownload = async (scope: ClientScope, format: 'exec' | 'sow') => {
    if (format === 'exec') {
      await handleDownloadExecutiveBrief(scope);
    } else {
      await handleDownloadMasterSOW(scope);
    }
  };

  // Auth Gate
  if (loading || isScopesLoading) {
    return (
      <div className={styles.loadingContainer} role="status" aria-live="polite">
        <div className={styles.spinner} aria-hidden="true" />
        <p>Loading your client workspace...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className={styles.authPromptContainer}>
        <div className={styles.authCard}>
          <ShieldCheck size={48} className={styles.authIcon} aria-hidden="true" />
          <h2>Client Workspace Authentication</h2>
          {pendingScopePreview ? (
            <div className={styles.pendingScopeNotice}>
              <div className={styles.pendingScopeBadge}>Pending Scope Detected</div>
              <div className={styles.pendingScopeInfo}>
                <span className={styles.pendingScopeCode}>
                  {pendingScopePreview.scopeCode || 'Custom Scope Architecture'}
                </span>
                <span className={styles.pendingScopeDetails}>
                  {pendingScopePreview.companyName || pendingScopePreview.baseEngineTitle || 'Custom Technical Specification'}
                </span>
              </div>
              <p className={styles.pendingScopeHint}>
                Sign in below to securely link and save this scope to your permanent client workspace.
              </p>
            </div>
          ) : (
            <p>Sign in with Google, Email &amp; Password, or a Magic Link to view active project scopes, invoices, and sprint progress.</p>
          )}
          <button type="button" className={styles.googleSignInBtn} onClick={() => loginWithGoogle()}>
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            Sign in with Google
          </button>
          <EmailAuthForm redirectTo="/dashboard" idPrefix="dashboard-gate" />
          <div className={styles.authLinksRow}>
            <Link href="/demo/dashboard" className={styles.authSecondaryLink}>
              Just looking? Explore the read-only sample workspace →
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const activeScopesCount = scopes.length;
  const settledDepositsCount = scopes.filter((s) => Boolean(s.deposit_paid)).length;
  const primaryScope = scopes[0] || null;
  const primaryReadiness = primaryScope ? calcOnboardingReadiness(primaryScope) : null;
  const unpaidInvoices = invoices.filter(
    (inv) =>
      inv.payment_status === 'pending' ||
      inv.payment_status === 'issued' ||
      inv.payment_status === 'draft'
  );
  const paidInvoices = invoices.filter((inv) => inv.payment_status === 'paid');
  const primaryCurrency = (primaryScope?.currency === 'USD' ? 'USD' : 'INR') as 'INR' | 'USD';
  const formatAggregateLedgerTotal = (list: InvoiceEntity[]) => {
    const currencies = Array.from(new Set(list.map((inv) => inv.currency || 'INR')));
    if (currencies.length === 0) {
      return formatMoney(0, primaryCurrency);
    }
    const entries = currencies
      .map((curr) => {
        const sum = list
          .filter((inv) => (inv.currency || 'INR') === curr)
          .reduce((acc, inv) => acc + Number(inv.amount || 0), 0);
        return { curr, sum };
      })
      .filter((entry, _, arr) => arr.length === 1 || entry.sum > 0);
    if (entries.length === 0) {
      return formatMoney(0, primaryCurrency);
    }
    return entries
      .map((entry) => {
        if (entry.curr === 'INR' || entry.curr === 'USD') {
          return formatMoney(entry.sum, entry.curr);
        }
        return `${entry.curr} ${entry.sum.toLocaleString('en-US')}`;
      })
      .join(' · ');
  };
  const settledLedgerDisplay = formatAggregateLedgerTotal(paidInvoices);
  const pendingLedgerDisplay = formatAggregateLedgerTotal(unpaidInvoices);
  const nextStepItems = computeDashboardNextSteps({
    scopes,
    invoices,
    unreadByScope,
  });

  const handleNextStepTrigger = (item: DashboardActionItem) => {
    if (item.scopeCode) {
      handleSelectScopeCode(item.scopeCode);
    }
    if (item.actionType === 'refresh_quote' && item.scope) {
      void handleRequestQuoteRefresh(item.scope);
      return;
    }
    if (item.actionType === 'activate_retainer' && item.scope) {
      void handleActivateMaintenance(item.scope);
      return;
    }
    if (item.actionType === 'pay_invoice' && item.invoice) {
      void handlePayInvoice(item.invoice);
      return;
    }
    if (item.targetTab) {
      handleSelectDashboardTab(item.targetTab, item.scopeCode);
    }
  };

  const TAB_ORDER: Array<'scopes' | 'onboarding' | 'updates' | 'messages' | 'invoices' | 'settings'> = [
    'scopes',
    'onboarding',
    'updates',
    'messages',
    'invoices',
    'settings',
  ];

  const handleTabKeyDown = (e: React.KeyboardEvent, current: (typeof TAB_ORDER)[number]) => {
    const idx = TAB_ORDER.indexOf(current);
    if (idx === -1) return;
    let nextTab: (typeof TAB_ORDER)[number] | null = null;
    if (e.key === 'ArrowRight') {
      nextTab = TAB_ORDER[(idx + 1) % TAB_ORDER.length];
    } else if (e.key === 'ArrowLeft') {
      nextTab = TAB_ORDER[(idx - 1 + TAB_ORDER.length) % TAB_ORDER.length];
    } else if (e.key === 'Home') {
      nextTab = TAB_ORDER[0];
    } else if (e.key === 'End') {
      nextTab = TAB_ORDER[TAB_ORDER.length - 1];
    }
    if (nextTab) {
      e.preventDefault();
      handleSelectDashboardTab(nextTab);
      document.getElementById(`dashboard-tab-${nextTab}`)?.focus();
    }
  };

  return (
    <div className={styles.dashboardShell}>
      {/* Workspace Header */}
      <header className={styles.header}>
        <div className={styles.userInfo}>
          {user.user_metadata?.avatar_url && !avatarError ? (
            <Image
              src={user.user_metadata.avatar_url}
              alt={user.user_metadata?.full_name || 'Client Avatar'}
              width={48}
              height={48}
              className={styles.avatar}
              onError={() => setAvatarError(true)}
            />
          ) : (
            <div className={styles.avatarFallback}>
              {(user.user_metadata?.full_name || user.email || 'C')[0].toUpperCase()}
            </div>
          )}
          <div>
            <h1 className={styles.userName}>{user.user_metadata?.full_name || 'Valued Client'}</h1>
            <span className={styles.userEmail}>{user.email}</span>
            <span className={styles.noCallHint}>
              Async workspace · written updates, no calls required
            </span>
          </div>
        </div>

        <div className={styles.headerActions}>
          <Link href="/scoping" className={styles.newScopeLink}>
            <Plus size={15} aria-hidden="true" />
            <span>New Scope</span>
          </Link>
        </div>
      </header>

      {authGateError && (
        <div className={styles.authGateBanner} role="alert">
          <ShieldCheck size={18} />
          <span>Authentication session expired or unauthorized. Please sign in again to save scope changes.</span>
        </div>
      )}

      {showPasswordSetup && (
        <section className={styles.passwordSetupBanner} aria-label="Optional password setup">
          <div className={styles.passwordSetupText}>
            <strong>Set an optional workspace password</strong>
            <span>
              Next time you can sign in directly with Email &amp; Password alongside Google or Magic Link.
            </span>
          </div>
          <form onSubmit={handleSaveSetupPassword} className={styles.passwordSetupForm}>
            <input
              type="password"
              minLength={6}
              required
              aria-label="New workspace password"
              placeholder="Choose a password (min 6 chars)"
              value={setupPasswordValue}
              onChange={(e) => setSetupPasswordValue(e.target.value)}
              className={styles.passwordSetupInput}
              disabled={isSavingPassword}
            />
            <button
              type="submit"
              className={styles.passwordSetupSubmit}
              disabled={isSavingPassword || setupPasswordValue.length < 6}
            >
              {isSavingPassword ? 'Saving...' : 'Set Password'}
            </button>
            <button
              type="button"
              className={styles.passwordSetupDismiss}
              onClick={clearSetupPasswordParam}
              disabled={isSavingPassword}
            >
              Dismiss
            </button>
          </form>
        </section>
      )}

      {activeScopesCount > 0 && (
        <section className={styles.overviewStrip} aria-label="Workspace summary">
          <div className={styles.overviewCard}>
            <span className={styles.overviewCardLabel}>
              <Layers size={13} aria-hidden="true" /> Active Scopes
            </span>
            <strong className={styles.overviewCardValue}>{activeScopesCount}</strong>
            <span className={styles.overviewCardSub}>
              {settledDepositsCount} of {activeScopesCount} deposit settled
            </span>
          </div>

          <div className={styles.overviewCard}>
            <span className={styles.overviewCardLabel}>
              <UserCheck size={13} aria-hidden="true" /> Kickoff Readiness
            </span>
            <strong className={styles.overviewCardValue}>
              {primaryReadiness ? `${primaryReadiness.percent}%` : '0%'}
            </strong>
            <span className={styles.overviewCardSub}>
              {primaryReadiness
                ? `${scopes.length > 1 && primaryScope ? `#${primaryScope.scope_code} · ` : ''}${primaryReadiness.completed} of ${primaryReadiness.total} items done`
                : 'Checklist pending'}
            </span>
          </div>

          <div className={styles.overviewCard}>
            <span className={styles.overviewCardLabel}>
              <CheckCircle2 size={13} aria-hidden="true" /> Settled Ledger
            </span>
            <strong className={styles.overviewCardValue}>
              {settledLedgerDisplay}
            </strong>
            <span className={styles.overviewCardSub}>
              {paidInvoices.length} paid {paidInvoices.length === 1 ? 'invoice' : 'invoices'}
            </span>
          </div>

          <div className={styles.overviewCard}>
            <span className={styles.overviewCardLabel}>
              <Clock size={13} aria-hidden="true" /> Open Balance
            </span>
            <strong className={styles.overviewCardValue}>
              {pendingLedgerDisplay}
            </strong>
            <span className={styles.overviewCardSub}>
              {unpaidInvoices.length} {unpaidInvoices.length === 1 ? 'invoice' : 'invoices'} pending
            </span>
          </div>
        </section>
      )}

      {activeScopesCount > 0 && nextStepItems.length > 0 && (
        <ActionRequiredBanner
          items={nextStepItems}
          onTriggerAction={handleNextStepTrigger}
          refreshingScopeCode={refreshingQuoteScopeCode}
        />
      )}

      {/* Main Tab Navigation */}
      <nav className={styles.tabNav} role="tablist" aria-label="Dashboard views">
        <button
          id="dashboard-tab-scopes"
          type="button"
          role="tab"
          tabIndex={activeTab === 'scopes' ? 0 : -1}
          aria-selected={activeTab === 'scopes'}
          aria-controls="dashboard-panel-scopes"
          className={`${styles.tabBtn} ${activeTab === 'scopes' ? styles.tabBtnActive : ''}`}
          onClick={() => handleSelectDashboardTab('scopes')}
          onKeyDown={(e) => handleTabKeyDown(e, 'scopes')}
        >
          {activeTab === 'scopes' && (
            <motion.span
              layoutId="activeDashboardTabPill"
              className={styles.tabPill}
              transition={{ type: 'spring', stiffness: 500, damping: 35 }}
            />
          )}
          <span className={styles.tabLabel}>
            <Layers size={16} aria-hidden="true" />
            <span>Project Scopes</span>
            <span className={styles.tabBadge}>{scopes.length}</span>
          </span>
        </button>

        <button
          id="dashboard-tab-onboarding"
          type="button"
          role="tab"
          tabIndex={activeTab === 'onboarding' ? 0 : -1}
          aria-selected={activeTab === 'onboarding'}
          aria-controls="dashboard-panel-onboarding"
          className={`${styles.tabBtn} ${activeTab === 'onboarding' ? styles.tabBtnActive : ''}`}
          onClick={() => handleSelectDashboardTab('onboarding')}
          onKeyDown={(e) => handleTabKeyDown(e, 'onboarding')}
        >
          {activeTab === 'onboarding' && (
            <motion.span
              layoutId="activeDashboardTabPill"
              className={styles.tabPill}
              transition={{ type: 'spring', stiffness: 500, damping: 35 }}
            />
          )}
          <span className={styles.tabLabel}>
            <UserCheck size={16} aria-hidden="true" />
            <span>Onboarding</span>
          </span>
        </button>

        <button
          id="dashboard-tab-updates"
          type="button"
          role="tab"
          tabIndex={activeTab === 'updates' ? 0 : -1}
          aria-selected={activeTab === 'updates'}
          aria-controls="dashboard-panel-updates"
          className={`${styles.tabBtn} ${activeTab === 'updates' ? styles.tabBtnActive : ''}`}
          onClick={() => handleSelectDashboardTab('updates')}
          onKeyDown={(e) => handleTabKeyDown(e, 'updates')}
        >
          {activeTab === 'updates' && (
            <motion.span
              layoutId="activeDashboardTabPill"
              className={styles.tabPill}
              transition={{ type: 'spring', stiffness: 500, damping: 35 }}
            />
          )}
          <span className={styles.tabLabel}>
            <Newspaper size={16} aria-hidden="true" />
            <span>Build Log</span>
          </span>
        </button>

        <button
          id="dashboard-tab-messages"
          type="button"
          role="tab"
          tabIndex={activeTab === 'messages' ? 0 : -1}
          aria-selected={activeTab === 'messages'}
          aria-controls="dashboard-panel-messages"
          className={`${styles.tabBtn} ${activeTab === 'messages' ? styles.tabBtnActive : ''}`}
          onClick={() => handleSelectDashboardTab('messages')}
          onKeyDown={(e) => handleTabKeyDown(e, 'messages')}
        >
          {activeTab === 'messages' && (
            <motion.span
              layoutId="activeDashboardTabPill"
              className={styles.tabPill}
              transition={{ type: 'spring', stiffness: 500, damping: 35 }}
            />
          )}
          <span className={styles.tabLabel}>
            <MessageSquare size={16} aria-hidden="true" />
            <span>Messages</span>
            {unreadMessagesCount > 0 && (
              <span
                className={styles.tabBadgeUnread}
                aria-label={`${unreadMessagesCount} unread`}
              >
                {unreadMessagesCount}
              </span>
            )}
          </span>
        </button>

        <button
          id="dashboard-tab-invoices"
          type="button"
          role="tab"
          tabIndex={activeTab === 'invoices' ? 0 : -1}
          aria-selected={activeTab === 'invoices'}
          aria-controls="dashboard-panel-invoices"
          className={`${styles.tabBtn} ${activeTab === 'invoices' ? styles.tabBtnActive : ''}`}
          onClick={() => handleSelectDashboardTab('invoices')}
          onKeyDown={(e) => handleTabKeyDown(e, 'invoices')}
        >
          {activeTab === 'invoices' && (
            <motion.span
              layoutId="activeDashboardTabPill"
              className={styles.tabPill}
              transition={{ type: 'spring', stiffness: 500, damping: 35 }}
            />
          )}
          <span className={styles.tabLabel}>
            <CreditCard size={16} aria-hidden="true" />
            <span>Invoices</span>
            <span className={styles.tabBadge}>{invoices.length}</span>
          </span>
        </button>

        <button
          id="dashboard-tab-settings"
          type="button"
          role="tab"
          tabIndex={activeTab === 'settings' ? 0 : -1}
          aria-selected={activeTab === 'settings'}
          aria-controls="dashboard-panel-settings"
          className={`${styles.tabBtn} ${activeTab === 'settings' ? styles.tabBtnActive : ''}`}
          onClick={() => handleSelectDashboardTab('settings')}
          onKeyDown={(e) => handleTabKeyDown(e, 'settings')}
        >
          {activeTab === 'settings' && (
            <motion.span
              layoutId="activeDashboardTabPill"
              className={styles.tabPill}
              transition={{ type: 'spring', stiffness: 500, damping: 35 }}
            />
          )}
          <span className={styles.tabLabel}>
            <Settings size={16} aria-hidden="true" />
            <span>Settings</span>
          </span>
        </button>
      </nav>

      {/* Active Tab View */}
      <SectionErrorBoundary sectionName="Dashboard Views">
        {activeTab === 'scopes' && (
        <div
          id="dashboard-panel-scopes"
          role="tabpanel"
          aria-labelledby="dashboard-tab-scopes"
          className={styles.scopesList}
        >
          {scopes.length === 0 ? (
            <div className={styles.emptyState}>
              <Layers size={48} className={styles.emptyIcon} />
              <h3>No Project Scopes Found</h3>
              <p>
                Configure a custom architecture stack in the Scoping Lab (or await a scope allotment from Prateek) to
                unlock Project Files, Onboarding, and Project Messages.
              </p>
              <div className={styles.emptyActionsRow}>
                <button
                  type="button"
                  className={styles.createScopeBtn}
                  onClick={() => router.push('/scoping')}
                >
                  Go to Scoping Lab <ArrowRight size={16} />
                </button>
                <button
                  type="button"
                  className={styles.createScopeBtnSecondary}
                  onClick={() => router.push('/rag/app')}
                >
                  Open Retriever AI Studio <ArrowRight size={16} />
                </button>
              </div>
            </div>
          ) : (
            scopes.map((scope) => (
              <ScopeCard
                key={scope.id || scope.scope_code}
                scope={scope}
                changeOrders={scopeChangeOrders[scope.scope_code] || []}
                maintenancePlans={activeCatalog?.maintenancePlans}
                onOpenCustomizer={(s) => setCustomizingScope(s)}
                onOpenSignoff={(s) => setSigningScope(s)}
                onOpenProposalSuite={(s) => setProposalSuiteScope(s)}
                onOpenStagingPreview={(s) => setStagingPreviewScope(s)}
                onDeleteScope={handleDeleteScope}
                onPayBeta={handlePayBeta}
                onPayBalance={handlePayBalance}
                paymentPending={
                  pendingPayment?.scopeCode === scope.scope_code ? pendingPayment.milestone : null
                }
                onActivateMaintenance={handleActivateMaintenance}
                invoices={invoices}
                onPayInvoice={handlePayInvoice}
                payingInvoiceId={payingInvoiceId}
                onNavigateTab={(tab, scopeCode) => handleSelectDashboardTab(tab, scopeCode)}
                onUpdateScope={updateScope}
                onOpenCollaborators={(s) => setCollaboratorsScope(s)}
                onRequestQuoteRefresh={(s) => void handleRequestQuoteRefresh(s)}
                refreshingScopeCode={refreshingQuoteScopeCode}
              />
            ))
          )}
        </div>
      )}

      {activeTab === 'onboarding' && (
        <div id="dashboard-panel-onboarding" role="tabpanel" aria-labelledby="dashboard-tab-onboarding">
          <OnboardingChecklistWidget
            scopes={scopes}
            activeScope={scopes[0] || null}
            initialScopeCode={focusedScopeCode}
            selectedScopeCode={focusedScopeCode}
            onSelectScopeCode={handleSelectScopeCode}
            onUpdateScope={updateScope}
            getAccessToken={getAccessToken}
          />
        </div>
      )}

      {activeTab === 'updates' && (
        <div id="dashboard-panel-updates" role="tabpanel" aria-labelledby="dashboard-tab-updates">
          <ProjectUpdatesPanel
            scopes={scopes}
            getAccessToken={getAccessToken}
            initialScopeCode={focusedScopeCode}
            selectedScopeCode={focusedScopeCode}
            onSelectScopeCode={handleSelectScopeCode}
          />
        </div>
      )}

      {activeTab === 'messages' && (
        <div id="dashboard-panel-messages" role="tabpanel" aria-labelledby="dashboard-tab-messages">
          <ProjectMessagesPanel
            scopes={scopes}
            getAccessToken={getAccessToken}
            initialScopeCode={focusedScopeCode}
            selectedScopeCode={focusedScopeCode}
            onSelectScopeCode={handleSelectScopeCode}
            onThreadRead={handleThreadRead}
          />
        </div>
      )}

      {activeTab === 'invoices' && (
        <div id="dashboard-panel-invoices" role="tabpanel" aria-labelledby="dashboard-tab-invoices">
          <InvoiceLedgerTable
            invoices={invoices}
            isLoading={isInvoiceLoading}
            payingInvoiceId={payingInvoiceId}
            onOpenCreateModal={isAdminEmail(user.email) ? () => setShowInvoiceModal(true) : undefined}
            onDownloadPdf={handleDownloadInvoicePdf}
            onPayInvoice={handlePayInvoice}
            onRefresh={loadInvoices}
          />
        </div>
      )}

      {activeTab === 'settings' && (
        <div
          id="dashboard-panel-settings"
          role="tabpanel"
          aria-labelledby="dashboard-tab-settings"
          className={styles.settingsContainer}
        >
        <div className={styles.settingsCard}>
          <h3 className={styles.settingsHeading}>
            Profile &amp; Subscription Settings
          </h3>
          <div className={styles.settingsFieldList}>
            <div>
              <span className={styles.settingsFieldLabel}>
                Account Email
              </span>
              <div className={styles.settingsReadOnlyValue}>
                {user?.email || 'N/A'}
              </div>
            </div>

            <div>
              <span className={styles.settingsFieldLabel}>
                Active Recurring Care Subscriptions
              </span>
              {(() => {
                const activeSubscriptions = scopes.filter(
                  (s) =>
                    s.maintenance_status === 'active' ||
                    s.maintenance_status === 'paused' ||
                    (Boolean(s.maintenance_subscription_id) && s.maintenance_status !== 'cancelled')
                );
                if (activeSubscriptions.length === 0) {
                  return (
                    <div className={styles.settingsEmptyBox}>
                      No active Care Plan subscriptions found for this account.
                    </div>
                  );
                }
                return activeSubscriptions.map((s) => (
                  <div key={s.id || s.scope_code} className={styles.subscriptionRow}>
                    <div>
                      <div className={styles.subscriptionTitle}>
                        {s.maintenance_plan || 'Care Plan'} ({s.scope_code})
                      </div>
                      <div className={styles.subscriptionStatus}>
                        Status:{' '}
                        <span
                          className={
                            s.maintenance_status === 'cancelled'
                              ? styles.subscriptionStatusCancelled
                              : styles.subscriptionStatusActive
                          }
                        >
                          {s.maintenance_status || 'active'}
                        </span>
                      </div>
                    </div>
                    {s.maintenance_status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelSubScope(s)}
                        disabled={cancellingScopeCode === s.scope_code}
                        className={styles.cancelSubBtn}
                      >
                        {cancellingScopeCode === s.scope_code ? 'Cancelling...' : 'Cancel Subscription'}
                      </button>
                    )}
                  </div>
                ));
              })()}
            </div>

            <div className={styles.settingsSupportFooter}>
              Need to update billing addresses, request custom enterprise invoices, or transfer project ownership? Contact support directly via{' '}
              <a href="mailto:prateeqsharma@gmail.com" className={styles.settingsSupportLink}>
                prateeqsharma@gmail.com
              </a>.
            </div>
          </div>
        </div>
        <NotificationPreferencesPanel getAccessToken={getAccessToken} />
        </div>
      )}
      </SectionErrorBoundary>

      {/* Modals */}
      <ScopeEditorModal
        scope={customizingScope}
        isOpen={Boolean(customizingScope)}
        catalog={activeCatalog}
        onClose={() => setCustomizingScope(null)}
        onSaveDraft={updateScope}
        onSubmitChangeOrder={handleSubmitChangeOrder}
        isSubmittingChangeOrder={isSubmittingChangeOrder}
      />

      <SowSignoffModal
        key={signingScope?.scope_code || 'sow-none'}
        scope={signingScope}
        isOpen={Boolean(signingScope)}
        userEmail={user.email || ''}
        onClose={() => setSigningScope(null)}
        onConfirmAndPay={async (s, structure) => {
          try {
            const nowIso = new Date().toISOString();
            const signerEmail = user.email || '';
            const signedScope: ClientScope = {
              ...s,
              payment_structure: structure,
              signed_at: nowIso,
              signed_by_email: signerEmail,
              signedAt: nowIso,
              signedByEmail: signerEmail,
              onboarding_checklist: {
                ...(s.onboarding_checklist || {}),
                sow_accepted: true,
                signed_at: nowIso,
                signed_by_email: signerEmail,
              },
            };
            const saved = await updateScope(signedScope);
            if (!saved) {
              return;
            }
            await handleRazorpayCheckout(signedScope, structure, { skipSave: true });
          } finally {
            setSigningScope(null);
          }
        }}
      />

      <ProposalSuiteModal
        scope={proposalSuiteScope}
        isOpen={Boolean(proposalSuiteScope)}
        onClose={() => setProposalSuiteScope(null)}
        onDownload={handleProposalSuiteDownload}
        downloadingFormat={downloadingPdfFormat}
      />

      <StagingPreviewModal
        key={stagingPreviewScope?.scope_code || 'staging-none'}
        scope={stagingPreviewScope}
        isOpen={Boolean(stagingPreviewScope)}
        onClose={() => setStagingPreviewScope(null)}
        getAccessToken={getAccessToken}
        onPayBeta={handlePayBeta}
        onPayBalance={handlePayBalance}
      />

      <InvoiceCreatorModal
        isOpen={showInvoiceModal}
        onClose={() => setShowInvoiceModal(false)}
        getAccessToken={getAccessToken}
        onInvoiceCreated={handleInvoiceCreated}
        defaultCustomerName={user.user_metadata?.full_name || ''}
        defaultCustomerEmail={user.email || ''}
      />

      <CollaboratorsModal
        scope={collaboratorsScope}
        isOpen={Boolean(collaboratorsScope)}
        onClose={() => setCollaboratorsScope(null)}
        getAccessToken={getAccessToken}
      />

      {confirmCancelSubScope && (
        <Portal>
          <div
            className={styles.modalOverlay}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-sub-modal-title"
            aria-describedby="cancel-sub-modal-desc"
            onClick={() => {
              if (!cancellingScopeCodeRef.current) setConfirmCancelSubScope(null);
            }}
          >
            <div
              ref={cancelModalRef}
              tabIndex={-1}
              className={`${styles.modalCard} ${styles.confirmModalCard}`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className={styles.modalHeader}>
                <div className={styles.modalHeaderTitle}>
                  <AlertTriangle size={20} className={styles.modalIcon} aria-hidden="true" />
                  <div>
                    <h3 id="cancel-sub-modal-title">Cancel Recurring Subscription?</h3>
                    <p className={styles.modalSubtitle}>
                      {confirmCancelSubScope.maintenance_plan || 'Care Plan'} · #{confirmCancelSubScope.scope_code}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className={styles.closeBtn}
                  disabled={Boolean(cancellingScopeCode)}
                  onClick={() => setConfirmCancelSubScope(null)}
                  aria-label="Close cancellation dialog"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
              <div className={styles.confirmModalBody} data-lenis-prevent>
                <p id="cancel-sub-modal-desc">
                  Cancelling stops automated monthly billing for{' '}
                  <strong>{confirmCancelSubScope.company_name || confirmCancelSubScope.scope_code}</strong>.
                  Your existing codebase, deliverables, and data ownership remain unaffected.
                </p>
              </div>
              <div className={styles.confirmModalActions}>
                <button
                  type="button"
                  className={styles.modalSecondaryBtn}
                  disabled={Boolean(cancellingScopeCode)}
                  onClick={() => setConfirmCancelSubScope(null)}
                >
                  Keep Subscription
                </button>
                <button
                  type="button"
                  className={styles.modalDangerBtn}
                  disabled={cancellingScopeCode === confirmCancelSubScope.scope_code}
                  onClick={() => void handleCancelSubscription(confirmCancelSubScope.scope_code)}
                >
                  {cancellingScopeCode === confirmCancelSubScope.scope_code
                    ? 'Cancelling...'
                    : 'Confirm Cancellation'}
                </button>
              </div>
            </div>
          </div>
        </Portal>
      )}

      {/* Persistent Client Project Copilot Assistant */}
      <ClientProjectCopilot scopes={scopes} />
    </div>
  );
}
