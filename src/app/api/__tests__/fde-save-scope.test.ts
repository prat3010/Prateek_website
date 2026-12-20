import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  getVerifiedSessionEmail: vi.fn(),
  isAdminEmail: vi.fn(),
  shouldSendClientEmail: vi.fn(),
  sendAdminDiscoveryBriefConfirmedNotification: vi.fn().mockResolvedValue(true),
  sendClientDiagnosisReadyNotification: vi.fn().mockResolvedValue(true),
  sendClientFdePhaseAdvancedNotification: vi.fn().mockResolvedValue(true),
  sendAdminScopeSavedNotification: vi.fn().mockResolvedValue(true),
  sendAdminOnboardingCompletedNotification: vi.fn().mockResolvedValue(true),
  sendClientMilestoneStageAdvancedNotification: vi.fn().mockResolvedValue(true),
  existingScope: null as Record<string, unknown> | null,
  sourceLead: null as Record<string, unknown> | null,
  lastUpdate: null as Record<string, unknown> | null,
  lastInsert: null as Record<string, unknown> | null,
  leadUpdateCalls: 0,
}));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: mocks.getVerifiedSessionEmail,
}));
vi.mock('@/lib/auth', () => ({
  isAdminEmail: mocks.isAdminEmail,
}));
vi.mock('@/lib/notificationPreferences', () => ({
  shouldSendClientEmail: mocks.shouldSendClientEmail,
}));
vi.mock('@/lib/emailNotification', () => ({
  sendAdminScopeSavedNotification: mocks.sendAdminScopeSavedNotification,
  sendAdminOnboardingCompletedNotification: mocks.sendAdminOnboardingCompletedNotification,
  sendClientMilestoneStageAdvancedNotification: mocks.sendClientMilestoneStageAdvancedNotification,
  sendAdminDiscoveryBriefConfirmedNotification: mocks.sendAdminDiscoveryBriefConfirmedNotification,
  sendClientDiagnosisReadyNotification: mocks.sendClientDiagnosisReadyNotification,
  sendClientFdePhaseAdvancedNotification: mocks.sendClientFdePhaseAdvancedNotification,
}));
vi.mock('@/lib/pricingCatalog', () => ({
  getActivePricingCatalog: vi.fn().mockResolvedValue({
    version: 1,
    checksum: 'abc',
    engines: [
      { id: 'ai_strategy_audit', title: 'AI Strategy & Architecture Audit', priceINR: 20000, priceUSD: 300 },
      { id: 'saas', title: 'Full-Stack SaaS MVP Core Engine', priceINR: 175000, priceUSD: 2400 },
    ],
    features: [],
    brandAssets: [],
    maintenancePlans: [],
    quickServices: [],
    goals: [],
  }),
}));
vi.mock('@/data/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table === 'client_scopes') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: mocks.existingScope, error: null }),
            }),
          }),
          update: (payload: Record<string, unknown>) => {
            mocks.lastUpdate = payload;
            return { eq: async () => ({ error: null }) };
          },
          insert: (payload: Record<string, unknown>) => {
            mocks.lastInsert = payload;
            return {
              select: () => ({
                single: async () => ({ data: { id: 'new-scope-id' }, error: null }),
              }),
            };
          },
        };
      }
      if (table === 'clients') {
        return {
          select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 'client-1' } }) }) }),
          update: () => ({ eq: async () => ({ error: null }) }),
          insert: () => ({ select: () => ({ maybeSingle: async () => ({ data: { id: 'client-1' } }) }) }),
        };
      }
      if (table === 'intake_leads') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: mocks.sourceLead, error: null }),
              in: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
            }),
          }),
          update: () => ({
            eq: async () => {
              mocks.leadUpdateCalls += 1;
              return { error: null };
            },
            in: async () => {
              mocks.leadUpdateCalls += 1;
              return { error: null };
            },
          }),
        };
      }
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      };
    },
  },
}));

import { POST } from '../client/save-scope/route';

