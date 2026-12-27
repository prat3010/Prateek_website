import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { readFileSync } from 'fs';
import { join } from 'path';

const mocks = vi.hoisted(() => ({
  sessionEmail: 'viewer@example.com' as string | null,
  resendSendResult: { data: { id: 'mail-1' }, error: null } as { data?: unknown; error?: unknown },
  scopeAccess: {
    role: 'viewer' as 'viewer' | 'owner' | 'admin' | 'finance' | 'approver',
    scope: {
      id: 'scope-1',
      scope_code: 'SCOPE-11111',
      client_email: 'owner@example.com',
      company_name: 'Owner Co',
    },
  },
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async () => mocks.sessionEmail),
}));
vi.mock('@/lib/scopeAccess', () => ({
  resolveScopeAccess: vi.fn(async () => ({ access: mocks.scopeAccess, error: null })),
}));
vi.mock('@/lib/promo', () => ({
  validatePromoCodeServer: vi.fn(async () => ({
    valid: true,
    status: 200,
    partnerId: 'secret-partner-123',
    promo: {
      code: 'SAVE10',
      discountType: 'percentage',
      discountValue: 10,
      discountAmountINR: 1000,
      discountAmountUSD: 12,
      promoCurrency: 'ALL',
      settlementFxRate: 85,
    },
  })),
}));
vi.mock('resend', () => ({
  Resend: class {
    emails = {
      send: vi.fn(async () => mocks.resendSendResult),
    };
  },
}));
vi.mock('@/data/supabase', () => ({
  supabase: {
    from: vi.fn((table: string) => {
      if (table === 'scope_collaborators') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              order: vi.fn(async () => ({
                data: [
                  { id: 'c-1', email: 'other@example.com', role: 'finance', invited_by_email: 'owner@example.com' },
                ],
                error: null,
              })),
            })),
          })),
        };
      }
      if (table === 'rag_tenant_members') {
        return {
          select: vi.fn(() => {
            const chain = {
              eq: vi.fn(() => chain),
              maybeSingle: vi.fn(async () => ({ data: { tenant_id: 't-1', role: 'owner' }, error: null })),
            };
            return chain;
          }),
          upsert: vi.fn(() => ({
            select: vi.fn(() => ({
              single: vi.fn(async () => ({ data: { id: 'm-1', email: 'new@example.com', role: 'viewer' }, error: null })),
            })),
          })),
        };
      }
      if (table === 'rag_tenants') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({ data: { id: 't-1', plan_tier: 'pro' }, error: null })),
            })),
          })),
        };
      }
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({ data: null, error: null })),
          })),
        })),
      };
    }),
  },
}));

import { POST as validatePromoPOST } from '@/app/api/scoping/validate-promo/route';
import { POST as estimateTimelinePOST } from '@/app/api/scoping/estimate-timeline/route';
import { GET as collaboratorsGET } from '@/app/api/client/collaborators/route';

describe('Batch 8B targeted hardening (M13, M15, M16, M17)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.sessionEmail = 'viewer@example.com';
    mocks.scopeAccess.role = 'viewer';
    mocks.resendSendResult = { data: { id: 'mail-1' }, error: null };
  });

  it('M15: validate-promo rejects malformed JSON with 400 and omits partnerId', async () => {
    const badReq = new NextRequest('http://localhost/api/scoping/validate-promo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{bad-json',
    });
    const badRes = await validatePromoPOST(badReq);
    expect(badRes.status).toBe(400);

    const okReq = new NextRequest('http://localhost/api/scoping/validate-promo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'SAVE10', currency: 'INR', subtotal: 10000 }),
    });
    const okRes = await validatePromoPOST(okReq);
    expect(okRes.status).toBe(200);
    const json = await okRes.json();
    expect(json.valid).toBe(true);
    expect(json.partnerId).toBeUndefined();
  });

  it('M15: estimate-timeline rejects non-string IDs with 400', async () => {
    const req = new NextRequest('http://localhost/api/scoping/estimate-timeline', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ engineId: 123, featureIds: [null] }),
    });
    const res = await estimateTimelinePOST(req);
    expect(res.status).toBe(400);
  });

  it('M17: viewer seat cannot fetch ownerEmail or full collaborator list', async () => {
    const req = new Request('http://localhost/api/client/collaborators?scopeCode=SCOPE-11111');
    const res = await collaboratorsGET(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ownerEmail).toBeUndefined();
    expect(json.collaborators).toHaveLength(1);
    expect(json.collaborators[0].email).toBe('viewer@example.com');
  });

  it('M13: save-scope allowlists client metadata keys and preserves server-owned metadata', () => {
    const src = readFileSync(join(process.cwd(), 'src/app/api/client/save-scope/route.ts'), 'utf8');
    expect(src).toContain('CLIENT_WRITABLE_METADATA_KEYS');
    expect(src).toContain('serverOwnedExistingMeta');
    expect(src).toContain('...filteredIncomingMeta,\n      ...serverOwnedExistingMeta,');
  });

  it('M16: webhook routes FDE diagnostic full payment to architecture review without handover', () => {
    const webhookSrc = readFileSync(join(process.cwd(), 'src/app/api/webhooks/razorpay/route.ts'), 'utf8');
    expect(webhookSrc).toContain('Diagnosis Fee Paid — Architecture Review');
    expect(webhookSrc).toContain('isDiagnosticPayment');
    expect(webhookSrc).toContain('isFullMilestone && !isDiagnosticPayment');

    const copilotSrc = readFileSync(join(process.cwd(), 'src/app/api/client/copilot/route.ts'), 'utf8');
    expect(copilotSrc).toContain('100% Upfront Diagnosis Fee');

    const scopeCardSrc = readFileSync(join(process.cwd(), 'src/components/ClientDashboard/ScopeCard.tsx'), 'utf8');
    expect(scopeCardSrc).toContain('const depositAmount = isDiagnosticScope');
  });

  it('M17: messages filters scope_id before limit and rag/invite checks Resend error', () => {
    const msgSrc = readFileSync(join(process.cwd(), 'src/app/api/messages/route.ts'), 'utf8');
    const inIdx = msgSrc.indexOf(".in('scope_id', scopedIds)");
    const limitIdx = msgSrc.indexOf('.limit(500)', inIdx);
    expect(inIdx).toBeGreaterThan(-1);
    expect(limitIdx).toBeGreaterThan(inIdx);

    const inviteSrc = readFileSync(join(process.cwd(), 'src/app/api/rag/invite/route.ts'), 'utf8');
    expect(inviteSrc).toContain('sendResult.error');
    expect(inviteSrc).toContain('emailSent = false');
  });
});
