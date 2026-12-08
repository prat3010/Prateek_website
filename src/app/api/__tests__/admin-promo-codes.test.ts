import { describe, it, expect, vi, beforeEach } from 'vitest';

type Row = Record<string, unknown>;

const db = vi.hoisted(() => {
  const state: { promos: Row[] } = { promos: [] };
  return state;
});

vi.mock('@/data/supabase', () => {
  type Filter = (row: Row) => boolean;

  class FakeQuery {
    op: 'select' | 'insert' | 'update' = 'select';
    filters: Filter[] = [];
    orders: Array<{ col: string; ascending: boolean }> = [];
    singleMode: 'single' | 'maybe' | null = null;
    insertRow: Row | null = null;
    updatePatch: Row | null = null;

    constructor(public table: string) {}

    select() {
      return this;
    }

    insert(row: Row) {
      this.op = 'insert';
      this.insertRow = row;
      return this;
    }

    update(patch: Row) {
      this.op = 'update';
      this.updatePatch = patch;
      return this;
    }

    eq(col: string, value: unknown) {
      this.filters.push((row) => row[col] === value);
      return this;
    }

    order(col: string, options?: { ascending?: boolean }) {
      this.orders.push({ col, ascending: options?.ascending !== false });
      return this;
    }

    maybeSingle() {
      this.singleMode = 'maybe';
      return this;
    }

    single() {
      this.singleMode = 'single';
      return this;
    }

    private matching(): Row[] {
      let rows = [...db.promos];
      this.filters.forEach((filter) => {
        rows = rows.filter(filter);
      });
      this.orders.forEach(({ col, ascending }) => {
        rows.sort((a, b) => {
          const av = String(a[col] ?? '');
          const bv = String(b[col] ?? '');
          return ascending ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      });
      return rows;
    }

    private execute() {
      if (this.table !== 'promo_codes') {
        return { data: null, error: null };
      }

      if (this.op === 'insert' && this.insertRow) {
        const code = String(this.insertRow.code || '').toUpperCase();
        if (db.promos.some((row) => String(row.code).toUpperCase() === code)) {
          return { data: null, error: { code: '23505', message: 'duplicate key value' } };
        }
        const row: Row = { ...this.insertRow };
        db.promos.push(row);
        return { data: this.singleMode ? row : [row], error: null };
      }

      if (this.op === 'update' && this.updatePatch) {
        const matches = this.matching();
        matches.forEach((row) => Object.assign(row, this.updatePatch));
        return {
          data: this.singleMode ? matches[0] ?? null : matches,
          error: null,
        };
      }

      const rows = this.matching();
      if (this.singleMode) {
        return { data: rows[0] ?? null, error: null };
      }
      return { data: rows, error: null };
    }

    then(resolve: (value: unknown) => void, reject?: (reason: unknown) => void) {
      try {
        resolve(this.execute());
      } catch (err) {
        reject?.(err);
      }
    }
  }

  return {
    get supabase() {
      return {
        from: (table: string) => new FakeQuery(table),
      };
    },
  };
});

const session = vi.hoisted(() => ({ email: null as string | null }));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async () => session.email),
}));

import { GET, POST, PATCH } from '@/app/api/admin/promo-codes/route';

const ADMIN = '3010prateeksharma@gmail.com';

function request(body?: Record<string, unknown>, url = 'http://localhost/api/admin/promo-codes') {
  return new Request(url, {
    method: body ? 'POST' : 'GET',
    ...(body
      ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {}),
  });
}

function promo(overrides: Row = {}): Row {
  return {
    code: 'PRATEEQ10',
    discount_type: 'percentage',
    discount_value: 10,
    currency: 'ALL',
    max_uses: null,
    used_count: 0,
    is_active: true,
    expires_at: null,
    partner_id: null,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  session.email = ADMIN;
  db.promos = [
    promo(),
    promo({
      code: 'FOUNDER50',
      discount_type: 'fixed',
      discount_value: 5000,
      currency: 'INR',
      used_count: 2,
      max_uses: 5,
    }),
  ];
});

