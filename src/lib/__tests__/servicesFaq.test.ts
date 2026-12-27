import { describe, it, expect } from 'vitest';
import questionnaireDefaults from '@/data/intakeQuestionnaireDefaults.json';
import type { PricingCatalog } from '@/lib/pricing';
import { buildFaqItems } from '@/lib/servicesFaq';

describe('services FAQ payment copy', () => {
  it('documents both 50/50 and 40/30/30 schedules plus the 100% upfront FDE Problem Diagnosis', () => {
    const faq = buildFaqItems(questionnaireDefaults as unknown as PricingCatalog);
    const paymentFaq = faq.find((item) => /payments, milestones/i.test(item.q));
    expect(paymentFaq).toBeDefined();
    expect(paymentFaq!.a).toContain('50/50');
    expect(paymentFaq!.a).toContain('40/30/30');
    expect(paymentFaq!.a).toMatch(/48-Hour Problem Diagnosis.*100% upfront/i);
  });
});
