import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import crypto from 'crypto';

const mocks = vi.hoisted(() => {
  type Row = Record<string, unknown>;
  const state = {
    orders: new Map<string, Row>(),
    licenses: new Map<string, Row>(),
    orderSelects: [] as Array<{ cols: string; filters: Array<[string, unknown]> }>,
    orderUpdates: [] as Array<{ filters: Array<[string, unknown]>; payload: Row }>,
    licenseInserts: [] as Row[],
  };

  const matches = (row: Row, filters: Array<[string, unknown]>) =>
    filters.every(([key, value]) => row[key] === value);

  const makeQuery = (table: string) => {
    let action: 'select' | 'update' = 'select';
    let selectedColumns = '*';
    let updatePayload: Row | null = null;
    const filters: Array<[string, unknown]> = [];

    const resolve = () => {
      if (table === 'playground_orders') {
        if (action === 'update') {
          state.orderUpdates.push({ filters: [...filters], payload: { ...(updatePayload || {}) } });
          for (const row of state.orders.values()) {
            if (matches(row, filters)) {
              Object.assign(row, updatePayload);
              return { data: { ...row }, error: null };
            }
          }
          return { data: null, error: { message: 'no row matched' } };
        }
        state.orderSelects.push({ cols: selectedColumns, filters: [...filters] });
        for (const row of state.orders.values()) {
          if (matches(row, filters)) return { data: { ...row }, error: null };
        }
        return { data: null, error: null };
      }
      if (table === 'playground_licenses') {
        for (const row of state.licenses.values()) {
          if (matches(row, filters)) return { data: { ...row }, error: null };
        }
        return { data: null, error: null };
      }
      return { data: null, error: null };
    };

    const builder: Record<string, unknown> = {
      select(cols: string = '*') {
        selectedColumns = cols;
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push([col, val]);
        return builder;
      },
      update(payload: Row) {
        action = 'update';
        updatePayload = payload;
        return builder;
      },
      insert(payload: Row) {
        if (table === 'playground_licenses') {
          const row = { id: `lic-${state.licenses.size + 1}`, ...payload };
          state.licenses.set(String(payload.order_id), row);
          state.licenseInserts.push({ ...payload });
          return Promise.resolve({ data: [{ id: row.id }], error: null });
        }
        return Promise.resolve({ data: null, error: null });
      },
      maybeSingle: async () => resolve(),
      single: async () => resolve(),
    };
    return builder;
  };

  return {
    state,
    supabase: {
      from: vi.fn((table: string) => makeQuery(table)),
    },
    sendPlaygroundFulfillmentEmail: vi.fn(async () => undefined),
  };
});

vi.mock('@/data/supabase', () => ({ supabase: mocks.supabase }));
vi.mock('@/lib/emailNotification', () => ({
  sendPlaygroundFulfillmentEmail: mocks.sendPlaygroundFulfillmentEmail,
}));

import { POST as verifyPOST } from '@/app/api/playground/checkout/verify/route';

const TEST_SECRET = 'rzp_test_c4_secret';

function signPayment(orderId: string, paymentId: string, secret: string = TEST_SECRET): string {
  return crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
}

function makeOrder(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    order_number: `ORD-PLAY-20261224-${id.toUpperCase()}`,
    product_id: null,
    product_slug: 'retriever',
    product_title: 'Retriever',
    customer_name: 'Buyer Name',
    customer_email: 'buyer@example.com',
    tier_id: 'pro-starter',
    amount: 2499,
    currency: 'INR',
    status: 'pending',
    razorpay_order_id: `order_${id}`,
    razorpay_payment_id: null,
    razorpay_signature: null,
    download_count: 0,
    max_downloads: 10,
    download_token: 'b'.repeat(64),
    metadata: {},
    ...overrides,
  };
}

function seedOrder(id: string, overrides: Record<string, unknown> = {}) {
  const row = makeOrder(id, overrides);
  mocks.state.orders.set(id, row);
  return row;
}