const validDiscovery = {
  mode: 'fde' as const,
  phase: 'diagnosis' as const,
  status: 'intake' as const,
  problem_statement: 'Sales spends two days rebuilding quotes manually from scattered email threads.',
  current_workflow: 'AE collects deal requirements via email, copies into Sheets, and formats Word docs.',
  systems: [],
  stakeholders: [],
  success_metrics: [],
  unknowns: [],
  assumptions: [],
  out_of_scope: [],
};

function makeReq(body: Record<string, unknown>): Request {
  return new Request('http://localhost/api/client/save-scope', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/client/save-scope FDE state machine & guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.existingScope = null;
    mocks.sourceLead = null;
    mocks.lastUpdate = null;
    mocks.lastInsert = null;
    mocks.leadUpdateCalls = 0;
    mocks.getVerifiedSessionEmail.mockResolvedValue('client@acme.com');
    mocks.isAdminEmail.mockReturnValue(false);
    mocks.shouldSendClientEmail.mockResolvedValue(true);
  });

  it('rejects secret-like strings in discovery with 400', async () => {
    const res = await POST(
      makeReq({
        scopeCode: 'SCOPE-SEC1',
        discovery: {
          ...validDiscovery,
          problem_statement: 'We store our key sk-live-secret12345 right in the spreadsheet.',
        },
      })
    );
    expect(res.status).toBe(400);
  });

  it('blocks client self-confirmation from intake with 409 DISCOVERY_NOT_READY', async () => {
    mocks.existingScope = {
      id: 's1',
      scope_code: 'SCOPE-FDE1',
      client_email: 'client@acme.com',
      base_engine: '48-Hour Problem Diagnosis',
      features: [],
      deposit_paid: true,
      discovery: validDiscovery,
    };
    const res = await POST(
      makeReq({
        scopeCode: 'SCOPE-FDE1',
        discovery: { ...validDiscovery, status: 'confirmed' },
      })
    );
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('DISCOVERY_NOT_READY');
  });

  it('allows client to confirm ready_for_review diagnosis and notifies admin', async () => {
    mocks.existingScope = {
      id: 's1',
      scope_code: 'SCOPE-FDE2',
      client_email: 'client@acme.com',
      base_engine: '48-Hour Problem Diagnosis',
      features: [],
      deposit_paid: true,
      discovery: {
        ...validDiscovery,
        status: 'ready_for_review',
        diagnosis_summary: 'Root issue is unstructured intake.',
      },
    };
    const res = await POST(
      makeReq({
        scopeCode: 'SCOPE-FDE2',
        discovery: {
          ...validDiscovery,
          status: 'confirmed',
          diagnosis_summary: 'Root issue is unstructured intake.',
          unknowns: ['Check HubSpot API limits'],
        },
      })
    );
    expect(res.status).toBe(200);
    expect((mocks.lastUpdate?.discovery as Record<string, unknown>).status).toBe('confirmed');
    expect((mocks.lastUpdate?.discovery as Record<string, unknown>).confirmed_by_email).toBe('client@acme.com');
    expect(mocks.sendAdminDiscoveryBriefConfirmedNotification).toHaveBeenCalledTimes(1);
  });

  it('blocks client core field edits after confirmation (409 DISCOVERY_LOCKED) but allows append-only unknowns', async () => {
    mocks.existingScope = {
      id: 's1',
      scope_code: 'SCOPE-FDE3',
      client_email: 'client@acme.com',
      base_engine: '48-Hour Problem Diagnosis',
      features: [],
      deposit_paid: true,
      discovery: { ...validDiscovery, status: 'confirmed', unknowns: ['Existing unknown'] },
    };

    const lockedRes = await POST(
      makeReq({
        scopeCode: 'SCOPE-FDE3',
        discovery: {
          ...validDiscovery,
          status: 'confirmed',
          problem_statement: 'Changed the problem statement after co-signing!',
        },
      })
    );
    expect(lockedRes.status).toBe(409);
    expect((await lockedRes.json()).code).toBe('DISCOVERY_LOCKED');

    const appendRes = await POST(
      makeReq({
        scopeCode: 'SCOPE-FDE3',
        discovery: {
          ...validDiscovery,
          status: 'confirmed',
          unknowns: ['Existing unknown', 'New unknown item'],
        },
      })
    );
    expect(appendRes.status).toBe(200);
    expect((mocks.lastUpdate?.discovery as Record<string, unknown>).unknowns).toEqual([
      'Existing unknown',
      'New unknown item',
    ]);
  });

  it('enforces admin 409 FDE_PHASE_GUARD with missing prerequisites and emails on ready/phase change', async () => {
    mocks.getVerifiedSessionEmail.mockResolvedValue('admin@prateeq.in');
    mocks.isAdminEmail.mockReturnValue(true);
    mocks.existingScope = {
      id: 's1',
      scope_code: 'SCOPE-FDE4',
      client_email: 'client@acme.com',
      base_engine: '48-Hour Problem Diagnosis',
      features: [],
      discovery: validDiscovery,
    };

    const guardRes = await POST(
      makeReq({
        scopeCode: 'SCOPE-FDE4',
        discovery: { ...validDiscovery, phase: 'pilot', status: 'intake' },
      })
    );
    expect(guardRes.status).toBe(409);
    const guardJson = await guardRes.json();
    expect(guardJson.code).toBe('FDE_PHASE_GUARD');
    expect(guardJson.missing.length).toBeGreaterThanOrEqual(3);

    const readyRes = await POST(
      makeReq({
        scopeCode: 'SCOPE-FDE4',
        discovery: {
          ...validDiscovery,
          status: 'ready_for_review',
          diagnosis_summary: 'Clear bottleneck identified.',
        },
      })
    );
    expect(readyRes.status).toBe(200);
    expect(mocks.sendClientDiagnosisReadyNotification).toHaveBeenCalledTimes(1);

    mocks.existingScope = {
      ...mocks.existingScope,
      discovery: {
        ...validDiscovery,
        status: 'confirmed',
        success_metrics: [{ metric: 'Turnaround', baseline: '2d', target: '<2h' }],
        pilot_recommendation: { decision: 'pilot', summary: 'Automate quotes for top 20 SKUs.' },
      },
    };
    const pilotRes = await POST(
      makeReq({
        scopeCode: 'SCOPE-FDE4',
        discovery: {
          ...validDiscovery,
          phase: 'pilot',
          status: 'confirmed',
          success_metrics: [{ metric: 'Turnaround', baseline: '2d', target: '<2h' }],
          pilot_recommendation: { decision: 'pilot', summary: 'Automate quotes for top 20 SKUs.' },
        },
      })
    );
    expect(pilotRes.status).toBe(200);
    expect(mocks.sendClientFdePhaseAdvancedNotification).toHaveBeenCalledTimes(1);
  });

  it('supports admin sourceLeadId conversion and parentScopeId pilot linking', async () => {
    mocks.getVerifiedSessionEmail.mockResolvedValue('admin@prateeq.in');
    mocks.isAdminEmail.mockReturnValue(true);
    mocks.sourceLead = {
      id: 'lead-123',
      company_name: 'Lead Corp',
      contact_email: 'lead@corp.io',
      discovery: validDiscovery,
    };

    const res = await POST(
      makeReq({
        scopeCode: 'SCOPE-LEAD1',
        targetClientEmail: 'lead@corp.io',
        sourceLeadId: 'lead-123',
        parentScopeId: 'parent-audit-uuid',
      })
    );
    expect(res.status).toBe(200);
    expect(mocks.lastInsert?.parent_scope_id).toBe('parent-audit-uuid');
    expect((mocks.lastInsert?.discovery as Record<string, unknown>).mode).toBe('fde');
    expect(mocks.leadUpdateCalls).toBe(1);
  });

  it('preserves existing totals on unlocked client discovery-only updates and accepts minimal confirm payload', async () => {
    mocks.existingScope = {
      id: 's-unlocked',
      scope_code: 'SCOPE-UNL1',
      client_email: 'client@acme.com',
      base_engine: '48-Hour Problem Diagnosis',
      features: [],
      total_cost_inr: 20000,
      total_cost_usd: 300,
      currency: 'INR',
      deposit_paid: false,
      signed_at: null,
      discovery: {
        ...validDiscovery,
        status: 'ready_for_review',
        diagnosis_summary: 'Bottleneck confirmed.',
      },
    };

    const res = await POST(
      makeReq({
        scopeCode: 'SCOPE-UNL1',
        discovery: {
          mode: 'fde',
          status: 'confirmed',
        },
      })
    );
    expect(res.status).toBe(200);
    expect(mocks.lastUpdate?.total_cost_inr).toBe(20000);
    expect(mocks.lastUpdate?.total_cost_usd).toBe(300);
    expect((mocks.lastUpdate?.discovery as Record<string, unknown>).status).toBe('confirmed');
    expect((mocks.lastUpdate?.discovery as Record<string, unknown>).problem_statement).toBe(
      validDiscovery.problem_statement
    );
  });

  it('snaps tampered client totalCostINR on 48-Hour Problem Diagnosis back to catalog price', async () => {
    const res = await POST(
      makeReq({
        scopeCode: 'SCOPE-TAMPER',
        baseEngineTitle: '48-Hour Problem Diagnosis',
        totalCostINR: 1,
        totalCostUSD: 1,
        discovery: validDiscovery,
      })
    );
    expect(res.status).toBe(200);
    expect(mocks.lastInsert?.total_cost_inr).toBe(20000);
    expect(mocks.lastInsert?.total_cost_usd).toBe(300);
  });

  it('does not mark intake_leads converted when FDE guard or client lock rejects save-scope', async () => {
    mocks.getVerifiedSessionEmail.mockResolvedValue('admin@prateeq.in');
    mocks.isAdminEmail.mockReturnValue(true);
    mocks.sourceLead = {
      id: 'lead-guard',
      company_name: 'Guard Corp',
      contact_email: 'guard@corp.io',
      discovery: validDiscovery,
    };

    const res = await POST(
      makeReq({
        scopeCode: 'SCOPE-GUARD',
        targetClientEmail: 'guard@corp.io',
        sourceLeadId: 'lead-guard',
        discovery: { ...validDiscovery, phase: 'pilot', status: 'intake' },
      })
    );
    expect(res.status).toBe(409);
    expect(mocks.leadUpdateCalls).toBe(0);
  });

  it('preserves admin credited pilot price when creating a linked pilot scope with parentScopeId', async () => {
    mocks.getVerifiedSessionEmail.mockResolvedValue('admin@prateeq.in');
    mocks.isAdminEmail.mockReturnValue(true);

    const res = await POST(
      makeReq({
        scopeCode: 'SCOPE-PILOT1',
        targetClientEmail: 'client@acme.com',
        baseEngineTitle: 'Full-Stack SaaS MVP Core Engine',
        totalCostINR: 155000,
        totalCostUSD: 2100,
        parentScopeId: 'parent-audit-uuid',
        discovery: {
          ...validDiscovery,
          phase: 'pilot',
          status: 'confirmed',
          success_metrics: [{ metric: 'Turnaround', baseline: '2d', target: '<2h' }],
          pilot_recommendation: { decision: 'pilot', summary: 'Automate quotes.' },
        },
      })
    );
    expect(res.status).toBe(200);
    expect(mocks.lastInsert?.total_cost_inr).toBe(155000);
    expect(mocks.lastInsert?.total_cost_usd).toBe(2100);
    expect(mocks.lastInsert?.parent_scope_id).toBe('parent-audit-uuid');
  });

  it('preserves credited totals on unpaid/unsigned linked pilot scope when client sends full dashboard payload', async () => {
    mocks.existingScope = {
      id: 'pilot-1',
      scope_code: 'SCOPE-PILOT2',
      client_email: 'client@acme.com',
      base_engine: 'Full-Stack SaaS MVP Core Engine',
      features: [],
      brand_asset: 'Standard',
      maintenance_plan: 'Self-Managed (30-Day Warranty)',
      currency: 'INR',
      total_cost_inr: 155000,
      total_cost_usd: 2100,
      deposit_paid: false,
      signed_at: null,
      parent_scope_id: 'parent-audit-uuid',
      metadata: {
        convertedFromDiagnosis: 'SCOPE-AUDIT1',
        auditFeeCreditApplied: true,
      },
      discovery: {
        ...validDiscovery,
        phase: 'pilot',
        status: 'confirmed',
        unknowns: ['Existing unknown'],
      },
    };

    const res = await POST(
      makeReq({
        scopeCode: 'SCOPE-PILOT2',
        companyName: 'Acme (Pilot)',
        baseEngineTitle: 'Full-Stack SaaS MVP Core Engine',
        selectedFeatures: [],
        brandAssetOption: 'Standard',
        maintenancePlan: 'Self-Managed (30-Day Warranty)',
        currency: 'INR',
        totalCostINR: 155000,
        totalCostUSD: 2100,
        metadata: {
          convertedFromDiagnosis: 'SCOPE-AUDIT1',
          auditFeeCreditApplied: true,
        },
        discovery: {
          ...validDiscovery,
          phase: 'pilot',
          status: 'confirmed',
          unknowns: ['Existing unknown', 'New pilot unknown'],
        },
      })
    );
    expect(res.status).toBe(200);
    expect(mocks.lastUpdate?.total_cost_inr).toBe(155000);
    expect(mocks.lastUpdate?.total_cost_usd).toBe(2100);
    expect(mocks.lastUpdate?.metadata).toEqual({
      convertedFromDiagnosis: 'SCOPE-AUDIT1',
      auditFeeCreditApplied: true,
    });
    expect((mocks.lastUpdate?.discovery as Record<string, unknown>).unknowns).toEqual([
      'Existing unknown',
      'New pilot unknown',
    ]);

    // Even if client tampers totalCostINR or linkage metadata on unchanged selections, existing values stay intact
    const tamperRes = await POST(
      makeReq({
        scopeCode: 'SCOPE-PILOT2',
        baseEngineTitle: 'Full-Stack SaaS MVP Core Engine',
        selectedFeatures: [],
        brandAssetOption: 'Standard',
        maintenancePlan: 'Self-Managed (30-Day Warranty)',
        currency: 'INR',
        totalCostINR: 1,
        totalCostUSD: 1,
        metadata: {
          convertedFromDiagnosis: 'FAKE-CODE',
          auditFeeCreditApplied: false,
        },
        discovery: {
          mode: 'fde',
          unknowns: ['Another unknown'],
        },
      })
    );
    expect(tamperRes.status).toBe(200);
    expect(mocks.lastUpdate?.total_cost_inr).toBe(155000);
    expect(mocks.lastUpdate?.total_cost_usd).toBe(2100);
    expect(mocks.lastUpdate?.metadata).toEqual({
      convertedFromDiagnosis: 'SCOPE-AUDIT1',
      auditFeeCreditApplied: true,
    });

    // Admin updating an existing linked pilot scope with explicit credited totals should honor the new fee
    mocks.getVerifiedSessionEmail.mockResolvedValue('admin@prateeq.in');
    mocks.isAdminEmail.mockReturnValue(true);
    const adminAdjustRes = await POST(
      makeReq({
        scopeCode: 'SCOPE-PILOT2',
        baseEngineTitle: 'Full-Stack SaaS MVP Core Engine',
        totalCostINR: 145000,
        totalCostUSD: 1950,
      })
    );
    expect(adminAdjustRes.status).toBe(200);
    expect(mocks.lastUpdate?.total_cost_inr).toBe(145000);
    expect(mocks.lastUpdate?.total_cost_usd).toBe(1950);
  });

  it('recalculates canonical price when non-admin changes commercial selections on an unpaid linked pilot scope', async () => {
    mocks.existingScope = {
      id: 'pilot-2',
      scope_code: 'SCOPE-PILOT3',
      client_email: 'client@acme.com',
      base_engine: 'Full-Stack SaaS MVP Core Engine',
      features: [],
      brand_asset: 'Standard',
      maintenance_plan: 'Self-Managed (30-Day Warranty)',
      currency: 'INR',
      total_cost_inr: 155000,
      total_cost_usd: 2100,
      deposit_paid: false,
      signed_at: null,
      parent_scope_id: 'parent-audit-uuid',
      metadata: {},
      discovery: { ...validDiscovery, phase: 'pilot', status: 'confirmed' },
    };

    const res = await POST(
      makeReq({
        scopeCode: 'SCOPE-PILOT3',
        baseEngineTitle: 'Full-Stack SaaS MVP Core Engine',
        selectedFeatures: ['Custom API Integration'],
        currency: 'INR',
        totalCostINR: 155000,
        totalCostUSD: 2100,
      })
    );
    expect(res.status).toBe(200);
    expect(mocks.lastUpdate?.total_cost_inr).toBe(175000);
    expect(mocks.lastUpdate?.total_cost_usd).toBe(2400);
  });

  it('allows admin to clear optional diagnosis fields while preserving audit-trail fields', async () => {
    mocks.getVerifiedSessionEmail.mockResolvedValue('admin@prateeq.in');
    mocks.isAdminEmail.mockReturnValue(true);
    mocks.existingScope = {
      id: 's-clear',
      scope_code: 'SCOPE-CLR1',
      client_email: 'client@acme.com',
      base_engine: '48-Hour Problem Diagnosis',
      features: [],
      discovery: {
        ...validDiscovery,
        status: 'confirmed',
        desired_outcome: 'Reduce quote time to 1 hour',
        diagnosis_summary: 'Manual copy-paste across 3 tools',
        root_cause: 'No structured intake schema',
        options: [{ label: 'Option A', approach: 'Automate intake', effort: 'low', risk: 'low' }],
        pilot_recommendation: { decision: 'pilot', summary: 'Build intake wizard pilot' },
        diagnosis_ready_at: '2026-12-18T10:00:00.000Z',
        confirmed_at: '2026-12-18T12:00:00.000Z',
        confirmed_by_email: 'client@acme.com',
        pilot_scope_code: 'SCOPE-PILOT9',
      },
    };

    const clearRes = await POST(
      makeReq({
        scopeCode: 'SCOPE-CLR1',
        discovery: {
          ...validDiscovery,
          status: 'confirmed',
          desired_outcome: '',
          diagnosis_summary: '',
          root_cause: '',
          options: [],
          pilot_recommendation: null,
        },
      })
    );
    expect(clearRes.status).toBe(200);
    const saved = mocks.lastUpdate?.discovery as Record<string, unknown>;
    expect(saved.desired_outcome).toBeUndefined();
    expect(saved.diagnosis_summary).toBeUndefined();
    expect(saved.root_cause).toBeUndefined();
    expect(saved.options).toBeUndefined();
    expect(saved.pilot_recommendation).toBeUndefined();
    expect(saved.diagnosis_ready_at).toBe('2026-12-18T10:00:00.000Z');
    expect(saved.confirmed_at).toBe('2026-12-18T12:00:00.000Z');
    expect(saved.confirmed_by_email).toBe('client@acme.com');
    expect(saved.pilot_scope_code).toBe('SCOPE-PILOT9');

    // Partial admin update omitting fields should NOT erase existing values
    mocks.existingScope = {
      ...mocks.existingScope,
      discovery: {
        ...validDiscovery,
        phase: 'pilot',
        status: 'confirmed',
        diagnosis_summary: 'Retained summary',
        root_cause: 'Retained root cause',
        systems: [{ name: 'HubSpot', kind: 'system_of_record', owner: 'Ops', access_status: 'available', integration: 'REST' }],
        success_metrics: [{ metric: 'Turnaround', baseline: '2d', target: '<2h' }],
        pilot_recommendation: { decision: 'pilot', summary: 'Ship quote pilot' },
        unknowns: ['Existing unknown'],
      },
    };
    const partialRes = await POST(
      makeReq({
        scopeCode: 'SCOPE-CLR1',
        discovery: {
          mode: 'fde',
          status: 'confirmed',
        },
      })
    );
    expect(partialRes.status).toBe(200);
    const partialSaved = mocks.lastUpdate?.discovery as Record<string, unknown>;
    expect(partialSaved.diagnosis_summary).toBe('Retained summary');
    expect(partialSaved.root_cause).toBe('Retained root cause');
    expect(partialSaved.phase).toBe('pilot');
    expect(partialSaved.problem_statement).toBe(validDiscovery.problem_statement);
    expect(partialSaved.current_workflow).toBe(validDiscovery.current_workflow);
    expect(partialSaved.systems).toEqual([
      { name: 'HubSpot', kind: 'system_of_record', owner: 'Ops', access_status: 'available', integration: 'REST' },
    ]);
    expect(partialSaved.success_metrics).toEqual([{ metric: 'Turnaround', baseline: '2d', target: '<2h' }]);
    expect(partialSaved.unknowns).toEqual(['Existing unknown']);
  });

  it('allows partial client discovery updates omitting status on ready_for_review and confirmed briefs without 409', async () => {
    mocks.existingScope = {
      id: 's-review',
      scope_code: 'SCOPE-REV1',
      client_email: 'client@acme.com',
      base_engine: '48-Hour Problem Diagnosis',
      features: [],
      total_cost_inr: 20000,
      total_cost_usd: 300,
      discovery: {
        ...validDiscovery,
        status: 'ready_for_review',
        unknowns: ['Existing U1'],
      },
    };

    const reviewAppendRes = await POST(
      makeReq({
        scopeCode: 'SCOPE-REV1',
        discovery: {
          mode: 'fde',
          unknowns: ['New U2'],
        },
      })
    );
    expect(reviewAppendRes.status).toBe(200);
    expect((mocks.lastUpdate?.discovery as Record<string, unknown>).status).toBe('ready_for_review');
    expect((mocks.lastUpdate?.discovery as Record<string, unknown>).unknowns).toEqual([
      'Existing U1',
      'New U2',
    ]);

    // Explicit revert to intake must still return 409
    const revertReviewRes = await POST(
      makeReq({
        scopeCode: 'SCOPE-REV1',
        discovery: {
          mode: 'fde',
          status: 'intake',
        },
      })
    );
    expect(revertReviewRes.status).toBe(409);

    mocks.existingScope = {
      ...mocks.existingScope,
      discovery: {
        ...validDiscovery,
        status: 'confirmed',
        unknowns: ['Existing U1'],
      },
    };

    const confirmedAppendRes = await POST(
      makeReq({
        scopeCode: 'SCOPE-REV1',
        discovery: {
          mode: 'fde',
          unknowns: ['Confirmed U2'],
        },
      })
    );
    expect(confirmedAppendRes.status).toBe(200);
    expect((mocks.lastUpdate?.discovery as Record<string, unknown>).status).toBe('confirmed');
    expect((mocks.lastUpdate?.discovery as Record<string, unknown>).unknowns).toEqual([
      'Existing U1',
      'Confirmed U2',
    ]);

    const revertConfirmedRes = await POST(
      makeReq({
        scopeCode: 'SCOPE-REV1',
        discovery: {
          mode: 'fde',
          status: 'ready_for_review',
        },
      })
    );
    expect(revertConfirmedRes.status).toBe(409);
  });

  it('allows partial client intake update omitting problem_statement and current_workflow without 400', async () => {
    mocks.existingScope = {
      id: 's-intake',
      scope_code: 'SCOPE-INT1',
      client_email: 'client@acme.com',
      base_engine: '48-Hour Problem Diagnosis',
      features: [],
      total_cost_inr: 20000,
      total_cost_usd: 300,
      discovery: {
        ...validDiscovery,
        status: 'intake',
      },
    };

    const res = await POST(
      makeReq({
        scopeCode: 'SCOPE-INT1',
        discovery: {
          mode: 'fde',
          desired_outcome: 'Cut quote turnaround under 2 hours.',
        },
      })
    );
    expect(res.status).toBe(200);
    const saved = mocks.lastUpdate?.discovery as Record<string, unknown>;
    expect(saved.problem_statement).toBe(validDiscovery.problem_statement);
    expect(saved.current_workflow).toBe(validDiscovery.current_workflow);
    expect(saved.desired_outcome).toBe('Cut quote turnaround under 2 hours.');
  });
});
