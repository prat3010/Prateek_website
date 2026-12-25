import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from '../client/cancel-razorpay-subscription/route';

const mocks = vi.hoisted(() => {
  const state = {
    unauthorized: false,
    sessionUser: { id: 'u1', email: 'client@example.com' } as Record<string, unknown> | null,
    scopeOwnerEmail: 'client@example.com',
    memberRole: 'owner',
    maintenanceSubId: 'sub_care_col_999' as string | null,
    legacyMetaSubId: 'sub_care_legacy_123' as string | null,
  };

  const updateFn = vi.fn().mockReturnValue({
    eq: vi.fn().mockResolvedValue({ error: null }),
  });

  const fromFn = vi.fn((table: string) => ({
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        or: vi.fn(() => ({
          maybeSingle: vi.fn(async () => {
            if (table === 'rag_tenant_members') {
              return { data: { role: state.memberRole }, error: null };
            }
            return { data: null, error: null };
          }),
        })),
        maybeSingle: vi.fn(async () => {
          if (table === 'client_scopes') {
            return {
              data: {
                client_email: state.scopeOwnerEmail,
                maintenance_subscription_id: state.maintenanceSubId,
                metadata: state.legacyMetaSubId
                  ? { razorpay_care_subscription_id: state.legacyMetaSubId }
                  : {},
              },
              error: null,
            };
          }
          if (table === 'rag_subscriptions') {
            return {
              data: { razorpay_subscription_id: 'sub_saas_456' },
              error: null,
            };
          }
          return { data: null, error: null };
        }),
      })),
    })),
    update: updateFn,
  }));

  return { state, fromFn, updateFn };
});

vi.mock('@/data/supabase', () => ({
  get supabase() {
    return {
      from: mocks.fromFn,
    };
  },
}));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async () =>
    mocks.state.unauthorized ? null : (mocks.state.sessionUser?.email as string)
  ),
  getVerifiedSessionUser: vi.fn(async () =>
    mocks.state.unauthorized ? null : mocks.state.sessionUser
  ),
}));

describe('POST /api/client/cancel-razorpay-subscription', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    mocks.state.unauthorized = false;
    mocks.state.sessionUser = { id: 'u1', email: 'client@example.com' };
    mocks.state.scopeOwnerEmail = 'client@example.com';
    mocks.state.memberRole = 'owner';
    mocks.state.maintenanceSubId = 'sub_care_col_999';
    mocks.state.legacyMetaSubId = 'sub_care_legacy_123';
  });

  it('rejects unauthorized requests with 401', async () => {
    mocks.state.unauthorized = true;
    const req = new Request('http://localhost/api/client/cancel-razorpay-subscription', {
      method: 'POST',
      body: JSON.stringify({ scopeCode: 'SCOPE-101' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('rejects requests missing all identifiers with 400', async () => {
    const req = new Request('http://localhost/api/client/cancel-razorpay-subscription', {
      method: 'POST',
      body: JSON.stringify({}),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('cancels care plan subscription by scopeCode using maintenance_subscription_id and NEXT_PUBLIC_RAZORPAY_KEY_ID', async () => {
    vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_pub_key');
    vi.stubEnv('RAZORPAY_KEY_SECRET', 'test_secret_key');
    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'cancelled' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);

    const req = new Request('http://localhost/api/client/cancel-razorpay-subscription', {
      method: 'POST',
      body: JSON.stringify({ scopeCode: 'SCOPE-101' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(mocks.fromFn).toHaveBeenCalledWith('client_scopes');
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://api.razorpay.com/v1/subscriptions/sub_care_col_999/cancel',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('falls back to legacy metadata.razorpay_care_subscription_id when maintenance_subscription_id is absent', async () => {
    mocks.state.maintenanceSubId = null;
    vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_pub_key');
    vi.stubEnv('RAZORPAY_KEY_SECRET', 'test_secret_key');
    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'cancelled' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);

    const req = new Request('http://localhost/api/client/cancel-razorpay-subscription', {
      method: 'POST',
      body: JSON.stringify({ scopeCode: 'SCOPE-101' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://api.razorpay.com/v1/subscriptions/sub_care_legacy_123/cancel',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('cancels SaaS workspace subscription by tenantId for owner', async () => {
    vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_pub_key');
    vi.stubEnv('RAZORPAY_KEY_SECRET', 'test_secret_key');
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: 'cancelled' }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchSpy);

    const req = new Request('http://localhost/api/client/cancel-razorpay-subscription', {
      method: 'POST',
      body: JSON.stringify({ tenantId: 'tenant-uuid-123' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(mocks.fromFn).toHaveBeenCalledWith('rag_subscriptions');
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://api.razorpay.com/v1/subscriptions/sub_saas_456/cancel',
      expect.objectContaining({ method: 'POST' })
    );
    expect(mocks.updateFn).toHaveBeenCalledWith(
      expect.objectContaining({ plan_tier: 'starter', is_active: false })
    );
  });

  it('forbids non-owner members from cancelling SaaS subscription', async () => {
    mocks.state.memberRole = 'member';
    const req = new Request('http://localhost/api/client/cancel-razorpay-subscription', {
      method: 'POST',
      body: JSON.stringify({ tenantId: 'tenant-uuid-123' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('forbids cancelling a care plan when scope client_email is unclaimed or belongs to another account', async () => {
    mocks.state.scopeOwnerEmail = 'other@example.com';
    const otherReq = new Request('http://localhost/api/client/cancel-razorpay-subscription', {
      method: 'POST',
      body: JSON.stringify({ scopeCode: 'SCOPE-101' }),
    });
    const otherRes = await POST(otherReq);
    expect(otherRes.status).toBe(403);

    mocks.state.scopeOwnerEmail = '';
    const unclaimedReq = new Request('http://localhost/api/client/cancel-razorpay-subscription', {
      method: 'POST',
      body: JSON.stringify({ scopeCode: 'SCOPE-101' }),
    });
    const unclaimedRes = await POST(unclaimedReq);
    expect(unclaimedRes.status).toBe(403);
  });

  it('prevents cross-account IDOR when only subscriptionId is provided without tenantId or scopeCode', async () => {
    mocks.state.scopeOwnerEmail = 'other@example.com';
    vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_pub_key');
    vi.stubEnv('RAZORPAY_KEY_SECRET', 'test_secret_key');
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const req = new Request('http://localhost/api/client/cancel-razorpay-subscription', {
      method: 'POST',
      body: JSON.stringify({ subscriptionId: 'sub_victim_999' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('cancels owned care subscription when only matching subscriptionId is provided', async () => {
    mocks.state.scopeOwnerEmail = 'client@example.com';
    vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_pub_key');
    vi.stubEnv('RAZORPAY_KEY_SECRET', 'test_secret_key');
    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'cancelled' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);

    const req = new Request('http://localhost/api/client/cancel-razorpay-subscription', {
      method: 'POST',
      body: JSON.stringify({ subscriptionId: 'sub_care_col_999' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://api.razorpay.com/v1/subscriptions/sub_care_col_999/cancel',
      expect.objectContaining({ method: 'POST' })
    );
  });
});