function verifyRequest(payload: Record<string, unknown>) {
  return new Request('http://localhost/api/playground/checkout/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

describe('C4 playground checkout verify order binding', () => {
  beforeEach(() => {
    mocks.state.orders.clear();
    mocks.state.licenses.clear();
    mocks.state.orderSelects.length = 0;
    mocks.state.orderUpdates.length = 0;
    mocks.state.licenseInserts.length = 0;
    mocks.supabase.from.mockClear();
    mocks.sendPlaygroundFulfillmentEmail.mockClear();
    vi.stubEnv('RAZORPAY_KEY_SECRET', TEST_SECRET);
    vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', '');
    vi.stubEnv('RAZORPAY_KEY_ID', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('rejects a valid signature for order A submitted against pending order B and leaves order B pending', async () => {
    seedOrder('a', { razorpay_order_id: 'order_A', amount: 499 });
    seedOrder('b', {
      razorpay_order_id: 'order_B',
      amount: 9999,
      download_token: 'c'.repeat(64),
    });

    const res = await verifyPOST(
      verifyRequest({
        orderId: 'b',
        razorpayOrderId: 'order_A',
        razorpayPaymentId: 'pay_A',
        razorpaySignature: signPayment('order_A', 'pay_A'),
      })
    );

    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toMatch(/does not belong/i);
    expect(json.downloadUrl).toBeUndefined();
    expect(json.licenseKey).toBeUndefined();
    expect(mocks.state.orders.get('b')?.status).toBe('pending');
    expect(mocks.state.orderUpdates).toHaveLength(0);
    expect(mocks.state.licenseInserts).toHaveLength(0);
    expect(mocks.sendPlaygroundFulfillmentEmail).not.toHaveBeenCalled();
  });

  it('rejects replay on an already-paid order with a wrong razorpayOrderId', async () => {
    seedOrder('a', {
      status: 'paid',
      razorpay_order_id: 'order_A',
      razorpay_payment_id: 'pay_A',
    });
    mocks.state.licenses.set('a', {
      id: 'lic-existing',
      order_id: 'a',
      license_key: 'PRTK-PLAY-AAAA-BBBB-CCCC-DDDD',
    });

    const res = await verifyPOST(
      verifyRequest({
        orderId: 'a',
        razorpayOrderId: 'order_WRONG',
        razorpayPaymentId: 'pay_WRONG',
        razorpaySignature: signPayment('order_WRONG', 'pay_WRONG'),
      })
    );

    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.downloadUrl).toBeUndefined();
    expect(json.licenseKey).toBeUndefined();
    expect(mocks.state.orderUpdates).toHaveLength(0);
  });

  it('rejects an invalid signature before loading any order', async () => {
    seedOrder('a', { razorpay_order_id: 'order_A' });
    const res = await verifyPOST(
      verifyRequest({
        orderId: 'a',
        razorpayOrderId: 'order_A',
        razorpayPaymentId: 'pay_A',
        razorpaySignature: 'bad-signature',
      })
    );

    expect(res.status).toBe(400);
    expect(mocks.supabase.from).not.toHaveBeenCalled();
    expect(mocks.state.orders.get('a')?.status).toBe('pending');
  });

  it('rejects orders that have no stored Razorpay order binding', async () => {
    seedOrder('a', { razorpay_order_id: null });
    const res = await verifyPOST(
      verifyRequest({
        orderId: 'a',
        razorpayOrderId: 'order_A',
        razorpayPaymentId: 'pay_A',
        razorpaySignature: signPayment('order_A', 'pay_A'),
      })
    );

    expect(res.status).toBe(403);
    expect(mocks.state.orders.get('a')?.status).toBe('pending');
    expect(mocks.state.orderUpdates).toHaveLength(0);
  });

  it('settles a matching pending order, persists one license, and returns its download URL', async () => {
    seedOrder('a', { razorpay_order_id: 'order_A', razorpay_payment_id: null });

    const res = await verifyPOST(
      verifyRequest({
        orderId: 'a',
        razorpayOrderId: 'order_A',
        razorpayPaymentId: 'pay_A',
        razorpaySignature: signPayment('order_A', 'pay_A'),
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.licenseKey).toMatch(/^PRTK-PLAY-/);
    expect(json.orderNumber).toBe('ORD-PLAY-20261224-A');
    expect(json.downloadUrl).toContain('/api/playground/download?token=');
    expect(json.downloadUrl).toContain('order=ORD-PLAY-20261224-A');

    const stored = mocks.state.orders.get('a');
    expect(stored?.status).toBe('paid');
    expect(stored?.razorpay_order_id).toBe('order_A');
    expect(stored?.razorpay_payment_id).toBe('pay_A');
    expect(stored?.razorpay_signature).toBe(signPayment('order_A', 'pay_A'));
    expect(mocks.state.licenseInserts).toHaveLength(1);
    expect(mocks.state.licenseInserts[0]?.order_id).toBe('a');
    expect(mocks.sendPlaygroundFulfillmentEmail).toHaveBeenCalledTimes(1);
  });

  it('returns the existing license idempotently for the same verified paid order and payment', async () => {
    seedOrder('a', {
      status: 'paid',
      razorpay_order_id: 'order_A',
      razorpay_payment_id: 'pay_A',
    });
    mocks.state.licenses.set('a', {
      id: 'lic-existing',
      order_id: 'a',
      license_key: 'PRTK-PLAY-1111-2222-3333-4444',
    });

    const res = await verifyPOST(
      verifyRequest({
        orderId: 'a',
        razorpayOrderId: 'order_A',
        razorpayPaymentId: 'pay_A',
        razorpaySignature: signPayment('order_A', 'pay_A'),
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.licenseKey).toBe('PRTK-PLAY-1111-2222-3333-4444');
    expect(json.downloadUrl).toContain('ORD-PLAY-20261224-A');
    expect(mocks.state.orders.get('a')?.status).toBe('paid');
    expect(mocks.state.orders.get('a')?.razorpay_payment_id).toBe('pay_A');
    expect(
      mocks.state.orderUpdates.every((u) =>
        u.filters.some(([key, value]) => key === 'status' && value === 'pending')
      )
    ).toBe(true);
    expect(mocks.state.licenseInserts).toHaveLength(0);
    expect(mocks.sendPlaygroundFulfillmentEmail).not.toHaveBeenCalled();
  });

  it('rejects a different payment id against an already-settled verified order', async () => {
    seedOrder('a', {
      status: 'paid',
      razorpay_order_id: 'order_A',
      razorpay_payment_id: 'pay_A',
    });
    mocks.state.licenses.set('a', {
      id: 'lic-existing',
      order_id: 'a',
      license_key: 'PRTK-PLAY-1111-2222-3333-4444',
    });

    const res = await verifyPOST(
      verifyRequest({
        orderId: 'a',
        razorpayOrderId: 'order_A',
        razorpayPaymentId: 'pay_B',
        razorpaySignature: signPayment('order_A', 'pay_B'),
      })
    );

    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.downloadUrl).toBeUndefined();
    expect(mocks.state.orderUpdates).toHaveLength(0);
  });

  it('rejects when Razorpay reports a captured payment amount different from the order amount', async () => {
    seedOrder('a', { razorpay_order_id: 'order_A', amount: 2499, currency: 'INR' });
    vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_c4_key');
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          id: 'pay_A',
          order_id: 'order_A',
          amount: 100,
          currency: 'INR',
          status: 'captured',
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await verifyPOST(
      verifyRequest({
        orderId: 'a',
        razorpayOrderId: 'order_A',
        razorpayPaymentId: 'pay_A',
        razorpaySignature: signPayment('order_A', 'pay_A'),
      })
    );

    expect(res.status).toBe(400);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/v1/payments/pay_A'),
      expect.objectContaining({ method: 'GET' })
    );
    const json = await res.json();
    expect(json.error).toMatch(/amount or currency/i);
    expect(mocks.state.orders.get('a')?.status).toBe('pending');
    expect(mocks.state.orderUpdates).toHaveLength(0);
    expect(mocks.state.licenseInserts).toHaveLength(0);
  });

  it('rejects when Razorpay reports a currency different from the order currency', async () => {
    seedOrder('a', { razorpay_order_id: 'order_A', amount: 2499, currency: 'INR' });
    vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_c4_key');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            id: 'pay_A',
            order_id: 'order_A',
            amount: 249900,
            currency: 'USD',
            status: 'captured',
          }),
          { status: 200 }
        )
      )
    );

    const res = await verifyPOST(
      verifyRequest({
        orderId: 'a',
        razorpayOrderId: 'order_A',
        razorpayPaymentId: 'pay_A',
        razorpaySignature: signPayment('order_A', 'pay_A'),
      })
    );

    expect(res.status).toBe(400);
    expect(mocks.state.orders.get('a')?.status).toBe('pending');
    expect(mocks.state.licenseInserts).toHaveLength(0);
  });

  it('settles when Razorpay confirms the captured amount, currency, and order match', async () => {
    seedOrder('a', { razorpay_order_id: 'order_A', amount: 2499, currency: 'INR' });
    vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_c4_key');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            id: 'pay_A',
            order_id: 'order_A',
            amount: 249900,
            currency: 'INR',
            status: 'captured',
          }),
          { status: 200 }
        )
      )
    );

    const res = await verifyPOST(
      verifyRequest({
        orderId: 'a',
        razorpayOrderId: 'order_A',
        razorpayPaymentId: 'pay_A',
        razorpaySignature: signPayment('order_A', 'pay_A'),
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(mocks.state.orders.get('a')?.status).toBe('paid');
    expect(mocks.state.orders.get('a')?.razorpay_payment_id).toBe('pay_A');
    expect(mocks.state.licenseInserts).toHaveLength(1);
  });
});
