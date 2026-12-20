'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { m } from 'framer-motion';
import { useLenis } from 'lenis/react';
import { useAuth } from '@/context/AuthContext';
import { SectionErrorBoundary } from '@/components/ui/ErrorBoundary';
import {
  ShieldCheck,
  ShieldAlert,
  Users,
  Send,
  Sparkles,
  RefreshCw,
  ArrowLeft,
  CheckCircle2,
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
  LogOut,
  Search,
  ExternalLink,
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
  const [subscriberSearch, setSubscriberSearch] = useState('');
  const [subscriberFilter, setSubscriberFilter] = useState<'all' | 'paid' | 'trial' | 'expired'>('all');
  
  // Leads state
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loadingLeads, setLoadingLeads] = useState(false);
  const [editingPitchId, setEditingPitchId] = useState<string | null>(null);
  const [editedPitchText, setEditedPitchText] = useState('');
  const [actionMessage, setActionMessage] = useState<{ text: string; isError?: boolean } | null>(null);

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
        setActionMessage({ text: err.error || 'Failed to load scoping leads.', isError: true });
      }
    } catch (err) {
      console.error('Failed to fetch intake leads:', err);
      setActionMessage({ text: 'Network error loading scoping leads.', isError: true });
    } finally {
      setLoadingIntakeLeads(false);
    }
  };

  // Clients state
  const [clients, setClients] = useState<ClientRecord[]>([]);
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
        setActionMessage({ text: err.error || 'Failed to load subscribers.', isError: true });
      }
    } catch (err) {
      console.error('Failed to fetch subscribers:', err);
      setActionMessage({ text: 'Network error loading subscribers.', isError: true });
    } finally {
      setLoadingSubscribers(false);
    }
  };

  const fetchClientScopes = async () => {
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
        setActionMessage({ text: err.error || 'Failed to load client scopes.', isError: true });
      }
    } catch (err) {
      console.error('Failed to fetch client scopes:', err);
      setActionMessage({ text: 'Network error loading client scopes.', isError: true });
    }
  };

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
          setActionMessage({ text: built.error || 'Invalid ownership editor JSON.', isError: true });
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
        setActionMessage({ text: `Updated milestone, payments & deliverables for Scope #${scope.scope_code}!` });
        await fetchClientScopes();
      } else {
        const err = await res.json().catch(() => ({}));
        setActionMessage({ text: err.error || 'Failed to update scope.', isError: true });
      }
    } catch {
      setActionMessage({ text: 'Network error updating client scope.', isError: true });
    } finally {
      setSavingScopeCode(null);
    }
  };

  const handleConvertLeadToScope = async (lead: IntakeLeadRecord) => {
    const email = (lead.contact_email || '').trim().toLowerCase();
    if (!email || !email.includes('@') || email.endsWith('@unauthenticated.client')) {
      setActionMessage({ text: 'Lead needs a real contact email before converting to a client scope.', isError: true });
      return;
    }
    try {
      const token = await getAccessToken();
      const isFdeLead = lead.discovery?.mode === 'fde';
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
          companyName: lead.company_name || (isFdeLead ? 'Problem Diagnosis Brief' : 'My Custom Project'),
          contactPhone: lead.contact_phone || '',
          baseEngineTitle:
            lead.base_engine_title || (isFdeLead ? '48-Hour Problem Diagnosis' : 'Full-Stack Web Engine'),
          selectedFeatures: Array.isArray(lead.selected_features) ? lead.selected_features : [],
          totalCostINR: Number(lead.total_cost_inr) || (isFdeLead ? 20000 : 0),
          totalCostUSD: Number(lead.total_cost_usd) || (isFdeLead ? 300 : 0),
          timeline: lead.timeline || (isFdeLead ? '48 hours after fit review' : 'Standard Turnaround'),
          sourceLeadId: lead.id,
          ...(isFdeLead ? { discovery: { ...lead.discovery, phase: 'diagnosis', status: 'intake' } } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionMessage({ text: json.error || 'Failed to convert lead to scope.', isError: true });
        return;
      }
      setActionMessage({ text: `Converted lead ${lead.company_name || email} into Scope #${targetScopeCode}.` });
      await Promise.all([fetchIntakeLeads(), fetchClientScopes()]);
    } catch {
      setActionMessage({ text: 'Network error converting lead to scope.', isError: true });
    }
  };

  const handleAllotScope = async (scope: ClientRecord) => {
    const draft = allotEdits[scope.scope_code] || {
      targetEmail: typeof scope.client_email === 'string' ? scope.client_email : '',
      validUntil: typeof scope.valid_until === 'string' ? scope.valid_until.slice(0, 10) : '',
    };
    const targetEmail = draft.targetEmail.trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes('@')) {
      setActionMessage({ text: 'Enter a valid client email address before allotting.', isError: true });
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
        setActionMessage({
          text: data.inviteSent
            ? `Allotted Scope #${scope.scope_code} to ${targetEmail} and sent invite email!`
            : `Allotted Scope #${scope.scope_code} to ${targetEmail} (email invite skipped/not configured).`,
        });
        await fetchClientScopes();
      } else {
        setActionMessage({
          text: data.error || 'Failed to allot scope to client.',
          isError: true,
        });
      }
    } catch {
      setActionMessage({ text: 'Network error allotting scope.', isError: true });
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
        setActionMessage({ text: data.error || 'Failed to load QA revisions.', isError: true });
      }
    } catch {
      setActionMessage({ text: 'Network error loading QA revisions.', isError: true });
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
        setActionMessage({
          text: `QA revision #${data.revision.round_number} marked ${status.replace('_', ' ')}.`,
        });
      } else {
        setActionMessage({ text: data.error || 'Failed to update QA revision.', isError: true });
      }
    } catch {
      setActionMessage({ text: 'Network error updating QA revision.', isError: true });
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
        setActionMessage({ text: `Change order #${data.changeOrder?.change_order_number || changeOrderId} ${actionLabel} successfully!` });
        await fetchClientScopes();
      } else {
        setActionMessage({ text: data.error || 'Failed to update change order.', isError: true });
      }
    } catch {
      setActionMessage({ text: 'Network error updating change order.', isError: true });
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
        setActionMessage({ text: err.error || 'Failed to load outreach leads.', isError: true });
      }
    } catch (err) {
      console.error('Failed to fetch leads:', err);
      setActionMessage({ text: 'Network error loading outreach leads.', isError: true });
    } finally {
      setLoadingLeads(false);
    }
  };

  useEffect(() => {
    let isMounted = true;
    if (user && isAdminEmail(user.email)) {
      Promise.all([
        getAccessToken().then(token =>
          fetch('/api/outreach/get-leads', {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          }).then(r => r.ok ? r.json() : { leads: [] })
        ),
        getAccessToken().then(token =>
          fetch('/api/client/get-scopes?all=true', {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          }).then(r => r.ok ? r.json() : { scopes: [] })
        ),
        getAccessToken().then(token =>
          fetch('/api/rag/admin-subscribers', {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          }).then(r => r.ok ? r.json() : { subscribers: [] })
        ),
        getAccessToken().then(token =>
          fetch('/api/admin/intake-leads', {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          }).then(r => r.ok ? r.json() : { leads: [] })
        ),
      ]).then(([leadsData, clientsData, subsData, intakeData]) => {
        if (isMounted) {
          setLeads(leadsData.leads || []);
          setClients(clientsData.scopes || []);
          if (Array.isArray(clientsData.allInvoices)) {
            setAllInvoices(clientsData.allInvoices);
          }
          setSubscribers(subsData.subscribers || []);
          setIntakeLeads(intakeData.leads || []);
          if (Array.isArray(intakeData.traces)) {
            setScopingTraces(intakeData.traces);
          }
          setHasLoadedOnce(true);
        }
      }).catch(err => {
        console.error('Failed to load admin data:', err);
        if (isMounted) {
          setActionMessage({ text: 'Failed to load initial admin workspace data.', isError: true });
          setHasLoadedOnce(true);
        }
      });
    }
    return () => { isMounted = false; };
  }, [user, getAccessToken]);

  useEffect(() => {
    if (actionMessage) {
      const timer = setTimeout(() => setActionMessage(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [actionMessage]);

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
        setActionMessage({ text: data.error || 'Failed to generate proposal draft.', isError: true });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionMessage({ text: `Proposal generation error: ${msg}`, isError: true });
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
        setActionMessage({ text: data.message || `Proposal dispatched to ${selectedLeadForDrawer.contact_email}!` });
        setSelectedLeadForDrawer((prev) => (prev ? { ...prev, status: 'contacted' } : null));
        fetchIntakeLeads();
      } else {
        setActionMessage({ text: data.error || 'Failed to send proposal.', isError: true });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionMessage({ text: `Proposal dispatch error: ${msg}`, isError: true });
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
      setActionMessage({ text: 'Copied executive proposal to clipboard!' });
    } catch {
      setActionMessage({ text: 'Unable to write to clipboard.', isError: true });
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
        setActionMessage({ text: data.message || 'Generated new prospect pitches!' });
        fetchLeads();
      } else {
        setActionMessage({ text: data.error || 'Failed to trigger AI prospector.', isError: true });
      }
    } catch {
      setActionMessage({ text: 'Network error triggering AI prospector.', isError: true });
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
        setActionMessage({ text: data.message || 'Action processed successfully' });
        setEditingPitchId(null);
        fetchLeads();
      } else {
        setActionMessage({ text: data.error || 'Failed to process dispatch action.', isError: true });
      }
    } catch {
      setActionMessage({ text: 'Network error processing dispatch action.', isError: true });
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

  const filteredSubscribers = subscribers.filter((sub) => {
    if (subscriberFilter === 'paid' && (!sub.isPaidSubscription || sub.isExpired)) return false;
    if (subscriberFilter === 'trial' && (sub.isPaidSubscription || sub.isExpired)) return false;
    if (subscriberFilter === 'expired' && !sub.isExpired) return false;
    const q = subscriberSearch.trim().toLowerCase();
    if (!q) return true;
    return [sub.workspaceName, sub.ownerEmail, sub.tenantId, sub.planTier]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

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
      setActiveTab(nextTab);
      document.getElementById(`admin-tab-${nextTab}`)?.focus();
    }
  };

  return (
    <div className={styles.wrapper}>
      <div className={styles.container}>
        {/* Header Navigation */}
        <div className={styles.header}>
          <div className={styles.headerLinks}>
            <Link href="/analytics" className={styles.navPill}>
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Public Visitor Analytics</span>
            </Link>
            <Link href="/dashboard?preview=client" className={styles.navPill}>
              <Users size={15} aria-hidden="true" />
              <span>Preview Client Portal</span>
            </Link>
            <a
              href="https://admin.rag.prateeq.in"
              target="_blank"
              rel="noopener noreferrer"
              className={`${styles.navPill} ${styles.retrieverPortalLink}`}
            >
              <Zap size={15} aria-hidden="true" />
              <span>Retriever SaaS Portal (admin.rag.prateeq.in)</span>
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          </div>
          <div className={styles.headerMeta}>
            <div className={styles.badge}>
              <ShieldCheck size={14} aria-hidden="true" />
              <span>Admin Verified: {user.email}</span>
            </div>
            <button
              type="button"
              onClick={logout}
              className={styles.logoutBtn}
              aria-label="Sign out of admin console"
              title="Sign out"
            >
              <LogOut size={14} aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* Title */}
        <div className={styles.titleSection}>
          <div>
            <h1 className={styles.title}>Prateek Sharma Master Admin Control Center</h1>
            <p className={styles.subtitle}>
              Manage client proposals, active workspaces, Razorpay ledgers, and 24/7 autonomous outreach prospecting.
            </p>
          </div>
        </div>

        {/* Executive KPI Command Strip */}
        <div className={styles.kpiStrip} aria-label="Workspace overview metrics">
          <button
            type="button"
            onClick={() => setActiveTab('prospects')}
            className={`${styles.kpiCard} ${activeTab === 'prospects' ? styles.kpiCardActive : ''}`}
          >
            <div className={styles.kpiHeader}>
              <span>Outreach Queue</span>
              <Sparkles size={14} aria-hidden="true" />
            </div>
            <span className={styles.kpiValue}>{hasLoadedOnce ? pendingLeads.length : '—'}</span>
            <span className={styles.kpiSub}>{approvedLeads.length} ready for manual apply</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('clients')}
            className={`${styles.kpiCard} ${activeTab === 'clients' ? styles.kpiCardActive : ''}`}
          >
            <div className={styles.kpiHeader}>
              <span>Client Scopes</span>
              <Users size={14} aria-hidden="true" />
            </div>
            <span className={styles.kpiValue}>{hasLoadedOnce ? clients.length : '—'}</span>
            <span className={styles.kpiSub}>
              {settledScopesCount} settled · {pendingChangeOrdersCount} pending COs
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('leads')}
            className={`${styles.kpiCard} ${activeTab === 'leads' ? styles.kpiCardActive : ''}`}
          >
            <div className={styles.kpiHeader}>
              <span>Scoping Leads</span>
              <Bot size={14} aria-hidden="true" />
            </div>
            <span className={styles.kpiValue}>{hasLoadedOnce ? intakeLeads.length : '—'}</span>
            <span className={styles.kpiSub}>{chatLeadsCount} with AI chat transcripts</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('subscribers')}
            className={`${styles.kpiCard} ${activeTab === 'subscribers' ? styles.kpiCardActive : ''}`}
          >
            <div className={styles.kpiHeader}>
              <span>Retriever SaaS</span>
              <Zap size={14} aria-hidden="true" />
            </div>
            <span className={styles.kpiValue}>{hasLoadedOnce ? subscribers.length : '—'}</span>
            <span className={styles.kpiSub}>{paidSubscribersCount} active paid plans</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('clients')}
            className={styles.kpiCard}
          >
            <div className={styles.kpiHeader}>
              <span>Invoice Ledger</span>
              <CreditCard size={14} aria-hidden="true" />
            </div>
            <span className={styles.kpiValue}>{hasLoadedOnce ? openInvoicesCount : '—'}</span>
            <span className={styles.kpiSub}>{paidInvoicesCount} paid · {allInvoices.length} total</span>
          </button>
        </div>

        {/* Workspace Tabs */}
        <nav className={styles.tabContainer} role="tablist" aria-label="Admin sections">
          <button
            id="admin-tab-prospects"
            type="button"
            role="tab"
            tabIndex={activeTab === 'prospects' ? 0 : -1}
            aria-selected={activeTab === 'prospects'}
            aria-controls="admin-panel-prospects"
            onClick={() => setActiveTab('prospects')}
            onKeyDown={(e) => handleTabKeyDown(e, 'prospects')}
            className={`${styles.tabBtn} ${activeTab === 'prospects' ? styles.tabActive : ''}`}
          >
            {activeTab === 'prospects' && (
              <m.span
                layoutId="adminTabPill"
                className={styles.tabPill}
                transition={{ type: 'spring', stiffness: 400, damping: 32 }}
              />
            )}
            <Sparkles size={16} aria-hidden="true" style={{ position: 'relative', zIndex: 1 }} />
            <span style={{ position: 'relative', zIndex: 1 }}>Autonomous Outreach ({pendingLeads.length})</span>
          </button>
          <button
            id="admin-tab-clients"
            type="button"
            role="tab"
            tabIndex={activeTab === 'clients' ? 0 : -1}
            aria-selected={activeTab === 'clients'}
            aria-controls="admin-panel-clients"
            onClick={() => setActiveTab('clients')}
            onKeyDown={(e) => handleTabKeyDown(e, 'clients')}
            className={`${styles.tabBtn} ${activeTab === 'clients' ? styles.tabActive : ''}`}
          >
            {activeTab === 'clients' && (
              <m.span
                layoutId="adminTabPill"
                className={styles.tabPill}
                transition={{ type: 'spring', stiffness: 400, damping: 32 }}
              />
            )}
            <Users size={16} aria-hidden="true" style={{ position: 'relative', zIndex: 1 }} />
            <span style={{ position: 'relative', zIndex: 1 }}>Client Scopes &amp; Ledgers ({clients.length})</span>
          </button>
          <button
            id="admin-tab-accounts"
            type="button"
            role="tab"
            tabIndex={activeTab === 'accounts' ? 0 : -1}
            aria-selected={activeTab === 'accounts'}
            aria-controls="admin-panel-accounts"
            onClick={() => setActiveTab('accounts')}
            onKeyDown={(e) => handleTabKeyDown(e, 'accounts')}
            className={`${styles.tabBtn} ${activeTab === 'accounts' ? styles.tabActive : ''}`}
          >
            {activeTab === 'accounts' && (
              <m.span
                layoutId="adminTabPill"
                className={styles.tabPill}
                transition={{ type: 'spring', stiffness: 400, damping: 32 }}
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
            onClick={() => setActiveTab('messages')}
            onKeyDown={(e) => handleTabKeyDown(e, 'messages')}
            className={`${styles.tabBtn} ${activeTab === 'messages' ? styles.tabActive : ''}`}
          >
            {activeTab === 'messages' && (
              <m.span
                layoutId="adminTabPill"
                className={styles.tabPill}
                transition={{ type: 'spring', stiffness: 400, damping: 32 }}
              />
            )}
            <MessageSquare size={16} aria-hidden="true" style={{ position: 'relative', zIndex: 1 }} />
            <span style={{ position: 'relative', zIndex: 1 }}>Project Messages</span>
          </button>
          <button
            id="admin-tab-promos"
            type="button"
            role="tab"
            tabIndex={activeTab === 'promos' ? 0 : -1}
            aria-selected={activeTab === 'promos'}
            aria-controls="admin-panel-promos"
            onClick={() => setActiveTab('promos')}
            onKeyDown={(e) => handleTabKeyDown(e, 'promos')}
            className={`${styles.tabBtn} ${activeTab === 'promos' ? styles.tabActive : ''}`}
          >
            {activeTab === 'promos' && (
              <m.span
                layoutId="adminTabPill"
                className={styles.tabPill}
                transition={{ type: 'spring', stiffness: 400, damping: 32 }}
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
            onClick={() => setActiveTab('subscribers')}
            onKeyDown={(e) => handleTabKeyDown(e, 'subscribers')}
            className={`${styles.tabBtn} ${activeTab === 'subscribers' ? styles.tabActive : ''}`}
          >
            {activeTab === 'subscribers' && (
              <m.span
                layoutId="adminTabPill"
                className={styles.tabPill}
                transition={{ type: 'spring', stiffness: 400, damping: 32 }}
              />
            )}
            <Zap size={16} aria-hidden="true" style={{ position: 'relative', zIndex: 1 }} />
            <span style={{ position: 'relative', zIndex: 1 }}>Retriever Subscribers ({subscribers.length})</span>
          </button>
          <button
            id="admin-tab-leads"
            type="button"
            role="tab"
            tabIndex={activeTab === 'leads' ? 0 : -1}
            aria-selected={activeTab === 'leads'}
            aria-controls="admin-panel-leads"
            onClick={() => setActiveTab('leads')}
            onKeyDown={(e) => handleTabKeyDown(e, 'leads')}
            className={`${styles.tabBtn} ${activeTab === 'leads' ? styles.tabActive : ''}`}
          >
            {activeTab === 'leads' && (
              <m.span
                layoutId="adminTabPill"
                className={styles.tabPill}
                transition={{ type: 'spring', stiffness: 400, damping: 32 }}
              />
            )}
            <MessageSquare size={16} aria-hidden="true" style={{ position: 'relative', zIndex: 1 }} />
            <span style={{ position: 'relative', zIndex: 1 }}>Scoping Leads &amp; Chats ({intakeLeads.length})</span>
          </button>
        </nav>

        {actionMessage && (
          <div
            className={actionMessage.isError ? styles.errorMessageBanner : styles.messageBanner}
            role={actionMessage.isError ? 'alert' : 'status'}
          >
            <span className={styles.bannerContent}>
              {actionMessage.isError ? <ShieldAlert size={16} aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}
              <span>{actionMessage.text}</span>
            </span>
            <button
              type="button"
              className={styles.bannerDismissBtn}
              onClick={() => setActionMessage(null)}
              aria-label="Dismiss notification"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        )}

        <SectionErrorBoundary sectionName="Admin Control Center">
        {/* Tab 1: Autonomous Prospecting */}
        {activeTab === 'prospects' && (
          <div id="admin-panel-prospects" role="tabpanel" aria-labelledby="admin-tab-prospects">
            <OutreachQueueTab {...{ handleGenerateProspects, loadingLeads, fetchLeads, pendingLeads, approvedLeads, parsePitchFormats, editingPitchId, setEditingPitchId, editedPitchText, setEditedPitchText, handleDispatch }} />
          </div>
        )}

        {activeTab === 'clients' && (
          <div id="admin-panel-clients" role="tabpanel" aria-labelledby="admin-tab-clients">
            <ClientsLedgerTab
              {...{
                fetchClientScopes,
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
                actionLoadingCoId,
                handleChangeOrderAction,
                getAccessToken,
                setActionMessage,
                onOpenMessages: (scopeCode: string) => {
                  setMessageScopeFocus(scopeCode);
                  setActiveTab('messages');
                },
              }}
            />
          </div>
        )}

        {activeTab === 'accounts' && (
          <div id="admin-panel-accounts" role="tabpanel" aria-labelledby="admin-tab-accounts">
            <AccountsTab getAccessToken={getAccessToken} />
          </div>
        )}

        {activeTab === 'messages' && (
          <div id="admin-panel-messages" role="tabpanel" aria-labelledby="admin-tab-messages">
            <MessagesInboxTab getAccessToken={getAccessToken} initialScopeCode={messageScopeFocus} />
          </div>
        )}

        {activeTab === 'promos' && (
          <div id="admin-panel-promos" role="tabpanel" aria-labelledby="admin-tab-promos">
            <PromoCodesTab getAccessToken={getAccessToken} />
          </div>
        )}

        {activeTab === 'subscribers' && (
          <div id="admin-panel-subscribers" role="tabpanel" aria-labelledby="admin-tab-subscribers">
            <div className={styles.actionsBar}>
              <div className={styles.actionsLeft}>
                <button
                  type="button"
                  onClick={fetchSubscribers}
                  disabled={loadingSubscribers}
                  className={styles.secondaryBtn}
                >
                  <RefreshCw size={16} aria-hidden="true" />
                  <span>{loadingSubscribers ? 'Refreshing...' : 'Refresh Subscribers'}</span>
                </button>
              </div>

              <div className={styles.filterBar}>
                <label className={styles.searchWrap}>
                  <Search size={14} aria-hidden="true" />
                  <input
                    type="search"
                    className={styles.searchInput}
                    value={subscriberSearch}
                    onChange={(e) => setSubscriberSearch(e.target.value)}
                    placeholder="Search workspace, email, or tenant ID..."
                    aria-label="Search Retriever subscribers"
                  />
                </label>
                <div className={styles.filterChips} role="group" aria-label="Filter subscribers by status">
                  {(['all', 'paid', 'trial', 'expired'] as const).map((statusKey) => (
                    <button
                      key={statusKey}
                      type="button"
                      onClick={() => setSubscriberFilter(statusKey)}
                      className={`${styles.filterChip} ${subscriberFilter === statusKey ? styles.filterChipActive : ''}`}
                    >
                      {statusKey === 'all' ? 'All' : statusKey === 'paid' ? 'Paid' : statusKey === 'trial' ? 'Trial' : 'Expired'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {filteredSubscribers.length === 0 ? (
              <div className={styles.emptyState}>
                <Zap size={48} className={styles.emptyIcon} aria-hidden="true" />
                <h3 className={styles.emptyTitle}>
                  {subscribers.length === 0 ? 'No Retriever Subscribers Yet' : 'No Matching Subscribers'}
                </h3>
                <p className={styles.emptySubtitle}>
                  {subscribers.length === 0
                    ? 'Workspaces and paying subscribers from /rag and /rag/app will automatically appear here.'
                    : 'Try clearing your search or switching the status filter.'}
                </p>
              </div>
            ) : (
              <div className={styles.cardListStack}>
                {filteredSubscribers.map((sub) => {
                  const isPaid = sub.isPaidSubscription;
                  const isExp = sub.isExpired;
                  const tierBorderClass =
                    sub.planTier === 'business'
                      ? styles.tierBorderBusiness
                      : sub.planTier === 'pro'
                      ? styles.tierBorderPro
                      : styles.tierBorderStarter;
                  const tierPillClass =
                    sub.planTier === 'business'
                      ? styles.pillInfo
                      : sub.planTier === 'pro'
                      ? styles.pillSuccess
                      : styles.pillDraft;
                  const limit = Math.max(Number(sub.monthlyTokenLimit) || 1, 1);
                  const used = Math.max(Number(sub.tokensUsedThisMonth) || 0, 0);
                  const pct = Math.min(100, Math.round((used / limit) * 100));

                  return (
                    <div
                      key={sub.id || sub.tenantId}
                      className={`${styles.clientCard} ${tierBorderClass}`}
                    >
                      <div className={styles.cardHeader}>
                        <div>
                          <div className={styles.cardTitleRow}>
                            <span className={styles.cardTitleText}>{sub.workspaceName}</span>
                            <span className={tierPillClass} style={{ textTransform: 'uppercase' }}>
                              {sub.planTier}
                            </span>
                            <span className={isExp ? styles.pillDanger : isPaid ? styles.pillSuccess : styles.pillDraft}>
                              {isExp
                                ? 'Expired / Cancelled'
                                : isPaid
                                ? 'Paid Active'
                                : `${sub.trialDaysRemaining}d Trial Remaining`}
                            </span>
                          </div>
                          <div className={styles.cardSubMeta}>
                            Owner: <strong>{sub.ownerEmail}</strong> • Tenant: <code>{sub.tenantId}</code>
                          </div>
                        </div>

                        <a
                          href="https://admin.rag.prateeq.in"
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`${styles.secondaryBtn} ${styles.compactActionBtn}`}
                        >
                          <Zap size={13} aria-hidden="true" />
                          <span>Open Retriever Admin</span>
                        </a>
                      </div>

                      <div className={styles.metricsGrid}>
                        <div className={styles.metricBox}>
                          <span className={styles.metricLabel}>MONTHLY TOKENS ({pct}%)</span>
                          <strong>{used.toLocaleString()}</strong> / {Number(sub.monthlyTokenLimit).toLocaleString()}
                          <div className={styles.tokenProgressWrap} aria-hidden="true">
                            <div
                              className={`${styles.tokenProgressFill} ${pct >= 85 ? styles.tokenProgressFillWarn : ''}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                        <div className={styles.metricBox}>
                          <span className={styles.metricLabel}>RAZORPAY SUB ID</span>
                          <span className={styles.monoValue}>{sub.razorpaySubscriptionId || 'None (Free Trial)'}</span>
                        </div>
                        <div className={styles.metricBox}>
                          <span className={styles.metricLabel}>API KEY PROVISIONED</span>
                          <span className={sub.hasApiKey ? styles.statusTextSuccess : styles.statusTextDraft}>
                            {sub.hasApiKey ? '✓ Stored (ret_live_...)' : 'Pending Minting'}
                          </span>
                        </div>
                        <div className={styles.metricBox}>
                          <span className={styles.metricLabel}>JOINED</span>
                          <span>{sub.createdAt ? new Date(sub.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Unknown'}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 4: Scoping Leads & Copilot Chats */}
        {activeTab === 'leads' && (
          <div id="admin-panel-leads" role="tabpanel" aria-labelledby="admin-tab-leads">
            <IntakeLeadsTab {...{ fetchIntakeLeads, loadingIntakeLeads, intakeLeads, scopingTraces, setSelectedLeadForDrawer, setLeadPitchDraft, handleConvertLeadToScope }} />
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
                      <span className={styles.leadDetailLabel}>MODULES</span>
                      <span className={styles.leadDetailVal}>{(selectedLeadForDrawer.selected_features || []).length} active</span>
                    </div>
                    <div className={styles.leadDetailItem}>
                      <span className={styles.leadDetailLabel}>TIMELINE</span>
                      <span className={styles.leadDetailVal}>{selectedLeadForDrawer.timeline || '4-6 weeks'}</span>
                    </div>
                  </div>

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
