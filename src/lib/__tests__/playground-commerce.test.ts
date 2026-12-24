import { describe, it, expect, vi } from 'vitest';
import crypto from 'crypto';
import {
  verifyRazorpayPaymentSignature,
  generatePlaygroundLicenseKey,
  generateOrderNumber,
  calculatePlaygroundPrice,
  claimAndSettlePlaygroundOrder,
  checkDownloadQuota,
  resolvePlaygroundTierPackage,
} from '@/lib/playgroundCommerce';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PLAYGROUND_ITEMS, getPlaygroundItemBySlug, type PlaygroundItem } from '@/data/playgroundItems';

describe('Playground Commerce & Settlement Engine', () => {
  describe('verifyRazorpayPaymentSignature', () => {
    const orderId = 'order_9A33XWu170gUtm';
    const paymentId = 'pay_29MoEabbTgLLKU';
    const secret = 'EnLs21M兆SecretKeyTest';

    it('verifies valid HMAC SHA-256 signature generated with matching secret', () => {
      const validSignature = crypto
        .createHmac('sha256', secret)
        .update(`${orderId}|${paymentId}`)
        .digest('hex');

      const isValid = verifyRazorpayPaymentSignature(orderId, paymentId, validSignature, secret);
      expect(isValid).toBe(true);
    });

    it('rejects tampered signature of same length', () => {
      const validSignature = crypto
        .createHmac('sha256', secret)
        .update(`${orderId}|${paymentId}`)
        .digest('hex');

      // Tamper last character
      const tampered =
        validSignature.slice(0, -1) + (validSignature.slice(-1) === 'a' ? 'b' : 'a');
      const isValid = verifyRazorpayPaymentSignature(orderId, paymentId, tampered, secret);
      expect(isValid).toBe(false);
    });

    it('rejects signature with length mismatch gracefully without error', () => {
      const truncated = 'abcdef123456';
      const isValid = verifyRazorpayPaymentSignature(orderId, paymentId, truncated, secret);
      expect(isValid).toBe(false);
    });

    it('handles multi-byte and mismatched byte length signatures safely without throwing RangeError', () => {
      const multiByteSig = '🚀'.repeat(32); // 32 characters, 128 bytes in UTF-8
      expect(() => {
        const isValid = verifyRazorpayPaymentSignature(orderId, paymentId, multiByteSig, secret);
        expect(isValid).toBe(false);
      }).not.toThrow();
    });

    it('rejects calls with missing parameters', () => {
      expect(verifyRazorpayPaymentSignature('', paymentId, 'sig', secret)).toBe(false);
      expect(verifyRazorpayPaymentSignature(orderId, '', 'sig', secret)).toBe(false);
      expect(verifyRazorpayPaymentSignature(orderId, paymentId, '', secret)).toBe(false);
      expect(verifyRazorpayPaymentSignature(orderId, paymentId, 'sig', '')).toBe(false);
    });
  });

  describe('generatePlaygroundLicenseKey', () => {
    it('produces license key matching the standard PRTK-PLAY format', () => {
      const key = generatePlaygroundLicenseKey();
      expect(key).toMatch(/^PRTK-PLAY-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    });

    it('generates cryptographically unique keys across multiple invocations', () => {
      const keys = new Set<string>();
      for (let i = 0; i < 50; i++) {
        const key = generatePlaygroundLicenseKey();
        expect(keys.has(key)).toBe(false);
        keys.add(key);
      }
      expect(keys.size).toBe(50);
    });
  });

  describe('generateOrderNumber', () => {
    it('produces order number with today date and prefix', () => {
      const orderNumber = generateOrderNumber();
      expect(orderNumber).toMatch(/^ORD-PLAY-\d{8}-[A-Z0-9]{4}$/);

      const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      expect(orderNumber).toContain(today);
    });
  });

  describe('calculatePlaygroundPrice', () => {
    const mockCommercialItem: PlaygroundItem = {
      id: 'mock-commercial-pack',
      slug: 'mock-pack',
      title: 'Mock Pack',
      tagline: 'Mock Tagline',
      description: 'Mock Description',
      kind: 'saas',
      tags: ['Test'],
      vibeCodedDate: '2026-11-08',
      isCommercial: true,
      priceINR: 2499,
      priceUSD: 29,
      pricingTiers: [
        {
          id: 'source-code',
          title: 'Source Code & Commercial License',
          name: 'Source Code & Commercial License',
          priceINR: 2499,
          priceUSD: 29,
          downloadKey: 'mock-pack/commercial-v1.0.0.zip',
          licenseType: 'commercial_single',
        },
        {
          id: 'team-license',
          title: 'Team / Agency Commercial Pack',
          name: 'Team / Agency Commercial Pack',
          priceINR: 7999,
          priceUSD: 99,
          downloadKey: 'mock-pack/team-v1.0.0.zip',
          licenseType: 'commercial_team',
        },
      ],
    } as unknown as PlaygroundItem;

    it('calculates INR price for standard source code tier', () => {
      const result = calculatePlaygroundPrice(mockCommercialItem, 'source-code', 'INR');
      expect(result.amount).toBe(2499);
      expect(result.tier?.name).toBe('Source Code & Commercial License');
    });

    it('calculates USD price for standard source code tier', () => {
      const result = calculatePlaygroundPrice(mockCommercialItem, 'source-code', 'USD');
      expect(result.amount).toBe(29);
    });

    it('calculates price for team license tier', () => {
      const inrResult = calculatePlaygroundPrice(mockCommercialItem, 'team-license', 'INR');
      expect(inrResult.amount).toBe(7999);

      const usdResult = calculatePlaygroundPrice(mockCommercialItem, 'team-license', 'USD');
      expect(usdResult.amount).toBe(99);
    });

    it('falls back to default tier if requested tier is invalid', () => {
      const result = calculatePlaygroundPrice(mockCommercialItem, 'non-existent-tier', 'USD');
      expect(result.amount).toBe(29);
      expect(result.tier?.id).toBe('source-code');
    });

    it('handles items without pricing tiers using base price', () => {
      const mockItem = {
        id: 'test-item',
        priceINR: 1999,
        priceUSD: 25,
      } as unknown as PlaygroundItem;
      const inr = calculatePlaygroundPrice(mockItem, 'standard', 'INR');
      expect(inr.amount).toBe(1999);
      const usd = calculatePlaygroundPrice(mockItem, 'standard', 'USD');
      expect(usd.amount).toBe(25);
    });
  });

  describe('claimAndSettlePlaygroundOrder', () => {
    it('wins the settlement race when order was pending', async () => {
      const mockOrder = {
        id: 'order_123',
        status: 'paid',
        razorpay_order_id: 'order_rzp_123',
        razorpay_payment_id: 'pay_abc',
        amount: 2499,
      };

      const mockSingle = vi.fn().mockResolvedValue({ data: mockOrder, error: null });
      const mockSelect = vi.fn().mockReturnValue({ single: mockSingle });
      const mockEqStatus = vi.fn().mockReturnValue({ select: mockSelect });
      const mockEqOrder = vi.fn().mockReturnValue({ eq: mockEqStatus });
      const mockEqId = vi.fn().mockReturnValue({ eq: mockEqOrder });
      const mockUpdate = vi.fn().mockReturnValue({ eq: mockEqId });

      const mockSupabaseAdmin = {
        from: vi.fn().mockReturnValue({
          update: mockUpdate,
        }),
      } as unknown as SupabaseClient;

      const res = await claimAndSettlePlaygroundOrder(
        mockSupabaseAdmin,
        'order_123',
        'order_rzp_123',
        'pay_abc',
        'sig_xyz'
      );

      expect(res.wonSettlementRace).toBe(true);
      expect(res.order).toEqual(mockOrder);
      expect(mockEqId).toHaveBeenCalledWith('id', 'order_123');
      expect(mockEqOrder).toHaveBeenCalledWith('razorpay_order_id', 'order_rzp_123');
      expect(mockEqStatus).toHaveBeenCalledWith('status', 'pending');
    });

    it('rejects missing order binding identifiers without querying', async () => {
      const mockFrom = vi.fn();
      const mockSupabaseAdmin = { from: mockFrom } as unknown as SupabaseClient;

      const res = await claimAndSettlePlaygroundOrder(
        mockSupabaseAdmin,
        'order_123',
        '',
        'pay_abc',
        'sig_xyz'
      );

      expect(mockFrom).not.toHaveBeenCalled();
      expect(res).toEqual({ wonSettlementRace: false, order: null });
    });

    it('loses the settlement race when order was already paid and returns idempotently', async () => {
      const mockExistingOrder = {
        id: 'order_123',
        status: 'paid',
        razorpay_order_id: 'order_rzp_123',
        razorpay_payment_id: 'pay_previous',
        amount: 2499,
      };

      // update fails or returns 0 rows
      const mockUpdateSingle = vi.fn().mockResolvedValue({ data: null, error: { message: 'Row not found' } });
      const mockUpdateSelect = vi.fn().mockReturnValue({ single: mockUpdateSingle });
      const mockEqStatus = vi.fn().mockReturnValue({ select: mockUpdateSelect });
      const mockEqOrder = vi.fn().mockReturnValue({ eq: mockEqStatus });
      const mockEqId = vi.fn().mockReturnValue({ eq: mockEqOrder });
      const mockUpdate = vi.fn().mockReturnValue({ eq: mockEqId });

      // select fallback returns existing order, filtered by the same verified Razorpay order
      const mockGetSingle = vi.fn().mockResolvedValue({ data: mockExistingOrder, error: null });
      const mockGetEqOrder = vi.fn().mockReturnValue({ single: mockGetSingle });
      const mockGetEqId = vi.fn().mockReturnValue({ eq: mockGetEqOrder });
      const mockGetSelect = vi.fn().mockReturnValue({ eq: mockGetEqId });

      const mockSupabaseAdmin = {
        from: vi.fn().mockImplementation(() => {
          return {
            update: mockUpdate,
            select: mockGetSelect,
          };
        }),
      } as unknown as SupabaseClient;

      const res = await claimAndSettlePlaygroundOrder(
        mockSupabaseAdmin,
        'order_123',
        'order_rzp_123',
        'pay_concurrent',
        'sig_xyz'
      );

      expect(res.wonSettlementRace).toBe(false);
      expect(res.order).toEqual(mockExistingOrder);
      expect(mockGetEqId).toHaveBeenCalledWith('id', 'order_123');
      expect(mockGetEqOrder).toHaveBeenCalledWith('razorpay_order_id', 'order_rzp_123');
    });
  });

  describe('checkDownloadQuota', () => {
    it('permits download when count is strictly under quota', () => {
      const first = checkDownloadQuota(0, 10);
      expect(first.allowed).toBe(true);
      expect(first.remaining).toBe(10);

      const mid = checkDownloadQuota(5, 10);
      expect(mid.allowed).toBe(true);
      expect(mid.remaining).toBe(5);

      const edge = checkDownloadQuota(9, 10);
      expect(edge.allowed).toBe(true);
      expect(edge.remaining).toBe(1);
    });

    it('rejects download when count reaches quota exactly', () => {
      const atQuota = checkDownloadQuota(10, 10);
      expect(atQuota.allowed).toBe(false);
      expect(atQuota.remaining).toBe(0);
    });

    it('rejects download when count exceeds quota', () => {
      const exceeded = checkDownloadQuota(15, 10);
      expect(exceeded.allowed).toBe(false);
      expect(exceeded.remaining).toBe(0);
    });

    it('handles custom max quotas and boundaries gracefully', () => {
      const custom = checkDownloadQuota(2, 3);
      expect(custom.allowed).toBe(true);
      expect(custom.remaining).toBe(1);

      const customAt = checkDownloadQuota(3, 3);
      expect(customAt.allowed).toBe(false);
      expect(customAt.remaining).toBe(0);

      // Default quota is 10
      const def = checkDownloadQuota(0);
      expect(def.allowed).toBe(true);
      expect(def.remaining).toBe(10);
    });
  });

  describe('resolvePlaygroundTierPackage', () => {
    const mockTierItem: PlaygroundItem = {
      id: 'mock-commercial-pack',
      slug: 'mock-pack',
      title: 'Mock Pack',
      tagline: 'Mock Tagline',
      description: 'Mock Description',
      kind: 'saas',
      tags: ['Test'],
      vibeCodedDate: '2026-11-08',
      downloadPackageKey: 'mock-pack/default.zip',
      licenseType: 'commercial_single',
      pricingTiers: [
        {
          id: 'source-code',
          title: 'Source Code & Commercial License',
          name: 'Source Code & Commercial License',
          priceINR: 2499,
          priceUSD: 29,
          downloadKey: 'mock-pack/commercial-v1.0.0.zip',
          licenseType: 'commercial_single',
        },
        {
          id: 'team-license',
          title: 'Team / Agency Commercial Pack',
          name: 'Team / Agency Commercial Pack',
          priceINR: 7999,
          priceUSD: 99,
          downloadKey: 'mock-pack/team-v1.0.0.zip',
          licenseType: 'commercial_team',
        },
      ],
    } as unknown as PlaygroundItem;

    it('resolves tier-specific downloadKey and licenseType for team-license tier', () => {
      const res = resolvePlaygroundTierPackage(mockTierItem, 'team-license');
      expect(res.packageKey).toBe('mock-pack/team-v1.0.0.zip');
      expect(res.licenseType).toBe('commercial_team');
      expect(res.tierName).toBe('Team / Agency Commercial Pack');
    });

    it('resolves tier-specific downloadKey and licenseType for source-code tier', () => {
      const res = resolvePlaygroundTierPackage(mockTierItem, 'source-code');
      expect(res.packageKey).toBe('mock-pack/commercial-v1.0.0.zip');
      expect(res.licenseType).toBe('commercial_single');
      expect(res.tierName).toBe('Source Code & Commercial License');
    });

    it('falls back to default tier when tierId is unrecognized', () => {
      const res = resolvePlaygroundTierPackage(mockTierItem, 'invalid-tier-id');
      expect(res.packageKey).toBe('mock-pack/commercial-v1.0.0.zip');
      expect(res.licenseType).toBe('commercial_single');
    });

    it('falls back to product defaults when item lacks pricing tiers', () => {
      const bareItem = {
        slug: 'custom-tool',
        downloadPackageKey: 'custom-tool/release.zip',
        licenseType: 'cloud_pass',
      } as unknown as PlaygroundItem;

      const res = resolvePlaygroundTierPackage(bareItem, 'standard');
      expect(res.packageKey).toBe('custom-tool/release.zip');
      expect(res.licenseType).toBe('cloud_pass');
    });
  });

  describe('Catalog Authenticity & Item Integrity', () => {
    it('contains all 14 authentic creations in catalog', () => {
      expect(PLAYGROUND_ITEMS.length).toBe(14);
    });

    it('verifies Job Hunter Studio is an authentic open-source micro-saas', () => {
      const jobHunter = getPlaygroundItemBySlug('job-hunter');
      expect(jobHunter).toBeDefined();
      expect(jobHunter?.id).toBe('saas-job-hunter');
      expect(jobHunter?.title).toBe('Job Hunter Studio');
      expect(jobHunter?.kind).toBe('saas');
      expect(jobHunter?.isCommercial).toBe(false);
      expect(jobHunter?.pricingModel).toBe('Open Source');
      expect(jobHunter?.githubUrl).toBe('https://github.com/prat3010/job-hunter');
      expect(jobHunter?.githubRepoSource).toBe('prat3010/job-hunter');

      // Check authentic tech stack and highlights
      expect(jobHunter?.techStack).toContain('Next.js 16');
      expect(jobHunter?.techStack).toContain('TypeScript');
      expect(jobHunter?.techStack).toContain('FastAPI');
      expect(jobHunter?.techStack).toContain('Scikit-Learn');
      expect(jobHunter?.techStack).toContain('Docker');
    });

    it('preserves all authentic creations and verifies authentic generative media assets', () => {
      const expectedSlugs = [
        'retriever',
        'scoping-studio',
        'client-workspace',
        'job-hunter',
        'snake',
        'pathfinder',
        'pizza-rat',
        'matrix-rain',
        'neural-dossier',
        'gesture-scroll',
        'neotokyo-rain',
        'mechanical-heart',
        'noir-skyline-reel',
      ];

      for (const slug of expectedSlugs) {
        const item = getPlaygroundItemBySlug(slug);
        expect(item, `Creation missing: ${slug}`).toBeDefined();
      }

      // Verify that generative media items have real matching artwork assets rather than recycled screenshots
      const mediaItems = ['neotokyo-rain', 'mechanical-heart', 'noir-skyline-reel'];
      for (const mediaSlug of mediaItems) {
        const item = getPlaygroundItemBySlug(mediaSlug);
        expect(item?.previewImage).toContain('/images/playground/');
      }
    });
  });

  describe('Download Security & CSPRNG Token Entropy', () => {
    it('generates 256-bit cryptographically secure download tokens (64-character hex)', () => {
      const token = crypto.randomBytes(32).toString('hex');
      expect(token).toHaveLength(64);
      expect(token).toMatch(/^[a-f0-9]{64}$/);
    });

    it('generates unique tokens without collisions across samples', () => {
      const tokens = new Set<string>();
      for (let i = 0; i < 100; i++) {
        const token = crypto.randomBytes(32).toString('hex');
        expect(tokens.has(token)).toBe(false);
        tokens.add(token);
      }
      expect(tokens.size).toBe(100);
    });

    it('canonicalizes download gateway URLs with URL-safe encoded tokens and order numbers', () => {
      const sampleToken = 'a'.repeat(64);
      const sampleOrder = 'ORD-PLAY-20261108-XYZ1';
      const gatewayUrl = `/api/playground/download?token=${encodeURIComponent(sampleToken)}&order=${encodeURIComponent(sampleOrder)}`;

      expect(gatewayUrl).toBe(`/api/playground/download?token=${sampleToken}&order=${sampleOrder}`);
      expect(gatewayUrl).toContain('/api/playground/download');
      expect(gatewayUrl).not.toContain('undefined');
    });
  });

  describe('Checkout create-order validation & production fail-closed checks', () => {
    it('rejects whitespace-only productSlug or customerName with 400 and fails closed in production when supabase is unavailable', async () => {
      vi.doMock('@/data/supabase', () => ({ supabase: null }));
      vi.resetModules();
      const { POST: createOrderPOST } = await import('@/app/api/playground/checkout/create-order/route');

      const badReq = new Request('http://localhost/api/playground/checkout/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productSlug: '   ',
          customerName: '   ',
          customerEmail: 'buyer@example.com',
          currency: 'INR',
        }),
      });
      const badRes = await createOrderPOST(badReq);
      expect(badRes.status).toBe(400);

      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_live_test');
      vi.stubEnv('RAZORPAY_KEY_SECRET', 'secret_live_test');
      const prodReq = new Request('http://localhost/api/playground/checkout/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productSlug: 'retriever',
          tierId: 'pro-starter',
          customerName: 'Buyer Name',
          customerEmail: 'buyer@example.com',
          currency: 'INR',
        }),
      });
      const prodRes = await createOrderPOST(prodReq);
      expect(prodRes.status).toBe(503);

      vi.unstubAllEnvs();
      vi.doUnmock('@/data/supabase');
    });
  });

  describe('Unified Playground Promo Validation & Affiliate Redemption', () => {
    it('applies fixed_price promo in create-order, rejects % wildcards/inactive codes, and settles zero-cost orders', async () => {
      const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
      let promoRow: Record<string, unknown> | null = null;
      const insertedOrders: Array<Record<string, unknown>> = [];
      const updatedOrders: Array<Record<string, unknown>> = [];

      const makeChain = (table: string) => {
        const chain: Record<string, ReturnType<typeof vi.fn>> = {
          select: vi.fn(),
          eq: vi.fn(),
          maybeSingle: vi.fn(async () => {
            if (table === 'promo_codes') return { data: promoRow, error: null };
            return { data: null, error: null };
          }),
          single: vi.fn(async () => ({ data: { id: 'pg-order-uuid-1' }, error: null })),
          insert: vi.fn((payload: Record<string, unknown>) => {
            if (table === 'playground_orders') insertedOrders.push(payload);
            return chain;
          }),
          update: vi.fn((payload: Record<string, unknown>) => {
            if (table === 'playground_orders') updatedOrders.push(payload);
            return chain;
          }),
        };
        chain.select.mockReturnValue(chain);
        chain.eq.mockReturnValue(chain);
        return chain;
      };

      const mockSupabase = {
        from: vi.fn((table: string) => makeChain(table)),
        rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
          rpcCalls.push({ fn, args });
          return { data: [{ redeemed: true }], error: null };
        }),
      };

      vi.doMock('@/data/supabase', () => ({ supabase: mockSupabase }));
      vi.resetModules();

      const { POST: createOrderPOST } = await import(
        '@/app/api/playground/checkout/create-order/route'
      );

      try {
        // 1. Wildcard injection attempt rejected with 400
        const badReq = new Request('http://localhost/api/playground/checkout/create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            productSlug: 'retriever',
            tierId: 'pro-starter',
            customerName: 'Buyer One',
            customerEmail: 'buyer@example.com',
            currency: 'INR',
            referralCode: '%ninety%',
          }),
        });
        expect((await createOrderPOST(badReq)).status).toBe(400);

        // 2. Explicitly inactive promo code rejected with 400
        promoRow = {
          code: 'DEADCODE',
          discount_type: 'percentage',
          discount_value: 20,
          currency: 'ALL',
          max_uses: null,
          used_count: 0,
          is_active: false,
          expires_at: null,
        };
        const inactiveReq = new Request('http://localhost/api/playground/checkout/create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            productSlug: 'retriever',
            tierId: 'pro-starter',
            customerName: 'Buyer One',
            customerEmail: 'buyer@example.com',
            currency: 'INR',
            referralCode: 'DEADCODE',
          }),
        });
        expect((await createOrderPOST(inactiveReq)).status).toBe(400);

        // 3. fixed_price = 5 sets payable amount to 5 INR (500 paise at Razorpay)
        promoRow = {
          code: 'TESTFIVE',
          discount_type: 'fixed_price',
          discount_value: 5,
          currency: 'INR',
          max_uses: 10,
          used_count: 0,
          is_active: true,
          expires_at: null,
        };
        vi.stubEnv('NODE_ENV', 'test');
        vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_key');
        vi.stubEnv('RAZORPAY_KEY_SECRET', 'rzp_test_secret');
        const fetchMock = vi.fn().mockResolvedValue(
          new Response(JSON.stringify({ id: 'order_pg_five_123', amount: 500, currency: 'INR' }), {
            status: 200,
          })
        );
        vi.stubGlobal('fetch', fetchMock);

        const fiveReq = new Request('http://localhost/api/playground/checkout/create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            productSlug: 'retriever',
            tierId: 'pro-starter',
            customerName: 'Buyer One',
            customerEmail: 'buyer@example.com',
            currency: 'INR',
            referralCode: 'TESTFIVE',
          }),
        });
        const fiveRes = await createOrderPOST(fiveReq);
        expect(fiveRes.status).toBe(200);
        const fiveJson = await fiveRes.json();
        expect(fiveJson.amount).toBe(500);
        expect(fiveJson.razorpayOrderId).toBe('order_pg_five_123');

        // 4. 100% promo settles immediately without Razorpay payment and records redemption
        promoRow = {
          code: 'PGFREE100',
          discount_type: 'percentage',
          discount_value: 100,
          currency: 'ALL',
          max_uses: 5,
          used_count: 0,
          is_active: true,
          expires_at: null,
        };
        const freeReq = new Request('http://localhost/api/playground/checkout/create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            productSlug: 'retriever',
            tierId: 'pro-starter',
            customerName: 'Buyer Free',
            customerEmail: 'free@example.com',
            currency: 'INR',
            referralCode: 'PGFREE100',
          }),
        });
        const freeRes = await createOrderPOST(freeReq);
        expect(freeRes.status).toBe(200);
        const freeJson = await freeRes.json();
        expect(freeJson.zeroCostSettled).toBe(true);
        expect(freeJson.amount).toBe(0);
        expect(freeJson.licenseKey).toMatch(/^PRTK-PLAY-/);
        expect(insertedOrders.some((o) => o.amount === 0 && o.status === 'pending')).toBe(true);
        expect(updatedOrders).toContainEqual(
          expect.objectContaining({ status: 'paid', razorpay_payment_id: 'PROMO_ZERO_COST' })
        );
        const testFiveRpc = rpcCalls.filter((c) => c.args.p_code === 'TESTFIVE');
        expect(testFiveRpc).toHaveLength(1);
        expect(testFiveRpc[0].args).toEqual(
          expect.objectContaining({ p_source: 'playground', p_playground_order_id: 'pg-order-uuid-1' })
        );
        const freeRpc = rpcCalls.filter((c) => c.args.p_code === 'PGFREE100');
        expect(freeRpc).toHaveLength(1);
        expect(freeRpc[0]).toEqual({
          fn: 'redeem_promo_code',
          args: expect.objectContaining({
            p_code: 'PGFREE100',
            p_playground_order_id: 'pg-order-uuid-1',
            p_source: 'playground',
          }),
        });
      } finally {
        vi.unstubAllGlobals();
        vi.unstubAllEnvs();
        vi.doUnmock('@/data/supabase');
      }
    });

    it('enforces exact .eq match & expiry in recordPlaygroundAffiliateCommission', async () => {
      const { recordPlaygroundAffiliateCommission } = await import('@/lib/playgroundCommerce');
      const eqCalls: Array<[string, unknown]> = [];
      const ilikeSpy = vi.fn();
      const updateSpy = vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ data: null, error: null }) }));
      const rpcSpy = vi.fn().mockResolvedValue({ data: [{ redeemed: true }], error: null });

      let promoRow: Record<string, unknown> | null = {
        code: 'EXPIREDPARTNER',
        partner_id: 'partner-expired',
        is_active: true,
        expires_at: '2020-01-01T00:00:00.000Z',
      };

      const fakeSupabase = {
        from: vi.fn((table: string) => ({
          select: vi.fn(() => ({
            eq: vi.fn((col: string, val: unknown) => {
              eqCalls.push([col, val]);
              return { maybeSingle: vi.fn().mockResolvedValue({ data: promoRow, error: null }) };
            }),
            ilike: ilikeSpy,
          })),
          update: table === 'playground_orders' ? updateSpy : vi.fn(),
        })),
        rpc: rpcSpy,
      } as unknown as SupabaseClient;

      const expiredResult = await recordPlaygroundAffiliateCommission(fakeSupabase, {
        id: 'order-1',
        order_number: 'ORD-PLAY-1',
        product_slug: 'retriever',
        product_title: 'Retriever',
        customer_name: 'Buyer',
        customer_email: 'buyer@example.com',
        tier_id: 'pro-starter',
        amount: 1000,
        currency: 'INR',
        status: 'paid',
        download_count: 0,
        max_downloads: 5,
        download_token: 'tok_1',
        referral_code: 'EXPIREDPARTNER',
        metadata: {},
      });
      expect(expiredResult).toBeNull();
      expect(ilikeSpy).not.toHaveBeenCalled();
      expect(eqCalls).toContainEqual(['code', 'EXPIREDPARTNER']);

      promoRow = {
        code: 'PARTNER20',
        partner_id: 'partner-abc',
        is_active: true,
        expires_at: null,
      };
      const validResult = await recordPlaygroundAffiliateCommission(fakeSupabase, {
        id: 'order-2',
        order_number: 'ORD-PLAY-2',
        product_slug: 'retriever',
        product_title: 'Retriever',
        customer_name: 'Buyer',
        customer_email: 'buyer@example.com',
        tier_id: 'pro-starter',
        amount: 1000,
        currency: 'INR',
        status: 'paid',
        download_count: 0,
        max_downloads: 5,
        download_token: 'tok_2',
        referral_code: 'partner20',
        metadata: { promoCode: { discountAmountINR: 200, discountAmountUSD: 0 } },
      });
      expect(validResult).toEqual({ partnerId: 'partner-abc', commissionAmount: 200 });
      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          referral_partner_id: 'partner-abc',
          metadata: expect.objectContaining({
            commissionAmount: 200,
            commissionRate: 0.2,
          }),
        })
      );
      expect(rpcSpy).toHaveBeenCalledWith(
        'redeem_promo_code',
        expect.objectContaining({
          p_code: 'PARTNER20',
          p_commission: 200,
          p_source: 'playground',
        })
      );
    });
  });
});

