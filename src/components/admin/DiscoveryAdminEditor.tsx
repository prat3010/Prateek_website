'use client';

import React, { useState } from 'react';
import { ArrowRightCircle, ChevronDown, ChevronUp, Compass, AlertTriangle } from 'lucide-react';
import {
  FDE_PHASES,
  FDE_PHASE_LABELS,
  checkFdePhaseGuard,
  normalizeDiscovery,
  type DiscoveryBrief,
  type DiscoveryStatus,
  type EngagementMode,
  type FdePhase,
  type PilotRecommendation,
} from '@/lib/clientOrder';
import type { ClientRecord } from '@/app/admin/page';
import styles from '@/app/admin/admin.module.css';

interface DiscoveryAdminEditorProps {
  scope: ClientRecord;
  getAccessToken: () => Promise<string | null>;
  onSaved: () => Promise<void>;
  onStatusMessage: (msg: { text: string; isError?: boolean }) => void;
}

const DEFAULT_EMPTY_DISCOVERY: DiscoveryBrief = {
  mode: 'productized',
  phase: 'diagnosis',
  status: 'intake',
  problem_statement: '',
  current_workflow: '',
  systems: [],
  stakeholders: [],
  success_metrics: [],
  unknowns: [],
  assumptions: [],
  out_of_scope: [],
};

function linesToArray(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

function parseJsonField<T>(raw: string, label: string): { value?: T; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: [] as unknown as T };
  try {
    const parsed = JSON.parse(trimmed);
    if (!Array.isArray(parsed)) {
      return { error: `${label} must be a JSON array.` };
    }
    return { value: parsed as T };
  } catch {
    return { error: `${label} contains invalid JSON.` };
  }
}

