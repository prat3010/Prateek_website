'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Flag,
  Newspaper,
  RefreshCw,
  Rocket,
  StickyNote,
} from 'lucide-react';
import { toast } from 'sonner';
import type { ClientScope } from '@/lib/clientOrder';
import dashboardStyles from '@/app/dashboard/dashboard.module.css';
import styles from './ProjectUpdatesPanel.module.css';

interface ProjectEvent {
  id: string;
  scope_id: string;
  event_type: 'shipped' | 'milestone' | 'decision' | 'blocker' | 'note';
  title: string;
  body: string;
  author_email: string;
  visible_to_client: boolean;
  created_at: string;
}

interface MilestoneApproval {
  id: string;
  scope_id: string;
  milestone_key: 'architecture' | 'staging' | 'final';
  delivery_stage: string;
  checklist: Record<string, boolean>;
  approved_by_email: string;
  notes: string;
  approved_at: string;
}

interface ProjectUpdatesPanelProps {
  scopes: ClientScope[];
  getAccessToken: () => Promise<string | null>;
  initialScopeCode?: string | null;
  selectedScopeCode?: string | null;
  onSelectScopeCode?: (scopeCode: string) => void;
}

const EVENT_META: Record<
  ProjectEvent['event_type'],
  { label: string; icon: React.ComponentType<{ size?: number }> }
> = {
  shipped: { label: 'Shipped', icon: Rocket },
  milestone: { label: 'Milestone', icon: Flag },
  decision: { label: 'Decision', icon: CheckCircle2 },
  blocker: { label: 'Blocker', icon: AlertTriangle },
  note: { label: 'Note', icon: StickyNote },
};

const CHECKLISTS: Record<
  MilestoneApproval['milestone_key'],
  { label: string; description: string; items: string[] }
> = {
  architecture: {
    label: 'Architecture sign-off',
    description: 'Confirm the technical blueprint before engineering starts.',
    items: ['Architecture and data model reviewed', 'Scope, timeline, and milestones confirmed'],
  },
  staging: {
    label: 'Staging review sign-off',
    description: 'Confirm the beta build is ready for final QA.',
    items: ['Staging build reviewed', 'Core flows tested', 'No blocking issues remain'],
  },
  final: {
    label: 'Final handover sign-off',
    description: 'Confirm deliverables and handover are accepted.',
    items: ['Final QA completed', 'Deliverables and handover reviewed', 'Production cutover approved'],
  },
};

