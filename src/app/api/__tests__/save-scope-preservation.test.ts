import { describe, it, expect, vi, beforeEach } from 'vitest';

const capturedUpdates: Array<Record<string, unknown>> = [];
const capturedDeliverablesUpserts: Array<Record<string, unknown>> = [];
let mockDeliverablesRow: Record<string, unknown> | null = null;
let mockExistingScopeRow: Record<string, unknown> | null = null;
let mockSessionEmail = 'prateeqsharma@gmail.com';

const existingScopeFixture = {
  id: 'scope-preserve-1',
  scope_code: 'SCOPE-PRESERVE-1',
  client_email: 'client@acme.io',
  company_name: 'Acme Labs',
  client_phone: '+91-9999999999',
  base_engine: 'Custom SaaS App',
  features: ['auth'],
  brand_asset: 'I Have Everything Ready',
  maintenance_plan: 'Self-Managed (30-Day Warranty)',
  total_cost_inr: 120000,
  total_cost_usd: 1500,
  currency: 'INR',
  payment_structure: '40/30/30',
  timeline: '6 Weeks Sprint',
  business_kpi: 'Increase qualified demos by 40%',
  signed_at: '2026-12-01T10:00:00.000Z',
  signed_by_email: 'client@acme.io',
  sow_hash: 'sow-hash-1',
  deposit_paid: true,
  beta_paid: false,
  balance_paid: false,
  catalog_version: 2,
  pricing_snapshot: null,
  onboarding_checklist: {
    sow_accepted: true,
    item_notes: { content_copy_source: 'https://drive.google.com/folder/1' },
  },
  delivery_stage: 'building',
  blocker_status: { state: 'clear' },
  metadata: { customKey: 'keep-me' },
};

vi.mock('@/data/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table === 'client_scopes') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: mockExistingScopeRow ?? existingScopeFixture,
                error: null,
              }),
            }),
          }),
          update: (payload: Record<string, unknown>) => {
            capturedUpdates.push(payload);
            return {
              eq: async () => ({ error: null }),
            };
          },
        };
      }
      if (table === 'clients') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: 'client-1' }, error: null }),
            }),
          }),
          update: () => ({
            eq: async () => ({ error: null }),
          }),
        };
      }
      if (table === 'intake_leads') {
        return {
          update: () => ({
            eq: () => ({
              in: async () => ({ error: null }),
            }),
          }),
        };
      }
      if (table === 'project_deliverables') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: mockDeliverablesRow, error: null }),
            }),
          }),
          upsert: async (payload: Record<string, unknown>) => {
            capturedDeliverablesUpserts.push(payload);
            return { error: null };
          },
        };
      }
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      };
    },
  },
}));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async () => mockSessionEmail),
}));

vi.mock('@/lib/auth', () => ({
  isAdminEmail: vi.fn((email?: string | null) => email?.toLowerCase() === 'prateeqsharma@gmail.com'),
}));

vi.mock('@/lib/emailNotification', () => ({
  sendAdminScopeSavedNotification: vi.fn(async () => true),
  sendAdminOnboardingCompletedNotification: vi.fn(async () => true),
  sendClientMilestoneStageAdvancedNotification: vi.fn(async () => true),
}));

vi.mock('@/lib/notificationPreferences', () => ({
  shouldSendClientEmail: vi.fn(async () => false),
}));

import { POST } from '@/app/api/client/save-scope/route';

