import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => {
  const insertFn = vi.fn().mockReturnValue({
    select: vi.fn().mockReturnValue({
      maybeSingle: vi.fn().mockResolvedValue({
        data: { id: 'lead-uuid-123', draft_token: 'draft_SCOPE-123_1000' },
        error: null,
      }),
    }),
  });

  const updateFn = vi.fn().mockReturnValue({
    eq: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: 'lead-uuid-123', draft_token: 'draft_SCOPE-123_1000' },
          error: null,
        }),
      }),
    }),
  });

  const selectGteFn = vi.fn().mockResolvedValue({
    count: 0,
    data: [],
    error: null,
  });

  const maybeSingleFn = vi.fn().mockResolvedValue({ data: null, error: null });

  const selectEqFn = vi.fn().mockReturnValue({
    gte: selectGteFn,
    maybeSingle: maybeSingleFn,
  });

  const selectFn = vi.fn().mockReturnValue({
    eq: selectEqFn,
  });

  return { insertFn, updateFn, selectFn, selectEqFn, selectGteFn, maybeSingleFn };
});

vi.mock('@/data/supabase', () => ({
  get supabase() {
    return {
      from: vi.fn(() => ({
        insert: mocks.insertFn,
        update: mocks.updateFn,
        select: mocks.selectFn,
      })),
    };
  },
}));

