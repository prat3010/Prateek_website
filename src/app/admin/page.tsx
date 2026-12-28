'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { m } from 'framer-motion';
import { useLenis } from 'lenis/react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { SectionErrorBoundary } from '@/components/ui/ErrorBoundary';
import {
  ShieldAlert,
  Users,
  Send,
  Sparkles,
  RefreshCw,
  X,
  Lock,
  Zap,
  MessageSquare,
  Bot,
  Clock,
  Copy,
  Check,
  TicketPercent,
  UserRound,
  CreditCard,
} from 'lucide-react';
import Portal from '@/components/ui/Portal';
import styles from './admin.module.css';
import { OutreachQueueTab } from '@/components/admin/OutreachQueueTab';
import { ClientsLedgerTab } from '@/components/admin/ClientsLedgerTab';
import { AccountsTab } from '@/components/admin/AccountsTab';
import { IntakeLeadsTab } from '@/components/admin/IntakeLeadsTab';
import { MessagesInboxTab } from '@/components/admin/MessagesInboxTab';
import { PromoCodesTab } from '@/components/admin/PromoCodesTab';
import { SubscribersTab } from '@/components/admin/SubscribersTab';
import { stripEmojis } from '@/lib/text';
import type { DiscoveryBrief, HandoverPack, QaRevisionEntity } from '@/lib/clientOrder';
import {
  buildOwnershipSavePayload,
  type OwnershipEditState,
} from '@/lib/ownershipEditor';

export interface IntakeLeadRecord {
  id: string;
  draft_token: string;
  scope_code: string;
  company_name: string;
  contact_email: string;
  contact_phone?: string;
  project_goal?: string;
  target_audience?: string;
  base_engine_id: string;
  base_engine_title: string;
  selected_features?: string[];
  brand_asset_option?: string;
  maintenance_plan?: string;
  total_cost_inr: number;
  total_cost_usd: number;
  timeline?: string;
  status: string;
  chat_session_id?: string;
  chat_transcript?: Array<{ role: string; content: string; timestamp?: string }>;
  promo_code?: string | null;
  discovery?: DiscoveryBrief;
  created_at: string;
  visitor_country?: string;
  model_used?: string;
  is_fallback?: boolean;
  latency_ms?: number;
  agent_intent?: string;
  agent_reasoning?: string;
  turn_count?: number;
}

export interface Lead {
  id: string;
  lead_name: string;
  company: string;
  role: string;
  email: string | null;
  source_url: string;
  ai_generated_pitch: string;
  status: 'pending' | 'approved' | 'sent' | 'rejected';
  created_at: string;
  intent_source?: string;
  quality_score?: number;
  compensation?: string | null;
}

export interface ClientRecord {
  id: string;
  scope_code: string;
  client_email?: string;
  email?: string;
  company_name: string;
  client_phone?: string;
  phone?: string;
  base_engine?: string;
  total_cost_inr?: number;
  total_cost_usd?: number;
  currency?: string;
  payment_structure?: string;
  features?: string[];
  brand_asset?: string;
  metadata?: Record<string, unknown>;
  deposit_paid?: boolean;
  beta_paid?: boolean;
  balance_paid?: boolean;
  is_fully_paid?: boolean;
  delivery_stage?: 'architecture' | 'engineering' | 'staging' | 'live';
  status?: string;
  maintenance_plan?: string;
  maintenance_status?: 'inactive' | 'active' | 'paused' | 'cancelled';
  maintenance_subscription_id?: string;
  maintenance_current_period_end?: string;
  onboarding_checklist?: Record<string, boolean | string>;
  architecture_decisions?: Array<Record<string, unknown>>;
  service_registry?: Array<Record<string, unknown>>;
  handover_pack?: HandoverPack;
  valid_until?: string | null;
  signed_at?: string | null;
  sow_hash?: string | null;
  file_count?: number;
  blocker_status?: Record<string, unknown>;
  discovery?: DiscoveryBrief;
  parent_scope_id?: string | null;
  deliverables?: {
    staging_url?: string;
    production_url?: string;
    github_repo?: string;
    figma_url?: string;
    signoff_pdf_url?: string;
  };
  change_orders?: Array<{
    id: string;
    scope_id: string;
    change_order_number: string;
    requested_by_email: string;
    added_features: string[];
    removed_features: string[];
    price_delta_inr: number;
    price_delta_usd: number;
    timeline_impact?: string;
    status: 'pending' | 'invoiced' | 'approved' | 'paid' | 'rejected';
    invoice_id?: string;
    created_at: string;
  }>;
  invoices?: Array<{
    id: string;
    invoice_number: string;
    amount: number;
    currency: string;
    payment_status: string;
    milestone_name: string;
    payment_url?: string;
    created_at: string;
  }>;
  created_at: string;
}

import { isAdminEmail } from '@/lib/auth';

interface PitchFormats {
  email: string;
  linkedin?: string;
  coverLetter?: string;
}

function parsePitchFormats(raw: string): PitchFormats {
  if (!raw) return { email: '' };
  try {
    if (raw.trim().startsWith('{')) {
      const parsed = JSON.parse(raw);
      if (parsed.email) {
        return {
          email: parsed.email || '',
          linkedin: parsed.linkedin || '',
          coverLetter: parsed.cover_letter || '',
        };
      }
    }
  } catch {
    // Fallback to raw text
  }
  return { email: raw };
}

