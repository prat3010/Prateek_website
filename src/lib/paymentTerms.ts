import {
  calculateMilestoneBreakdown,
  formatPricePair,
  normalizePaymentStructure,
  type Currency,
  type PaymentStructure,
} from '@/lib/pricing';

export interface PaymentMilestoneClauseOptions {
  totalINR?: number;
  totalUSD?: number;
  currency?: Currency;
}

/**
 * Builds the legal payment-milestone clause for the active SOW payment schedule.
 * Keeps the intake wizard, generated PDFs, and checkout copy in lockstep with
 * the selected split (including the 100% upfront FDE Problem Diagnosis fee).
 */
export function buildPaymentMilestoneClause(
  paymentStructure: PaymentStructure | string | null | undefined,
  options: PaymentMilestoneClauseOptions = {}
): string {
  const structure = normalizePaymentStructure(paymentStructure);
  const hasAmounts =
    typeof options.totalINR === 'number' &&
    typeof options.totalUSD === 'number' &&
    Boolean(options.currency);
  const breakdown = hasAmounts
    ? calculateMilestoneBreakdown(
        options.totalINR as number,
        options.totalUSD as number,
        options.currency as Currency,
        structure
      )
    : null;

  const amountSuffix = (inr?: number, usd?: number) => {
    if (!breakdown || !options.currency || inr === undefined || usd === undefined) {
      return '';
    }
    return ` (${formatPricePair(inr, usd, options.currency)})`;
  };

  if (structure === '100%') {
    return '1. Payment Milestone Structure (100% Upfront): 100% of the flat 48-Hour Problem Diagnosis fee is due upfront after free fit review, non-refundable once diagnosis starts, and 100% credited toward any pilot scope approved within 30 calendar days.';
  }

  if (structure === '40/30/30') {
    return `1. Payment Milestone Structure (40% / 30% / 30%): 40% Upfront Deposit${amountSuffix(breakdown?.depositINR, breakdown?.depositUSD)} required to initiate sprint architecture & development; 30% Staging Beta QA${amountSuffix(breakdown?.betaINR, breakdown?.betaUSD)} due at staging preview sign-off; 30% Final Balance${amountSuffix(breakdown?.balanceINR, breakdown?.balanceUSD)} due prior to production domain cutover and IP handoff.`;
  }

  return `1. Payment Milestone Structure (50% / 50%): 50% Upfront Deposit${amountSuffix(breakdown?.depositINR, breakdown?.depositUSD)} required to initiate sprint architecture & development; 50% Final Balance${amountSuffix(breakdown?.balanceINR, breakdown?.balanceUSD)} due prior to production domain cutover and IP handoff.`;
}

export const FALLBACK_INTAKE_TERMS = [
  '1. Payment Milestone Structure: Standard builds support 50% / 50% or 40% / 30% / 30% milestone schedules as selected in the SOW; the 48-Hour Problem Diagnosis fee is 100% upfront after free fit review.',
  '2. Scope Creep & Change Orders: Features, pages, or integrations not specified in this baseline architecture brief are handled as formal Change Orders quoted at standard milestone rates.',
  '3. Intellectual Property (IP) Transfer: 100% of custom codebase, design tokens, and database schemas transfer irrevocably to the client upon receipt of 100% cleared contract funds.',
  '4. Third-Party Billing & Upstream Infrastructure: Client maintains direct ownership of hosting (Vercel), database (Supabase), and model APIs (OpenAI, Anthropic, Gemini, Groq). Developer is not liable for upstream cloud/LLM provider outages, rate limits, or platform pricing changes.',
  '5. AI Quality & Hallucination Disclaimer: Generative AI and vector search outputs are probabilistic by nature. While best-practice hybrid retrieval, prompt guardrails, and validation tests are implemented, Developer does not guarantee zero AI hallucinations or model errors.',
  '6. Project Dormancy & Abandonment: If client feedback, required assets, or approvals stall for more than 30 consecutive calendar days without written extension, the project is deemed dormant; the upfront deposit is forfeited to compensate allocated engineering bandwidth, and resuming requires a restaging fee.',
  '7. Limitation of Liability: To the maximum extent permitted by applicable law, Developer\'s total cumulative liability arising out of or related to this engagement is strictly capped at the total fees actually paid by Client under this specific SOW. Developer is not liable for indirect, incidental, or lost-profit damages.',
  '8. Governing Law & Jurisdiction: This agreement is governed by the laws of India. Any unresolved dispute is subject to amicable mediation, followed if necessary by binding arbitration or the exclusive territorial jurisdiction of the competent courts in New Delhi, India.',
];

/**
 * Replaces clause 1 of the intake terms with a clause matching the active
 * payment schedule while preserving the remaining legal clauses verbatim.
 */
export function resolveIntakeTerms(
  terms: string[] | undefined | null,
  paymentStructure: PaymentStructure | string | null | undefined,
  options?: PaymentMilestoneClauseOptions
): string[] {
  const baseTerms = terms && terms.length > 0 ? terms : FALLBACK_INTAKE_TERMS;
  return [buildPaymentMilestoneClause(paymentStructure, options), ...baseTerms.slice(1)];
}
