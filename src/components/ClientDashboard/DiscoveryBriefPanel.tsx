'use client';

import React, { useState } from 'react';
import { CheckCircle2, Download, ExternalLink, Lock, Plus, Compass } from 'lucide-react';
import {
  FDE_PHASES,
  FDE_PHASE_LABELS,
  type ClientScope,
  type DiscoveryBrief,
} from '@/lib/clientOrder';
import styles from './DiscoveryBriefPanel.module.css';

interface DiscoveryBriefPanelProps {
  scope: ClientScope;
  readOnly?: boolean;
  onSaveDiscovery?: (updated: DiscoveryBrief) => Promise<boolean>;
  onNavigateOnboarding?: () => void;
}

function buildBriefMarkdown(scope: ClientScope, d: DiscoveryBrief): string {
  const lines: string[] = [
    `# Problem Brief & Diagnosis — ${scope.company_name} (#${scope.scope_code})`,
    '',
    `- **Phase:** ${FDE_PHASE_LABELS[d.phase]}`,
    `- **Status:** ${d.status}`,
    ...(d.pilot_scope_code ? [`- **Linked Pilot Scope:** ${d.pilot_scope_code}`] : []),
    '',
    '## Submitted Symptom Brief',
    `**What's stuck:** ${d.problem_statement}`,
    '',
    `**Current workflow:** ${d.current_workflow}`,
    ...(d.desired_outcome ? ['', `**Desired outcome:** ${d.desired_outcome}`] : []),
    ...(d.evidence_links?.length
      ? ['', '**Evidence links:**', ...d.evidence_links.map((l) => `- ${l}`)]
      : []),
  ];

  if (d.diagnosis_summary || d.root_cause) {
    lines.push('', '## Diagnosis & Root Cause');
    if (d.diagnosis_summary) lines.push(d.diagnosis_summary);
    if (d.root_cause) lines.push('', `**Root cause:** ${d.root_cause}`);
  }
  if (d.systems.length > 0) {
    lines.push('', '## Systems & Access');
    d.systems.forEach((s) =>
      lines.push(`- **${s.name}** (${s.kind}) — Owner: ${s.owner || 'TBD'} · Status: ${s.access_status} · Integration: ${s.integration}${s.notes ? ` — ${s.notes}` : ''}`)
    );
  }
  if (d.stakeholders.length > 0) {
    lines.push('', '## Stakeholders');
    d.stakeholders.forEach((s) => lines.push(`- **${s.name}** — ${s.role} (${s.authority})`));
  }
  if (d.options?.length) {
    lines.push('', '## Options Evaluated');
    d.options.forEach((o) =>
      lines.push(`- **${o.label}** (effort: ${o.effort}, risk: ${o.risk}): ${o.approach}`)
    );
  }
  if (d.success_metrics.length > 0) {
    lines.push('', '## Success Metrics');
    d.success_metrics.forEach((m) =>
      lines.push(`- **${m.metric}:** ${m.baseline} → ${m.target}`)
    );
  }
  if (d.pilot_recommendation) {
    const pr = d.pilot_recommendation;
    lines.push('', '## Pilot Recommendation');
    lines.push(`- **Decision:** ${pr.decision}`);
    lines.push(`- **Summary:** ${pr.summary}`);
    if (pr.estimated_duration) lines.push(`- **Duration:** ${pr.estimated_duration}`);
    if (pr.estimated_price_range) lines.push(`- **Estimate:** ${pr.estimated_price_range}`);
    if (pr.acceptance_criteria?.length) {
      lines.push('', '**Acceptance criteria:**', ...pr.acceptance_criteria.map((c) => `- ${c}`));
    }
  }
  if (d.unknowns.length) lines.push('', '## Unknowns', ...d.unknowns.map((u) => `- ${u}`));
  if (d.assumptions.length) lines.push('', '## Assumptions', ...d.assumptions.map((a) => `- ${a}`));
  if (d.out_of_scope.length) lines.push('', '## Out of Scope', ...d.out_of_scope.map((o) => `- ${o}`));
  return lines.join('\n');
}