import { POST } from '@/app/api/client/intake-draft/route';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('POST /api/client/intake-draft', () => {
  it('returns 400 when lead payload lacks companyName and contactEmail', async () => {
    const req = new Request('http://localhost/api/client/intake-draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseEngineTitle: 'Full-Stack Web Engine' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('persists draft intake lead into intake_leads table and sets prateeq_draft_token cookie', async () => {
    const payload = {
      companyName: 'Acme Test Corp',
      contactEmail: 'lead@acmetest.corp',
      contactPhone: '+919999999999',
      baseEngineTitle: 'Multi-Page Web App Core Engine',
      selectedFeatures: ['Authentication', 'Payments'],
      brandAssetOption: 'Complete Brand Kit',
      maintenancePlan: 'Standard SLA',
      totalCostINR: 250000,
      totalCostUSD: 3000,
    };

    const req = new Request('http://localhost/api/client/intake-draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);

    expect(mocks.insertFn).toHaveBeenCalled();
    const inserted = mocks.insertFn.mock.calls[0][0];
    expect(inserted.company_name).toBe('Acme Test Corp');
    expect(inserted.contact_email).toBe('lead@acmetest.corp');
    expect(inserted.status).toBe('new');

    const setCookieHeader = res.headers.get('set-cookie');
    expect(setCookieHeader).toContain('prateeq_draft_token=');
  });

  it('returns 429 when rate limit of 5 drafts per hour is exceeded', async () => {
    mocks.selectGteFn.mockResolvedValueOnce({
      count: 5,
      data: [],
      error: null,
    });

    const payload = {
      companyName: 'Acme Test Corp',
      contactEmail: 'lead@acmetest.corp',
    };

    const req = new Request('http://localhost/api/client/intake-draft', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '192.168.1.1',
      },
      body: JSON.stringify(payload),
    });

    const res = await POST(req);
    expect(res.status).toBe(429);
    const json = await res.json();
    expect(json.error).toBe('Too many draft submissions. Please try again later.');
    expect(mocks.insertFn).not.toHaveBeenCalled();
  });

  it('persists chatSessionId and chatTranscript to intake_leads when provided', async () => {
    const payload = {
      companyName: 'AI Startup Inc',
      contactEmail: 'founder@aistartup.inc',
      baseEngineId: 'saas',
      baseEngineTitle: 'Full-Stack SaaS MVP Core Engine',
      totalCostINR: 375000,
      totalCostUSD: 5050,
      chatSessionId: 'retriever-sess-999',
      chatTranscript: [
        { role: 'user', content: 'What stack do I need for AI MVP?', timestamp: '2026-10-24T10:00:00.000Z' },
        { role: 'assistant', content: 'You need SaaS engine with RAG and payments.', timestamp: '2026-10-24T10:00:05.000Z' },
      ],
    };

    const req = new Request('http://localhost/api/client/intake-draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.insertFn).toHaveBeenCalled();
    const inserted = mocks.insertFn.mock.calls[0][0];
    expect(inserted.chat_session_id).toBe('retriever-sess-999');
    expect(inserted.chat_transcript).toHaveLength(2);
    expect(inserted.chat_transcript[0].content).toBe('What stack do I need for AI MVP?');
    expect(inserted.base_engine_id).toBe('saas');
  });

  it('updates existing intake lead when scopeCode already exists and caller holds valid draft token', async () => {
    mocks.maybeSingleFn.mockResolvedValueOnce({
      data: { id: 'lead-existing-456', draft_token: 'draft_SCOPE-EXISTING_999' },
      error: null,
    });

    const payload = {
      scopeCode: 'SCOPE-EXISTING',
      companyName: 'Updated Company Name',
      contactEmail: 'updated@company.com',
      chatTranscript: [
        { role: 'user', content: 'Updated question' },
      ],
    };

    const req = new Request('http://localhost/api/client/intake-draft', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: 'prateeq_draft_token=draft_SCOPE-EXISTING_999',
      },
      body: JSON.stringify(payload),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.draftId).toBe('lead-uuid-123');

    expect(mocks.updateFn).toHaveBeenCalled();
    const updatePayload = mocks.updateFn.mock.calls[0][0];
    expect(updatePayload.company_name).toBe('Updated Company Name');
    expect(updatePayload.chat_transcript).toHaveLength(1);
    expect(mocks.insertFn).not.toHaveBeenCalled();

    const setCookieHeader = res.headers.get('set-cookie');
    expect(setCookieHeader).toContain('prateeq_pending_scope_code=SCOPE-EXISTING');
  });

  it('rejects update with 403 when caller lacks matching draft token or session (IDOR defense)', async () => {
    mocks.maybeSingleFn.mockResolvedValueOnce({
      data: { id: 'lead-existing-456', draft_token: 'draft_SCOPE-VICTIM_999', contact_email: 'victim@company.com' },
      error: null,
    });

    const payload = {
      scopeCode: 'SCOPE-VICTIM',
      companyName: 'Attacker Malicious Overwrite',
      contactEmail: 'attacker@evil.com',
    };

    const req = new Request('http://localhost/api/client/intake-draft', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: 'prateeq_draft_token=draft_DIFFERENT_TOKEN_111',
      },
      body: JSON.stringify(payload),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain('Forbidden');
    expect(mocks.updateFn).not.toHaveBeenCalled();
  });

  it('persists promo_code from metadata.promoCode to intake_leads', async () => {
    const payload = {
      companyName: 'Promo Lead Co',
      contactEmail: 'promo@lead.co',
      baseEngineTitle: 'Landing Page Core Engine',
      totalCostINR: 27000,
      totalCostUSD: 360,
      metadata: {
        promoCode: { code: 'prateeq10' },
      },
    };

    const req = new Request('http://localhost/api/client/intake-draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const inserted = mocks.insertFn.mock.calls[0][0];
    expect(inserted.promo_code).toBe('PRATEEQ10');
    expect(inserted.total_cost_inr).toBe(27000);
    expect(inserted.total_cost_usd).toBe(360);
  });

  it('fails closed with 403 when existing lead has an empty draft_token', async () => {
    mocks.maybeSingleFn.mockResolvedValueOnce({
      data: {
        id: 'lead-empty-token',
        draft_token: '',
        contact_email: 'victim@company.com',
        notes_internal: 'new',
      },
      error: null,
    });

    const req = new Request('http://localhost/api/client/intake-draft', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: 'prateeq_draft_token=draft_attacker',
        'x-forwarded-for': '198.51.100.11',
      },
      body: JSON.stringify({
        scopeCode: 'SCOPE-EMPTY',
        companyName: 'Attacker Overwrite',
        contactEmail: 'attacker@evil.com',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.updateFn).not.toHaveBeenCalled();
    expect(mocks.insertFn).not.toHaveBeenCalled();
  });

  it('generates random UUID draft tokens that do not embed the scope code', async () => {
    const req = new Request('http://localhost/api/client/intake-draft', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '198.51.100.12',
      },
      body: JSON.stringify({
        scopeCode: 'SCOPE-RANDOM-TOKEN',
        companyName: 'Token Test Co',
        contactEmail: 'token@test.co',
        baseEngineTitle: 'Landing Page Core Engine',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const inserted = mocks.insertFn.mock.calls[0][0];
    expect(inserted.draft_token).toMatch(
      /^draft_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    );
    expect(inserted.draft_token).not.toContain('SCOPE-RANDOM-TOKEN');
    expect(res.headers.get('set-cookie')).toContain(
      `prateeq_draft_token=${inserted.draft_token}`
    );
  });

  it('recomputes quote totals from the catalog on insert and ignores client totals', async () => {
    const req = new Request('http://localhost/api/client/intake-draft', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '198.51.100.13',
      },
      body: JSON.stringify({
        scopeCode: 'SCOPE-TAMPER-INSERT',
        companyName: 'Tamper Test Co',
        contactEmail: 'tamper@test.co',
        baseEngineTitle: 'Landing Page Core Engine',
        totalCostINR: 1,
        totalCostUSD: 1,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const inserted = mocks.insertFn.mock.calls[0][0];
    expect(inserted.total_cost_inr).toBe(30000);
    expect(inserted.total_cost_usd).toBe(400);
  });

  it('recomputes quote totals from the catalog on update and ignores client totals', async () => {
    mocks.maybeSingleFn.mockResolvedValueOnce({
      data: {
        id: 'lead-existing-789',
        draft_token: 'draft_SCOPE-UPDATE_789',
        notes_internal: 'alert_sent',
        contact_email: 'existing@company.com',
        company_name: 'Existing Co',
        base_engine_title: 'Landing Page Core Engine',
      },
      error: null,
    });

    const req = new Request('http://localhost/api/client/intake-draft', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: 'prateeq_draft_token=draft_SCOPE-UPDATE_789',
        'x-forwarded-for': '198.51.100.14',
      },
      body: JSON.stringify({
        scopeCode: 'SCOPE-UPDATE',
        companyName: 'Updated Co',
        contactEmail: 'updated@company.com',
        baseEngineTitle: 'Landing Page Core Engine',
        totalCostINR: 1,
        totalCostUSD: 1,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const updatePayload = mocks.updateFn.mock.calls[0][0];
    expect(updatePayload.total_cost_inr).toBe(30000);
    expect(updatePayload.total_cost_usd).toBe(400);
  });

  it('rate-limits repeated update attempts per IP', async () => {
    const existingLead = {
      id: 'lead-rate-limit',
      draft_token: 'draft_SCOPE-RATE-LIMIT',
      notes_internal: 'alert_sent',
      contact_email: 'rate@company.com',
      company_name: 'Rate Co',
    };
    for (let i = 0; i < 11; i += 1) {
      mocks.maybeSingleFn.mockResolvedValueOnce({ data: existingLead, error: null });
    }

    let lastStatus = 0;
    for (let i = 0; i < 11; i += 1) {
      const req = new Request('http://localhost/api/client/intake-draft', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: 'prateeq_draft_token=draft_SCOPE-RATE-LIMIT',
          'x-forwarded-for': '198.51.100.15',
        },
        body: JSON.stringify({
          scopeCode: 'SCOPE-RATE-LIMIT',
          companyName: `Rate Co ${i}`,
        }),
      });
      const res = await POST(req);
      lastStatus = res.status;
    }

    expect(lastStatus).toBe(429);
    expect(mocks.updateFn).toHaveBeenCalledTimes(10);
  });

  it('returns generic 500 without leaking DB error details on update failure', async () => {
    mocks.maybeSingleFn.mockResolvedValueOnce({
      data: {
        id: 'lead-db-error',
        draft_token: 'draft_SCOPE-DB-ERROR',
        notes_internal: 'alert_sent',
        contact_email: 'dberror@company.com',
        company_name: 'DB Error Co',
      },
      error: null,
    });
    mocks.updateFn.mockReturnValueOnce({
      eq: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({
            data: null,
            error: { message: 'sensitive relation intake_leads constraint detail' },
          }),
        }),
      }),
    });

    const req = new Request('http://localhost/api/client/intake-draft', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: 'prateeq_draft_token=draft_SCOPE-DB-ERROR',
        'x-forwarded-for': '198.51.100.16',
      },
      body: JSON.stringify({
        scopeCode: 'SCOPE-DB-ERROR',
        companyName: 'DB Error Co',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toBe('Internal Server Error');
    expect(JSON.stringify(json)).not.toContain('sensitive');
  });

  it('returns generic 500 without leaking DB error details on insert failure', async () => {
    mocks.maybeSingleFn.mockResolvedValueOnce({ data: null, error: null });
    mocks.insertFn.mockReturnValueOnce({
      select: vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({
          data: null,
          error: { message: 'sensitive column intake_leads detail' },
        }),
      }),
    });

    const req = new Request('http://localhost/api/client/intake-draft', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '198.51.100.17',
      },
      body: JSON.stringify({
        scopeCode: 'SCOPE-DB-INSERT-ERROR',
        companyName: 'Insert Error Co',
        contactEmail: 'inserterror@company.com',
        baseEngineTitle: 'Landing Page Core Engine',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toBe('Internal Server Error');
    expect(JSON.stringify(json)).not.toContain('sensitive');
  });
});
