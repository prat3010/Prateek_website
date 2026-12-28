import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../client/copilot/route';
import { RetrieverClient } from '@/lib/rag-client';
import { encryptSecret, hashSecret } from '@/lib/secretBox';

const mocks = vi.hoisted(() => {
  const state = {
    scopes: [] as Record<string, unknown>[],
    changeOrders: [] as Record<string, unknown>[],
    tenantKeys: {} as Record<string, Record<string, unknown> | null>,
    unauthorized: false,
  };

  const fromFn = vi.fn();
  const selectFn = vi.fn();
  const eqFn = vi.fn();
  const orderFn = vi.fn();

  const chain = {
    select: selectFn,
    eq: eqFn,
    order: orderFn,
  };

  selectFn.mockReturnValue(chain);
  orderFn.mockImplementation(() => Promise.resolve({ data: state.scopes, error: null }));
  eqFn.mockImplementation((column: string) => {

    if (column === 'client_email') {

      return {
        ...chain,
        order: vi.fn().mockResolvedValue({ data: state.scopes, error: null }),
      };
    }

    if (column === 'scope_code') {
      return {
        order: vi.fn().mockResolvedValue({ data: state.changeOrders, error: null }),
      };
    }
    return chain;
  });

  return { state, fromFn, selectFn, eqFn, orderFn, chain };
});

vi.mock('@/data/supabase', () => ({
  get supabase() {
    return {
      from: vi.fn((table: string) => {
        if (table === 'scope_change_orders') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({ data: mocks.state.changeOrders, error: null }),
              }),
            }),
          };
        }
        if (table === 'rag_tenants' || table === 'rag_tenant_credentials') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: mocks.state.tenantKeys[table] ?? null,
                  error: null,
                }),
              }),
            }),
          };
        }
        return mocks.chain;
      }),
    };
  },
}));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async () => (mocks.state.unauthorized ? null : 'client@example.com')),
  getVerifiedSessionUser: vi.fn(async () => (mocks.state.unauthorized ? null : { id: 'usr-123', email: 'client@example.com' })),
}));