function currentMilestone(scope: ClientScope | undefined): MilestoneApproval['milestone_key'] {
  if (!scope) return 'architecture';
  if (scope.is_fully_paid || scope.delivery_stage === 'live') return 'final';
  if (scope.beta_paid || scope.delivery_stage === 'staging') return 'staging';
  return 'architecture';
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ProjectUpdatesPanel({
  scopes,
  getAccessToken,
  initialScopeCode,
  selectedScopeCode: controlledScopeCode,
  onSelectScopeCode,
}: ProjectUpdatesPanelProps) {
  const [internalScopeCode, setInternalScopeCode] = useState(
    initialScopeCode || scopes[0]?.scope_code || ''
  );
  const selectedScopeCode = controlledScopeCode ?? internalScopeCode;
  const setSelectedScopeCode = (code: string) => {
    setInternalScopeCode(code);
    onSelectScopeCode?.(code);
  };
  const currentScope = scopes.find((scope) => scope.scope_code === selectedScopeCode) || scopes[0];
  const activeScopeCode = currentScope?.scope_code || '';

  const [events, setEvents] = useState<ProjectEvent[]>([]);
  const [approvals, setApprovals] = useState<MilestoneApproval[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState('');
  const [trackedScopeCode, setTrackedScopeCode] = useState(activeScopeCode);

  if (trackedScopeCode !== activeScopeCode) {
    setTrackedScopeCode(activeScopeCode);
    setChecked({});
    setNotes('');
  }

  const milestoneKey = currentMilestone(currentScope);
  const checklist = CHECKLISTS[milestoneKey];
  const existingApproval = approvals.find((row) => row.milestone_key === milestoneKey) || null;
  const allChecked = checklist.items.every((item) => checked[item]);

  const load = useCallback(
    async (scopeCode: string) => {
      if (!scopeCode) return;
      setIsLoading(true);
      setError(null);
      try {
        const token = await getAccessToken();
        if (!token) {
          setError('Sign in again to view project updates.');
          return;
        }
        const headers = { Authorization: `Bearer ${token}` };
        const [eventsRes, approvalsRes] = await Promise.all([
          fetch(`/api/events?scopeCode=${encodeURIComponent(scopeCode)}`, { headers }),
          fetch(`/api/milestone-approvals?scopeCode=${encodeURIComponent(scopeCode)}`, { headers }),
        ]);
        const eventsData = await eventsRes.json().catch(() => null);
        const approvalsData = await approvalsRes.json().catch(() => null);
        if (!eventsRes.ok) {
          setError(eventsData?.error || 'Could not load the build log.');
          return;
        }
        if (!approvalsRes.ok) {
          setError(approvalsData?.error || 'Could not load milestone approvals.');
          return;
        }
        setEvents(Array.isArray(eventsData?.events) ? eventsData.events : []);
        setApprovals(Array.isArray(approvalsData?.approvals) ? approvalsData.approvals : []);
      } catch {
        setError('Network error while loading project updates.');
      } finally {
        setIsLoading(false);
      }
    },
    [getAccessToken]
  );

  useEffect(() => {
    if (activeScopeCode) {
      void Promise.resolve().then(() => load(activeScopeCode));
    }
  }, [activeScopeCode, load]);

  const handleApprove = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeScopeCode || !currentScope || existingApproval || isApproving || !allChecked) return;

    setIsApproving(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        toast.error('Sign in again to approve this milestone.');
        return;
      }
      const res = await fetch('/api/milestone-approvals', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          scopeCode: activeScopeCode,
          milestoneKey,
          checklist: Object.fromEntries(checklist.items.map((item) => [item, true])),
          notes,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error || 'Milestone approval could not be recorded.');
        return;
      }
      toast.success('Milestone approval recorded.');
      setChecked({});
      setNotes('');
      await load(activeScopeCode);
    } catch {
      toast.error('Network error while recording approval.');
    } finally {
      setIsApproving(false);
    }
  };

  const sortedEvents = useMemo(
    () => [...events].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [events]
  );

  if (scopes.length === 0) {
    return (
      <div className={styles.empty}>
        <Newspaper size={42} />
        <h3>No project updates yet</h3>
        <p>Once you have an active scope, the build log and milestone sign-off appear here.</p>
      </div>
    );
  }

  return (
    <div className={styles.wrapper}>
      <div className={styles.toolbar}>
        <div>
          <h2 className={styles.title}>Project updates</h2>
          <p className={styles.subtitle}>
            A written feed of what shipped, what changed, and what needs your sign-off.
          </p>
        </div>
        <div className={styles.toolbarActions}>
          {scopes.length > 1 && (
            <label className={dashboardStyles.scopePicker}>
              <span>Project</span>
              <select
                value={activeScopeCode}
                onChange={(event) => {
                  setSelectedScopeCode(event.target.value);
                  setChecked({});
                  setNotes('');
                }}
              >
                {scopes.map((scope) => (
                  <option key={scope.scope_code} value={scope.scope_code}>
                    {scope.company_name} · {scope.scope_code}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            className={dashboardStyles.refreshBtn}
            onClick={() => void load(activeScopeCode)}
            disabled={isLoading}
          >
            <RefreshCw size={15} className={isLoading ? styles.spinning : undefined} aria-hidden="true" />
            <span>{isLoading ? 'Refreshing…' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      <div className={styles.grid}>
        <section className={styles.feedCard} aria-labelledby="build-log-heading">
          <h3 id="build-log-heading" className={styles.cardTitle}>
            <Newspaper size={17} /> Build log
          </h3>
          {sortedEvents.length === 0 ? (
            <p className={styles.muted}>
              No entries yet. Your operator posts shipped work, decisions, and blockers here.
            </p>
          ) : (
            <ol className={styles.feed}>
              {sortedEvents.map((entry) => {
                const meta = EVENT_META[entry.event_type] || EVENT_META.note;
                const Icon = meta.icon;
                return (
                  <li key={entry.id} className={styles.feedItem}>
                    <span
                      className={`${styles.eventIcon} ${styles[`event_${entry.event_type}`] || ''}`}
                      aria-hidden="true"
                    >
                      <Icon size={15} />
                    </span>
                    <div className={styles.feedBody}>
                      <div className={styles.feedMeta}>
                        <span className={styles.eventLabel}>{meta.label}</span>
                        <span>{formatTimestamp(entry.created_at)}</span>
                      </div>
                      <strong className={styles.feedTitle}>{entry.title}</strong>
                      {entry.body && <p className={styles.feedText}>{entry.body}</p>}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <section className={styles.approvalCard} aria-labelledby="approval-heading">
          <h3 id="approval-heading" className={styles.cardTitle}>
            <ClipboardCheck size={17} /> Milestone sign-off
          </h3>
          <div className={styles.stageBadge}>{checklist.label}</div>
          <p className={styles.muted}>{checklist.description}</p>

          {existingApproval ? (
            <div className={styles.approvedBox}>
              <CheckCircle2 size={18} />
              <div>
                <strong>Approved</strong>
                <span>
                  {formatTimestamp(existingApproval.approved_at)} ·{' '}
                  {existingApproval.approved_by_email}
                </span>
                {existingApproval.notes && <p>{existingApproval.notes}</p>}
              </div>
            </div>
          ) : (
            <form onSubmit={handleApprove} className={styles.approvalForm}>
              <ul className={styles.checklist}>
                {checklist.items.map((item) => (
                  <li key={item}>
                    <label className={styles.checkRow}>
                      <input
                        type="checkbox"
                        checked={Boolean(checked[item])}
                        onChange={(event) =>
                          setChecked((prev) => ({ ...prev, [item]: event.target.checked }))
                        }
                      />
                      <span>{item}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <label className={styles.notesLabel}>
                <span>Notes (optional)</span>
                <textarea
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  rows={3}
                  maxLength={2000}
                  placeholder="Anything the next milestone should account for?"
                />
              </label>
              <button type="submit" className={styles.approveBtn} disabled={!allChecked || isApproving}>
                <CheckCircle2 size={15} />
                <span>{isApproving ? 'Recording...' : 'Approve milestone'}</span>
              </button>
              <p className={styles.disclaimer}>
                Approval records acceptance. It does not change payment flags; invoices settle only
                through the signed Razorpay webhook.
              </p>
            </form>
          )}

          {approvals.length > 0 && (
            <div className={styles.history}>
              <h4>Approval history</h4>
              <ul>
                {approvals.map((approval) => (
                  <li key={approval.id}>
                    <span>{CHECKLISTS[approval.milestone_key]?.label || approval.milestone_key}</span>
                    <span>{formatTimestamp(approval.approved_at)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
