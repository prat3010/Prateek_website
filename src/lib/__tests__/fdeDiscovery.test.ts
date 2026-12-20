import { describe, it, expect } from 'vitest';
import {
  normalizeDiscovery,
  validateDiscoveryBrief,
  containsDiscoverySecret,
  checkFdePhaseGuard,
  isFdeDiagnosticScope,
  slugifyDiscoverySystem,
  type ClientScope,
  type DiscoveryBrief,
} from '../clientOrder';
import { generateOnboardingChecklist, calcOnboardingReadiness } from '../onboardingChecklist';
import { computeDashboardNextSteps } from '../dashboardNextSteps';
import { buildHandoverRunbook, buildHandoverBundleFiles } from '../handoverRunbook';
import { recalculateCanonicalScopeQuote } from '../pricing';

const BASE_FDE_DISCOVERY: DiscoveryBrief = {
  mode: 'fde',
  phase: 'diagnosis',
  status: 'intake',
  problem_statement: 'Sales spends two days rebuilding quotes manually from scattered emails.',
  current_workflow: 'AE reads email threads, enters values in Google Sheets, and copies into Word.',
  desired_outcome: 'Draft quotes generated reliably in under an hour.',
  evidence_links: ['https://loom.com/share/abc123'],
  systems: [],
  stakeholders: [],
  success_metrics: [],
  unknowns: [],
  assumptions: [],
  out_of_scope: [],
};

function makeScope(overrides: Partial<ClientScope> = {}): ClientScope {
  return {
    id: 'scope-uuid-1',
    scope_code: 'SCOPE-90001',
    client_email: 'client@acme.com',
    company_name: 'Acme Ops',
    base_engine: '48-Hour Problem Diagnosis',
    features: [],
    brand_asset: 'Not Applicable',
    maintenance_plan: 'Self-Managed (30-Day Warranty)',
    total_cost_inr: 20000,
    total_cost_usd: 300,
    currency: 'INR',
    timeline: '48 hours after fit review',
    status: 'Draft Proposal',
    deposit_paid: false,
    discovery: BASE_FDE_DISCOVERY,
    created_at: '2026-12-20T00:00:00Z',
    ...overrides,
  };
}