describe('POST /api/client/copilot', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.state.unauthorized = false;
    mocks.state.changeOrders = [];
    mocks.state.tenantKeys = {};
    process.env.RAG_KEY_ENCRYPTION_KEY = Buffer.alloc(32, 3).toString('base64');
    mocks.state.scopes = [
      {
        id: 'scope-101',
        scope_code: 'SCOPE-8899',
        company_name: 'Apex Innovations',
        client_email: 'client@example.com',
        base_engine: 'SaaS AI Platform Engine',
        features: ['OAuth Authentication & RBAC', 'pgvector Semantic Search', 'Razorpay Subscriptions'],
        timeline: '3-4 Weeks',
        maintenance_plan: 'Managed 99.9% Uptime Retainer',
        brand_asset: 'Complete Design Kit',
        business_kpi: 'Sub-500ms AI search across 10k enterprise documents',
        delivery_stage: 'engineering',
        deposit_paid: true,
        sow_hash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        total_cost_inr: 450000,
        total_cost_usd: 5400,
        currency: 'INR',
        payment_structure: '50/50 Deposit & Completion',
      },
    ];
  });

  it('rejects unauthorized requests without session token', async () => {
    mocks.state.unauthorized = true;
    const req = new NextRequest('http://localhost:3000/api/client/copilot', {
      method: 'POST',
      body: JSON.stringify({ query: 'What features are in my scope?' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toContain('Unauthorized');
  });

  it('rejects empty query parameter', async () => {
    const req = new NextRequest('http://localhost:3000/api/client/copilot', {
      method: 'POST',
      body: JSON.stringify({ query: '   ' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error.toLowerCase()).toContain('query parameter is required');
  });

  it('handles client with no scopes gracefully', async () => {
    mocks.state.scopes = [];
    const req = new NextRequest('http://localhost:3000/api/client/copilot', {
      method: 'POST',
      body: JSON.stringify({ query: 'Show me my deliverables' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.answer).toContain('do not have an active project scope');
    expect(json.citations).toEqual([]);
  });

  it('answers feature and deliverables queries with grounding and citations', async () => {
    const req = new NextRequest('http://localhost:3000/api/client/copilot', {
      method: 'POST',
      body: JSON.stringify({ query: 'What modules and features are included?' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.answer).toContain('SaaS AI Platform Engine');
    expect(json.answer).toContain('OAuth Authentication & RBAC');
    expect(json.scope_code).toBe('SCOPE-8899');
    expect(json.citations.length).toBeGreaterThan(0);
    expect(json.citations.some((c: { type: string }) => c.type === 'sow')).toBe(true);
  });

  it('answers financial and pricing queries with currency and payment breakdown', async () => {
    const req = new NextRequest('http://localhost:3000/api/client/copilot', {
      method: 'POST',
      body: JSON.stringify({ query: 'What is the total cost and payment terms?' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.answer).toContain('₹4,50,000');
    expect(json.answer).toContain('50/50 Deposit & Completion');
  });

  it('answers milestone and schedule queries with current delivery stage', async () => {
    const req = new NextRequest('http://localhost:3000/api/client/copilot', {
      method: 'POST',
      body: JSON.stringify({ query: 'What is the current delivery milestone status?' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.answer).toContain('Phase 2: Core Engineering');
    expect(json.answer).toContain('3-4 Weeks');
    expect(json.delivery_stage).toBe('engineering');
  });

  it('answers SLA and warranty queries with maintenance plan', async () => {
    const req = new NextRequest('http://localhost:3000/api/client/copilot', {
      method: 'POST',
      body: JSON.stringify({ query: 'What warranty and maintenance SLA is included?' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.answer).toContain('Managed 99.9% Uptime Retainer');
  });

  it('includes Phase 2 Change Orders when present in context', async () => {
    mocks.state.changeOrders = [
      {
        id: 'co-1',
        change_order_number: 'CO-SCOPE-8899-01',
        scope_code: 'SCOPE-8899',
        added_features: ['Multi-Language Localization', 'Custom PDF Export'],
        delta_inr: 75000,
        delta_usd: 900,
        status: 'approved',
      },
    ];

    const req = new NextRequest('http://localhost:3000/api/client/copilot', {
      method: 'POST',
      body: JSON.stringify({ query: 'List all features including change orders' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.answer).toContain('CO-SCOPE-8899-01');
    expect(json.answer).toContain('Multi-Language Localization');
    expect(json.citations.some((c: { type: string }) => c.type === 'change_order')).toBe(true);
  });

  it('invokes authentic RetrieverClient.chatComplete when retriever_tenant_id is present', async () => {
    mocks.state.scopes = [
      {
        id: 'scope-202',
        scope_code: 'SCOPE-9900',
        company_name: 'Nexus Clinical',
        client_email: 'client@example.com',
        base_engine: 'SaaS AI Platform Engine',
        features: ['pgvector Semantic Search'],
        retriever_tenant_id: 'ten_nexus_clin_9900',
        metadata: { retriever_api_key: 'custom_tenant_key_77' },
        deposit_paid: true,
      },
    ];

    const createSessionSpy = vi
      .spyOn(RetrieverClient.prototype, 'createSession')
      .mockResolvedValue({ sessionId: 'sess-xyz-123', createdAt: '2026-10-20T00:00:00Z' });

    const chatCompleteSpy = vi
      .spyOn(RetrieverClient.prototype, 'chatComplete')
      .mockResolvedValue({
        text: 'According to your verified SOW document, pgvector Semantic Search is fully provisioned with sub-second latency.',
        citations: [{ id: 'doc-sow-9900', title: 'Nexus SOW Blueprint', document_id: 'doc-sow-9900' }],
      });

    const req = new NextRequest('http://localhost:3000/api/client/copilot', {
      method: 'POST',
      body: JSON.stringify({ query: 'What is my vector search architecture?' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(createSessionSpy).toHaveBeenCalledWith(expect.any(AbortSignal));
    expect(chatCompleteSpy).toHaveBeenCalledWith(
      'sess-xyz-123',
      expect.stringContaining('What is my vector search architecture?'),
      expect.any(AbortSignal)
    );
    expect(json.answer).toContain('According to your verified SOW document');
    expect(json.citations.some((c: { id: string }) => c.id === 'doc-sow-9900')).toBe(true);

    createSessionSpy.mockRestore();
    chatCompleteSpy.mockRestore();
    vi.unstubAllEnvs();
  });

  it('prefers the encrypted tenant key over legacy scope metadata', async () => {
    const engineKey = 'ret_live_encrypted_tenant_key_88';
    mocks.state.scopes = [
      {
        id: 'scope-250',
        scope_code: 'SCOPE-9910',
        company_name: 'Encrypted Key Systems',
        client_email: 'client@example.com',
        base_engine: 'SaaS AI Platform Engine',
        features: ['pgvector Semantic Search'],
        retriever_tenant_id: 'ten_encrypted_9910',
        metadata: {},
        deposit_paid: true,
      },
    ];
    mocks.state.tenantKeys.rag_tenants = {
      api_key: '',
      api_key_hash: hashSecret(engineKey),
      api_key_ciphertext: encryptSecret(engineKey),
    };

    const createSessionSpy = vi
      .spyOn(RetrieverClient.prototype, 'createSession')
      .mockResolvedValue({ sessionId: 'sess-encrypted-123', createdAt: '2026-10-20T00:00:00Z' });
    const chatCompleteSpy = vi
      .spyOn(RetrieverClient.prototype, 'chatComplete')
      .mockResolvedValue({ text: 'Encrypted workspace answered.', citations: [] });

    const req = new NextRequest('http://localhost:3000/api/client/copilot', {
      method: 'POST',
      body: JSON.stringify({ query: 'What is in my encrypted workspace?' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(createSessionSpy).toHaveBeenCalled();
    expect(chatCompleteSpy).toHaveBeenCalled();

    createSessionSpy.mockRestore();
    chatCompleteSpy.mockRestore();
  });

  it('returns a truthful 502 when the authentic Retriever call fails', async () => {
    mocks.state.scopes = [
      {
        id: 'scope-303',
        scope_code: 'SCOPE-9901',
        company_name: 'Fallback Systems',
        client_email: 'client@example.com',
        base_engine: 'Full-Stack Web Engine',
        features: ['Supabase DB'],
        retriever_tenant_id: 'ten_fallback_9901',
        metadata: { retriever_api_key: 'tenant_key_fallback_9901' },
        deposit_paid: true,
      },
    ];

    const createSessionSpy = vi
      .spyOn(RetrieverClient.prototype, 'createSession')
      .mockRejectedValue(new Error('OCI VPS Connection Refused'));

    const req = new NextRequest('http://localhost:3000/api/client/copilot', {
      method: 'POST',
      body: JSON.stringify({ query: 'Explain my scope' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.retryable).toBe(true);
    expect(json.error).toContain('could not reach Retriever');

    createSessionSpy.mockRestore();
    vi.unstubAllEnvs();
  });

  it('returns a truthful 504 when the Retriever call exceeds the bounded budget', async () => {
    mocks.state.scopes = [
      {
        id: 'scope-404',
        scope_code: 'SCOPE-9902',
        company_name: 'Timeout Systems',
        client_email: 'client@example.com',
        base_engine: 'SaaS AI Platform Engine',
        features: ['pgvector Semantic Search'],
        retriever_tenant_id: 'ten_timeout_9902',
        metadata: { retriever_api_key: 'tenant_key_timeout_9902' },
        deposit_paid: true,
      },
    ];

    const createSessionSpy = vi
      .spyOn(RetrieverClient.prototype, 'createSession')
      .mockResolvedValue({ sessionId: 'sess-timeout-123', createdAt: '2026-10-20T00:00:00Z' });

    const chatCompleteSpy = vi
      .spyOn(RetrieverClient.prototype, 'chatComplete')
      .mockRejectedValue(
        Object.assign(new Error('The operation timed out.'), { name: 'TimeoutError' })
      );

    const req = new NextRequest('http://localhost:3000/api/client/copilot', {
      method: 'POST',
      body: JSON.stringify({ query: 'What is my vector search architecture?' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(504);
    const json = await res.json();
    expect(json.retryable).toBe(true);
    expect(json.error).toContain('timed out');

    createSessionSpy.mockRestore();
    chatCompleteSpy.mockRestore();
    vi.unstubAllEnvs();
  });

  it('targets requested scopeCode for multi-scope clients, returns 404 for unknown scopeCode, and honors 40/30/30 payment structure', async () => {
    mocks.state.scopes = [
      {
        id: 'scope-first',
        scope_code: 'SCOPE-FIRST',
        company_name: 'First Co',
        client_email: 'client@example.com',
        base_engine: 'Landing Page Core Engine',
        features: ['Automated Email Workflows'],
        timeline: '2 Weeks',
        maintenance_plan: 'Basic Care Plan',
        delivery_stage: 'architecture',
        deposit_paid: false,
        total_cost_inr: 30000,
        total_cost_usd: 400,
        currency: 'INR',
        payment_structure: '50/50',
      },
      {
        id: 'scope-second',
        scope_code: 'SCOPE-SECOND',
        company_name: 'Second Enterprise',
        client_email: 'client@example.com',
        base_engine: 'Full-Stack SaaS MVP Core Engine',
        features: ['Multi-Tenant Analytics'],
        timeline: '6 Weeks',
        maintenance_plan: 'Premium AI & Dev SLA Care Plan',
        delivery_stage: 'staging',
        deposit_paid: true,
        beta_paid: true,
        total_cost_inr: 300000,
        total_cost_usd: 3600,
        currency: 'INR',
        payment_structure: '40/30/30',
      },
    ];

    const secondReq = new NextRequest('http://localhost:3000/api/client/copilot', {
      method: 'POST',
      body: JSON.stringify({ query: 'What are my payment terms?', scopeCode: 'SCOPE-SECOND' }),
    });
    const secondRes = await POST(secondReq);
    expect(secondRes.status).toBe(200);
    const secondJson = await secondRes.json();
    expect(secondJson.scope_code).toBe('SCOPE-SECOND');
    expect(secondJson.answer).toContain('Second Enterprise');
    expect(secondJson.answer).toContain('40/30/30 Milestone Split');
    expect(secondJson.answer).toContain('Deposit Confirmed (40%)');
    expect(secondJson.answer).toContain('Staging Beta Confirmed (30%)');
    expect(secondJson.answer).not.toContain('50/50 Deposit');

    const missingReq = new NextRequest('http://localhost:3000/api/client/copilot', {
      method: 'POST',
      body: JSON.stringify({ query: 'Hello', scopeCode: 'SCOPE-UNKNOWN' }),
    });
    const missingRes = await POST(missingReq);
    expect(missingRes.status).toBe(404);
  });

  it('returns honest is_fallback=true and accurate Quick Service / Diagnostic context when Retriever is absent', async () => {
    mocks.state.scopes = [
      {
        id: 'scope-q1',
        scope_code: 'SCOPE-QUICK',
        company_name: 'FastSite Co',
        client_email: 'client@example.com',
        base_engine: 'Quick Service Sprint',
        features: ['Core Web Vitals Speed Sprint'],
        metadata: { engineId: 'quick_service', quickServiceIds: ['speed_optimization'], promoCode: { code: 'FAST10' } },
        total_cost_inr: 22500,
        total_cost_usd: 315,
        currency: 'USD',
      },
    ];
    const quickRes = await POST(
      new NextRequest('http://localhost:3000/api/client/copilot', {
        method: 'POST',
        body: JSON.stringify({ query: 'What is in my sprint?' }),
      })
    );
    expect(quickRes.status).toBe(200);
    const quickJson = await quickRes.json();
    expect(quickJson.is_fallback).toBe(true);
    expect(quickJson.answer).toContain('Quick Service Sprint');
    expect(quickJson.answer).toContain('FAST10');
    expect(quickJson.answer).not.toContain('Core web features');
  });

  it('reuses caller sessionId across turns without creating a new Retriever session and sets is_fallback=false', async () => {
    mocks.state.scopes = [
      {
        id: 'scope-live',
        scope_code: 'SCOPE-LIVE',
        company_name: 'Live Ops',
        client_email: 'client@example.com',
        base_engine: '48-Hour Problem Diagnosis',
        features: [],
        payment_structure: '100%',
        discovery: { mode: 'fde', problem_statement: 'Manual invoice triage across 4 inboxes.' },
        retriever_tenant_id: 'ten_live_99',
        metadata: { retriever_api_key: 'live_key_99', targetAudience: 'Ops directors' },
      },
    ];
    const createSessionSpy = vi.spyOn(RetrieverClient.prototype, 'createSession');
    const chatCompleteSpy = vi
      .spyOn(RetrieverClient.prototype, 'chatComplete')
      .mockResolvedValue({ text: 'Your diagnosis maps all 4 inboxes.', citations: [] } as never);

    try {
      const res = await POST(
        new NextRequest('http://localhost:3000/api/client/copilot', {
          method: 'POST',
          body: JSON.stringify({ query: 'Follow up question', sessionId: 'sess-existing-42' }),
        })
      );
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(createSessionSpy).not.toHaveBeenCalled();
      expect(chatCompleteSpy).toHaveBeenCalledWith(
        'sess-existing-42',
        expect.stringContaining('ProblemBrief: Manual invoice triage'),
        expect.anything()
      );
      expect(json.is_fallback).toBe(false);
      expect(json.session_id).toBe('sess-existing-42');
    } finally {
      createSessionSpy.mockRestore();
      chatCompleteSpy.mockRestore();
    }
  });
});
