'use client';

import React, { useMemo, useState } from 'react';
import {
  RefreshCw,
  Mail,
  ExternalLink,
  CheckCircle2,
  Search,
  MessageSquare,
  FolderKanban,
  Lock,
  RotateCcw,
} from 'lucide-react';
import { ProjectFilesPanel } from '@/components/ProjectFiles/ProjectFilesPanel';
import { DiscoveryAdminEditor } from '@/components/admin/DiscoveryAdminEditor';
import styles from '@/app/admin/admin.module.css';

import {
  deriveOwnershipEdit,
  parseOwnershipJsonArray,
  GO_LIVE_CHECKLIST_FIELDS,
} from '@/lib/ownershipEditor';

import type { AdminInvoiceRecord, ClientRecord } from '@/app/admin/page';
import { FDE_PHASE_LABELS, type QaRevisionEntity } from '@/lib/clientOrder';

type ClientFilter = 'all' | 'fde' | 'quick' | 'pending_deposit' | 'active_delivery' | 'live' | 'has_co';

const isQuickServiceScope = (c: ClientRecord): boolean => {
  const baseLower = String(c.base_engine || '').toLowerCase();
  const metaEngine = String(c.metadata?.engineId || '').toLowerCase();
  return (
    baseLower.includes('quick service') ||
    metaEngine === 'quick_service' ||
    (Array.isArray(c.metadata?.quickServiceIds) && c.metadata.quickServiceIds.length > 0)
  );
};