export interface SubscriberRecord {
  id: string;
  tenantId: string;
  workspaceName: string;
  ownerEmail: string;
  planTier: string;
  isActive: boolean;
  isPaidSubscription: boolean;
  isExpired: boolean;
  trialDaysRemaining: number;
  razorpaySubscriptionId: string;
  monthlyTokenLimit: number;
  tokensUsedThisMonth: number;
  currentPeriodEnd: string | null;
  hasApiKey: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminInvoiceRecord {
  id: string;
  scope_id?: string;
  invoice_number: string;
  amount: number;
  currency: string;
  payment_status: string;
  milestone_name: string;
  customer_email?: string;
  customer_name?: string;
  payment_url?: string;
  created_at: string;
}

export interface AdminScopingTraceRecord {
  id: string;
  session_id: string;
  scope_code?: string;
  turn_index: number;
  user_query: string;
  assistant_response: string;
  agent_intent?: string;
  agent_reasoning?: string;
  model_used?: string;
  is_fallback?: boolean;
  latency_ms?: number;
  currency?: string;
  quote_inr?: number;
  quote_usd?: number;
  visitor_country?: string;
  user_email?: string;
  created_at: string;
}

export default function AdminControlCenter() {
  const { user, loading: authLoading, loginWithGoogle, logout, getAccessToken } = useAuth();
  const lenis = useLenis();
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const [activeTab, setActiveTab] = useState<'prospects' | 'clients' | 'accounts' | 'messages' | 'promos' | 'subscribers' | 'leads'>(() => {
    if (typeof window === 'undefined') return 'prospects';
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    if (
      tabParam === 'prospects' ||
      tabParam === 'clients' ||
      tabParam === 'accounts' ||
      tabParam === 'messages' ||
      tabParam === 'promos' ||
      tabParam === 'subscribers' ||
      tabParam === 'leads'
    ) {
      return tabParam;
    }
    return 'prospects';
  });
  const [messageScopeFocus, setMessageScopeFocus] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('scope')?.trim() || null;
  });
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const unreadUpdatedByInboxRef = useRef(false);

  const handleUnreadCountChange = useCallback((count: number) => {
    unreadUpdatedByInboxRef.current = true;
    setUnreadMessagesCount(count);
  }, []);

  const updateAdminUrlParams = useCallback((patch: Record<string, string | null>) => {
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

  const handleSelectAdminTab = useCallback(
    (tab: 'prospects' | 'clients' | 'accounts' | 'messages' | 'promos' | 'subscribers' | 'leads', scope?: string | null) => {
      setActiveTab(tab);
      if (scope !== undefined) {
        setMessageScopeFocus(scope);
        updateAdminUrlParams({ tab, scope });
      } else {
        if (tab !== 'messages') {
          setMessageScopeFocus(null);
        }
        updateAdminUrlParams({ tab, ...(tab !== 'messages' ? { scope: null } : {}) });
      }
    },
    [updateAdminUrlParams]
  );

  const notifyAdmin = useCallback((msg: { text: string; isError?: boolean }) => {
    if (msg.isError) {
      toast.error(msg.text);
    } else {
      toast.success(msg.text);
    }
  }, []);

  // Leads state
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loadingLeads, setLoadingLeads] = useState(false);
  const [editingPitchId, setEditingPitchId] = useState<string | null>(null);
  const [editedPitchText, setEditedPitchText] = useState('');

  // Scoping Intake Leads & Chats state
  const [intakeLeads, setIntakeLeads] = useState<IntakeLeadRecord[]>([]);
  const [scopingTraces, setScopingTraces] = useState<AdminScopingTraceRecord[]>([]);
  const [loadingIntakeLeads, setLoadingIntakeLeads] = useState(false);
  const [selectedLeadForDrawer, setSelectedLeadForDrawer] = useState<IntakeLeadRecord | null>(null);
  const [isGeneratingPitch, setIsGeneratingPitch] = useState(false);
  const [isSendingPitch, setIsSendingPitch] = useState(false);
  const [leadPitchDraft, setLeadPitchDraft] = useState<{
    subject: string;
    emailBody: string;
    keyPainPoints: string[];
  } | null>(null);
  const [hasCopiedProposal, setHasCopiedProposal] = useState(false);

  const fetchIntakeLeads = async () => {
    setLoadingIntakeLeads(true);
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/admin/intake-leads', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        setIntakeLeads(data.leads || []);
        if (Array.isArray(data.traces)) {
          setScopingTraces(data.traces);
        }
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || 'Failed to load scoping leads.');
      }
    } catch (err) {
      console.error('Failed to fetch intake leads:', err);
      toast.error('Network error loading scoping leads.');
    } finally {
      setLoadingIntakeLeads(false);
    }
  };

  // Clients state
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [loadingClients, setLoadingClients] = useState(false);
  const [allInvoices, setAllInvoices] = useState<AdminInvoiceRecord[]>([]);
  const [stageEdits, setStageEdits] = useState<Record<string, string>>({});
  const [paymentEdits, setPaymentEdits] = useState<
    Record<string, { deposit_paid: boolean; beta_paid?: boolean; balance_paid: boolean }>
  >({});
  const [maintenanceEdits, setMaintenanceEdits] = useState<Record<string, string>>({});
  const [deliverableEdits, setDeliverableEdits] = useState<
    Record<string, { staging_url: string; production_url: string; github_repo: string; figma_url: string; signoff_pdf_url?: string }>
  >({});
  const [ownershipEdits, setOwnershipEdits] = useState<Record<string, OwnershipEditState>>({});
  const [allotEdits, setAllotEdits] = useState<
    Record<string, { targetEmail: string; validUntil: string }>
  >({});
  const [allottingScopeCode, setAllottingScopeCode] = useState<string | null>(null);
  const [qaRevisions, setQaRevisions] = useState<Record<string, QaRevisionEntity[]>>({});
  const [qaLoadingScopeCode, setQaLoadingScopeCode] = useState<string | null>(null);
  const [qaSavingId, setQaSavingId] = useState<string | null>(null);
  const [savingScopeCode, setSavingScopeCode] = useState<string | null>(null);
  const [actionLoadingCoId, setActionLoadingCoId] = useState<string | null>(null);

  // Retriever SaaS Subscribers state
  const [subscribers, setSubscribers] = useState<SubscriberRecord[]>([]);
  const [loadingSubscribers, setLoadingSubscribers] = useState(false);

  const fetchSubscribers = async () => {
    setLoadingSubscribers(true);
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/rag/admin-subscribers', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        setSubscribers(data.subscribers || []);
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || 'Failed to load subscribers.');
      }
    } catch (err) {
      console.error('Failed to fetch subscribers:', err);
      toast.error('Network error loading subscribers.');
    } finally {
      setLoadingSubscribers(false);
    }
  };

  const fetchClientScopes = async () => {
    setLoadingClients(true);
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/client/get-scopes?all=true', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        setClients(data.scopes || []);
        if (Array.isArray(data.allInvoices)) {
          setAllInvoices(data.allInvoices);
        }
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || 'Failed to load client scopes.');
      }
    } catch (err) {
      console.error('Failed to fetch client scopes:', err);
      toast.error('Network error loading client scopes.');
    } finally {
      setLoadingClients(false);
    }
  };

  const handleDiscardScopeEdits = useCallback((scopeCode: string) => {
    setStageEdits((prev) => {
      const next = { ...prev };
      delete next[scopeCode];
      return next;
    });
    setPaymentEdits((prev) => {
      const next = { ...prev };
      delete next[scopeCode];
      return next;
    });
    setMaintenanceEdits((prev) => {
      const next = { ...prev };
      delete next[scopeCode];
      return next;
    });
    setDeliverableEdits((prev) => {
      const next = { ...prev };
      delete next[scopeCode];
      return next;
    });
    setOwnershipEdits((prev) => {
      const next = { ...prev };
      delete next[scopeCode];
      return next;
    });
    toast.info(`Discarded unsaved edits for Scope #${scopeCode}.`);
  }, []);

  const handleSaveScopeAdmin = async (scope: ClientRecord) => {
    setSavingScopeCode(scope.scope_code);
    try {
      const token = await getAccessToken();
      const newStage = stageEdits[scope.scope_code] || scope.delivery_stage || 'architecture';
      const payments = paymentEdits[scope.scope_code] || {
        deposit_paid: Boolean(scope.deposit_paid),
        beta_paid: Boolean(scope.beta_paid),
        balance_paid: Boolean(scope.balance_paid),
      };
      const isThreePart = scope.payment_structure === '40/30/30';
      const maintStatus = maintenanceEdits[scope.scope_code] || scope.maintenance_status || 'inactive';
      const deliv = deliverableEdits[scope.scope_code] || {
        staging_url: scope.deliverables?.staging_url || '',
        production_url: scope.deliverables?.production_url || '',
        github_repo: scope.deliverables?.github_repo || '',
        figma_url: scope.deliverables?.figma_url || '',
        ...(scope.deliverables?.signoff_pdf_url
          ? { signoff_pdf_url: scope.deliverables.signoff_pdf_url }
          : {}),
      };
      const ownershipEdit = ownershipEdits[scope.scope_code];
      let ownershipPayload: Record<string, unknown> = {};
      if (ownershipEdit) {
        const built = buildOwnershipSavePayload(ownershipEdit, scope.handover_pack);
        if (!built.payload) {
          toast.error(built.error || 'Invalid ownership editor JSON.');
          return;
        }
        ownershipPayload = { ...built.payload };
      }
      const res = await fetch('/api/client/save-scope', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          scopeCode: scope.scope_code,
          companyName: scope.company_name,
          contactPhone: scope.client_phone || scope.phone || '',
          baseEngineTitle: scope.base_engine || 'Full-Stack Web Engine',
          selectedFeatures: Array.isArray(scope.features) ? scope.features : [],
          brandAssetOption: scope.brand_asset,
          maintenancePlan: scope.maintenance_plan,
          paymentStructure: scope.payment_structure || '50/50',
          currency: scope.currency || 'INR',
          metadata: scope.metadata || {},
          deliveryStage: newStage,
          depositPaid: payments.deposit_paid,
          betaPaid: Boolean(payments.beta_paid),
          balancePaid: payments.balance_paid,
          isFullyPaid: isThreePart
            ? Boolean(payments.deposit_paid && payments.beta_paid && payments.balance_paid)
            : Boolean(payments.deposit_paid && payments.balance_paid),
          maintenanceStatus: maintStatus,
          deliverables: deliv,
          ...ownershipPayload,
        }),
      });
      if (res.ok) {
        setStageEdits((prev) => {
          const next = { ...prev };
          delete next[scope.scope_code];
          return next;
        });
        setPaymentEdits((prev) => {
          const next = { ...prev };
          delete next[scope.scope_code];
          return next;
        });
        setMaintenanceEdits((prev) => {
          const next = { ...prev };
          delete next[scope.scope_code];
          return next;
        });
        setDeliverableEdits((prev) => {
          const next = { ...prev };
          delete next[scope.scope_code];
          return next;
        });
        setOwnershipEdits((prev) => {
          const next = { ...prev };
          delete next[scope.scope_code];
          return next;
        });
        toast.success(`Updated milestone, payments & deliverables for Scope #${scope.scope_code}!`);
        await fetchClientScopes();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || 'Failed to update scope.');
      }
    } catch {
      toast.error('Network error updating client scope.');
    } finally {
      setSavingScopeCode(null);
    }
  };

  const handleConvertLeadToScope = async (lead: IntakeLeadRecord) => {
    const email = (lead.contact_email || '').trim().toLowerCase();
    if (!email || !email.includes('@') || email.endsWith('@unauthenticated.client')) {
      toast.error('Lead needs a real contact email before converting to a client scope.');
      return;
    }
    try {
      const token = await getAccessToken();
      const isFdeLead = lead.discovery?.mode === 'fde' || lead.base_engine_id === 'ai_strategy_audit';
      const isQuickLead = lead.base_engine_id === 'quick_service';
      const targetScopeCode = lead.scope_code?.trim() || `SCOPE-${Math.floor(10000 + Math.random() * 90000)}`;
      const res = await fetch('/api/client/save-scope', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          scopeCode: targetScopeCode,
          targetClientEmail: email,
          companyName: lead.company_name || (isFdeLead ? 'Problem Diagnosis Brief' : isQuickLead ? 'Quick Service Sprint' : 'My Custom Project'),
          contactPhone: lead.contact_phone || '',
          ...(lead.base_engine_id ? { baseEngineId: lead.base_engine_id } : {}),
          baseEngineTitle:
            lead.base_engine_title || (isFdeLead ? '48-Hour Problem Diagnosis' : isQuickLead ? 'Quick Service Sprint' : 'Full-Stack Web Engine'),
          selectedFeatures: Array.isArray(lead.selected_features) ? lead.selected_features : [],
          ...(isQuickLead && Array.isArray(lead.selected_features) ? { quickServiceIds: lead.selected_features } : {}),
          ...(lead.brand_asset_option ? { brandAssetOption: lead.brand_asset_option } : {}),
          ...(lead.maintenance_plan ? { maintenancePlan: lead.maintenance_plan } : {}),
          ...(lead.project_goal ? { projectGoal: lead.project_goal } : {}),
          ...(lead.target_audience ? { targetAudience: lead.target_audience } : {}),
          ...(lead.promo_code ? { promoCode: lead.promo_code } : {}),
          ...(isFdeLead ? { paymentStructure: '100%' } : {}),
          totalCostINR: Number(lead.total_cost_inr) || (isFdeLead ? 20000 : 0),
          totalCostUSD: Number(lead.total_cost_usd) || (isFdeLead ? 300 : 0),
          timeline: lead.timeline || (isFdeLead ? '48 hours after fit review' : isQuickLead ? '3–7 Days' : 'Standard Turnaround'),
          sourceLeadId: lead.id,
          ...(isFdeLead ? { discovery: { ...lead.discovery, phase: 'diagnosis', status: 'intake' } } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Failed to convert lead to scope.');
        return;
      }
      toast.success(`Converted lead ${lead.company_name || email} into Scope #${targetScopeCode}.`);
      await Promise.all([fetchIntakeLeads(), fetchClientScopes()]);
    } catch {
      toast.error('Network error converting lead to scope.');
    }
  };

  const handleAllotScope = async (scope: ClientRecord) => {
    const draft = allotEdits[scope.scope_code] || {
      targetEmail: typeof scope.client_email === 'string' ? scope.client_email : '',
      validUntil: typeof scope.valid_until === 'string' ? scope.valid_until.slice(0, 10) : '',
    };
    const targetEmail = draft.targetEmail.trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes('@')) {
      toast.error('Enter a valid client email address before allotting.');
      return;
    }

    setAllottingScopeCode(scope.scope_code);
    try {
      const token = await getAccessToken();
      const validUntil = draft.validUntil.trim();
      const clearedExistingExpiry =
        Boolean(allotEdits[scope.scope_code]) && !validUntil && Boolean(scope.valid_until);
      const res = await fetch('/api/admin/allot-scope', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          scopeCode: scope.scope_code,
          targetEmail,
          ...(validUntil ? { validUntil } : clearedExistingExpiry ? { validUntil: null } : {}),
          sendInvite: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setAllotEdits((prev) => {
          const next = { ...prev };
          delete next[scope.scope_code];
          return next;
        });
        toast.success(
          data.inviteSent
            ? `Allotted Scope #${scope.scope_code} to ${targetEmail} and sent invite email!`
            : `Allotted Scope #${scope.scope_code} to ${targetEmail} (email invite skipped/not configured).`
        );
        await fetchClientScopes();
      } else {
        toast.error(data.error || 'Failed to allot scope to client.');
      }
    } catch {
      toast.error('Network error allotting scope.');
    } finally {
      setAllottingScopeCode(null);
    }
  };

  const fetchQaRevisions = async (scopeCode: string) => {
    setQaLoadingScopeCode(scopeCode);
    try {
      const token = await getAccessToken();
      const res = await fetch(
        `/api/client/qa-revisions?scopeCode=${encodeURIComponent(scopeCode)}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setQaRevisions((prev) => ({
          ...prev,
          [scopeCode]: Array.isArray(data.revisions) ? data.revisions : [],
        }));
      } else {
        toast.error(data.error || 'Failed to load QA revisions.');
      }
    } catch {
      toast.error('Network error loading QA revisions.');
    } finally {
      setQaLoadingScopeCode(null);
    }
  };

  const handleUpdateQaRevision = async (
    scopeCode: string,
    id: string,
    status: 'in_progress' | 'fixed',
    adminNote: string
  ) => {
    setQaSavingId(id);
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/client/qa-revisions', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ id, status, adminNote }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.revision) {
        setQaRevisions((prev) => ({
          ...prev,
          [scopeCode]: (prev[scopeCode] || []).map((rev) =>
            rev.id === id ? data.revision : rev
          ),
        }));
        toast.success(`QA revision #${data.revision.round_number} marked ${status.replace('_', ' ')}.`);
      } else {
        toast.error(data.error || 'Failed to update QA revision.');
      }
    } catch {
      toast.error('Network error updating QA revision.');
    } finally {
      setQaSavingId(null);
    }
  };

  const handleChangeOrderAction = async (changeOrderId: string, action: 'approve' | 'reject' | 'mark_paid') => {
    setActionLoadingCoId(changeOrderId);
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/client/change-orders', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ changeOrderId, action }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const actionLabel = action === 'approve' ? 'Approved' : action === 'reject' ? 'Rejected' : 'Settled & Merged';
        toast.success(`Change order #${data.changeOrder?.change_order_number || changeOrderId} ${actionLabel} successfully!`);
        await fetchClientScopes();
      } else {
        toast.error(data.error || 'Failed to update change order.');
      }
    } catch {
      toast.error('Network error updating change order.');
    } finally {
      setActionLoadingCoId(null);
    }
  };

  const fetchLeads = async () => {
    setLoadingLeads(true);
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/outreach/get-leads', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        setLeads(data.leads || []);
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || 'Failed to load outreach leads.');
      }
    } catch (err) {
      console.error('Failed to fetch leads:', err);
      toast.error('Network error loading outreach leads.');
    } finally {
      setLoadingLeads(false);
    }
  };

  const loadedUserIdRef = useRef<string | null>(null);
  useEffect(() => {
    let isMounted = true;
    const currentUserId = user?.id || user?.email || null;
    if (user && isAdminEmail(user.email)) {
      if (loadedUserIdRef.current !== currentUserId) {
        loadedUserIdRef.current = currentUserId;
        unreadUpdatedByInboxRef.current = false;
      }
      const failedSections: string[] = [];
      const fetchSection = async (url: string, label: string, fallback: Record<string, unknown>) => {
        const token = await getAccessToken();
        const r = await fetch(url, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!r.ok) {
          failedSections.push(label);
          return fallback;
        }
        return r.json();
      };
      Promise.all([
        fetchSection('/api/outreach/get-leads', 'Outreach Leads', { leads: [] }),
        fetchSection('/api/client/get-scopes?all=true', 'Client Scopes', { scopes: [] }),
        fetchSection('/api/rag/admin-subscribers', 'Subscribers', { subscribers: [] }),
        fetchSection('/api/admin/intake-leads', 'Scoping Leads', { leads: [] }),
        fetchSection('/api/messages?all=true', 'Messages', { threads: [] }),
      ]).then(([leadsData, clientsData, subsData, intakeData, messagesData]) => {
        if (isMounted) {
          setLeads((leadsData.leads as Lead[]) || []);
          setClients((clientsData.scopes as ClientRecord[]) || []);
          if (Array.isArray(clientsData.allInvoices)) {
            setAllInvoices(clientsData.allInvoices as AdminInvoiceRecord[]);
          }
          setSubscribers((subsData.subscribers as SubscriberRecord[]) || []);
          setIntakeLeads((intakeData.leads as IntakeLeadRecord[]) || []);
          if (Array.isArray(intakeData.traces)) {
            setScopingTraces(intakeData.traces as AdminScopingTraceRecord[]);
          }
          if (Array.isArray(messagesData.threads) && !unreadUpdatedByInboxRef.current) {
            setUnreadMessagesCount(
              messagesData.threads.reduce(
                (sum: number, t: { unreadCount?: number }) => sum + Number(t.unreadCount || 0),
                0
              )
            );
          }
          if (failedSections.length > 0) {
            toast.error(`Failed to load: ${failedSections.join(', ')}.`);
          }
          setHasLoadedOnce(true);
        }
      }).catch(err => {
        console.error('Failed to load admin data:', err);
        if (isMounted) {
          toast.error('Failed to load initial admin workspace data.');
          setHasLoadedOnce(true);
        }
      });
    } else {
      loadedUserIdRef.current = null;
      unreadUpdatedByInboxRef.current = false;
    }
    return () => { isMounted = false; };
  }, [user, getAccessToken]);

  const hasAnyDirtyClientEdits =
    Object.keys(stageEdits).length > 0 ||
    Object.keys(paymentEdits).length > 0 ||
    Object.keys(maintenanceEdits).length > 0 ||
    Object.keys(deliverableEdits).length > 0 ||
    Object.keys(ownershipEdits).length > 0;

  useEffect(() => {
    if (!hasAnyDirtyClientEdits) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasAnyDirtyClientEdits]);

  useEffect(() => {
    if (!selectedLeadForDrawer) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    lenis?.stop();

    const drawerEl = drawerRef.current;
    const focusableSelector =
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

    const focusTimer = setTimeout(() => {
      const firstFocusable = drawerEl?.querySelector<HTMLElement>(focusableSelector);
      firstFocusable?.focus();
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedLeadForDrawer(null);
        setLeadPitchDraft(null);
        return;
      }
      if (e.key === 'Tab' && drawerEl) {
        const focusables = Array.from(drawerEl.querySelectorAll<HTMLElement>(focusableSelector));
        if (focusables.length === 0) return;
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
      lenis?.start();
      previousFocus?.focus?.();
    };
  }, [selectedLeadForDrawer, lenis]);

  const handleGenerateLeadPitch = async (lead: IntakeLeadRecord) => {
    setIsGeneratingPitch(true);
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/admin/draft-pitch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ leadId: lead.id, action: 'draft' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.draft) {
        setLeadPitchDraft(data.draft);
      } else {
        toast.error(data.error || 'Failed to generate proposal draft.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Proposal generation error: ${msg}`);
    } finally {
      setIsGeneratingPitch(false);
    }
  };

  const handleSendLeadPitch = async () => {
    if (!selectedLeadForDrawer || !leadPitchDraft) return;
    setIsSendingPitch(true);
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/admin/draft-pitch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          leadId: selectedLeadForDrawer.id,
          action: 'send',
          subject: leadPitchDraft.subject,
          emailBody: leadPitchDraft.emailBody,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        toast.success(data.message || `Proposal dispatched to ${selectedLeadForDrawer.contact_email}!`);
        setSelectedLeadForDrawer((prev) => (prev ? { ...prev, status: 'contacted' } : null));
        fetchIntakeLeads();
      } else {
        toast.error(data.error || 'Failed to send proposal.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Proposal dispatch error: ${msg}`);
    } finally {
      setIsSendingPitch(false);
    }
  };

  const handleCopyProposalToClipboard = async () => {
    if (!leadPitchDraft) return;
    const fullText = `Subject: ${leadPitchDraft.subject}\n\n${leadPitchDraft.emailBody}`;
    try {
      await navigator.clipboard.writeText(fullText);
      setHasCopiedProposal(true);
      setTimeout(() => setHasCopiedProposal(false), 2500);
      toast.success('Copied executive proposal to clipboard!');
    } catch {
      toast.error('Unable to write to clipboard.');
    }
  };

  const handleGenerateProspects = async () => {
    setLoadingLeads(true);
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/outreach/prospect', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(data.message || 'Generated new prospect pitches!');
        fetchLeads();
      } else {
        toast.error(data.error || 'Failed to trigger AI prospector.');
      }
    } catch {
      toast.error('Network error triggering AI prospector.');
    } finally {
      setLoadingLeads(false);
    }
  };

  const handleDispatch = async (leadId: string, action: 'approve' | 'reject' | 'mark_sent') => {
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/outreach/dispatch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          leadId,
          action,
          editedPitch: editingPitchId === leadId ? editedPitchText : undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(data.message || 'Action processed successfully');
        setEditingPitchId(null);
        fetchLeads();
      } else {
        toast.error(data.error || 'Failed to process dispatch action.');
      }
    } catch {
      toast.error('Network error processing dispatch action.');
    }
  };

  if (authLoading) {
    return (
      <div className={styles.authCenterWrapper}>
        <p style={{ color: 'var(--color-text-muted)' }}>Verifying admin authentication credentials...</p>
      </div>
    );
  }

  // 1. Unauthenticated Login Gate
  if (!user) {
    return (
      <div className={styles.authCenterWrapper}>
        <div className={styles.authGateCard}>
          <div className={styles.authIconCircle}>
            <Lock size={24} />
          </div>
          <h2 className={styles.authTitle}>Restricted Admin Workspace</h2>
          <p className={styles.authSubtitle}>
            This workspace is protected. Sign in with your administrator Google account to access client ledgers and outreach controls.
          </p>
          <button
            type="button"
            onClick={() => loginWithGoogle('/admin')}
            className={styles.primaryBtn}
            style={{ width: '100%', justifyContent: 'center' }}
          >
            Sign in with Google OAuth
          </button>
        </div>
      </div>
    );
  }

  // 2. Non-Admin Access Denied Gate
  if (!isAdminEmail(user.email)) {
    return (
      <div className={styles.authCenterWrapper}>
        <div className={styles.authGateCard}>
          <div className={styles.authAlertCircle}>
            <ShieldAlert size={24} />
          </div>
          <h2 className={styles.authTitle}>403 Access Denied</h2>
          <p className={styles.authSubtitle}>
            Logged in as <strong>{user.email}</strong>. This email does not have administrator privileges for Prateeq Sharma Workspace.
          </p>
          <button type="button" onClick={logout} className={styles.secondaryBtn} style={{ width: '100%', justifyContent: 'center' }}>
            Sign Out &amp; Switch Account
          </button>
        </div>
      </div>
    );
  }

  // 3. Authorized Admin Control Center Dashboard
  const pendingLeads = leads.filter(l => l.status === 'pending');
  const approvedLeads = leads.filter(l => l.status === 'approved');
  const settledScopesCount = clients.filter(c => c.is_fully_paid || c.balance_paid).length;
  const pendingChangeOrdersCount = clients.reduce(
    (sum, c) =>
      sum +
      (c.change_orders || []).filter(co => co.status === 'pending' || co.status === 'invoiced').length,
    0
  );
  const chatLeadsCount = intakeLeads.filter(
    l => Array.isArray(l.chat_transcript) && l.chat_transcript.length > 0
  ).length;
  const paidSubscribersCount = subscribers.filter(s => s.isPaidSubscription && !s.isExpired).length;
  const openInvoicesCount = allInvoices.filter(inv => inv.payment_status !== 'paid').length;
  const paidInvoicesCount = allInvoices.filter(inv => inv.payment_status === 'paid').length;

  const ADMIN_TABS: Array<'prospects' | 'clients' | 'accounts' | 'messages' | 'promos' | 'subscribers' | 'leads'> = [
    'prospects',
    'clients',
    'accounts',
    'messages',
    'promos',
    'subscribers',
    'leads',
  ];

  const handleTabKeyDown = (e: React.KeyboardEvent, current: (typeof ADMIN_TABS)[number]) => {
    const idx = ADMIN_TABS.indexOf(current);
    if (idx === -1) return;
    let nextTab: (typeof ADMIN_TABS)[number] | null = null;
    if (e.key === 'ArrowRight') nextTab = ADMIN_TABS[(idx + 1) % ADMIN_TABS.length];
    else if (e.key === 'ArrowLeft') nextTab = ADMIN_TABS[(idx - 1 + ADMIN_TABS.length) % ADMIN_TABS.length];
    else if (e.key === 'Home') nextTab = ADMIN_TABS[0];
    else if (e.key === 'End') nextTab = ADMIN_TABS[ADMIN_TABS.length - 1];
    if (nextTab) {
      e.preventDefault();
      handleSelectAdminTab(nextTab);
      document.getElementById(`admin-tab-${nextTab}`)?.focus();
    }
  };

  return (
    <div className={styles.wrapper}>
      <div className={styles.container}>
        {/* Title */}
        <div className={styles.titleSection}>
          <div>
            <h1 className={styles.title}>Prateek Sharma Master Admin Control Center</h1>
            <p className={styles.subtitle}>
              Manage client proposals, active workspaces, Razorpay ledgers, and 24/7 autonomous outreach prospecting.
            </p>
          </div>
        </div>

        {/* Executive KPI Command Strip (Read-Only Metrics) */}
        <section className={styles.kpiStrip} aria-label="Workspace overview metrics">
          <div className={styles.kpiCard}>
            <div className={styles.kpiHeader}>
              <span>Pending Outreach</span>
              <Sparkles size={14} aria-hidden="true" />
            </div>
            <span className={styles.kpiValue}>{hasLoadedOnce ? pendingLeads.length : '—'}</span>
            <span className={styles.kpiSub}>
              {hasLoadedOnce ? `${approvedLeads.length} ready for manual apply` : '—'}
            </span>
          </div>

          <div className={styles.kpiCard}>
            <div className={styles.kpiHeader}>
              <span>Active Scopes</span>
              <Users size={14} aria-hidden="true" />
            </div>
            <span className={styles.kpiValue}>{hasLoadedOnce ? clients.length : '—'}</span>
            <span className={styles.kpiSub}>
              {hasLoadedOnce
                ? `${settledScopesCount} settled · ${pendingChangeOrdersCount} pending COs`
                : '—'}
            </span>
          </div>

          <div className={styles.kpiCard}>
            <div className={styles.kpiHeader}>
              <span>Scoping Leads</span>
              <Bot size={14} aria-hidden="true" />
            </div>
            <span className={styles.kpiValue}>{hasLoadedOnce ? intakeLeads.length : '—'}</span>
            <span className={styles.kpiSub}>
              {hasLoadedOnce ? `${chatLeadsCount} with AI chat transcripts` : '—'}
            </span>
          </div>

          <div className={styles.kpiCard}>
            <div className={styles.kpiHeader}>
              <span>SaaS Subscribers</span>
              <Zap size={14} aria-hidden="true" />
            </div>
            <span className={styles.kpiValue}>{hasLoadedOnce ? subscribers.length : '—'}</span>
            <span className={styles.kpiSub}>
              {hasLoadedOnce ? `${paidSubscribersCount} active paid plans` : '—'}
            </span>
          </div>

          <div className={styles.kpiCard}>
            <div className={styles.kpiHeader}>
              <span>Open Invoices</span>
              <CreditCard size={14} aria-hidden="true" />
            </div>
            <span className={styles.kpiValue}>{hasLoadedOnce ? openInvoicesCount : '—'}</span>
            <span className={styles.kpiSub}>
              {hasLoadedOnce ? `${paidInvoicesCount} paid · ${allInvoices.length} total` : '—'}
            </span>
          </div>
        </section>

        {/* Workspace Tabs */}
        <nav className={styles.tabContainer} role="tablist" aria-label="Admin sections">
          <button
            id="admin-tab-prospects"
            type="button"
            role="tab"
            tabIndex={activeTab === 'prospects' ? 0 : -1}
            aria-selected={activeTab === 'prospects'}
            aria-controls="admin-panel-prospects"
            onClick={() => handleSelectAdminTab('prospects')}
            onKeyDown={(e) => handleTabKeyDown(e, 'prospects')}
            className={`${styles.tabBtn} ${activeTab === 'prospects' ? styles.tabActive : ''}`}
          >
            {activeTab === 'prospects' && (
              <m.span
                layoutId="adminTabPill"
                className={styles.tabPill}
                transition={{ type: 'spring', stiffness: 500, damping: 35 }}
              />
            )}
            <Sparkles size={16} aria-hidden="true" style={{ position: 'relative', zIndex: 1 }} />
            <span style={{ position: 'relative', zIndex: 1 }}>Outreach</span>
            <span className={styles.tabCount}>{hasLoadedOnce ? pendingLeads.length : '—'}</span>
          </button>
          <button
            id="admin-tab-clients"
            type="button"
            role="tab"
            tabIndex={activeTab === 'clients' ? 0 : -1}
            aria-selected={activeTab === 'clients'}
            aria-controls="admin-panel-clients"
            onClick={() => handleSelectAdminTab('clients')}
            onKeyDown={(e) => handleTabKeyDown(e, 'clients')}
            className={`${styles.tabBtn} ${activeTab === 'clients' ? styles.tabActive : ''}`}
          >
            {activeTab === 'clients' && (
              <m.span
                layoutId="adminTabPill"
                className={styles.tabPill}
                transition={{ type: 'spring', stiffness: 500, damping: 35 }}
              />
            )}
            <Users size={16} aria-hidden="true" style={{ position: 'relative', zIndex: 1 }} />
            <span style={{ position: 'relative', zIndex: 1 }}>Client Scopes</span>
            <span className={styles.tabCount}>{hasLoadedOnce ? clients.length : '—'}</span>
          </button>
          <button
            id="admin-tab-accounts"
            type="button"
            role="tab"
            tabIndex={activeTab === 'accounts' ? 0 : -1}
            aria-selected={activeTab === 'accounts'}
            aria-controls="admin-panel-accounts"
            onClick={() => handleSelectAdminTab('accounts')}
            onKeyDown={(e) => handleTabKeyDown(e, 'accounts')}
            className={`${styles.tabBtn} ${activeTab === 'accounts' ? styles.tabActive : ''}`}
          >
            {activeTab === 'accounts' && (
              <m.span
                layoutId="adminTabPill"
                className={styles.tabPill}
                transition={{ type: 'spring', stiffness: 500, damping: 35 }}
              />
            )}
            <UserRound size={16} aria-hidden="true" style={{ position: 'relative', zIndex: 1 }} />
            <span style={{ position: 'relative', zIndex: 1 }}>Accounts</span>
          </button>
          <button
            id="admin-tab-messages"
            type="button"
            role="tab"
            tabIndex={activeTab === 'messages' ? 0 : -1}
            aria-selected={activeTab === 'messages'}
            aria-controls="admin-panel-messages"
            onClick={() => handleSelectAdminTab('messages')}
            onKeyDown={(e) => handleTabKeyDown(e, 'messages')}
            className={`${styles.tabBtn} ${activeTab === 'messages' ? styles.tabActive : ''}`}
          >
            {activeTab === 'messages' && (
              <m.span
                layoutId="adminTabPill"
                className={styles.tabPill}
                transition={{ type: 'spring', stiffness: 500, damping: 35 }}
              />
            )}
            <MessageSquare size={16} aria-hidden="true" style={{ position: 'relative', zIndex: 1 }} />
            <span style={{ position: 'relative', zIndex: 1 }}>Messages</span>
            {unreadMessagesCount > 0 && (
              <span
                className={styles.tabCountUnread}
                aria-label={`${unreadMessagesCount} unread`}
              >
                {unreadMessagesCount}
              </span>
            )}
          </button>
          <button
            id="admin-tab-promos"
            type="button"
            role="tab"
            tabIndex={activeTab === 'promos' ? 0 : -1}
            aria-selected={activeTab === 'promos'}
            aria-controls="admin-panel-promos"
            onClick={() => handleSelectAdminTab('promos')}
            onKeyDown={(e) => handleTabKeyDown(e, 'promos')}
            className={`${styles.tabBtn} ${activeTab === 'promos' ? styles.tabActive : ''}`}
          >
            {activeTab === 'promos' && (
              <m.span
                layoutId="adminTabPill"
                className={styles.tabPill}
                transition={{ type: 'spring', stiffness: 500, damping: 35 }}
              />
            )}
            <TicketPercent size={16} aria-hidden="true" style={{ position: 'relative', zIndex: 1 }} />
            <span style={{ position: 'relative', zIndex: 1 }}>Promo Codes</span>
          </button>
          <button
            id="admin-tab-subscribers"
            type="button"
            role="tab"
            tabIndex={activeTab === 'subscribers' ? 0 : -1}
            aria-selected={activeTab === 'subscribers'}
            aria-controls="admin-panel-subscribers"
            onClick={() => handleSelectAdminTab('subscribers')}
            onKeyDown={(e) => handleTabKeyDown(e, 'subscribers')}
            className={`${styles.tabBtn} ${activeTab === 'subscribers' ? styles.tabActive : ''}`}
          >
            {activeTab === 'subscribers' && (
              <m.span
                layoutId="adminTabPill"
                className={styles.tabPill}
                transition={{ type: 'spring', stiffness: 500, damping: 35 }}
              />
            )}
            <Zap size={16} aria-hidden="true" style={{ position: 'relative', zIndex: 1 }} />
            <span style={{ position: 'relative', zIndex: 1 }}>Subscribers</span>
            <span className={styles.tabCount}>{hasLoadedOnce ? subscribers.length : '—'}</span>
          </button>
          <button
            id="admin-tab-leads"
            type="button"
            role="tab"
            tabIndex={activeTab === 'leads' ? 0 : -1}
            aria-selected={activeTab === 'leads'}
            aria-controls="admin-panel-leads"
            onClick={() => handleSelectAdminTab('leads')}
            onKeyDown={(e) => handleTabKeyDown(e, 'leads')}
            className={`${styles.tabBtn} ${activeTab === 'leads' ? styles.tabActive : ''}`}
          >
            {activeTab === 'leads' && (
              <m.span
                layoutId="adminTabPill"
                className={styles.tabPill}
                transition={{ type: 'spring', stiffness: 500, damping: 35 }}
              />
            )}
            <Bot size={16} aria-hidden="true" style={{ position: 'relative', zIndex: 1 }} />
            <span style={{ position: 'relative', zIndex: 1 }}>Scoping Leads</span>
            <span className={styles.tabCount}>{hasLoadedOnce ? intakeLeads.length : '—'}</span>
          </button>
        </nav>

        <SectionErrorBoundary sectionName="Admin Control Center">
        {/* Tab 1: Autonomous Prospecting */}
        {activeTab === 'prospects' && (
          <div id="admin-panel-prospects" role="tabpanel" aria-labelledby="admin-tab-prospects">
            {!hasLoadedOnce ? (
              <div className={styles.loadingPanel} role="status" aria-live="polite">
                Loading outreach queue...
              </div>
            ) : (
              <OutreachQueueTab {...{ handleGenerateProspects, loadingLeads, fetchLeads, pendingLeads, approvedLeads, parsePitchFormats, editingPitchId, setEditingPitchId, editedPitchText, setEditedPitchText, handleDispatch }} />
            )}
          </div>
        )}

        {activeTab === 'clients' && (
          <div id="admin-panel-clients" role="tabpanel" aria-labelledby="admin-tab-clients">
            {!hasLoadedOnce ? (
              <div className={styles.loadingPanel} role="status" aria-live="polite">
                Loading client scopes &amp; invoice ledger...
              </div>
            ) : (
              <ClientsLedgerTab
                {...{
                  fetchClientScopes,
                  loadingClients,
                  clients,
                  allInvoices,
                  stageEdits,
                  setStageEdits,
                  paymentEdits,
                  setPaymentEdits,
                  maintenanceEdits,
                  setMaintenanceEdits,
                  deliverableEdits,
                  setDeliverableEdits,
                  ownershipEdits,
                  setOwnershipEdits,
                  allotEdits,
                  setAllotEdits,
                  allottingScopeCode,
                  handleAllotScope,
                  qaRevisions,
                  setQaRevisions,
                  qaLoadingScopeCode,
                  qaSavingId,
                  fetchQaRevisions,
                  handleUpdateQaRevision,
                  savingScopeCode,
                  handleSaveScopeAdmin,
                  handleDiscardScopeEdits,
                  actionLoadingCoId,
                  handleChangeOrderAction,
                  getAccessToken,
                  setActionMessage: notifyAdmin,
                  onOpenMessages: (scopeCode: string) => {
                    handleSelectAdminTab('messages', scopeCode);
                  },
                }}
              />
            )}
          </div>
        )}

        {activeTab === 'accounts' && (
          <div id="admin-panel-accounts" role="tabpanel" aria-labelledby="admin-tab-accounts">
            <AccountsTab getAccessToken={getAccessToken} />
          </div>
        )}

        {activeTab === 'messages' && (
          <div id="admin-panel-messages" role="tabpanel" aria-labelledby="admin-tab-messages">
            <MessagesInboxTab
              getAccessToken={getAccessToken}
              initialScopeCode={messageScopeFocus}
              onUnreadCountChange={handleUnreadCountChange}
            />
          </div>
        )}

        {activeTab === 'promos' && (
          <div id="admin-panel-promos" role="tabpanel" aria-labelledby="admin-tab-promos">
            <PromoCodesTab getAccessToken={getAccessToken} />
          </div>
        )}

        {activeTab === 'subscribers' && (
          <div id="admin-panel-subscribers" role="tabpanel" aria-labelledby="admin-tab-subscribers">
            {!hasLoadedOnce ? (
              <div className={styles.loadingPanel} role="status" aria-live="polite">
                Loading Retriever subscribers...
              </div>
            ) : (
              <SubscribersTab
                subscribers={subscribers}
                loadingSubscribers={loadingSubscribers}
                fetchSubscribers={fetchSubscribers}
              />
            )}
          </div>
        )}

        {/* Tab 4: Scoping Leads & Copilot Chats */}
        {activeTab === 'leads' && (
          <div id="admin-panel-leads" role="tabpanel" aria-labelledby="admin-tab-leads">
            {!hasLoadedOnce ? (
              <div className={styles.loadingPanel} role="status" aria-live="polite">
                Loading scoping leads &amp; transcripts...
              </div>
            ) : (
              <IntakeLeadsTab {...{ fetchIntakeLeads, loadingIntakeLeads, intakeLeads, scopingTraces, setSelectedLeadForDrawer, setLeadPitchDraft, handleConvertLeadToScope }} />
            )}
          </div>
        )}
        </SectionErrorBoundary>

        {/* Lead Chat Transcript Drawer Modal */}
        {selectedLeadForDrawer && (
          <Portal>
            <div
              className={styles.drawerOverlay}
              onClick={() => {
                setSelectedLeadForDrawer(null);
                setLeadPitchDraft(null);
              }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="drawer-title"
            >
              <div
                ref={drawerRef}
                className={styles.drawerContainer}
                onClick={(e) => e.stopPropagation()}
              >
                <div className={styles.drawerHeader}>
                  <div>
                    <h3 id="drawer-title" className={styles.drawerTitle}>
                      <Bot size={18} aria-hidden="true" />
                      <span>Copilot Scoping Session Transcript</span>
                    </h3>
                    <p className={styles.drawerSubtitle}>
                      {selectedLeadForDrawer.company_name || 'Anonymous'} • {selectedLeadForDrawer.contact_email} • Code: {selectedLeadForDrawer.scope_code}
                    </p>
                  </div>
                  <button
                    type="button"
                    className={styles.drawerCloseBtn}
                    onClick={() => {
                      setSelectedLeadForDrawer(null);
                      setLeadPitchDraft(null);
                    }}
                    aria-label="Close chat transcript"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className={styles.drawerBody} data-lenis-prevent>
                  {/* Lead Summary Bar */}
                  <div className={styles.leadDetailsSummary}>
                    <div className={styles.leadDetailItem}>
                      <span className={styles.leadDetailLabel}>ENGINE</span>
                      <span className={styles.leadDetailVal}>{selectedLeadForDrawer.base_engine_title || selectedLeadForDrawer.base_engine_id}</span>
                    </div>
                    <div className={styles.leadDetailItem}>
                      <span className={styles.leadDetailLabel}>ESTIMATE</span>
                      <span className={styles.leadDetailVal}>₹{Number(selectedLeadForDrawer.total_cost_inr || 0).toLocaleString()} / ${Number(selectedLeadForDrawer.total_cost_usd || 0).toLocaleString()}</span>
                    </div>
                    <div className={styles.leadDetailItem}>
                      <span className={styles.leadDetailLabel}>
                        {selectedLeadForDrawer.base_engine_id === 'quick_service'
                          ? 'QUICK SERVICES'
                          : selectedLeadForDrawer.discovery?.mode === 'fde' ||
                              selectedLeadForDrawer.base_engine_id === 'ai_strategy_audit'
                            ? 'ENGAGEMENT'
                            : 'MODULES'}
                      </span>
                      <span className={styles.leadDetailVal}>
                        {selectedLeadForDrawer.discovery?.mode === 'fde' ||
                        selectedLeadForDrawer.base_engine_id === 'ai_strategy_audit'
                          ? '48-Hr Diagnosis'
                          : selectedLeadForDrawer.base_engine_id === 'quick_service'
                            ? `${(selectedLeadForDrawer.selected_features || []).length} sprint item(s)`
                            : `${(selectedLeadForDrawer.selected_features || []).length} active`}
                      </span>
                    </div>
                    <div className={styles.leadDetailItem}>
                      <span className={styles.leadDetailLabel}>TIMELINE</span>
                      <span className={styles.leadDetailVal}>{selectedLeadForDrawer.timeline || '4-6 weeks'}</span>
                    </div>
                  </div>

                  {(selectedLeadForDrawer.target_audience ||
                    selectedLeadForDrawer.maintenance_plan ||
                    selectedLeadForDrawer.promo_code ||
                    selectedLeadForDrawer.discovery?.problem_statement) && (
                    <div className={styles.reasoningBox}>
                      {selectedLeadForDrawer.target_audience && (
                        <div className={styles.reasoningIntent}>
                          <span className={styles.reasoningMutedLabel}>Audience: </span>
                          <strong>{selectedLeadForDrawer.target_audience}</strong>
                        </div>
                      )}
                      {selectedLeadForDrawer.maintenance_plan && (
                        <div className={styles.reasoningIntent}>
                          <span className={styles.reasoningMutedLabel}>Care Plan: </span>
                          <strong>{selectedLeadForDrawer.maintenance_plan}</strong>
                          {selectedLeadForDrawer.promo_code && (
                            <span className={styles.pillSuccess} style={{ marginLeft: '0.5rem' }}>
                              Promo: {selectedLeadForDrawer.promo_code}
                            </span>
                          )}
                        </div>
                      )}
                      {!selectedLeadForDrawer.maintenance_plan && selectedLeadForDrawer.promo_code && (
                        <div className={styles.reasoningIntent}>
                          <span className={styles.pillSuccess}>Promo: {selectedLeadForDrawer.promo_code}</span>
                        </div>
                      )}
                      {selectedLeadForDrawer.discovery?.problem_statement && (
                        <div className={styles.reasoningRationale}>
                          <span className={styles.reasoningRationaleLabel}>Problem Brief: </span>
                          {stripEmojis(selectedLeadForDrawer.discovery.problem_statement)}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Cognitive Observability & Agent Reasoning */}
                  <div className={styles.reasoningBox}>
                    <div className={styles.reasoningHeader}>
                      <strong className={styles.reasoningTitle}>
                        <Bot size={15} aria-hidden="true" />
                        <span>Cognitive Intelligence &amp; Agent Reasoning</span>
                      </strong>
                      <div className={styles.reasoningPills}>
                        {selectedLeadForDrawer.visitor_country && selectedLeadForDrawer.visitor_country !== 'Unknown' && (
                          <span className={styles.pillNeutral}>{selectedLeadForDrawer.visitor_country}</span>
                        )}
                        {selectedLeadForDrawer.model_used && (
                          <span className={styles.pillNeutral}>{selectedLeadForDrawer.model_used}</span>
                        )}
                        {selectedLeadForDrawer.is_fallback && (
                          <span className={styles.pillInfo}>Fallback</span>
                        )}
                        {selectedLeadForDrawer.latency_ms ? (
                          <span className={styles.pillNeutral}>{selectedLeadForDrawer.latency_ms}ms</span>
                        ) : null}
                      </div>
                    </div>

                    {selectedLeadForDrawer.agent_intent && (
                      <div className={styles.reasoningIntent}>
                        <span className={styles.reasoningMutedLabel}>Classified Intent: </span>
                        <strong>{selectedLeadForDrawer.agent_intent}</strong>
                      </div>
                    )}

                    {selectedLeadForDrawer.agent_reasoning && (
                      <div className={styles.reasoningRationale}>
                        <span className={styles.reasoningRationaleLabel}>Rationale: </span>
                        {stripEmojis(selectedLeadForDrawer.agent_reasoning)}
                      </div>
                    )}
                  </div>

                  {/* 1-Click AI Executive Proposal Drafter */}
                  <div className={styles.proposalSection}>
                    <div className={styles.proposalSectionHeader}>
                      <div className={styles.proposalHeaderTitle}>
                        <Sparkles size={16} className={styles.proposalSparklesIcon} aria-hidden="true" />
                        <span>AI Executive Proposal Drafter</span>
                      </div>
                      {!leadPitchDraft && (
                        <button
                          type="button"
                          className={styles.generateProposalBtn}
                          onClick={() => handleGenerateLeadPitch(selectedLeadForDrawer)}
                          disabled={isGeneratingPitch}
                        >
                          <Zap size={14} aria-hidden="true" />
                          <span>{isGeneratingPitch ? 'Drafting Proposal with Gemini...' : 'Generate AI Proposal Draft'}</span>
                        </button>
                      )}
                    </div>

                    {leadPitchDraft && (
                      <div className={styles.proposalCard}>
                        {leadPitchDraft.keyPainPoints && leadPitchDraft.keyPainPoints.length > 0 && (
                          <div className={styles.painPointsRow}>
                            <span className={styles.painPointsLabel}>Key Pain Points:</span>
                            {leadPitchDraft.keyPainPoints.map((pt, i) => (
                              <span key={i} className={styles.painPointPill}>
                                • {pt}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className={styles.proposalInputGroup}>
                          <label htmlFor="proposal-subject-input" className={styles.proposalLabel}>Email Subject</label>
                          <input
                            id="proposal-subject-input"
                            type="text"
                            className={styles.proposalSubjectInput}
                            value={leadPitchDraft.subject}
                            onChange={(e) =>
                              setLeadPitchDraft((prev) =>
                                prev ? { ...prev, subject: e.target.value } : null
                              )
                            }
                          />
                        </div>

                        <div className={styles.proposalInputGroup}>
                          <label htmlFor="proposal-body-textarea" className={styles.proposalLabel}>Email Body (Editable)</label>
                          <textarea
                            id="proposal-body-textarea"
                            className={styles.proposalTextarea}
                            rows={8}
                            value={leadPitchDraft.emailBody}
                            onChange={(e) =>
                              setLeadPitchDraft((prev) =>
                                prev ? { ...prev, emailBody: e.target.value } : null
                              )
                            }
                          />
                        </div>

                        <div className={styles.proposalActionRow}>
                          <button
                            type="button"
                            className={styles.copyProposalBtn}
                            onClick={handleCopyProposalToClipboard}
                          >
                            {hasCopiedProposal ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                            <span>{hasCopiedProposal ? 'Copied to Clipboard!' : 'Copy Proposal'}</span>
                          </button>

                          {(!selectedLeadForDrawer.contact_email ||
                          !selectedLeadForDrawer.contact_email.includes('@') ||
                          selectedLeadForDrawer.contact_email.toLowerCase().endsWith('@unauthenticated.client')) ? (
                            <div className={styles.pillDraft}>
                              <span>Unauthenticated prospect (Email dispatch disabled)</span>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className={styles.sendProposalBtn}
                              onClick={handleSendLeadPitch}
                              disabled={isSendingPitch}
                            >
                              <Send size={14} aria-hidden="true" />
                              <span>{isSendingPitch ? 'Dispatching via Resend...' : `Send to ${selectedLeadForDrawer.contact_email}`}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            className={styles.regenerateProposalBtn}
                            onClick={() => handleGenerateLeadPitch(selectedLeadForDrawer)}
                            disabled={isGeneratingPitch}
                          >
                            <RefreshCw size={13} aria-hidden="true" className={isGeneratingPitch ? 'animate-spin' : ''} />
                            <span>Regenerate</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Chat Messages */}
                  {(!selectedLeadForDrawer.chat_transcript || selectedLeadForDrawer.chat_transcript.length === 0) ? (
                    <div className={styles.emptyState}>
                      <p>No chat messages recorded for this lead session.</p>
                    </div>
                  ) : (
                    selectedLeadForDrawer.chat_transcript.map((msg, idx) => {
                      const isUser = msg.role === 'user';
                      return (
                        <div key={idx} className={isUser ? styles.chatBubbleUser : styles.chatBubbleAssistant}>
                          <div className={styles.chatMetaRow}>
                            <span>{isUser ? 'Prospect' : 'Scoping Copilot (Retriever)'}</span>
                            {msg.timestamp && (
                              <span>
                                <Clock size={10} style={{ display: 'inline', marginRight: 3 }} />
                                {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            )}
                          </div>
                          <div className={styles.chatBubbleText}>{stripEmojis(msg.content)}</div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </Portal>
        )}
      </div>
    </div>
  );
}