export function DiscoveryAdminEditor({
  scope,
  getAccessToken,
  onSaved,
  onStatusMessage,
}: DiscoveryAdminEditorProps) {
  const initial = normalizeDiscovery(scope.discovery) || DEFAULT_EMPTY_DISCOVERY;
  const [open, setOpen] = useState(initial.mode === 'fde');
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [guardMissing, setGuardMissing] = useState<string[]>([]);

  const [mode, setMode] = useState<EngagementMode>(initial.mode);
  const [phase, setPhase] = useState<FdePhase>(initial.phase);
  const [status, setStatus] = useState<DiscoveryStatus>(initial.status);
  const [problemStatement, setProblemStatement] = useState(initial.problem_statement);
  const [currentWorkflow, setCurrentWorkflow] = useState(initial.current_workflow);
  const [desiredOutcome, setDesiredOutcome] = useState(initial.desired_outcome || '');
  const [diagnosisSummary, setDiagnosisSummary] = useState(initial.diagnosis_summary || '');
  const [rootCause, setRootCause] = useState(initial.root_cause || '');
  const [systemsJson, setSystemsJson] = useState(JSON.stringify(initial.systems || [], null, 2));
  const [stakeholdersJson, setStakeholdersJson] = useState(JSON.stringify(initial.stakeholders || [], null, 2));
  const [metricsJson, setMetricsJson] = useState(JSON.stringify(initial.success_metrics || [], null, 2));
  const [optionsJson, setOptionsJson] = useState(JSON.stringify(initial.options || [], null, 2));
  const [pilotDecision, setPilotDecision] = useState<PilotRecommendation['decision']>(
    initial.pilot_recommendation?.decision || 'pilot'
  );
  const [pilotSummary, setPilotSummary] = useState(initial.pilot_recommendation?.summary || '');
  const [pilotDuration, setPilotDuration] = useState(initial.pilot_recommendation?.estimated_duration || '');
  const [pilotPriceRange, setPilotPriceRange] = useState(initial.pilot_recommendation?.estimated_price_range || '');
  const [pilotCriteria, setPilotCriteria] = useState(
    (initial.pilot_recommendation?.acceptance_criteria || []).join('\n')
  );
  const [unknownsText, setUnknownsText] = useState((initial.unknowns || []).join('\n'));
  const [assumptionsText, setAssumptionsText] = useState((initial.assumptions || []).join('\n'));
  const [outOfScopeText, setOutOfScopeText] = useState((initial.out_of_scope || []).join('\n'));

  // Convert to Pilot Scope inline form
  const [showConvert, setShowConvert] = useState(false);
  const [pilotEngine, setPilotEngine] = useState('Full-Stack SaaS MVP Core Engine');
  const [pilotCostInr, setPilotCostInr] = useState('150000');
  const [pilotCostUsd, setPilotCostUsd] = useState('2200');
  const [pilotTimeline, setPilotTimeline] = useState(initial.pilot_recommendation?.estimated_duration || '2–3 weeks');
  const [converting, setConverting] = useState(false);

  const handleSave = async () => {
    setErrorText('');
    setGuardMissing([]);

    const sysParsed = parseJsonField<DiscoveryBrief['systems']>(systemsJson, 'Systems');
    if (sysParsed.error) return setErrorText(sysParsed.error);
    const stkParsed = parseJsonField<DiscoveryBrief['stakeholders']>(stakeholdersJson, 'Stakeholders');
    if (stkParsed.error) return setErrorText(stkParsed.error);
    const metParsed = parseJsonField<DiscoveryBrief['success_metrics']>(metricsJson, 'Success metrics');
    if (metParsed.error) return setErrorText(metParsed.error);
    const optParsed = parseJsonField<NonNullable<DiscoveryBrief['options']>>(optionsJson, 'Options');
    if (optParsed.error) return setErrorText(optParsed.error);

    const discoveryPayload: Record<string, unknown> = {
      mode,
      phase,
      status,
      problem_statement: problemStatement.trim(),
      current_workflow: currentWorkflow.trim(),
      desired_outcome: desiredOutcome.trim(),
      ...(initial.evidence_links?.length ? { evidence_links: initial.evidence_links } : {}),
      diagnosis_summary: diagnosisSummary.trim(),
      root_cause: rootCause.trim(),
      systems: sysParsed.value || [],
      stakeholders: stkParsed.value || [],
      success_metrics: metParsed.value || [],
      options: optParsed.value || [],
      pilot_recommendation: pilotSummary.trim()
        ? {
            decision: pilotDecision,
            summary: pilotSummary.trim(),
            ...(pilotDuration.trim() ? { estimated_duration: pilotDuration.trim() } : {}),
            ...(pilotPriceRange.trim() ? { estimated_price_range: pilotPriceRange.trim() } : {}),
            ...(linesToArray(pilotCriteria).length
              ? { acceptance_criteria: linesToArray(pilotCriteria) }
              : {}),
          }
        : null,
      unknowns: linesToArray(unknownsText),
      assumptions: linesToArray(assumptionsText),
      out_of_scope: linesToArray(outOfScopeText),
      ...(initial.diagnosis_ready_at ? { diagnosis_ready_at: initial.diagnosis_ready_at } : {}),
      ...(initial.confirmed_at ? { confirmed_at: initial.confirmed_at } : {}),
      ...(initial.confirmed_by_email ? { confirmed_by_email: initial.confirmed_by_email } : {}),
      ...(initial.pilot_scope_code ? { pilot_scope_code: initial.pilot_scope_code } : {}),
    };

    setSaving(true);
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/client/save-scope', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          scopeCode: scope.scope_code,
          discovery: discoveryPayload,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (json.code === 'FDE_PHASE_GUARD' && Array.isArray(json.missing)) {
          setGuardMissing(json.missing);
        }
        setErrorText(json.error || 'Failed to save discovery brief.');
        return;
      }
      onStatusMessage({ text: `Saved problem diagnosis & FDE phase for #${scope.scope_code}.` });
      await onSaved();
    } catch {
      setErrorText('Network error saving diagnosis brief.');
    } finally {
      setSaving(false);
    }
  };

  const handleConvertToPilot = async () => {
    setConverting(true);
    setErrorText('');
    setGuardMissing([]);
    try {
      const token = await getAccessToken();
      const newPilotCode = `SCOPE-${Math.floor(10000 + Math.random() * 90000)}`;
      const inheritedDiscovery: DiscoveryBrief = {
        ...initial,
        mode: 'fde',
        phase: 'pilot',
        status: 'confirmed',
      };
      const createRes = await fetch('/api/client/save-scope', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          scopeCode: newPilotCode,
          targetClientEmail: scope.client_email || scope.email,
          companyName: `${scope.company_name} (Pilot)`,
          contactPhone: scope.client_phone || scope.phone || '',
          baseEngineTitle: pilotEngine.trim() || 'Full-Stack SaaS MVP Core Engine',
          selectedFeatures: [],
          currency: scope.currency || 'INR',
          totalCostINR: Number(pilotCostInr) || 0,
          totalCostUSD: Number(pilotCostUsd) || 0,
          timeline: pilotTimeline.trim() || '2–3 weeks',
          parentScopeId: scope.id,
          discovery: inheritedDiscovery,
          metadata: {
            convertedFromDiagnosis: scope.scope_code,
            auditFeeCreditApplied: true,
          },
        }),
      });
      const createJson = await createRes.json().catch(() => ({}));
      if (!createRes.ok) {
        if (createJson.code === 'FDE_PHASE_GUARD' && Array.isArray(createJson.missing)) {
          setGuardMissing(createJson.missing);
        }
        setErrorText(createJson.error || 'Failed to create linked pilot scope.');
        return;
      }

      // Stamp pilot_scope_code back on the original diagnosis scope (move to handover only if guard passes)
      const canMoveHandover = checkFdePhaseGuard(initial, 'handover').length === 0;
      const linkRes = await fetch('/api/client/save-scope', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          scopeCode: scope.scope_code,
          discovery: {
            ...initial,
            pilot_scope_code: newPilotCode,
            ...(canMoveHandover ? { phase: 'handover' } : {}),
          },
        }),
      });
      if (!linkRes.ok) {
        onStatusMessage({
          text: `Created pilot #${newPilotCode}, but failed to link pilot_scope_code back on #${scope.scope_code}.`,
          isError: true,
        });
      } else {
        onStatusMessage({
          text: `Converted #${scope.scope_code} → linked Pilot Scope #${newPilotCode} (audit fee credit noted).`,
        });
      }
      setShowConvert(false);
      await onSaved();
    } catch {
      setErrorText('Network error creating pilot scope.');
    } finally {
      setConverting(false);
    }
  };

  return (
    <div
      style={{
        marginTop: '0.75rem',
        border: '1px solid var(--border-muted)',
        borderRadius: '10px',
        padding: '0.75rem',
        background: 'var(--surface-elevated)',
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        style={{
          width: '100%',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: 'none',
          border: 'none',
          color: 'var(--color-text)',
          fontWeight: 700,
          fontSize: '0.84rem',
          cursor: 'pointer',
          padding: 0,
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
          <Compass size={15} aria-hidden="true" />
          Problem Diagnosis &amp; FDE Phase
          {initial.mode === 'fde' && (
            <span className={styles.pillInfo}>
              {FDE_PHASE_LABELS[initial.phase]} · {initial.status}
            </span>
          )}
        </span>
        {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>

      {open && (
        <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.6rem', fontSize: '0.82rem' }}>
          {errorText && (
            <div
              role="alert"
              style={{
                border: '1px solid var(--pop-red)',
                borderRadius: '8px',
                padding: '0.55rem 0.7rem',
                color: 'var(--pop-red)',
                background: 'var(--surface-card)',
              }}
            >
              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                <AlertTriangle size={14} aria-hidden="true" /> {errorText}
              </strong>
              {guardMissing.length > 0 && (
                <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.2rem' }}>
                  {guardMissing.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.5rem' }}>
            <label style={{ display: 'grid', gap: '0.2rem' }}>
              <span>Mode</span>
              <select className={styles.searchInput} value={mode} onChange={(e) => setMode(e.target.value as EngagementMode)}>
                <option value="productized">productized</option>
                <option value="fde">fde</option>
              </select>
            </label>
            <label style={{ display: 'grid', gap: '0.2rem' }}>
              <span>FDE Phase</span>
              <select className={styles.searchInput} value={phase} onChange={(e) => setPhase(e.target.value as FdePhase)}>
                {FDE_PHASES.map((p) => (
                  <option key={p} value={p}>{FDE_PHASE_LABELS[p]}</option>
                ))}
              </select>
            </label>
            <label style={{ display: 'grid', gap: '0.2rem' }}>
              <span>Status</span>
              <select className={styles.searchInput} value={status} onChange={(e) => setStatus(e.target.value as DiscoveryStatus)}>
                <option value="intake">intake</option>
                <option value="ready_for_review">ready_for_review</option>
                <option value="confirmed">confirmed</option>
              </select>
            </label>
          </div>

          <label style={{ display: 'grid', gap: '0.2rem' }}>
            <span>Problem Statement (symptom)</span>
            <textarea rows={2} className={styles.searchInput} value={problemStatement} onChange={(e) => setProblemStatement(e.target.value)} />
          </label>
          <label style={{ display: 'grid', gap: '0.2rem' }}>
            <span>Current Workflow</span>
            <textarea rows={2} className={styles.searchInput} value={currentWorkflow} onChange={(e) => setCurrentWorkflow(e.target.value)} />
          </label>
          <label style={{ display: 'grid', gap: '0.2rem' }}>
            <span>Desired Outcome</span>
            <input type="text" className={styles.searchInput} value={desiredOutcome} onChange={(e) => setDesiredOutcome(e.target.value)} />
          </label>

          <label style={{ display: 'grid', gap: '0.2rem' }}>
            <span>Diagnosis Summary (admin-authored)</span>
            <textarea rows={3} className={styles.searchInput} value={diagnosisSummary} onChange={(e) => setDiagnosisSummary(e.target.value)} />
          </label>
          <label style={{ display: 'grid', gap: '0.2rem' }}>
            <span>Root Cause</span>
            <textarea rows={2} className={styles.searchInput} value={rootCause} onChange={(e) => setRootCause(e.target.value)} />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
            <label style={{ display: 'grid', gap: '0.2rem' }}>
              <span>Pilot Decision</span>
              <select className={styles.searchInput} value={pilotDecision} onChange={(e) => setPilotDecision(e.target.value as PilotRecommendation['decision'])}>
                <option value="pilot">pilot</option>
                <option value="do_not_build">do_not_build</option>
                <option value="needs_more_data">needs_more_data</option>
              </select>
            </label>
            <label style={{ display: 'grid', gap: '0.2rem' }}>
              <span>Estimated Duration</span>
              <input type="text" className={styles.searchInput} value={pilotDuration} onChange={(e) => setPilotDuration(e.target.value)} placeholder="e.g. 2–3 weeks" />
            </label>
          </div>
          <label style={{ display: 'grid', gap: '0.2rem' }}>
            <span>Pilot Recommendation Summary</span>
            <textarea rows={2} className={styles.searchInput} value={pilotSummary} onChange={(e) => setPilotSummary(e.target.value)} />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
            <label style={{ display: 'grid', gap: '0.2rem' }}>
              <span>Estimated Price Range</span>
              <input type="text" className={styles.searchInput} value={pilotPriceRange} onChange={(e) => setPilotPriceRange(e.target.value)} placeholder="Quoted after diagnosis (diagnostic fee credited)" />
            </label>
            <label style={{ display: 'grid', gap: '0.2rem' }}>
              <span>Acceptance Criteria (one per line)</span>
              <textarea rows={2} className={styles.searchInput} value={pilotCriteria} onChange={(e) => setPilotCriteria(e.target.value)} />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
            <label style={{ display: 'grid', gap: '0.2rem' }}>
              <span>Systems (JSON array)</span>
              <textarea rows={4} className={styles.searchInput} style={{ fontFamily: 'monospace', fontSize: '0.75rem' }} value={systemsJson} onChange={(e) => setSystemsJson(e.target.value)} />
            </label>
            <label style={{ display: 'grid', gap: '0.2rem' }}>
              <span>Stakeholders (JSON array)</span>
              <textarea rows={4} className={styles.searchInput} style={{ fontFamily: 'monospace', fontSize: '0.75rem' }} value={stakeholdersJson} onChange={(e) => setStakeholdersJson(e.target.value)} />
            </label>
            <label style={{ display: 'grid', gap: '0.2rem' }}>
              <span>Success Metrics (JSON array)</span>
              <textarea rows={4} className={styles.searchInput} style={{ fontFamily: 'monospace', fontSize: '0.75rem' }} value={metricsJson} onChange={(e) => setMetricsJson(e.target.value)} />
            </label>
            <label style={{ display: 'grid', gap: '0.2rem' }}>
              <span>Options Evaluated (JSON array)</span>
              <textarea rows={4} className={styles.searchInput} style={{ fontFamily: 'monospace', fontSize: '0.75rem' }} value={optionsJson} onChange={(e) => setOptionsJson(e.target.value)} />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.5rem' }}>
            <label style={{ display: 'grid', gap: '0.2rem' }}>
              <span>Unknowns (one/line)</span>
              <textarea rows={2} className={styles.searchInput} value={unknownsText} onChange={(e) => setUnknownsText(e.target.value)} />
            </label>
            <label style={{ display: 'grid', gap: '0.2rem' }}>
              <span>Assumptions (one/line)</span>
              <textarea rows={2} className={styles.searchInput} value={assumptionsText} onChange={(e) => setAssumptionsText(e.target.value)} />
            </label>
            <label style={{ display: 'grid', gap: '0.2rem' }}>
              <span>Out of Scope (one/line)</span>
              <textarea rows={2} className={styles.searchInput} value={outOfScopeText} onChange={(e) => setOutOfScopeText(e.target.value)} />
            </label>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
            <button type="button" onClick={handleSave} disabled={saving} className={styles.approveBtn}>
              {saving ? 'Saving Diagnosis…' : 'Save Diagnosis Brief'}
            </button>

            {initial.mode === 'fde' &&
              initial.status === 'confirmed' &&
              !initial.pilot_scope_code && (
                <button
                  type="button"
                  onClick={() => setShowConvert((v) => !v)}
                  className={styles.secondaryBtn}
                >
                  <ArrowRightCircle size={14} aria-hidden="true" />
                  <span>Convert to Pilot Scope</span>
                </button>
              )}
            {initial.pilot_scope_code && (
              <span className={styles.pillSuccess}>Linked pilot: {initial.pilot_scope_code}</span>
            )}
          </div>

          {showConvert && (
            <div
              style={{
                border: '1px dashed var(--border-muted)',
                borderRadius: '8px',
                padding: '0.65rem',
                background: 'var(--surface-card)',
                display: 'grid',
                gap: '0.5rem',
              }}
            >
              <strong>Create Linked Pilot Scope (audit fee credit noted)</strong>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.45rem' }}>
                <input type="text" className={styles.searchInput} value={pilotEngine} onChange={(e) => setPilotEngine(e.target.value)} placeholder="Base engine title" />
                <input type="number" className={styles.searchInput} value={pilotCostInr} onChange={(e) => setPilotCostInr(e.target.value)} placeholder="INR total" />
                <input type="number" className={styles.searchInput} value={pilotCostUsd} onChange={(e) => setPilotCostUsd(e.target.value)} placeholder="USD total" />
                <input type="text" className={styles.searchInput} value={pilotTimeline} onChange={(e) => setPilotTimeline(e.target.value)} placeholder="Timeline" />
              </div>
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <button type="button" onClick={handleConvertToPilot} disabled={converting} className={styles.approveBtn}>
                  {converting ? 'Creating…' : 'Create Linked Pilot Row'}
                </button>
                <button type="button" onClick={() => setShowConvert(false)} className={styles.secondaryBtn}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
