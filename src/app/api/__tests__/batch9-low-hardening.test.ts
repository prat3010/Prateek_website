import { describe, expect, it, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  sessionEmail: 'client@example.com' as string | null,
  invoiceRow: null as Record<string, unknown> | null,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async () => mocks.sessionEmail),
  getVerifiedSessionUser: vi.fn(async () => (mocks.sessionEmail ? { email: mocks.sessionEmail } : null)),
}));
vi.mock('@/data/supabase', () => ({
  supabase: {
    from: vi.fn((table: string) => {
      if (table === 'invoices') {
        return {
          select: vi.fn(() => {
            const chain = {
              eq: vi.fn(() => chain),
              maybeSingle: vi.fn(async () => ({ data: mocks.invoiceRow, error: null })),
            };
            return chain;
          }),
        };
      }
      if (table === 'intake_leads') {
        return {
          select: vi.fn(() => {
            const chain = {
              eq: vi.fn(() => chain),
              gte: vi.fn(async () => ({ count: 0, data: [], error: null })),
              maybeSingle: vi.fn(async () => ({ data: null, error: null })),
            };
            return chain;
          }),
          insert: vi.fn(() => ({
            select: vi.fn(() => ({
              single: vi.fn(async () => ({ data: { id: 'lead-1' }, error: null })),
              maybeSingle: vi.fn(async () => ({ data: { id: 'lead-1' }, error: null })),
            })),
          })),
        };
      }
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({ data: null, error: null })),
            limit: vi.fn(() => ({ maybeSingle: vi.fn(async () => ({ data: null, error: null })) })),
          })),
        })),
      };
    }),
  },
}));

import { canPerformScopeAction } from '@/lib/scopePermissions';
import { intakeDraftSchema } from '@/lib/clientOrder';
import { buildCatalogContextForClassifier } from '@/lib/scoping/promptBuilder';
import defaultCatalog from '@/data/intakeQuestionnaireDefaults.json';
import { POST as createOrderPOST } from '@/app/api/client/create-razorpay-order/route';
import { POST as createSubPOST } from '@/app/api/client/create-razorpay-subscription/route';
import { POST as intakeDraftPOST } from '@/app/api/client/intake-draft/route';
import type { PricingCatalog } from '@/lib/pricing';

describe('Batch 9 low hardening (L1-L8)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.sessionEmail = 'client@example.com';
    mocks.invoiceRow = null;
    vi.unstubAllEnvs();
  });

  it('L1: allot-scope route omits confirmUrl/token_hash from JSON response', () => {
    const src = readFileSync(join(process.cwd(), 'src/app/api/admin/allot-scope/route.ts'), 'utf8');
    expect(src).not.toContain('...(confirmUrl ? { confirmUrl } : {})');
    expect(src).toContain('inviteSent');
  });

  it('L2: create-razorpay-subscription rejects unauthenticated POST when local bypass flag is absent', async () => {
    mocks.sessionEmail = null;
    vi.stubEnv('NODE_ENV', 'development');
    delete process.env.ALLOW_LOCAL_UNAUTH_SUBSCRIPTION;
    const req = new Request('http://localhost/api/client/create-razorpay-subscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ planId: 'starter_inr' }),
    });
    const res = await createSubPOST(req);
    expect(res.status).toBe(401);
  });

  it('L3: create-razorpay-order rejects cancelled invoices with 409', async () => {
    mocks.invoiceRow = {
      id: 'inv-cancelled',
      invoice_number: 'INV-2026-0099',
      customer_email: 'client@example.com',
      payment_status: 'cancelled',
      amount: 5000,
      currency: 'INR',
    };
    const req = new Request('http://localhost/api/client/create-razorpay-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoiceId: 'inv-cancelled' }),
    });
    const res = await createOrderPOST(req);
    expect(res.status).toBe(409);
  });

  it('L4: canPerformScopeAction fails closed on null or undefined role', () => {
    expect(canPerformScopeAction(null, 'view_scope')).toBe(false);
    expect(canPerformScopeAction(undefined, 'view_scope')).toBe(false);
    expect(canPerformScopeAction('owner', 'view_scope')).toBe(true);
  });

  it('L5: intake-draft sets HttpOnly and Secure cookies in production mode', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const req = new NextRequest('http://localhost/api/client/intake-draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseEngineId: 'saas',
        engineId: 'saas',
        companyName: 'Test Co',
        contactEmail: 'founder@test.co',
        selectedFeatures: ['auth'],
      }),
    });
    const res = await intakeDraftPOST(req);
    const setCookie = res.headers.get('set-cookie') || '';
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/Secure/i);
  });

  it('L6: intakeDraftSchema rejects oversized chatTranscript and additionalNotes', () => {
    const tooManyMessages = Array.from({ length: 55 }, (_, i) => ({
      role: 'user',
      content: `msg ${i}`,
    }));
    const res1 = intakeDraftSchema.safeParse({
      engineId: 'saas',
      chatTranscript: tooManyMessages,
    });
    expect(res1.success).toBe(false);

    const res2 = intakeDraftSchema.safeParse({
      engineId: 'saas',
      additionalNotes: 'x'.repeat(4500),
    });
    expect(res2.success).toBe(false);
  });

  it('L7: useIntakeFormState resolves dependencies in initialFeatureIds and drops hardcoded 20000/300 audit fallbacks', () => {
    const src = readFileSync(
      join(process.cwd(), 'src/components/Intake/useIntakeFormState.ts'),
      'utf8'
    );
    expect(src).not.toContain('auditEngine?.priceINR ?? 20000');
    expect(src).not.toContain('auditEngine?.priceUSD ?? 300');
    expect(src).toContain('const extraDeps = resolveFeatureDependencies(merged, features);');
  });

  it('L8: compacted catalog_context stays well below Retriever 12000-char limit', () => {
    const context = buildCatalogContextForClassifier(defaultCatalog as unknown as Partial<PricingCatalog>);
    expect(context.length).toBeGreaterThan(200);
    expect(context.length).toBeLessThan(8000);
  });
});