describe('FDE DiscoveryBrief contracts & normalization', () => {
  it('returns undefined for empty object or missing mode', () => {
    expect(normalizeDiscovery({})).toBeUndefined();
    expect(normalizeDiscovery(null)).toBeUndefined();
    expect(normalizeDiscovery('invalid')).toBeUndefined();
    expect(normalizeDiscovery({ phase: 'diagnosis' })).toBeUndefined();
  });

  it('maps legacy v1.1 aliases safely and drops invalid URLs', () => {
    const normalized = normalizeDiscovery({
      mode: 'fde',
      phase: 'discovery',
      status: 'draft',
      problem_statement: 'Slow quoting workflow across spreadsheets.',
      current_workflow: 'Manual email and Word copy-paste loop.',
      evidence_links: ['https://loom.com/share/ok', 'javascript:alert(1)', 'not-a-url'],
      unknownKey: 'should-be-dropped',
    });
    expect(normalized).toBeDefined();
    expect(normalized?.phase).toBe('diagnosis');
    expect(normalized?.status).toBe('intake');
    expect(normalized?.evidence_links).toEqual(['https://loom.com/share/ok']);
    expect((normalized as unknown as Record<string, unknown>).unknownKey).toBeUndefined();
  });

  it('rejects secret-like strings without false positives on English hyphenated words', () => {
    expect(containsDiscoverySecret('risk-free assessment and task-level breakdown')).toBe(false);
    expect(containsDiscoverySecret('my desk-job workflow is slow')).toBe(false);
    expect(containsDiscoverySecret('sk-proj-secret123456')).toBe(true);
    expect(containsDiscoverySecret('key is AIzaSyD-123')).toBe(true);
    expect(containsDiscoverySecret('postgresql://user:pass@host/db')).toBe(true);
    expect(containsDiscoverySecret('Bearer eyJhbGciOi...')).toBe(true);
    expect(containsDiscoverySecret('ret_live_123456')).toBe(true);
    expect(containsDiscoverySecret('SUPABASE_SERVICE_ROLE_KEY=abc')).toBe(true);

    const issues = validateDiscoveryBrief({
      ...BASE_FDE_DISCOVERY,
      notes: 'token is sk-abc12345',
    });
    expect(issues.length).toBeGreaterThan(0);
    expect(issues[0].message).toMatch(/Secret-like values/i);
  });

  it('enforces min lengths when requested and URL count limit', () => {
    const shortIssues = validateDiscoveryBrief(
      { mode: 'fde', phase: 'diagnosis', status: 'intake', problem_statement: 'too short', current_workflow: 'short' },
      { enforceMinLengths: true }
    );
    expect(shortIssues.map((i) => i.field)).toEqual(
      expect.arrayContaining(['discovery.problem_statement', 'discovery.current_workflow'])
    );

    const linkIssues = validateDiscoveryBrief({
      ...BASE_FDE_DISCOVERY,
      evidence_links: [
        'https://a.com/1',
        'https://a.com/2',
        'https://a.com/3',
        'https://a.com/4',
        'https://a.com/5',
        'https://a.com/6',
      ],
    });
    expect(linkIssues.some((i) => i.field === 'discovery.evidence_links')).toBe(true);
  });

  it('enforces checkFdePhaseGuard on pilot, rollout, and handover', () => {
    expect(checkFdePhaseGuard(BASE_FDE_DISCOVERY, 'diagnosis')).toEqual([]);
    expect(checkFdePhaseGuard(BASE_FDE_DISCOVERY, 'integration')).toEqual([]);

    const missing = checkFdePhaseGuard(BASE_FDE_DISCOVERY, 'pilot');
    expect(missing).toHaveLength(3);

    const ready: DiscoveryBrief = {
      ...BASE_FDE_DISCOVERY,
      status: 'confirmed',
      success_metrics: [{ metric: 'Turnaround', baseline: '2 days', target: '<2 hours' }],
      pilot_recommendation: { decision: 'pilot', summary: 'Automate top 20 SKU quote drafts.' },
    };
    expect(checkFdePhaseGuard(ready, 'pilot')).toEqual([]);
    expect(checkFdePhaseGuard(ready, 'rollout')).toEqual([]);
    expect(checkFdePhaseGuard(ready, 'handover')).toEqual([]);
  });

  it('detects diagnostic FDE scopes and slugifies system names cleanly', () => {
    expect(isFdeDiagnosticScope(makeScope())).toBe(true);
    expect(isFdeDiagnosticScope(makeScope({ base_engine: 'Full-Stack SaaS MVP Core Engine' }))).toBe(false);
    expect(isFdeDiagnosticScope(makeScope({ discovery: undefined }))).toBe(false);
    expect(slugifyDiscoverySystem('Pricing Spreadsheet (Finance)')).toBe('pricing_spreadsheet_finance');
  });
});

describe('FDE onboardingChecklist branching', () => {
  it('suppresses website/brand/kickoff items and emits 100%-upfront diagnostic_fee + system access items', () => {
    const scope = makeScope({
      tax_invoicing_preference: 'corporate_gst',
      discovery: {
        ...BASE_FDE_DISCOVERY,
        systems: [
          { name: 'HubSpot', kind: 'system_of_record', owner: 'Sales Ops', access_status: 'requested', integration: 'REST API' },
          { name: 'Pricing Sheet', kind: 'data_source', owner: 'Finance', access_status: 'blocked', integration: 'CSV' },
          { name: 'Slack', kind: 'other', owner: 'Ops', access_status: 'available', integration: 'Webhook' },
        ],
      },
    });
    const list = generateOnboardingChecklist(scope);
    const ids = list.map((i) => i.id);

    expect(ids).toContain('diagnostic_fee');
    expect(ids).toContain('gst_credentials');
    expect(ids).toContain('discovery_access_hubspot');
    expect(ids).toContain('discovery_access_pricing_sheet');
    expect(ids).not.toContain('discovery_access_slack');

    expect(ids).not.toContain('dns_access');
    expect(ids).not.toContain('hosting_credentials');
    expect(ids).not.toContain('brand_palette');
    expect(ids).not.toContain('content_copy_source');
    expect(ids).not.toContain('taste_references');
    expect(ids).not.toContain('stakeholder_contact');
    expect(ids).not.toContain('async_kickoff_brief');
    expect(ids).not.toContain('deposit_upfront');
    expect(ids).not.toContain('balance_final');

    const feeItem = list.find((i) => i.id === 'diagnostic_fee')!;
    expect(feeItem.title).toContain('100%');
    expect(feeItem.title).toContain('20,000');

    const readinessUnpaid = calcOnboardingReadiness(scope);
    expect(readinessUnpaid.completed).toBe(0);
    const readinessPaid = calcOnboardingReadiness({ ...scope, deposit_paid: true });
    expect(readinessPaid.completed).toBe(1);
  });
});

