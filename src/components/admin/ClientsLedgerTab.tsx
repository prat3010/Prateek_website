'use client';

import React from 'react';
import {
  RefreshCw,
  Mail,
  ExternalLink,
  CheckCircle2,
} from 'lucide-react';
import styles from '@/app/admin/admin.module.css';

import {
  deriveOwnershipEdit,
  parseOwnershipJsonArray,
  GO_LIVE_CHECKLIST_FIELDS,
} from '@/lib/ownershipEditor';

import type { AdminInvoiceRecord, ClientRecord } from '@/app/admin/page';
import type { QaRevisionEntity } from '@/lib/clientOrder';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function ClientsLedgerTab(props: any) {
  const [qaNoteEdits, setQaNoteEdits] = React.useState<Record<string, string>>({});
  const {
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
    actionLoadingCoId,
    handleChangeOrderAction,
  } = props;
  return (
          <div>
            <div className={styles.actionsBar}>
              <button type="button" onClick={fetchClientScopes} className={styles.secondaryBtn}>
                <RefreshCw size={16} aria-hidden="true" />
                <span>Refresh Client Scopes</span>
              </button>
            </div>
            <div className={styles.queueGrid}>
              {clients.length === 0 ? (
                <div className={styles.emptyState}>
                  <p>No active client scopes found in Supabase database.</p>
                </div>
              ) : (
                clients.map((c: ClientRecord) => {
                  const currentStage = stageEdits[c.scope_code] || c.delivery_stage || 'architecture';
                  const isThreePart = c.payment_structure === '40/30/30';
                  const currentPayments = paymentEdits[c.scope_code] || {
                    deposit_paid: Boolean(c.deposit_paid),
                    beta_paid: Boolean(c.beta_paid),
                    balance_paid: Boolean(c.balance_paid),
                  };
                  const currentMaintStatus = maintenanceEdits[c.scope_code] ?? c.maintenance_status ?? 'inactive';
                  const currentDeliv = deliverableEdits[c.scope_code] || {
                    staging_url: c.deliverables?.staging_url || '',
                    production_url: c.deliverables?.production_url || '',
                    github_repo: c.deliverables?.github_repo || '',
                    figma_url: c.deliverables?.figma_url || '',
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
                    targetEmail: '',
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

                  return (
                    <div key={c.id || c.scope_code} className={styles.card}>
                      <div className={styles.cardHeader}>
                        <div>
                          <h3 className={styles.leadName}>
                            #{c.scope_code} — {c.company_name || 'Client Project'}
                          </h3>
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
                        </div>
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
                      </div>

                      <div className={styles.emailBadge}>
                        <Mail size={14} /> {c.client_email || c.email || 'No email'}
                        {(c.client_phone || c.phone) ? ` • ${c.client_phone || c.phone}` : ''}
                      </div>

                      {/* Allot / Send Invite Inline Form */}
                      <div className={styles.allotBox}>
                        <div className={styles.allotHeaderRow}>
                          <span className={styles.allotTitle}>Allot / Send Invite</span>
                          {isSignedOrPaidForAllot && (
                            <span className={styles.ownershipHint}>
                              Locked (signed/paid scopes cannot be re-allotted)
                            </span>
                          )}
                        </div>
                        <div className={styles.allotGrid}>
                          <label className={styles.ownershipField}>
                            Allot target email
                            <input
                              type="email"
                              className={styles.ownershipInput}
                              placeholder="client@company.com"
                              disabled={isSignedOrPaidForAllot || isAllotting}
                              value={currentAllot.targetEmail}
                              onChange={e =>
                                setAllotEdits?.((prev: Record<string, { targetEmail: string; validUntil: string }>) => ({
                                  ...prev,
                                  [c.scope_code]: { ...currentAllot, targetEmail: e.target.value },
                                }))
                              }
                            />
                          </label>
                          <label className={styles.ownershipField}>
                            Allotment valid until (optional)
                            <input
                              type="date"
                              className={styles.ownershipInput}
                              disabled={isSignedOrPaidForAllot || isAllotting}
                              value={currentAllot.validUntil}
                              onChange={e =>
                                setAllotEdits?.((prev: Record<string, { targetEmail: string; validUntil: string }>) => ({
                                  ...prev,
                                  [c.scope_code]: { ...currentAllot, validUntil: e.target.value },
                                }))
                              }
                            />
                          </label>
                          <button
                            type="button"
                            className={styles.secondaryBtn}
                            disabled={
                              isSignedOrPaidForAllot ||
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

                      {/* Financial Milestones Override */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', marginBottom: '0.6rem', padding: '0.5rem 0.75rem', background: 'var(--surface-elevated)', borderRadius: '6px', fontSize: '0.8rem', border: '1px solid var(--surface-glass-border)' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', color: 'var(--color-text)' }}>
                          <input
                            type="checkbox"
                            checked={currentPayments.deposit_paid}
                            onChange={e =>
                              setPaymentEdits((prev: Record<string, unknown>) => ({
                                ...prev,
                                [c.scope_code]: { ...currentPayments, deposit_paid: e.target.checked },
                              }))
                            }
                          />
                          <span>Deposit Paid ({isThreePart ? '40%' : '50%'})</span>
                        </label>
                        {isThreePart && (
                          <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', color: 'var(--color-text)' }}>
                            <input
                              type="checkbox"
                              checked={Boolean(currentPayments.beta_paid)}
                              onChange={e =>
                                setPaymentEdits((prev: Record<string, unknown>) => ({
                                  ...prev,
                                  [c.scope_code]: { ...currentPayments, beta_paid: e.target.checked },
                                }))
                              }
                            />
                            <span>Staging Beta Paid (30%)</span>
                          </label>
                        )}
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', color: 'var(--color-text)' }}>
                          <input
                            type="checkbox"
                            checked={currentPayments.balance_paid}
                            onChange={e =>
                              setPaymentEdits((prev: Record<string, unknown>) => ({
                                ...prev,
                                [c.scope_code]: { ...currentPayments, balance_paid: e.target.checked },
                              }))
                            }
                          />
                          <span>Balance Paid ({isThreePart ? '30%' : '50%'})</span>
                        </label>
                      </div>

                      {/* Maintenance Retainer State */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginBottom: '0.6rem', padding: '0.55rem 0.75rem', background: 'var(--surface-elevated)', borderRadius: '6px', border: '1px solid var(--surface-glass-border)', fontSize: '0.8rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
                          <span style={{ fontWeight: 700, color: 'var(--color-text)' }}>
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
                            {currentMaintStatus === 'active' ? 'Active' : currentMaintStatus === 'paused' ? 'Paused' : currentMaintStatus === 'cancelled' ? '✕ Cancelled' : 'Inactive'}
                          </span>
                        </div>
                        {c.maintenance_subscription_id && (
                          <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', fontFamily: 'monospace' }}>
                            Sub ID: {c.maintenance_subscription_id}
                            {c.maintenance_current_period_end ? ` • Renews: ${new Date(c.maintenance_current_period_end).toLocaleDateString()}` : ''}
                          </div>
                        )}
                        <label style={{ fontSize: '0.75rem', fontWeight: 600, marginTop: '0.2rem' }}>
                          Retainer Status Override:
                          <select
                            value={currentMaintStatus}
                            onChange={e =>
                              setMaintenanceEdits((prev: Record<string, unknown>) => ({ ...prev, [c.scope_code]: e.target.value }))
                            }
                            style={{
                              width: '100%',
                              marginTop: '0.2rem',
                              padding: '0.35rem',
                              borderRadius: '5px',
                              border: '1px solid var(--surface-glass-border)',
                              background: 'var(--surface-card)',
                              color: 'var(--color-text)',
                              fontSize: '0.75rem',
                            }}
                          >
                            <option value="inactive">Inactive / Unsubscribed</option>
                            <option value="active">Active (Paid Retainer)</option>
                            <option value="paused">Paused</option>
                            <option value="cancelled">Cancelled</option>
                          </select>
                        </label>
                      </div>

                      {notes.length > 0 && (
                        <div className={styles.pitchBox} style={{ marginTop: '0.5rem' }}>
                          <p style={{ fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>
                            Client Onboarding Links &amp; Notes:
                          </p>
                          {notes.map(([k, v]) => (
                            <p key={k} style={{ fontSize: '0.75rem', margin: '0.15rem 0', color: 'var(--color-text-muted)' }}>
                              <strong>{k.replace('_note', '')}:</strong> {String(v)}
                            </p>
                          ))}
                        </div>
                      )}

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.75rem' }}>
                        <label style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                          Delivery Stage:
                          <select
                            value={currentStage}
                            onChange={e =>
                              setStageEdits((prev: Record<string, unknown>) => ({ ...prev, [c.scope_code]: e.target.value }))
                            }
                            style={{
                              width: '100%',
                              marginTop: '0.25rem',
                              padding: '0.4rem',
                              borderRadius: '6px',
                              border: '1px solid var(--surface-glass-border)',
                              background: 'var(--surface-card)',
                              color: 'var(--color-text)',
                            }}
                          >
                            <option value="architecture">Phase 1: Architecture Blueprint</option>
                            <option value="engineering">Phase 2: Core Engineering</option>
                            <option value="staging">Phase 3: Staging &amp; QA</option>
                            <option value="live">Phase 4: Live in Production</option>
                          </select>
                        </label>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <input
                            type="url"
                            placeholder="Staging Preview URL (https://...)"
                            value={currentDeliv.staging_url}
                            onChange={e =>
                              setDeliverableEdits((prev: Record<string, unknown>) => ({
                                ...prev,
                                [c.scope_code]: { ...currentDeliv, staging_url: e.target.value },
                              }))
                            }
                            style={{
                              flex: 1,
                              padding: '0.4rem 0.6rem',
                              fontSize: '0.8rem',
                              borderRadius: '6px',
                              border: '1px solid var(--surface-glass-border)',
                              background: 'var(--surface-card)',
                              color: 'var(--color-text)',
                            }}
                          />
                          {currentDeliv.staging_url && (
                            <a
                              href={currentDeliv.staging_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={styles.linkIcon}
                              title="Open Staging URL"
                              style={{ padding: '4px' }}
                            >
                              <ExternalLink size={16} />
                            </a>
                          )}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <input
                            type="url"
                            placeholder="Production Live URL (https://...)"
                            value={currentDeliv.production_url}
                            onChange={e =>
                              setDeliverableEdits((prev: Record<string, unknown>) => ({
                                ...prev,
                                [c.scope_code]: { ...currentDeliv, production_url: e.target.value },
                              }))
                            }
                            style={{
                              flex: 1,
                              padding: '0.4rem 0.6rem',
                              fontSize: '0.8rem',
                              borderRadius: '6px',
                              border: '1px solid var(--surface-glass-border)',
                              background: 'var(--surface-card)',
                              color: 'var(--color-text)',
                            }}
                          />
                          {currentDeliv.production_url && (
                            <a
                              href={currentDeliv.production_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={styles.linkIcon}
                              title="Open Production URL"
                              style={{ padding: '4px' }}
                            >
                              <ExternalLink size={16} />
                            </a>
                          )}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <input
                            type="url"
                            placeholder="GitHub Repo URL (https://github.com/...)"
                            value={currentDeliv.github_repo}
                            onChange={e =>
                              setDeliverableEdits((prev: Record<string, unknown>) => ({
                                ...prev,
                                [c.scope_code]: { ...currentDeliv, github_repo: e.target.value },
                              }))
                            }
                            style={{
                              flex: 1,
                              padding: '0.4rem 0.6rem',
                              fontSize: '0.8rem',
                              borderRadius: '6px',
                              border: '1px solid var(--surface-glass-border)',
                              background: 'var(--surface-card)',
                              color: 'var(--color-text)',
                            }}
                          />
                          {currentDeliv.github_repo && (
                            <a
                              href={currentDeliv.github_repo}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={styles.linkIcon}
                              title="Open GitHub Repo"
                              style={{ padding: '4px' }}
                            >
                              <ExternalLink size={16} />
                            </a>
                          )}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <input
                            type="url"
                            placeholder="Figma Specs URL (https://figma.com/...)"
                            value={currentDeliv.figma_url}
                            onChange={e =>
                              setDeliverableEdits((prev: Record<string, unknown>) => ({
                                ...prev,
                                [c.scope_code]: { ...currentDeliv, figma_url: e.target.value },
                              }))
                            }
                            style={{
                              flex: 1,
                              padding: '0.4rem 0.6rem',
                              fontSize: '0.8rem',
                              borderRadius: '6px',
                              border: '1px solid var(--surface-glass-border)',
                              background: 'var(--surface-card)',
                              color: 'var(--color-text)',
                            }}
                          />
                          {currentDeliv.figma_url && (
                            <a
                              href={currentDeliv.figma_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={styles.linkIcon}
                              title="Open Figma Specs"
                              style={{ padding: '4px' }}
                            >
                              <ExternalLink size={16} />
                            </a>
                          )}
                        </div>
                      </div>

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
                              placeholder={'[{"layer":"Frontend & Hosting","choice":"Next.js on Vercel","rationale":"...","est_monthly_cost":"free tier – low monthly"}]'}
                              onChange={e => patchOwnership({ architectureDecisions: e.target.value })}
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
                              placeholder={'[{"service":"Domain","provider":"Cloudflare","owner_email":"ops@acme.com","plan_tier":"Free","access_status":"client_owned"}]'}
                              onChange={e => patchOwnership({ serviceRegistry: e.target.value })}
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
                              onChange={e => patchOwnership({ envVarNames: e.target.value })}
                            />
                          </label>

                          <label className={styles.ownershipField}>
                            Secret rotation notes
                            <textarea
                              className={styles.ownershipTextarea}
                              rows={2}
                              value={currentOwnership.rotationNotes}
                              onChange={e => patchOwnership({ rotationNotes: e.target.value })}
                            />
                          </label>

                          <div className={styles.ownershipGridTwo}>
                            <label className={styles.ownershipField}>
                              Warranty ends
                              <input
                                type="date"
                                className={styles.ownershipInput}
                                value={currentOwnership.warrantyEndsAt}
                                onChange={e => patchOwnership({ warrantyEndsAt: e.target.value })}
                              />
                            </label>
                            <label className={styles.ownershipField}>
                              Quote valid until
                              <input
                                type="date"
                                className={styles.ownershipInput}
                                value={currentOwnership.validUntil}
                                onChange={e => patchOwnership({ validUntil: e.target.value, validUntilDirty: true })}
                              />
                            </label>
                          </div>

                          <div className={styles.ownershipGridTwo}>
                            <label className={styles.ownershipField}>
                              Sprint blocker status
                              <select
                                className={styles.ownershipInput}
                                value={currentOwnership.blockerState}
                                onChange={e => {
                                  const nextState = e.target.value as 'clear' | 'waiting_on_client' | 'waiting_on_third_party';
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
                                onChange={e => patchOwnership({ blockerReason: e.target.value })}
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
                                onChange={e => patchOwnership({ careLogLastBackup: e.target.value })}
                              />
                            </label>
                            <label className={styles.ownershipField}>
                              Last dependency audit
                              <input
                                type="text"
                                className={styles.ownershipInput}
                                value={currentOwnership.careLogLastDependencyAudit}
                                onChange={e => patchOwnership({ careLogLastDependencyAudit: e.target.value })}
                              />
                            </label>
                            <label className={styles.ownershipField}>
                              Uptime note
                              <input
                                type="text"
                                className={styles.ownershipInput}
                                value={currentOwnership.careLogUptimeNote}
                                onChange={e => patchOwnership({ careLogUptimeNote: e.target.value })}
                              />
                            </label>
                          </div>

                          <fieldset className={styles.ownershipChecklist}>
                            <legend className={styles.ownershipField}>DNS-safe go-live checklist</legend>
                            {GO_LIVE_CHECKLIST_FIELDS.map(field => (
                              <label key={field.key} className={styles.ownershipCheckItem}>
                                <input
                                  type="checkbox"
                                  checked={Boolean(currentOwnership.goLiveChecklist[field.key])}
                                  onChange={e =>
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
                            onToggle={e => {
                              if ((e.currentTarget as HTMLDetailsElement).open && !hasLoadedQa && fetchQaRevisions) {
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
                                    <span>{isLoadingQa ? 'Loading...' : hasLoadedQa ? 'Refresh QA' : 'Load QA'}</span>
                                  </button>
                                )}
                              </div>

                              {isLoadingQa && !hasLoadedQa ? (
                                <p className={styles.ownershipHint}>Loading QA revisions...</p>
                              ) : scopeRevisions.length === 0 ? (
                                <p className={styles.ownershipHint}>
                                  {hasLoadedQa ? 'No QA revisions logged for this scope.' : 'Expand or click Load QA to view staging revisions.'}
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
                                            onChange={e =>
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

                      {/* Phase 2 Change Orders Section */}
                      {c.change_orders && c.change_orders.length > 0 && (
                        <div style={{ marginTop: '0.85rem', borderTop: '1px dashed var(--surface-glass-border)', paddingTop: '0.65rem' }}>
                          <p style={{ fontSize: '0.8rem', fontWeight: 700, margin: '0 0 0.5rem 0', color: 'var(--color-text)' }}>
                            Phase 2 Change Orders ({c.change_orders.length}):
                          </p>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                            {c.change_orders.map(co => {
                              const isPending = co.status === 'pending' || co.status === 'invoiced';
                              const isApproved = co.status === 'approved';
                              const isPaid = co.status === 'paid';
                              const isRejected = co.status === 'rejected';

                              return (
                                <div
                                  key={co.id}
                                  style={{
                                    background: 'var(--surface-elevated)',
                                    border: '1px solid var(--surface-glass-border)',
                                    borderRadius: '6px',
                                    padding: '0.5rem 0.65rem',
                                    fontSize: '0.78rem',
                                  }}
                                >
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                                    <span style={{ fontWeight: 700, fontFamily: 'monospace' }}>#{co.change_order_number}</span>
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
                                  <div style={{ color: 'var(--color-text-muted)', fontSize: '0.74rem' }}>
                                    {co.added_features?.length > 0 && <span>+{co.added_features.join(', ')} • </span>}
                                    {co.removed_features?.length > 0 && <span>-{co.removed_features.join(', ')} • </span>}
                                    <strong>
                                      {c.currency === 'USD'
                                        ? `${Number(co.price_delta_usd || 0) >= 0 ? '+' : '-'}$${Math.abs(Number(co.price_delta_usd || 0)).toLocaleString('en-US')}`
                                        : `${Number(co.price_delta_inr || 0) >= 0 ? '+' : '-'}₹${Math.abs(Number(co.price_delta_inr || 0)).toLocaleString('en-IN')}`}
                                    </strong>
                                    {co.timeline_impact && ` (${co.timeline_impact})`}
                                  </div>
                                  {isPending && (
                                    <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.4rem', flexWrap: 'wrap' }}>
                                      <button
                                        type="button"
                                        onClick={() => handleChangeOrderAction(co.id, 'approve')}
                                        disabled={actionLoadingCoId === co.id}
                                        style={{
                                          padding: '3px 8px',
                                          fontSize: '0.72rem',
                                          borderRadius: '4px',
                                          border: 'none',
                                          background: '#38bdf8',
                                          color: '#000',
                                          fontWeight: 700,
                                          cursor: 'pointer',
                                        }}
                                      >
                                        ✓ Approve
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleChangeOrderAction(co.id, 'mark_paid')}
                                        disabled={actionLoadingCoId === co.id}
                                        style={{
                                          padding: '3px 8px',
                                          fontSize: '0.72rem',
                                          borderRadius: '4px',
                                          border: 'none',
                                          background: '#22c55e',
                                          color: '#000',
                                          fontWeight: 700,
                                          cursor: 'pointer',
                                        }}
                                      >
                                        Mark Settled &amp; Merge
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleChangeOrderAction(co.id, 'reject')}
                                        disabled={actionLoadingCoId === co.id}
                                        style={{
                                          padding: '3px 8px',
                                          fontSize: '0.72rem',
                                          borderRadius: '4px',
                                          border: 'none',
                                          background: 'rgba(239, 68, 68, 0.2)',
                                          color: '#ef4444',
                                          fontWeight: 600,
                                          cursor: 'pointer',
                                        }}
                                      >
                                        ✕ Reject
                                      </button>
                                    </div>
                                  )}
                                  {isApproved && (
                                    <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.4rem' }}>
                                      <button
                                        type="button"
                                        onClick={() => handleChangeOrderAction(co.id, 'mark_paid')}
                                        disabled={actionLoadingCoId === co.id}
                                        style={{
                                          padding: '3px 8px',
                                          fontSize: '0.72rem',
                                          borderRadius: '4px',
                                          border: 'none',
                                          background: '#22c55e',
                                          color: '#000',
                                          fontWeight: 700,
                                          cursor: 'pointer',
                                        }}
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

                      {/* Invoices Ledger Summary */}
                      {c.invoices && c.invoices.length > 0 && (
                        <div style={{ marginTop: '0.65rem', borderTop: '1px dashed var(--surface-glass-border)', paddingTop: '0.5rem' }}>
                          <p style={{ fontSize: '0.75rem', fontWeight: 600, margin: '0 0 0.35rem 0', color: 'var(--color-text-muted)' }}>
                            Issued Invoices ({c.invoices.length}):
                          </p>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                            {c.invoices.map((inv: AdminInvoiceRecord) => (
                              <div
                                key={inv.id}
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  fontSize: '0.72rem',
                                  background: 'var(--surface-elevated)',
                                  padding: '0.35rem 0.5rem',
                                  borderRadius: '4px',
                                }}
                              >
                                <span>
                                  <code>{inv.invoice_number}</code> ({inv.milestone_name})
                                </span>
                                <span className={inv.payment_status === 'paid' ? styles.statusTextSuccess : styles.statusTextDraft}>
                                  {inv.currency} {Number(inv.amount || 0).toLocaleString()} [{inv.payment_status.toUpperCase()}]
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className={styles.cardFooter} style={{ marginTop: '0.75rem' }}>
                        <button
                          type="button"
                          onClick={() => handleSaveScopeAdmin(c)}
                          disabled={savingScopeCode === c.scope_code}
                          className={styles.approveBtn}
                        >
                          <CheckCircle2 size={14} aria-hidden="true" />{' '}
                          {savingScopeCode === c.scope_code
                            ? 'Saving...'
                            : 'Save Stage & Deliverables'}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Master Commercial Invoice Ledger */}
            {allInvoices && allInvoices.length > 0 && (
              <div style={{ marginTop: '2.5rem' }}>
                <h4 style={{ color: 'var(--color-text)', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1.05rem', marginBottom: '0.85rem' }}>
                  <span>Master Commercial Invoice Ledger ({allInvoices.length})</span>
                </h4>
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
                      {allInvoices.map((inv: AdminInvoiceRecord) => (
                        <tr key={inv.id}>
                          <td className={styles.ledgerInvoiceCode}>{inv.invoice_number}</td>
                          <td>{inv.customer_email || inv.customer_name || 'Client'}</td>
                          <td>{inv.milestone_name || 'Standard Milestone'}</td>
                          <td style={{ fontWeight: 600 }}>{inv.currency} {Number(inv.amount || 0).toLocaleString()}</td>
                          <td>
                            <span
                              className={inv.payment_status === 'paid' ? styles.pillSuccess : styles.pillDraft}
                              style={{ textTransform: 'uppercase' }}
                            >
                              {inv.payment_status || 'issued'}
                            </span>
                          </td>
                          <td style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>
                            {new Date(inv.created_at).toLocaleDateString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
  );
}
