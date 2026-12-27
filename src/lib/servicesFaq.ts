import { formatMoney, type PricingCatalog } from '@/lib/pricing';

export interface ServicesFaqItem {
  q: string;
  a: string;
}

export function buildFaqItems(catalog: PricingCatalog): ServicesFaqItem[] {
  const byId = new Map(catalog.engines.map((e) => [e.id, e]));
  const landing = byId.get('landing');
  const multipage = byId.get('multipage');
  const saas = byId.get('saas');
  const audit = byId.get('ai_strategy_audit');
  const minQuickINR = catalog.quickServices.reduce((m, q) => Math.min(m, q.priceINR), Infinity);
  const minQuickUSD = catalog.quickServices.reduce((m, q) => Math.min(m, q.priceUSD), Infinity);
  const quickInrText = Number.isFinite(minQuickINR) ? formatMoney(minQuickINR, 'INR') : '';
  const quickUsdText = Number.isFinite(minQuickUSD) ? formatMoney(minQuickUSD, 'USD') : '';

  const fmt = (e?: { priceINR: number; priceUSD: number }) =>
    e ? `${formatMoney(e.priceINR, 'INR')} (${formatMoney(e.priceUSD, 'USD')} USD)` : 'custom scope';

  return [
    {
      q: 'How much does a custom Next.js SaaS MVP or AI RAG platform cost?',
      a: `Core Landing Page builds start at ${fmt(landing)}, Multi-Page web apps at ${fmt(multipage)}, Full-Stack SaaS MVP foundations at ${fmt(saas)}, and fixed-price quick sprints (such as an embedded AI chatbot widget or Core Web Vitals overhaul) start at ${quickInrText} (${quickUsdText} USD). Configure exact modules in the Project Scoping Lab for an instant itemized quote.`,
    },
    {
      q: 'How do payments, milestones, and IP ownership work?',
      a: 'Custom engineering builds support either a 50/50 milestone escrow split (50% upfront deposit to initiate architecture and sprint delivery, 50% upon completion prior to production cutover) or a 40/30/30 milestone split (40% upfront, 30% staging beta QA, 30% live handoff). The 48-Hour Problem Diagnosis (Forward Deployed Engineering) is a separate 100% upfront flat fee after free fit review. Upon final settlement, 100% of the custom codebase, design tokens, and database schemas transfer irrevocably to you.',
    },
    {
      q: 'Why build RAG on PostgreSQL + pgvector instead of Pinecone or LangChain wrappers?',
      a: 'Consolidating vectors alongside relational business data in PostgreSQL + pgvector enables strict database-level Row-Level Security (RLS) multi-tenancy, zero extra vector DB SaaS fees, local $0 embeddings via Ollama, and hybrid HNSW + BM25 retrieval.',
    },
    {
      q: 'How is a Problem Diagnosis different from a fixed-scope build?',
      a: `Fixed-scope builds are for clear specs — pick modules in the Scoping Lab and ship 100% async. If the problem is messy or the spec isn't clear yet, start with a 48-Hour Problem Diagnosis (${audit ? `${formatMoney(audit.priceINR, 'INR')} / ${formatMoney(audit.priceUSD, 'USD')} USD` : 'flat fee'}). Fit review is free within 24 hours (zero charge if we don't proceed). Once diagnosis begins, the fee is non-refundable — you keep the root-cause findings, systems map, and options even if we recommend "don't build" — and 100% credited toward any pilot scope approved within 30 calendar days.`,
    },
    {
      q: 'Can I start with a small sprint or audit before committing to a full SaaS build?',
      a: `Yes. You can start with a 48-Hour Problem Diagnosis (${audit ? `${formatMoney(audit.priceINR, 'INR')} / ${formatMoney(audit.priceUSD, 'USD')} USD` : 'fixed-scope'}) or any 2–7 day Quick Service Sprint (AI Chatbot Widget, Payment Gateway, Technical SEO Audit, Core Web Vitals) directly through the Scoping Lab.`,
    },
  ];
}