describe('FDE dashboardNextSteps & handoverRunbook', () => {
  it('emits FDE next steps for ready_for_review, blocked access, and pilot phase', () => {
    const readyScope = makeScope({
      scope_code: 'SCOPE-R1',
      discovery: { ...BASE_FDE_DISCOVERY, status: 'ready_for_review' },
    });
    const blockedScope = makeScope({
      scope_code: 'SCOPE-B1',
      discovery: {
        ...BASE_FDE_DISCOVERY,
        status: 'confirmed',
        systems: [
          { name: 'HubSpot', kind: 'system_of_record', owner: 'Ops', access_status: 'blocked', integration: 'API' },
        ],
      },
    });
    const pilotScope = makeScope({
      scope_code: 'SCOPE-P1',
      discovery: {
        ...BASE_FDE_DISCOVERY,
        status: 'confirmed',
        phase: 'pilot',
        success_metrics: [{ metric: 'Quote turnaround', baseline: '2 days', target: '<2h' }],
      },
    });

    const steps = computeDashboardNextSteps({
      scopes: [readyScope, blockedScope, pilotScope],
      invoices: [],
      unreadByScope: {},
    });
    expect(steps.some((s) => s.id === 'fde-review-SCOPE-R1' && s.priority === 88)).toBe(true);
    expect(steps.some((s) => s.id === 'fde-access-SCOPE-B1' && s.priority === 84 && s.targetTab === 'onboarding')).toBe(true);
    expect(steps.some((s) => s.id === 'fde-pilot-SCOPE-P1' && s.priority === 78 && s.title.includes('Quote turnaround'))).toBe(true);
  });

  it('includes Diagnosis & Confirmed Brief and Systems & Access in handover runbook and bundle JSON', () => {
    const scope = makeScope({
      parent_scope_id: 'parent-uuid-9',
      discovery: {
        ...BASE_FDE_DISCOVERY,
        status: 'confirmed',
        phase: 'handover',
        diagnosis_summary: 'Manual spreadsheet handoffs caused 2-day delays.',
        root_cause: 'Unstructured deal intake.',
        systems: [
          { name: 'HubSpot', kind: 'system_of_record', owner: 'Ops', access_status: 'available', integration: 'REST API' },
        ],
      },
    });
    const md = buildHandoverRunbook(scope);
    expect(md).toContain('## Diagnosis & Confirmed Brief');
    expect(md).toContain('Manual spreadsheet handoffs caused 2-day delays.');
    expect(md).toContain('## Systems & Access (no secrets)');
    expect(md).toContain('parent-uuid-9');

    const bundle = buildHandoverBundleFiles(scope, []);
    const archFile = bundle.find((f) => f.name.endsWith('.json'))!;
    const parsed = JSON.parse(String(archFile.content));
    expect(parsed.discovery?.mode).toBe('fde');
    expect(parsed.parent_scope_id).toBe('parent-uuid-9');
  });

  it('aliases 48-Hour Problem Diagnosis to ai_strategy_audit in recalculateCanonicalScopeQuote', () => {
    const res = recalculateCanonicalScopeQuote({
      baseEngineTitle: '48-Hour Problem Diagnosis',
      selectedFeatures: [],
      fallbackINR: 1,
      fallbackUSD: 1,
    });
    expect(res.matched).toBe(true);
    expect(res.totalINR).toBe(20000);
    expect(res.totalUSD).toBe(300);
    expect(res.quote?.engine?.id).toBe('ai_strategy_audit');
  });
});
