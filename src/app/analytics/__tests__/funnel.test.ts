import { describe, it, expect, vi, beforeEach } from 'vitest';

type Row = Record<string, unknown>;

const db = vi.hoisted(() => ({
  visits: [] as Row[],
  scopes: [] as Row[],
}));

vi.mock('@/data/supabase', () => {
  class FakeQuery {
    filters: Array<(row: Row) => boolean> = [];

    constructor(public table: string) {}

    select() {
      return this;
    }

    in(col: string, values: unknown[]) {
      const set = new Set(values);
      this.filters.push((row) => set.has(row[col]));
      return this;
    }

    gte(col: string, value: string) {
      this.filters.push((row) => String(row[col] ?? '') >= String(value));
      return this;
    }

    neq(col: string, value: unknown) {
      this.filters.push((row) => row[col] !== value);
      return this;
    }

    then(resolve: (value: unknown) => void) {
      const rows = this.table === 'page_visits' ? db.visits : db.scopes;
      resolve({
        data: rows.filter((row) => this.filters.every((filter) => filter(row))),
        error: null,
      });
    }
  }

  return {
    get supabase() {
      return { from: (table: string) => new FakeQuery(table) };
    },
  };
});

import { getAcquisitionFunnel } from '@/app/analytics/_lib/analytics';

const recent = new Date().toISOString();

beforeEach(() => {
  db.visits = [];
  db.scopes = [];
});

describe('getAcquisitionFunnel', () => {
  it('counts unique non-bot visitors per async surface and project outcomes', async () => {
    db.visits = [
      { path: '/async', ip_hash: 'a', is_bot: false, created_at: recent },
      { path: '/async', ip_hash: 'a', is_bot: false, created_at: recent },
      { path: '/async', ip_hash: 'b', is_bot: false, created_at: recent },
      { path: '/async', ip_hash: 'bot', is_bot: true, created_at: recent },
      { path: '/demo/dashboard', ip_hash: 'a', is_bot: false, created_at: recent },
      { path: '/scoping', ip_hash: 'b', is_bot: false, created_at: recent },
      { path: '/', ip_hash: 'c', is_bot: false, created_at: recent },
    ];
    db.scopes = [
      { status: 'active', signed_at: recent, deposit_paid: true, created_at: recent },
      { status: 'draft', signed_at: null, deposit_paid: false, created_at: recent },
      { status: 'cancelled', signed_at: recent, deposit_paid: true, created_at: recent },
    ];

    const { stages, error } = await getAcquisitionFunnel('7d');

    expect(error).toBeNull();
    const values = Object.fromEntries(stages.map((stage) => [stage.key, stage.value]));
    expect(values.async).toBe(2);
    expect(values.demo).toBe(1);
    expect(values.scoping).toBe(1);
    expect(values.scopes).toBe(2);
    expect(values.signed).toBe(1);
    expect(values.deposit).toBe(1);
  });
});