describe('POST /api/client/save-scope admin partial update preservation', () => {
  beforeEach(() => {
    capturedUpdates.length = 0;
    capturedDeliverablesUpserts.length = 0;
    mockDeliverablesRow = null;
    mockExistingScopeRow = null;
    mockSessionEmail = 'prateeqsharma@gmail.com';
  });

  it('preserves onboarding_checklist, timeline, business_kpi, client_phone, and signoff_pdf_url when omitted by admin ledger save', async () => {
    mockDeliverablesRow = {
      staging_url: 'https://old-staging.acme.io',
      production_url: 'https://app.acme.io',
      github_repo: 'https://github.com/acme/app',
      figma_url: 'https://figma.com/file/abc',
      signoff_pdf_url: 'https://storage.example.com/signed-sow.pdf',
    };

    const req = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scopeCode: 'SCOPE-PRESERVE-1',
        companyName: 'Acme Labs',
        baseEngineTitle: 'Custom SaaS App',
        selectedFeatures: ['auth'],
        deliveryStage: 'staging',
        deliverables: {
          staging_url: 'https://staging.acme.io',
        },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(capturedUpdates).toHaveLength(1);

    const saved = capturedUpdates[0];
    expect(saved.onboarding_checklist).toEqual(existingScopeFixture.onboarding_checklist);
    expect(saved.timeline).toBe('6 Weeks Sprint');
    expect(saved.business_kpi).toBe('Increase qualified demos by 40%');
    expect(saved.client_phone).toBe('+91-9999999999');
    expect(saved.delivery_stage).toBe('staging');

    expect(capturedDeliverablesUpserts).toHaveLength(1);
    expect(capturedDeliverablesUpserts[0]).toEqual(
      expect.objectContaining({
        staging_url: 'https://staging.acme.io',
        production_url: 'https://app.acme.io',
        github_repo: 'https://github.com/acme/app',
        figma_url: 'https://figma.com/file/abc',
        signoff_pdf_url: 'https://storage.example.com/signed-sow.pdf',
      })
    );
  });

  it('blocks non-admin first-time SOW signing on an expired quote with 410 QUOTE_EXPIRED while allowing signed quotes or admin updates', async () => {
    mockSessionEmail = 'client@acme.io';
    mockExistingScopeRow = {
      ...existingScopeFixture,
      signed_at: null,
      signed_by_email: null,
      sow_hash: null,
      deposit_paid: false,
      valid_until: '2025-01-01T00:00:00.000Z',
      onboarding_checklist: { sow_accepted: false },
    };

    const signReq = new Request('http://localhost/api/client/save-scope', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scopeCode: 'SCOPE-PRESERVE-1',
        companyName: 'Acme Labs',
        baseEngineTitle: 'Custom SaaS App',
        selectedFeatures: ['auth'],
        signedAt: '2026-12-14T10:00:00.000Z',
        onboardingChecklist: { sow_accepted: true },
      }),
    });

    const blockedRes = await POST(signReq);
    expect(blockedRes.status).toBe(410);
    const blockedBody = await blockedRes.json();
    expect(blockedBody.code).toBe('QUOTE_EXPIRED');
    expect(capturedUpdates).toHaveLength(0);

    // Signed-but-unpaid quotes remain editable/valid past valid_until
    mockExistingScopeRow = {
      ...mockExistingScopeRow,
      signed_at: '2025-01-01T00:00:00.000Z',
      sow_hash: 'existing-sow-hash',
    };
    const alreadySignedRes = await POST(
      new Request('http://localhost/api/client/save-scope', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scopeCode: 'SCOPE-PRESERVE-1',
          companyName: 'Acme Labs',
          baseEngineTitle: 'Custom SaaS App',
          selectedFeatures: ['auth'],
          onboardingChecklist: { sow_accepted: true, async_kickoff_brief: true },
        }),
      })
    );
    expect(alreadySignedRes.status).toBe(200);
    expect(capturedUpdates).toHaveLength(1);

    // Admin updates on an expired unsigned quote remain allowed (not blocked by 410)
    mockSessionEmail = 'prateeqsharma@gmail.com';
    mockExistingScopeRow = {
      ...existingScopeFixture,
      signed_at: null,
      signed_by_email: null,
      sow_hash: null,
      deposit_paid: false,
      valid_until: '2025-01-01T00:00:00.000Z',
    };
    const adminExpiredRes = await POST(
      new Request('http://localhost/api/client/save-scope', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scopeCode: 'SCOPE-PRESERVE-1',
          companyName: 'Acme Labs',
          baseEngineTitle: 'Custom SaaS App',
          selectedFeatures: ['auth'],
          deliveryStage: 'discovery',
        }),
      })
    );
    expect(adminExpiredRes.status).toBe(200);
    expect(capturedUpdates).toHaveLength(2);
  });
});