const STAGE_LABEL_MAP: Record<string, string> = {
  architecture: 'Phase 1 · Architecture',
  engineering: 'Phase 2 · Engineering',
  staging: 'Phase 3 · Staging & QA',
  live: 'Phase 4 · Live',
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function ClientsLedgerTab(props: any) {
  const [qaNoteEdits, setQaNoteEdits] = useState<Record<string, string>>({});
  const [openFilesScopes, setOpenFilesScopes] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<ClientFilter>('all');

  const {
    fetchClientScopes,
    loadingClients = false,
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
    allotEdits = {},
    setAllotEdits,
    allottingScopeCode = null,
    handleAllotScope,
    qaRevisions = {},
    qaLoadingScopeCode = null,
    qaSavingId = null,
    fetchQaRevisions,
    handleUpdateQaRevision,
    savingScopeCode,
    handleSaveScopeAdmin,
    handleDiscardScopeEdits,
    actionLoadingCoId,
    handleChangeOrderAction,
    getAccessToken,
    setActionMessage,
    onOpenMessages,
  } = props;

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (clients as ClientRecord[]).filter((c) => {
      if (activeFilter === 'fde' && c.discovery?.mode !== 'fde') return false;
      if (activeFilter === 'quick' && !isQuickServiceScope(c)) return false;
      if (activeFilter === 'pending_deposit' && c.deposit_paid) return false;
      if (
        activeFilter === 'active_delivery' &&
        (c.delivery_stage === 'live' || !c.deposit_paid)
      ) {
        return false;
      }
      if (activeFilter === 'live' && c.delivery_stage !== 'live') return false;
      if (
        activeFilter === 'has_co' &&
        (!c.change_orders ||
          !c.change_orders.some(
            (co) => co.status === 'pending' || co.status === 'invoiced' || co.status === 'approved'
          ))
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        c.scope_code,
        c.company_name,
        c.client_email,
        c.email,
        c.base_engine,
        c.delivery_stage,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [clients, searchQuery, activeFilter]);

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const allClients = clients as ClientRecord[];
    const filteredScopeIds = new Set(filteredClients.map((c) => c.id).filter(Boolean));
    const scopeById = new Map(allClients.map((c) => [c.id, c]));
    const scopeByInvoiceId = new Map<string, ClientRecord>();
    for (const c of allClients) {
      for (const inv of c.invoices || []) {
        if (inv.id) scopeByInvoiceId.set(inv.id, c);
      }
    }
    return (allInvoices as AdminInvoiceRecord[]).filter((inv) => {
      const linkedScope = (inv.scope_id ? scopeById.get(inv.scope_id) : undefined) || scopeByInvoiceId.get(inv.id);
      if (activeFilter !== 'all') {
        if (!linkedScope?.id || !filteredScopeIds.has(linkedScope.id)) return false;
      }
      if (!q) return true;
      return [
        inv.invoice_number,
        inv.customer_email,
        inv.customer_name,
        inv.milestone_name,
        inv.payment_status,
        linkedScope?.scope_code,
        linkedScope?.company_name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [allInvoices, clients, filteredClients, searchQuery, activeFilter]);

  const paidInvoiceCount = useMemo(
    () => filteredInvoices.filter((inv) => inv.payment_status === 'paid').length,
    [filteredInvoices]
  );

  const isLedgerFiltered = activeFilter !== 'all' || Boolean(searchQuery.trim());

  return (
    <div>
      <div className={styles.actionsBar}>
        <div className={styles.actionsLeft}>
          <button
            type="button"
            onClick={() => void fetchClientScopes()}
            disabled={loadingClients}
            className={styles.secondaryBtn}
          >
            <RefreshCw size={16} aria-hidden="true" />
            <span>{loadingClients ? 'Refreshing...' : 'Refresh Client Scopes'}</span>
          </button>
        </div>

        <div className={styles.filterBar}>
          <label className={styles.searchWrap}>
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              className={styles.searchInput}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search scope code, company, email..."
              aria-label="Search client scopes"
            />
          </label>

          <div className={styles.filterChips} role="group" aria-label="Filter client scopes">
            {(
              [
                { id: 'all', label: `All (${clients.length})` },
                { id: 'fde', label: 'FDE' },
                { id: 'quick', label: 'Quick Service' },
                { id: 'pending_deposit', label: 'Pending Deposit' },
                { id: 'active_delivery', label: 'In Delivery' },
                { id: 'live', label: 'Live' },
                { id: 'has_co', label: 'Open COs' },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                aria-pressed={activeFilter === chip.id}
                onClick={() => setActiveFilter(chip.id)}
                className={`${styles.filterChip} ${activeFilter === chip.id ? styles.filterChipActive : ''}`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={styles.clientLedgerStack}>
        {filteredClients.length === 0 ? (
          <div className={styles.emptyState}>
            <FolderKanban size={40} className={styles.emptyIcon} aria-hidden="true" />
            <h3 className={styles.emptyTitle}>
              {clients.length === 0 ? 'No Active Client Scopes' : 'No Scopes Match This Filter'}
            </h3>
            <p className={styles.emptySubtitle}>
              {clients.length === 0
                ? 'No active client scopes found in Supabase database.'
                : 'Try clearing the search query or switching back to All scopes.'}
            </p>
          </div>
        ) : (
          filteredClients.map((c: ClientRecord) => {
            const currentStage = stageEdits[c.scope_code] || c.delivery_stage || 'architecture';
            const isThreePart = c.payment_structure === '40/30/30';
            const currentPayments = paymentEdits[c.scope_code] || {
              deposit_paid: Boolean(c.deposit_paid),
              beta_paid: Boolean(c.beta_paid),
              balance_paid: Boolean(c.balance_paid),
            };
            const currentMaintStatus =
              maintenanceEdits[c.scope_code] ?? c.maintenance_status ?? 'inactive';
            const currentDeliv = deliverableEdits[c.scope_code] || {
              staging_url: c.deliverables?.staging_url || '',
              production_url: c.deliverables?.production_url || '',
              github_repo: c.deliverables?.github_repo || '',
              figma_url: c.deliverables?.figma_url || '',
              ...(c.deliverables?.signoff_pdf_url
                ? { signoff_pdf_url: c.deliverables.signoff_pdf_url }
                : {}),
            };
            const checklist = c.onboarding_checklist || {};
            const notes = Object.entries(checklist).filter(
              ([k, v]) => k.endsWith('_note') && typeof v === 'string' && v.trim()
            );
            const currentOwnership = ownershipEdits[c.scope_code] || deriveOwnershipEdit(c);
            const decisionsError = parseOwnershipJsonArray(
              currentOwnership.architectureDecisions,
              'Architecture decisions'
            ).error;
            const registryError = parseOwnershipJsonArray(
              currentOwnership.serviceRegistry,
              'Service registry'
            ).error;
            const patchOwnership = (patch: Record<string, unknown>) =>
              setOwnershipEdits((prev: Record<string, typeof currentOwnership>) => ({
                ...prev,
                [c.scope_code]: { ...currentOwnership, ...patch },
              }));
            const currentAllot = allotEdits[c.scope_code] || {
              targetEmail: typeof c.client_email === 'string' ? c.client_email : '',
              validUntil: typeof c.valid_until === 'string' ? c.valid_until.slice(0, 10) : '',
            };
            const isSignedOrPaidForAllot = Boolean(
              c.signed_at ||
                (c.sow_hash && String(c.sow_hash).trim()) ||
                c.deposit_paid ||
                c.beta_paid ||
                c.balance_paid
            );
            const isAllotting = allottingScopeCode === c.scope_code;
            const hasUnsavedEdits = Boolean(
              stageEdits[c.scope_code] ||
                paymentEdits[c.scope_code] ||
                maintenanceEdits[c.scope_code] ||
                deliverableEdits[c.scope_code] ||
                ownershipEdits[c.scope_code]
            );
            const tierBorderClass =
              c.is_fully_paid || c.balance_paid
                ? styles.tierBorderPro
                : c.deposit_paid
                ? styles.tierBorderBusiness
                : styles.tierBorderStarter;

            return (
              <div key={c.id || c.scope_code} className={`${styles.clientCardWide} ${tierBorderClass}`}>
                <div className={styles.clientCardTop}>
                  <div className={styles.clientTitleGroup}>
                    <div className={styles.clientBadgeCluster}>
                      <h3 className={styles.leadName}>
                        #{c.scope_code} — {c.company_name || 'Client Project'}
                      </h3>
                      {c.discovery?.mode === 'fde' && (
                        <span className={styles.pillInfo}>
                          FDE · {FDE_PHASE_LABELS[c.discovery.phase]}
                        </span>
                      )}
                      {isQuickServiceScope(c) && (
                        <span className={styles.pillInfo}>Quick Sprint</span>
                      )}
                      {hasUnsavedEdits && <span className={styles.unsavedPill}>Unsaved Edits</span>}
                    </div>
                    <p className={styles.leadMeta}>
                      {c.base_engine || 'Custom Architecture'} •{' '}
                      {c.currency === 'USD'
                        ? `$${Number(c.total_cost_usd || 0).toLocaleString('en-US')}`
                        : `₹${Number(c.total_cost_inr || 0).toLocaleString('en-IN')}`}
                      {(() => {
                        const p = (c.metadata?.promoCode || c.metadata?.appliedPromoCode) as
                          | { code?: string }
                          | undefined;
                        return p?.code ? ` • Promo: ${p.code}` : '';
                      })()}
                    </p>
                    <div className={styles.emailBadge} style={{ marginBottom: 0 }}>
                      <Mail size={13} aria-hidden="true" /> {c.client_email || c.email || 'No email'}
                      {c.client_phone || c.phone ? ` • ${c.client_phone || c.phone}` : ''}
                    </div>
                  </div>

                  <div className={styles.clientBadgeCluster}>
                    <span className={styles.pillNeutral}>
                      {STAGE_LABEL_MAP[currentStage] || currentStage}
                    </span>
                    <span
                      className={
                        c.is_fully_paid || c.balance_paid
                          ? styles.pillSuccess
                          : c.deposit_paid
                          ? styles.pillInfo
                          : styles.pillDraft
                      }
                    >
                      {c.is_fully_paid || c.balance_paid
                        ? '✓ Fully Settled (100%)'
                        : isThreePart && c.beta_paid
                        ? 'Deposit + Beta Paid (70%)'
                        : c.deposit_paid
                        ? `Deposit Paid (${isThreePart ? '40%' : '50%'})`
                        : 'Pending Deposit'}
                    </span>
                    {onOpenMessages && (
                      <button
                        type="button"
                        onClick={() => onOpenMessages(c.scope_code)}
                        className={`${styles.secondaryBtn} ${styles.compactActionBtn}`}
                      >
                        <MessageSquare size={13} aria-hidden="true" />
                        <span>Messages</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className={styles.clientTwoCol}>
                  {/* Left Column: Delivery Stage, Payment Milestones, Deliverables & Retainer */}
                  <div className={styles.clientColStack}>
                    <div className={styles.clientSectionPanel}>
                      <div className={styles.clientSectionTitle}>
                        <span>Financial Milestones</span>
                        <span>{c.payment_structure || '50/50'}</span>
                      </div>
                      <div className={styles.milestoneToggleRow}>
                        <label className={styles.milestoneToggleLabel}>
                          <input
                            type="checkbox"
                            checked={currentPayments.deposit_paid}
                            onChange={(e) =>
                              setPaymentEdits((prev: Record<string, unknown>) => ({
                                ...prev,
                                [c.scope_code]: { ...currentPayments, deposit_paid: e.target.checked },
                              }))
                            }
                          />
                          <span>Deposit Paid ({isThreePart ? '40%' : '50%'})</span>
                        </label>
                        {isThreePart && (
                          <label className={styles.milestoneToggleLabel}>
                            <input
                              type="checkbox"
                              checked={Boolean(currentPayments.beta_paid)}
                              onChange={(e) =>
                                setPaymentEdits((prev: Record<string, unknown>) => ({
                                  ...prev,
                                  [c.scope_code]: { ...currentPayments, beta_paid: e.target.checked },
                                }))
                              }
                            />
                            <span>Staging Beta Paid (30%)</span>
                          </label>
                        )}
                        <label className={styles.milestoneToggleLabel}>
                          <input
                            type="checkbox"
                            checked={currentPayments.balance_paid}
                            onChange={(e) =>
                              setPaymentEdits((prev: Record<string, unknown>) => ({
                                ...prev,
                                [c.scope_code]: { ...currentPayments, balance_paid: e.target.checked },
                              }))
                            }
                          />
                          <span>Balance Paid ({isThreePart ? '30%' : '50%'})</span>
                        </label>
                      </div>
                    </div>

                    <div className={styles.clientSectionPanel}>
                      <div className={styles.clientSectionTitle}>
                        <span>Delivery &amp; Environment Links</span>
                      </div>
                      <label className={styles.fieldLabel}>
                        Delivery Stage:
                        <select
                          className={styles.fieldSelect}
                          value={currentStage}
                          onChange={(e) =>
                            setStageEdits((prev: Record<string, unknown>) => ({
                              ...prev,
                              [c.scope_code]: e.target.value,
                            }))
                          }
                        >
                          <option value="architecture">Phase 1: Architecture Blueprint</option>
                          <option value="engineering">Phase 2: Core Engineering</option>
                          <option value="staging">Phase 3: Staging &amp; QA</option>
                          <option value="live">Phase 4: Live in Production</option>
                        </select>
                      </label>

                      <div className={styles.urlRow}>
                        <span className={styles.urlTag}>STAGING</span>
                        <input
                          type="url"
                          className={styles.urlInput}
                          placeholder="Staging Preview URL (https://...)"
                          aria-label="Staging Preview URL"
                          value={currentDeliv.staging_url}
                          onChange={(e) =>
                            setDeliverableEdits((prev: Record<string, unknown>) => ({
                              ...prev,
                              [c.scope_code]: { ...currentDeliv, staging_url: e.target.value },
                            }))
                          }
                        />
                        {currentDeliv.staging_url && (
                          <a
                            href={currentDeliv.staging_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.urlOpenBtn}
                            title="Open Staging URL"
                            aria-label="Open Staging URL"
                          >
                            <ExternalLink size={14} />
                          </a>
                        )}
                      </div>

                      <div className={styles.urlRow}>
                        <span className={styles.urlTag}>PROD</span>
                        <input
                          type="url"
                          className={styles.urlInput}
                          placeholder="Production Live URL (https://...)"
                          aria-label="Production Live URL"
                          value={currentDeliv.production_url}
                          onChange={(e) =>
                            setDeliverableEdits((prev: Record<string, unknown>) => ({
                              ...prev,
                              [c.scope_code]: { ...currentDeliv, production_url: e.target.value },
                            }))
                          }
                        />
                        {currentDeliv.production_url && (
                          <a
                            href={currentDeliv.production_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.urlOpenBtn}
                            title="Open Production URL"
                            aria-label="Open Production URL"
                          >
                            <ExternalLink size={14} />
                          </a>
                        )}
                      </div>

                      <div className={styles.urlRow}>
                        <span className={styles.urlTag}>GITHUB</span>
                        <input
                          type="url"
                          className={styles.urlInput}
                          placeholder="GitHub Repo URL (https://github.com/...)"
                          aria-label="GitHub Repo URL"
                          value={currentDeliv.github_repo}
                          onChange={(e) =>
                            setDeliverableEdits((prev: Record<string, unknown>) => ({
                              ...prev,
                              [c.scope_code]: { ...currentDeliv, github_repo: e.target.value },
                            }))
                          }
                        />
                        {currentDeliv.github_repo && (
                          <a
                            href={currentDeliv.github_repo}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.urlOpenBtn}
                            title="Open GitHub Repo"
                            aria-label="Open GitHub Repo"
                          >
                            <ExternalLink size={14} />
                          </a>
                        )}
                      </div>

                      <div className={styles.urlRow}>
                        <span className={styles.urlTag}>FIGMA</span>
                        <input
                          type="url"
                          className={styles.urlInput}
                          placeholder="Figma Specs URL (https://figma.com/...)"
                          aria-label="Figma Specs URL"
                          value={currentDeliv.figma_url}
                          onChange={(e) =>
                            setDeliverableEdits((prev: Record<string, unknown>) => ({
                              ...prev,
                              [c.scope_code]: { ...currentDeliv, figma_url: e.target.value },
                            }))
                          }
                        />
                        {currentDeliv.figma_url && (
                          <a
                            href={currentDeliv.figma_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.urlOpenBtn}
                            title="Open Figma Specs"
                            aria-label="Open Figma Specs"
                          >
                            <ExternalLink size={14} />
                          </a>
                        )}
                      </div>
                    </div>

                    <div className={styles.clientSectionPanel}>
                      <div className={styles.retainerHeader}>
                        <span className={styles.retainerName}>
                          Care Retainer: {c.maintenance_plan || 'Self-Managed'}
                        </span>
                        <span
                          className={
                            currentMaintStatus === 'active'
                              ? styles.pillSuccess
                              : currentMaintStatus === 'paused'
                              ? styles.pillDraft
                              : currentMaintStatus === 'cancelled'
                              ? styles.pillDanger
                              : styles.pillNeutral
                          }
                        >
                          {currentMaintStatus === 'active'
                            ? 'Active'
                            : currentMaintStatus === 'paused'
                            ? 'Paused'
                            : currentMaintStatus === 'cancelled'
                            ? '✕ Cancelled'
                            : 'Inactive'}
                        </span>
                      </div>
                      {c.maintenance_subscription_id && (
                        <div className={styles.retainerSubMeta}>
                          Sub ID: {c.maintenance_subscription_id}
                          {c.maintenance_current_period_end
                            ? ` • Renews: ${new Date(c.maintenance_current_period_end).toLocaleDateString()}`
                            : ''}
                        </div>
                      )}
                      <label className={styles.fieldLabel}>
                        Retainer Status Override:
                        <select
                          className={styles.fieldSelect}
                          value={currentMaintStatus}
                          onChange={(e) =>
                            setMaintenanceEdits((prev: Record<string, unknown>) => ({
                              ...prev,
                              [c.scope_code]: e.target.value,
                            }))
                          }
                        >
                          <option value="inactive">Inactive / Unsubscribed</option>
                          <option value="active">Active (Paid Retainer)</option>
                          <option value="paused">Paused</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                      </label>
                    </div>
                  </div>

                  {/* Right Column: Allotment, Notes, Accordions, Change Orders & Invoices */}
                  <div className={styles.clientColStack}>
                    {/* Allot / Send Invite Inline Form (collapsed to status line when locked) */}
                    {isSignedOrPaidForAllot ? (
                      <div className={styles.allotLockedBar}>
                        <span className={styles.allotTitle} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <Lock size={13} aria-hidden="true" /> Allotment locked
                        </span>
                        <span className={styles.ownershipHint}>
                          Signed/paid scope ({c.client_email || c.email || 'assigned'}) cannot be re-allotted
                        </span>
                      </div>
                    ) : (
                      <div className={styles.allotBox} style={{ marginBottom: 0 }}>
                        <div className={styles.allotHeaderRow}>
                          <span className={styles.allotTitle}>Allot / Send Invite</span>
                        </div>
                        <div className={styles.allotGrid}>
                          <label className={styles.ownershipField}>
                            Allot target email
                            <input
                              type="email"
                              className={styles.ownershipInput}
                              placeholder="client@company.com"
                              disabled={isAllotting}
                              value={currentAllot.targetEmail}
                              onChange={(e) =>
                                setAllotEdits?.(
                                  (prev: Record<string, { targetEmail: string; validUntil: string }>) => ({
                                    ...prev,
                                    [c.scope_code]: { ...currentAllot, targetEmail: e.target.value },
                                  })
                                )
                              }
                            />
                          </label>
                          <label className={styles.ownershipField}>
                            Allotment valid until (optional)
                            <input
                              type="date"
                              className={styles.ownershipInput}
                              disabled={isAllotting}
                              value={currentAllot.validUntil}
                              onChange={(e) =>
                                setAllotEdits?.(
                                  (prev: Record<string, { targetEmail: string; validUntil: string }>) => ({
                                    ...prev,
                                    [c.scope_code]: { ...currentAllot, validUntil: e.target.value },
                                  })
                                )
                              }
                            />
                          </label>
                          <button
                            type="button"
                            className={styles.secondaryBtn}
                            disabled={
                              isAllotting ||
                              !currentAllot.targetEmail.trim() ||
                              !handleAllotScope
                            }
                            onClick={() => handleAllotScope?.(c)}
                          >
                            <Mail size={14} aria-hidden="true" />
                            <span>{isAllotting ? 'Allotting...' : 'Allot / Send Invite'}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {notes.length > 0 && (
                      <details className={styles.ownershipDetails}>
                        <summary className={styles.ownershipSummary}>
                          Client Onboarding Links &amp; Notes ({notes.length})
                        </summary>
                        <div className={styles.ownershipBody}>
                          {notes.map(([k, v]) => (
                            <p key={k} className={styles.onboardingNoteItem}>
                              <strong>{k.replace('_note', '')}:</strong> {String(v)}
                            </p>
                          ))}
                        </div>
                      </details>
                    )}

                    <div className={styles.accordionGroup}>
                      {/* Ownership, Architecture & Go-Live Editor */}
                      <details className={styles.ownershipDetails}>
                        <summary className={styles.ownershipSummary}>
                          Ownership, Architecture &amp; Go-Live
                        </summary>
                        <div className={styles.ownershipBody}>
                          <label className={styles.ownershipField}>
                            Architecture decisions (JSON array)
                            <span className={styles.ownershipHint}>
                              layer · choice · rationale · est_monthly_cost
                            </span>
                            <textarea
                              className={styles.ownershipTextarea}
                              rows={5}
                              value={currentOwnership.architectureDecisions}
                              placeholder={
                                '[{"layer":"Frontend & Hosting","choice":"Next.js on Vercel","rationale":"...","est_monthly_cost":"free tier – low monthly"}]'
                              }
                              onChange={(e) => patchOwnership({ architectureDecisions: e.target.value })}
                            />
                            {decisionsError && (
                              <span className={styles.ownershipError} role="alert">
                                {decisionsError}
                              </span>
                            )}
                          </label>

                          <label className={styles.ownershipField}>
                            Service &amp; ownership registry (JSON array)
                            <span className={styles.ownershipHint}>
                              service · provider · owner_email · plan_tier · access_status
                            </span>
                            <textarea
                              className={styles.ownershipTextarea}
                              rows={5}
                              value={currentOwnership.serviceRegistry}
                              placeholder={
                                '[{"service":"Domain","provider":"Cloudflare","owner_email":"ops@acme.com","plan_tier":"Free","access_status":"client_owned"}]'
                              }
                              onChange={(e) => patchOwnership({ serviceRegistry: e.target.value })}
                            />
                            {registryError && (
                              <span className={styles.ownershipError} role="alert">
                                {registryError}
                              </span>
                            )}
                          </label>

                          <label className={styles.ownershipField}>
                            Environment variable names (one per line, never secret values)
                            <textarea
                              className={styles.ownershipTextarea}
                              rows={3}
                              value={currentOwnership.envVarNames}
                              placeholder={'NEXT_PUBLIC_SUPABASE_URL\nRETRIEVER_API_URL'}
                              onChange={(e) => patchOwnership({ envVarNames: e.target.value })}
                            />
                          </label>

                          <label className={styles.ownershipField}>
                            Secret rotation notes
                            <textarea
                              className={styles.ownershipTextarea}
                              rows={2}
                              value={currentOwnership.rotationNotes}
                              onChange={(e) => patchOwnership({ rotationNotes: e.target.value })}
                            />
                          </label>

                          <div className={styles.ownershipGridTwo}>
                            <label className={styles.ownershipField}>
                              Warranty ends
                              <input
                                type="date"
                                className={styles.ownershipInput}
                                value={currentOwnership.warrantyEndsAt}
                                onChange={(e) => patchOwnership({ warrantyEndsAt: e.target.value })}
                              />
                            </label>
                            <label className={styles.ownershipField}>
                              Quote valid until
                              <input
                                type="date"
                                className={styles.ownershipInput}
                                value={currentOwnership.validUntil}
                                onChange={(e) =>
                                  patchOwnership({ validUntil: e.target.value, validUntilDirty: true })
                                }
                              />
                            </label>
                          </div>

                          <div className={styles.ownershipGridTwo}>
                            <label className={styles.ownershipField}>
                              Sprint blocker status
                              <select
                                className={styles.ownershipInput}
                                value={currentOwnership.blockerState}
                                onChange={(e) => {
                                  const nextState = e.target.value as
                                    | 'clear'
                                    | 'waiting_on_client'
                                    | 'waiting_on_third_party';
                                  patchOwnership({
                                    blockerState: nextState,
                                    ...(nextState === 'clear' ? { blockerReason: '' } : {}),
                                  });
                                }}
                              >
                                <option value="clear">Clear (On Track)</option>
                                <option value="waiting_on_client">Waiting on Client Action</option>
                                <option value="waiting_on_third_party">Waiting on 3rd-Party / KYC</option>
                              </select>
                            </label>
                            <label className={styles.ownershipField}>
                              Blocker reason
                              <input
                                type="text"
                                className={styles.ownershipInput}
                                maxLength={500}
                                disabled={currentOwnership.blockerState === 'clear'}
                                value={currentOwnership.blockerReason}
                                placeholder="e.g. Awaiting domain registrar invite or KYC approval"
                                onChange={(e) => patchOwnership({ blockerReason: e.target.value })}
                              />
                            </label>
                          </div>

                          <div className={styles.ownershipGridTwo}>
                            <label className={styles.ownershipField}>
                              Last backup check
                              <input
                                type="text"
                                className={styles.ownershipInput}
                                value={currentOwnership.careLogLastBackup}
                                onChange={(e) => patchOwnership({ careLogLastBackup: e.target.value })}
                              />
                            </label>
                            <label className={styles.ownershipField}>
                              Last dependency audit
                              <input
                                type="text"
                                className={styles.ownershipInput}
                                value={currentOwnership.careLogLastDependencyAudit}
                                onChange={(e) =>
                                  patchOwnership({ careLogLastDependencyAudit: e.target.value })
                                }
                              />
                            </label>
                            <label className={styles.ownershipField}>
                              Uptime note
                              <input
                                type="text"
                                className={styles.ownershipInput}
                                value={currentOwnership.careLogUptimeNote}
                                onChange={(e) => patchOwnership({ careLogUptimeNote: e.target.value })}
                              />
                            </label>
                          </div>

                          <fieldset className={styles.ownershipChecklist}>
                            <legend className={styles.ownershipField}>DNS-safe go-live checklist</legend>
                            {GO_LIVE_CHECKLIST_FIELDS.map((field) => (
                              <label key={field.key} className={styles.ownershipCheckItem}>
                                <input
                                  type="checkbox"
                                  checked={Boolean(currentOwnership.goLiveChecklist[field.key])}
                                  onChange={(e) =>
                                    patchOwnership({
                                      goLiveChecklist: {
                                        ...currentOwnership.goLiveChecklist,
                                        [field.key]: e.target.checked,
                                      },
                                    })
                                  }
                                />
                                <span>{field.label}</span>
                              </label>
                            ))}
                          </fieldset>
                        </div>
                      </details>

                      {/* Staging QA & Revisions Triage */}
                      {(() => {
                        const scopeRevisions: QaRevisionEntity[] = Array.isArray(qaRevisions[c.scope_code])
                          ? qaRevisions[c.scope_code]
                          : [];
                        const hasLoadedQa = Array.isArray(qaRevisions[c.scope_code]);
                        const isLoadingQa = qaLoadingScopeCode === c.scope_code;

                        return (
                          <details
                            className={styles.ownershipDetails}
                            onToggle={(e) => {
                              if (
                                (e.currentTarget as HTMLDetailsElement).open &&
                                !hasLoadedQa &&
                                fetchQaRevisions
                              ) {
                                fetchQaRevisions(c.scope_code);
                              }
                            }}
                          >
                            <summary className={styles.ownershipSummary}>
                              Staging QA &amp; Revisions{hasLoadedQa ? ` (${scopeRevisions.length})` : ''}
                            </summary>
                            <div className={styles.ownershipBody}>
                              <div className={styles.qaAdminHeaderRow}>
                                <span className={styles.ownershipHint}>
                                  Review client staging feedback, record developer notes, and mark fixes ready for verification.
                                </span>
                                {fetchQaRevisions && (
                                  <button
                                    type="button"
                                    className={styles.secondaryBtn}
                                    onClick={() => fetchQaRevisions(c.scope_code)}
                                    disabled={isLoadingQa}
                                  >
                                    <RefreshCw size={13} aria-hidden="true" />
                                    <span>
                                      {isLoadingQa ? 'Loading...' : hasLoadedQa ? 'Refresh QA' : 'Load QA'}
                                    </span>
                                  </button>
                                )}
                              </div>

                              {isLoadingQa && !hasLoadedQa ? (
                                <p className={styles.ownershipHint}>Loading QA revisions...</p>
                              ) : scopeRevisions.length === 0 ? (
                                <p className={styles.ownershipHint}>
                                  {hasLoadedQa
                                    ? 'No QA revisions logged for this scope.'
                                    : 'Expand or click Load QA to view staging revisions.'}
                                </p>
                              ) : (
                                <div className={styles.qaAdminList}>
                                  {scopeRevisions.map((rev) => {
                                    const currentAdminNote = qaNoteEdits[rev.id] ?? rev.admin_note ?? '';
                                    const isSavingRev = qaSavingId === rev.id;
                                    return (
                                      <div key={rev.id} className={styles.qaAdminCard}>
                                        <div className={styles.qaAdminTopRow}>
                                          <strong className={styles.qaAdminTitle}>
                                            Round #{rev.round_number} · {rev.area}
                                          </strong>
                                          <span
                                            className={
                                              rev.status === 'verified'
                                                ? styles.pillSuccess
                                                : rev.status === 'fixed'
                                                ? styles.pillInfo
                                                : rev.status === 'in_progress'
                                                ? styles.pillDraft
                                                : styles.pillNeutral
                                            }
                                            style={{ textTransform: 'uppercase' }}
                                          >
                                            {rev.status.replace('_', ' ')}
                                          </span>
                                        </div>
                                        <p className={styles.qaAdminDesc}>{rev.description}</p>
                                        {rev.reference_url && /^https?:\/\//i.test(rev.reference_url) && (
                                          <a
                                            href={rev.reference_url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className={styles.qaAdminRefLink}
                                          >
                                            <ExternalLink size={12} aria-hidden="true" /> {rev.reference_url}
                                          </a>
                                        )}
                                        {rev.client_note && (
                                          <p className={styles.qaAdminClientNote}>
                                            <strong>Client note:</strong> {rev.client_note}
                                          </p>
                                        )}
                                        <label className={styles.ownershipField}>
                                          Developer admin note
                                          <input
                                            type="text"
                                            className={styles.ownershipInput}
                                            maxLength={1000}
                                            value={currentAdminNote}
                                            placeholder="Note on fix or investigation..."
                                            onChange={(e) =>
                                              setQaNoteEdits((prev) => ({
                                                ...prev,
                                                [rev.id]: e.target.value,
                                              }))
                                            }
                                          />
                                        </label>
                                        <div className={styles.qaAdminActions}>
                                          <button
                                            type="button"
                                            className={styles.secondaryBtn}
                                            disabled={isSavingRev || !handleUpdateQaRevision}
                                            onClick={() =>
                                              handleUpdateQaRevision?.(
                                                c.scope_code,
                                                rev.id,
                                                'in_progress',
                                                currentAdminNote
                                              )
                                            }
                                          >
                                            In Progress
                                          </button>
                                          <button
                                            type="button"
                                            className={styles.approveBtn}
                                            disabled={isSavingRev || !handleUpdateQaRevision}
                                            onClick={() =>
                                              handleUpdateQaRevision?.(
                                                c.scope_code,
                                                rev.id,
                                                'fixed',
                                                currentAdminNote
                                              )
                                            }
                                          >
                                            Mark Fixed
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </details>
                        );
                      })()}

                      {getAccessToken && c.scope_code && (
                        <details
                          className={styles.ownershipDetails}
                          onToggle={(e) => {
                            if ((e.currentTarget as HTMLDetailsElement).open) {
                              setOpenFilesScopes((prev) => ({ ...prev, [c.scope_code]: true }));
                            }
                          }}
                        >
                          <summary className={styles.ownershipSummary}>
                            Client Files{typeof c.file_count === 'number' ? ` (${c.file_count})` : ''}
                          </summary>
                          <div className={styles.ownershipBody}>
                            {openFilesScopes[c.scope_code] ? (
                              <ProjectFilesPanel
                                scopeCode={c.scope_code}
                                getAccessToken={getAccessToken}
                                heading="Client Files & Deliverables"
                                viewerRole="admin"
                              />
                            ) : (
                              <p className={styles.ownershipHint}>Expand to load uploaded client files.</p>
                            )}
                          </div>
                        </details>
                      )}
                    </div>

                    {/* Phase 2 Change Orders Section */}
                    {c.change_orders && c.change_orders.length > 0 && (
                      <div className={styles.changeOrderSection}>
                        <p className={styles.onboardingNotesTitle}>
                          Phase 2 Change Orders ({c.change_orders.length}):
                        </p>
                        <div className={styles.qaAdminList}>
                          {c.change_orders.map((co) => {
                            const isPending = co.status === 'pending' || co.status === 'invoiced';
                            const isApproved = co.status === 'approved';
                            const isPaid = co.status === 'paid';
                            const isRejected = co.status === 'rejected';

                            return (
                              <div key={co.id} className={styles.changeOrderCard}>
                                <div className={styles.changeOrderTop}>
                                  <span className={styles.changeOrderCode}>#{co.change_order_number}</span>
                                  <span
                                    className={
                                      isPaid
                                        ? styles.pillSuccess
                                        : isApproved
                                        ? styles.pillInfo
                                        : isRejected
                                        ? styles.pillDanger
                                        : styles.pillDraft
                                    }
                                    style={{ textTransform: 'uppercase' }}
                                  >
                                    {co.status}
                                  </span>
                                </div>
                                <div className={styles.changeOrderDesc}>
                                  {co.added_features?.length > 0 && (
                                    <span>+{co.added_features.join(', ')} • </span>
                                  )}
                                  {co.removed_features?.length > 0 && (
                                    <span>-{co.removed_features.join(', ')} • </span>
                                  )}
                                  <strong>
                                    {c.currency === 'USD'
                                      ? `${Number(co.price_delta_usd || 0) >= 0 ? '+' : '-'}$${Math.abs(
                                          Number(co.price_delta_usd || 0)
                                        ).toLocaleString('en-US')}`
                                      : `${Number(co.price_delta_inr || 0) >= 0 ? '+' : '-'}₹${Math.abs(
                                          Number(co.price_delta_inr || 0)
                                        ).toLocaleString('en-IN')}`}
                                  </strong>
                                  {co.timeline_impact && ` (${co.timeline_impact})`}
                                </div>
                                {isPending && (
                                  <div className={styles.coActionsRow}>
                                    <button
                                      type="button"
                                      onClick={() => handleChangeOrderAction(co.id, 'approve')}
                                      disabled={actionLoadingCoId === co.id}
                                      className={`${styles.coActionBtn} ${styles.coApproveBtn}`}
                                    >
                                      ✓ Approve
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleChangeOrderAction(co.id, 'mark_paid')}
                                      disabled={actionLoadingCoId === co.id}
                                      className={`${styles.coActionBtn} ${styles.coSettleBtn}`}
                                    >
                                      Mark Settled &amp; Merge
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleChangeOrderAction(co.id, 'reject')}
                                      disabled={actionLoadingCoId === co.id}
                                      className={`${styles.coActionBtn} ${styles.coRejectBtn}`}
                                    >
                                      ✕ Reject
                                    </button>
                                  </div>
                                )}
                                {isApproved && (
                                  <div className={styles.coActionsRow}>
                                    <button
                                      type="button"
                                      onClick={() => handleChangeOrderAction(co.id, 'mark_paid')}
                                      disabled={actionLoadingCoId === co.id}
                                      className={`${styles.coActionBtn} ${styles.coSettleBtn}`}
                                    >
                                      Mark Settled &amp; Merge
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Compact jump link to Master Commercial Invoice Ledger */}
                    {c.invoices && c.invoices.length > 0 && (
                      <div className={styles.invoiceLedgerJumpRow}>
                        <span>
                          {c.invoices.length} {c.invoices.length === 1 ? 'invoice' : 'invoices'} issued
                        </span>
                        {allInvoices && allInvoices.length > 0 && (
                          <a
                            href="#master-invoice-ledger"
                            className={styles.invoiceLedgerJumpLink}
                            onClick={() => setSearchQuery(c.scope_code)}
                          >
                            View in Master Ledger
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {getAccessToken && (
                  <DiscoveryAdminEditor
                    key={`${c.scope_code}:${c.discovery?.updated_at || ''}:${c.discovery?.pilot_scope_code || ''}`}
                    scope={c}
                    getAccessToken={getAccessToken}
                    onSaved={fetchClientScopes}
                    onStatusMessage={(msg) => setActionMessage?.(msg)}
                  />
                )}

                <div className={styles.clientCardFooter}>
                  <span className={styles.ownershipHint}>
                    {c.signed_at
                      ? `Signed ${new Date(c.signed_at).toLocaleDateString()}`
                      : `Created ${new Date(c.created_at).toLocaleDateString()}`}
                    {hasUnsavedEdits ? ' • Unsaved changes' : ''}
                  </span>
                  <div className={styles.clientCardFooterActions}>
                    {hasUnsavedEdits && handleDiscardScopeEdits && (
                      <button
                        type="button"
                        onClick={() => handleDiscardScopeEdits(c.scope_code)}
                        disabled={savingScopeCode === c.scope_code}
                        className={`${styles.secondaryBtn} ${styles.compactActionBtn}`}
                      >
                        <RotateCcw size={13} aria-hidden="true" />
                        <span>Discard</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleSaveScopeAdmin(c)}
                      disabled={savingScopeCode === c.scope_code}
                      className={styles.approveBtn}
                    >
                      <CheckCircle2 size={14} aria-hidden="true" />{' '}
                      {savingScopeCode === c.scope_code ? 'Saving...' : 'Save Stage & Deliverables'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Master Commercial Invoice Ledger */}
      {allInvoices && allInvoices.length > 0 && (
        <div id="master-invoice-ledger" className={styles.ledgerSection}>
          <div className={styles.ledgerHeaderRow}>
            <h4 className={styles.ledgerTitle}>
              <span>
                Master Commercial Invoice Ledger ({filteredInvoices.length}
                {isLedgerFiltered ? ` of ${allInvoices.length}` : ''})
              </span>
            </h4>
            <div className={styles.clientBadgeCluster}>
              <span className={styles.pillSuccess}>{paidInvoiceCount} Paid</span>
              <span className={styles.pillDraft}>
                {filteredInvoices.length - paidInvoiceCount} Pending
              </span>
            </div>
          </div>
          <div className={styles.tableWrapper}>
            <table className={styles.ledgerTable}>
              <thead>
                <tr>
                  <th scope="col">Invoice #</th>
                  <th scope="col">Customer / Email</th>
                  <th scope="col">Milestone / Purpose</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Status</th>
                  <th scope="col">Date</th>
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className={styles.emptyTableCell}>
                      No invoices match the current search or filter.
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv: AdminInvoiceRecord) => (
                    <tr key={inv.id}>
                      <td className={styles.ledgerInvoiceCode}>{inv.invoice_number}</td>
                      <td>{inv.customer_email || inv.customer_name || 'Client'}</td>
                      <td>{inv.milestone_name || 'Standard Milestone'}</td>
                      <td className={styles.ledgerAmountCell}>
                        {inv.currency} {Number(inv.amount || 0).toLocaleString()}
                      </td>
                      <td>
                        <span
                          className={inv.payment_status === 'paid' ? styles.pillSuccess : styles.pillDraft}
                          style={{ textTransform: 'uppercase' }}
                        >
                          {inv.payment_status || 'issued'}
                        </span>
                      </td>
                      <td className={styles.ledgerDateCell}>
                        {new Date(inv.created_at).toLocaleDateString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
