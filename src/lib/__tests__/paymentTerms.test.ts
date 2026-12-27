import { describe, it, expect } from 'vitest';
import {
  buildPaymentMilestoneClause,
  FALLBACK_INTAKE_TERMS,
  resolveIntakeTerms,
} from '@/lib/paymentTerms';

describe('paymentTerms', () => {
  it('renders 50/50, 40/30/30, and 100% FDE milestone clauses matching the selected schedule', () => {
    const split50 = buildPaymentMilestoneClause('50/50');
    expect(split50).toContain('Payment Milestone Structure (50% / 50%)');
    expect(split50).toContain('50% Upfront Deposit');
    expect(split50).toContain('50% Final Balance');

    const split40 = buildPaymentMilestoneClause('40/30/30');
    expect(split40).toContain('Payment Milestone Structure (40% / 30% / 30%)');
    expect(split40).toContain('40% Upfront Deposit');
    expect(split40).toContain('30% Staging Beta QA');
    expect(split40).toContain('30% Final Balance');

    const fde = buildPaymentMilestoneClause('100%');
    expect(fde).toContain('Payment Milestone Structure (100% Upfront)');
    expect(fde).toMatch(/48-Hour Problem Diagnosis/);
    expect(fde).toMatch(/100% credited/);
  });

  it('includes computed milestone amounts when totals are supplied', () => {
    const clause = buildPaymentMilestoneClause('40/30/30', {
      totalINR: 200000,
      totalUSD: 2500,
      currency: 'INR',
    });
    expect(clause).toContain('40% / 30% / 30%');
    expect(clause).toContain('₹80,000 / $1,000');
    expect(clause.match(/₹60,000 \/ \$750/g)).toHaveLength(2);
  });

  it('replaces clause 1 of stored terms while preserving the remaining clauses', () => {
    const stored = [
      '1. Payment Milestone Structure: 50% Upfront Deposit required to initiate development.',
      '2. Keep this clause verbatim.',
      '3. And this one too.',
    ];

    const resolved = resolveIntakeTerms(stored, '40/30/30');
    expect(resolved).toHaveLength(stored.length);
    expect(resolved[0]).toContain('Payment Milestone Structure (40% / 30% / 30%)');
    expect(resolved[1]).toBe(stored[1]);
    expect(resolved[2]).toBe(stored[2]);
    expect(resolveIntakeTerms(undefined, '50/50')).toEqual([
      expect.stringContaining('Payment Milestone Structure (50% / 50%)'),
      ...FALLBACK_INTAKE_TERMS.slice(1),
    ]);
  });
});