describe('GET /api/admin/promo-codes', () => {
  it('returns 401 without a verified session', async () => {
    session.email = null;
    const res = await GET(request());
    expect(res.status).toBe(401);
  });

  it('returns 403 for a non-admin account', async () => {
    session.email = 'client@example.com';
    const res = await GET(request());
    expect(res.status).toBe(403);
  });

  it('lists all promo codes for an admin', async () => {
    const res = await GET(request());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.promoCodes.map((row: Row) => row.code)).toEqual(['PRATEEQ10', 'FOUNDER50']);
  });
});

describe('POST /api/admin/promo-codes', () => {
  it('creates an uppercase code with defaults', async () => {
    const res = await POST(
      request({
        code: 'live20',
        discountType: 'percentage',
        discountValue: 20,
      })
    );
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.promoCode.code).toBe('LIVE20');
    expect(json.promoCode.currency).toBe('ALL');
    expect(json.promoCode.used_count).toBe(0);
    expect(json.promoCode.is_active).toBe(true);
  });

  it('rejects invalid code characters', async () => {
    const res = await POST(
      request({ code: 'bad code!', discountType: 'percentage', discountValue: 10 })
    );
    expect(res.status).toBe(400);
  });

  it('rejects percentages above 100', async () => {
    const res = await POST(
      request({ code: 'TOOMUCH', discountType: 'percentage', discountValue: 150 })
    );
    expect(res.status).toBe(400);
  });

  it('rejects a duplicate code case-insensitively', async () => {
    const res = await POST(
      request({ code: 'prateeq10', discountType: 'percentage', discountValue: 10 })
    );
    expect(res.status).toBe(409);
  });

  it('creates a fixed INR code with a use limit and expiry', async () => {
    const res = await POST(
      request({
        code: 'FIXED500',
        discountType: 'fixed',
        discountValue: 500,
        currency: 'INR',
        maxUses: 3,
        expiresAt: '2027-01-01T00:00:00.000Z',
        partnerId: 'agency-a',
      })
    );
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.promoCode.max_uses).toBe(3);
    expect(json.promoCode.currency).toBe('INR');
    expect(json.promoCode.partner_id).toBe('agency-a');
  });

  it('supports creating fixed_price total overrides (e.g. ₹5 test code) and rejects ALL currency on fixed/fixed_price', async () => {
    const badFixed = await POST(
      request({ code: 'BADALLFIXED', discountType: 'fixed', discountValue: 5000, currency: 'ALL' })
    );
    expect(badFixed.status).toBe(400);

    const badFixedPrice = await POST(
      request({ code: 'BADALLFP', discountType: 'fixed_price', discountValue: 5, currency: 'ALL' })
    );
    expect(badFixedPrice.status).toBe(400);

    const res = await POST(
      request({
        code: 'TESTFIVE',
        discountType: 'fixed_price',
        discountValue: 5,
        currency: 'INR',
        maxUses: 5,
      })
    );
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.promoCode.discount_type).toBe('fixed_price');
    expect(json.promoCode.discount_value).toBe(5);
    expect(json.promoCode.currency).toBe('INR');
  });
});

describe('PATCH /api/admin/promo-codes', () => {
  it('deactivates a code', async () => {
    const res = await PATCH(request({ code: 'PRATEEQ10', isActive: false }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.promoCode.is_active).toBe(false);
  });

  it('updates the fixed discount and currency together', async () => {
    const res = await PATCH(
      request({ code: 'FOUNDER50', discountType: 'fixed', discountValue: 7500, currency: 'INR' })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.promoCode.discount_value).toBe(7500);
    expect(json.promoCode.currency).toBe('INR');
  });

  it('refuses a max-uses limit below current redemptions', async () => {
    const res = await PATCH(request({ code: 'FOUNDER50', maxUses: 1 }));
    expect(res.status).toBe(400);
  });

  it('returns 404 for an unknown code', async () => {
    const res = await PATCH(request({ code: 'NOPE', isActive: false }));
    expect(res.status).toBe(404);
  });

  it('rejects an empty change set', async () => {
    const res = await PATCH(request({ code: 'PRATEEQ10' }));
    expect(res.status).toBe(400);
  });

  it('rejects switching a fixed/fixed_price code back to ALL currency on PATCH', async () => {
    const res = await PATCH(request({ code: 'FOUNDER50', currency: 'ALL' }));
    expect(res.status).toBe(400);
  });
});