export function DiscoveryBriefPanel({
  scope,
  readOnly = false,
  onSaveDiscovery,
  onNavigateOnboarding,
}: DiscoveryBriefPanelProps) {
  const discovery = scope.discovery;
  const [saving, setSaving] = useState(false);
  const [editingIntake, setEditingIntake] = useState(false);
  const [problemDraft, setProblemDraft] = useState(discovery?.problem_statement || '');
  const [workflowDraft, setWorkflowDraft] = useState(discovery?.current_workflow || '');
  const [outcomeDraft, setOutcomeDraft] = useState(discovery?.desired_outcome || '');
  const [newUnknown, setNewUnknown] = useState('');
  const [newAssumption, setNewAssumption] = useState('');
  const [newOutOfScope, setNewOutOfScope] = useState('');

  if (!discovery || discovery.mode !== 'fde') return null;

  const currentPhaseIdx = Math.max(0, FDE_PHASES.indexOf(discovery.phase));
  const isOwnerEditable = !readOnly && Boolean(onSaveDiscovery);
  const isDiagnosisPaid = Boolean(scope.deposit_paid || scope.is_fully_paid || scope.balance_paid);
  const hasBlockedOrRequestedAccess = discovery.systems.some(
    (s) => s.access_status === 'blocked' || s.access_status === 'requested'
  );

  const badgeLabel =
    discovery.status === 'confirmed'
      ? 'Confirmed'
      : discovery.status === 'ready_for_review'
        ? 'Diagnosis ready — review & confirm'
        : 'In diagnosis — awaiting findings';
  const badgeClass =
    discovery.status === 'confirmed'
      ? styles.badgeConfirmed
      : discovery.status === 'ready_for_review'
        ? styles.badgeReady
        : styles.badgeIntake;

  const handleConfirm = async () => {
    if (!onSaveDiscovery) return;
    setSaving(true);
    try {
      await onSaveDiscovery({
        ...discovery,
        status: 'confirmed',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveIntake = async () => {
    if (!onSaveDiscovery) return;
    setSaving(true);
    try {
      const ok = await onSaveDiscovery({
        ...discovery,
        problem_statement: problemDraft.trim(),
        current_workflow: workflowDraft.trim(),
        ...(outcomeDraft.trim() ? { desired_outcome: outcomeDraft.trim() } : { desired_outcome: undefined }),
      });
      if (ok) setEditingIntake(false);
    } finally {
      setSaving(false);
    }
  };

  const handleAppend = async (
    field: 'unknowns' | 'assumptions' | 'out_of_scope',
    value: string,
    reset: () => void
  ) => {
    const trimmed = value.trim();
    if (!trimmed || !onSaveDiscovery) return;
    setSaving(true);
    try {
      const ok = await onSaveDiscovery({
        ...discovery,
        [field]: [...discovery[field], trimmed],
      });
      if (ok) reset();
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadMarkdown = () => {
    const md = buildBriefMarkdown(scope, discovery);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${scope.scope_code}-diagnosis-brief.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={styles.panel} data-testid="discovery-brief-panel">
      <div className={styles.header}>
        <div className={styles.titleRow}>
          <Compass size={17} aria-hidden="true" />
          <span>Problem Diagnosis &amp; Engagement Tracker</span>
        </div>
        <div className={styles.btnRow}>
          <span className={`${styles.badge} ${badgeClass}`}>{badgeLabel}</span>
          <button type="button" className={styles.btn} onClick={handleDownloadMarkdown}>
            <Download size={13} aria-hidden="true" />
            <span>Download Brief (.md)</span>
          </button>
        </div>
      </div>

      {/* Single Primary 5-Step FDE Stepper */}
      <div className={styles.stepper} role="list" aria-label="Engagement Phase">
        {FDE_PHASES.map((phase, idx) => {
          const isDone = idx < currentPhaseIdx || (discovery.phase === 'handover' && idx === 4);
          const isActive = idx === currentPhaseIdx && !isDone;
          return (
            <div
              key={phase}
              role="listitem"
              aria-current={isActive ? 'step' : undefined}
              className={`${styles.step} ${isDone ? styles.stepDone : ''} ${isActive ? styles.stepActive : ''}`}
            >
              {isDone ? '✓ ' : `${idx + 1}. `}
              {FDE_PHASE_LABELS[phase]}
            </div>
          );
        })}
      </div>

      {/* Compact Billing Status Line */}
      <div className={styles.billingRow}>
        <span>
          <strong>Diagnosis fee:</strong> {isDiagnosisPaid ? 'Paid' : 'Pending'}
        </span>
        {discovery.pilot_scope_code && (
          <span>
            <strong>Converted to pilot scope:</strong> {discovery.pilot_scope_code}
          </span>
        )}
      </div>

      {/* Status Action Banner */}
      <div className={styles.banner}>
        <span>
          {discovery.status === 'intake' &&
            'In diagnosis — Prateek is reviewing your brief and drafting findings.'}
          {discovery.status === 'ready_for_review' &&
            'Your 48-hour diagnosis is ready to review and confirm.'}
          {discovery.status === 'confirmed' && (
            <>
              <Lock size={13} style={{ display: 'inline', marginRight: '0.3rem', verticalAlign: '-2px' }} aria-hidden="true" />
              Confirmed — contact Prateek to change the core brief, findings, or success metric. You can still add unknowns, assumptions, or out-of-scope items below.
            </>
          )}
        </span>
        {isOwnerEditable && discovery.status === 'ready_for_review' && (
          <button
            type="button"
            disabled={saving}
            className={`${styles.btn} ${styles.btnSuccess}`}
            onClick={handleConfirm}
          >
            <CheckCircle2 size={14} aria-hidden="true" />
            <span>{saving ? 'Confirming…' : 'Confirm brief & findings'}</span>
          </button>
        )}
      </div>

      {/* 1. Submitted Symptom Brief */}
      <section className={styles.section}>
        <div className={styles.header}>
          <h4 className={styles.sectionTitle}>Submitted Symptom Brief</h4>
          {isOwnerEditable && discovery.status === 'intake' && !editingIntake && (
            <button
              type="button"
              className={styles.btn}
              onClick={() => {
                setProblemDraft(discovery.problem_statement);
                setWorkflowDraft(discovery.current_workflow);
                setOutcomeDraft(discovery.desired_outcome || '');
                setEditingIntake(true);
              }}
            >
              Edit symptom brief
            </button>
          )}
        </div>

        {editingIntake ? (
          <div style={{ display: 'grid', gap: '0.6rem' }}>
            <textarea
              className={styles.textarea}
              rows={3}
              value={problemDraft}
              onChange={(e) => setProblemDraft(e.target.value)}
              aria-label="Problem statement"
            />
            <textarea
              className={styles.textarea}
              rows={3}
              value={workflowDraft}
              onChange={(e) => setWorkflowDraft(e.target.value)}
              aria-label="Current workflow"
            />
            <textarea
              className={styles.textarea}
              rows={2}
              value={outcomeDraft}
              onChange={(e) => setOutcomeDraft(e.target.value)}
              placeholder="Desired outcome (optional)"
              aria-label="Desired outcome"
            />
            <div className={styles.btnRow}>
              <button
                type="button"
                disabled={saving}
                className={`${styles.btn} ${styles.btnPrimary}`}
                onClick={handleSaveIntake}
              >
                {saving ? 'Saving…' : 'Save Brief'}
              </button>
              <button type="button" className={styles.btn} onClick={() => setEditingIntake(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className={styles.text}>
              <strong>What&apos;s stuck:</strong> {discovery.problem_statement}
            </p>
            <p className={styles.text}>
              <strong>Current workflow:</strong> {discovery.current_workflow}
            </p>
            {discovery.desired_outcome && (
              <p className={styles.text}>
                <strong>Desired outcome:</strong> {discovery.desired_outcome}
              </p>
            )}
            {discovery.evidence_links && discovery.evidence_links.length > 0 && (
              <ul className={styles.list}>
                {discovery.evidence_links.map((link) => (
                  <li key={link}>
                    <a href={link} target="_blank" rel="noopener noreferrer" className={styles.link}>
                      {link} <ExternalLink size={11} style={{ display: 'inline' }} aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      {/* 2. Diagnosis & Root Cause */}
      {(discovery.diagnosis_summary || discovery.root_cause) && (
        <section className={styles.section}>
          <h4 className={styles.sectionTitle}>Diagnosis &amp; Root Cause</h4>
          {discovery.diagnosis_summary && <p className={styles.text}>{discovery.diagnosis_summary}</p>}
          {discovery.root_cause && (
            <p className={styles.text}>
              <strong>Root cause:</strong> {discovery.root_cause}
            </p>
          )}
        </section>
      )}

      {/* 3. Systems & Access */}
      {discovery.systems.length > 0 && (
        <section className={styles.section}>
          <div className={styles.header}>
            <h4 className={styles.sectionTitle}>Systems &amp; Access</h4>
            {hasBlockedOrRequestedAccess && onNavigateOnboarding && (
              <button type="button" className={styles.btn} onClick={onNavigateOnboarding}>
                Complete access in Onboarding →
              </button>
            )}
          </div>
          <div className={styles.cardGrid}>
            {discovery.systems.map((sys) => {
              const statusClass =
                sys.access_status === 'blocked'
                  ? styles.pillBlocked
                  : sys.access_status === 'requested'
                    ? styles.pillRequested
                    : sys.access_status === 'available'
                      ? styles.pillAvailable
                      : '';
              return (
                <div key={`${sys.name}-${sys.kind}`} className={styles.miniCard}>
                  <div className={styles.header}>
                    <strong>{sys.name}</strong>
                    <span className={`${styles.pill} ${statusClass}`}>
                      {sys.access_status.replace('_', ' ')}
                    </span>
                  </div>
                  <span>Owner: {sys.owner || 'TBD'} · {sys.integration}</span>
                  {sys.notes && <span style={{ opacity: 0.8 }}>{sys.notes}</span>}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Stakeholders */}
      {discovery.stakeholders.length > 0 && (
        <section className={styles.section}>
          <h4 className={styles.sectionTitle}>Stakeholders</h4>
          <div className={styles.cardGrid}>
            {discovery.stakeholders.map((st) => (
              <div key={`${st.name}-${st.role}`} className={styles.miniCard}>
                <div className={styles.header}>
                  <strong>{st.name}</strong>
                  <span className={styles.pill}>{st.authority}</span>
                </div>
                <span>{st.role}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 5. Options Evaluated */}
      {discovery.options && discovery.options.length > 0 && (
        <section className={styles.section}>
          <h4 className={styles.sectionTitle}>Options Evaluated</h4>
          <div className={styles.cardGrid}>
            {discovery.options.map((opt) => (
              <div key={opt.label} className={styles.miniCard}>
                <strong>{opt.label}</strong>
                <span>{opt.approach}</span>
                <div className={styles.btnRow}>
                  <span className={styles.pill}>Effort: {opt.effort}</span>
                  <span className={styles.pill}>Risk: {opt.risk}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 6. Success Metrics */}
      {discovery.success_metrics.length > 0 && (
        <section className={styles.section}>
          <h4 className={styles.sectionTitle}>Success Metrics</h4>
          <div className={styles.cardGrid}>
            {discovery.success_metrics.map((m) => (
              <div key={m.metric} className={styles.miniCard}>
                <strong>{m.metric}</strong>
                <span>
                  {m.baseline} → <strong>{m.target}</strong>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 7. Pilot Recommendation */}
      {discovery.pilot_recommendation && (
        <section className={styles.section}>
          <div className={styles.header}>
            <h4 className={styles.sectionTitle}>Pilot Recommendation</h4>
            <span className={styles.pill}>
              {discovery.pilot_recommendation.decision.replaceAll('_', ' ')}
            </span>
          </div>
          <p className={styles.text}>{discovery.pilot_recommendation.summary}</p>
          {(discovery.pilot_recommendation.estimated_duration ||
            discovery.pilot_recommendation.estimated_price_range) && (
            <p className={styles.text}>
              {discovery.pilot_recommendation.estimated_duration && (
                <span>
                  <strong>Duration:</strong> {discovery.pilot_recommendation.estimated_duration}
                </span>
              )}
              {discovery.pilot_recommendation.estimated_duration &&
                discovery.pilot_recommendation.estimated_price_range && ' · '}
              {discovery.pilot_recommendation.estimated_price_range && (
                <span>
                  <strong>Estimate:</strong> {discovery.pilot_recommendation.estimated_price_range}
                </span>
              )}
            </p>
          )}
          {discovery.pilot_recommendation.acceptance_criteria &&
            discovery.pilot_recommendation.acceptance_criteria.length > 0 && (
              <ul className={styles.list}>
                {discovery.pilot_recommendation.acceptance_criteria.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            )}
        </section>
      )}

      {/* 8. Unknowns / Assumptions / Out of Scope */}
      <section className={styles.section}>
        <div className={styles.cardGrid}>
          {([
            ['unknowns', 'Unknowns', newUnknown, setNewUnknown],
            ['assumptions', 'Assumptions', newAssumption, setNewAssumption],
            ['out_of_scope', 'Out of Scope', newOutOfScope, setNewOutOfScope],
          ] as const).map(([key, label, inputVal, setInputVal]) => (
            <div key={key} className={styles.miniCard}>
              <h4 className={styles.sectionTitle}>{label}</h4>
              {discovery[key].length > 0 ? (
                <ul className={styles.list}>
                  {discovery[key].map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : (
                <span style={{ opacity: 0.65 }}>None logged yet.</span>
              )}
              {isOwnerEditable && discovery.status !== 'intake' && (
                <div className={styles.appendRow}>
                  <input
                    type="text"
                    className={styles.input}
                    placeholder={`Add ${label.toLowerCase()}…`}
                    value={inputVal}
                    onChange={(e) => setInputVal(e.target.value)}
                    aria-label={`Add ${label}`}
                  />
                  <button
                    type="button"
                    disabled={saving || !inputVal.trim()}
                    className={styles.btn}
                    onClick={() => handleAppend(key, inputVal, () => setInputVal(''))}
                  >
                    <Plus size={13} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
