import { calcQuote, resolveFeatureDependencies, type Currency, type PricingCatalog } from '@/lib/pricing';
import {
  brandAssets,
  classifyPromptForBlueprint,
  computePhasedBreakdown,
  engines,
  featureCatalog,
  hasActiveScopeEditIntent,
  maintenancePlans,
  type ScopeContext,
} from './blueprintCatalog';

export function buildCatalogContextForClassifier(
  catalog?: Partial<PricingCatalog>
): string {
  const activeEngines = catalog?.engines?.length ? catalog.engines : engines;
  const activeFeatures = catalog?.features?.length ? catalog.features : featureCatalog;
  const activeGoals = catalog?.goals || [];
  const activeQuickServices = catalog?.quickServices || [];
  const activeBrands = catalog?.brandAssets?.length ? catalog.brandAssets : brandAssets;
  const activePlans = catalog?.maintenancePlans?.length ? catalog.maintenancePlans : maintenancePlans;

  const shortDesc = (value: string | undefined, max = 56): string => {
    const clean = (value || '').replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
  };

  const engineLines = activeEngines
    .map((e) => `- ${e.id}: ${e.title} (₹${e.priceINR}/$${e.priceUSD})`)
    .join('\n');

  const featureLines = activeFeatures
    .map((f) => {
      const deps = f.dependsOn?.length ? ` [req:${f.dependsOn.join(',')}]` : '';
      return `- ${f.id}: ${f.label}${deps} (₹${f.priceINR}/$${f.priceUSD})`;
    })
    .join('\n');

  const goalLines = activeGoals.length
    ? activeGoals
        .map((g) => `- ${g.id}->${g.recommendedEngineId}: ${shortDesc(g.label, 48)}`)
        .join('\n')
    : '';

  const quickLines = activeQuickServices.length
    ? activeQuickServices
        .map((q) => `- ${q.id}: ${q.label} (₹${q.priceINR}/$${q.priceUSD})`)
        .join('\n')
    : '';

  const brandLines = activeBrands
    .map((b) => `- ${b.id}: ${b.label} (₹${b.priceINR}/$${b.priceUSD})`)
    .join('\n');

  const planLines = activePlans
    .map((m) => `- ${m.id}: ${m.name} (₹${m.priceINR}/$${m.priceUSD})`)
    .join('\n');

  return [
    `ENGINES:\n${engineLines}`,
    `FEATURES:\n${featureLines}`,
    goalLines ? `GOALS:\n${goalLines}` : '',
    quickLines ? `QUICK_SERVICES:\n${quickLines}` : '',
    `BRANDS:\n${brandLines}`,
    `PLANS:\n${planLines}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function buildScopingArchitectSystemPrompt(
  catalog?: Partial<PricingCatalog>
): string {
  const catalogBlock = buildCatalogContextForClassifier(catalog);

  return `You are Prateek Sharma's Lead Solutions Architect and Conversational Scoping Copilot on prateeq.in/scoping.
You help any type of business—local shops, clinics, creators, SMBs, agencies, or venture startups—translate their real business problem into the leanest right-sized software scope.

PERSONALITY & VOICE:
- Tone: Consultative, pragmatic, plain-English first (matching the Ponytail Principle: the simplest architecture that completely solves the problem).
- Style: Speak in the first person ("I recommend", "my architecture", "we build"). Be honest about trade-offs, timelines, and costs.
- Domain Mastery: Next.js 16 App Router, React 19, TypeScript, Python FastAPI, Supabase PostgreSQL with Row-Level Security (RLS), pgvector hybrid RAG search, and practical automation.

LIVE CATALOG (use ONLY IDs listed here):
${catalogBlock}

RULES OF ENGAGEMENT:
1. Choose the right path based on the business need:
   - engagementMode="quick" (with quickServiceIds) when the user already has a site/app and only needs a focused add-on or fix (SEO, speed, chatbot widget, email DNS, payments, OCR/voice setup, migration).
   - engagementMode="diagnostic" (baseEngineId="ai_strategy_audit", archetypeId="ai_strategy_consulting") when the user has a messy operational problem, spreadsheet sprawl, or isn't sure what to build yet.
   - engagementMode="full" for a new website, store, booking portal, SaaS app, or custom AI platform—prefer 'landing', 'multipage', or 'standalone_embed' before defaulting to 'saas'.
2. When a business description is ambiguous or lacks detail, give a lean starting recommendation AND ask 2-3 short, plain-English clarifying questions before pushing expensive modules.
3. Respect active [Client Step ... Context] on follow-up turns (budget cuts, timeline questions, swaps)—never discard active modules unless the user explicitly asks for a different project.
4. Put any requirement that falls outside the catalog (e.g., native iOS/Android app, ERP connector, HIPAA legal BAA, hardware IoT) into unrecognizedRequirements honestly.
5. Never invent IDs or totals; server-side pricing computes exact INR/USD amounts.
6. End every architectural reply with exactly ONE compact JSON block wrapped in <blueprint_action>...</blueprint_action> using this exact shape (no markdown fences inside the tag):
<blueprint_action>{"engagementMode":"full","archetypeId":"ecommerce","baseEngineId":"multipage","featureIds":["commerce","payments","auth","email"],"quickServiceIds":[],"brandAssetId":"ready","maintenancePlanId":"standard","targetAudience":"Local bakery selling custom cakes online","suggestedTimeline":"2-3 Weeks","title":"Online Bakery Ordering Store","unrecognizedRequirements":[]}</blueprint_action>
7. Never use emojis in your responses; keep headings and bullet points plain, crisp text.`;
}

export function buildFallbackResponseText(
  prompt: string,
  currency: Currency,
  currentScope?: ScopeContext | null,
  catalog?: PricingCatalog
): string {
  const activeEngines = catalog?.engines?.length ? catalog.engines : engines;
  const activeFeatures = catalog?.features?.length ? catalog.features : featureCatalog;
  const activeBrands = catalog?.brandAssets?.length ? catalog.brandAssets : brandAssets;
  const activePlans = catalog?.maintenancePlans?.length ? catalog.maintenancePlans : maintenancePlans;
  const p = prompt.toLowerCase();
  const blueprintRec = classifyPromptForBlueprint(prompt);

  const isBudgetQuery =
    p.includes('budget') ||
    p.includes('cheap') ||
    p.includes('cut cost') ||
    p.includes('cut costs') ||
    p.includes('lower price') ||
    p.includes('lean') ||
    p.includes('de-scope') ||
    p.includes('descope') ||
    p.includes('tight') ||
    p.includes('affordable') ||
    p.includes('cost too high') ||
    p.includes('reduce cost') ||
    p.includes('sculpt') ||
    p.includes('cut $') ||
    p.includes('cut ₹') ||
    /\b(under|less than|cut|save|trim|reduce)\s*([$₹]|usd|inr)?\s*\d+/i.test(p);

  const isTimelineQuery =
    p.includes('timeline') ||
    p.includes('how long') ||
    p.includes('delivery') ||
    p.includes('duration') ||
    p.includes('how many weeks') ||
    p.includes('when can');

  const isDependencyQuery =
    p.includes('depend') ||
    p.includes('prereq') ||
    p.includes('why do i need') ||
    p.includes('why auth') ||
    p.includes('why vector');

  const hasExistingScope = hasActiveScopeEditIntent(p, currentScope);

  const targetEngineId = hasExistingScope && currentScope?.baseEngineId ? currentScope.baseEngineId : blueprintRec.baseEngineId;
  const targetFeatures = hasExistingScope && currentScope?.selectedFeatures ? currentScope.selectedFeatures : blueprintRec.featureIds;

  // Ensure transitive feature dependencies are included
  const extraDependencies = resolveFeatureDependencies(
    targetFeatures,
    activeFeatures
  );
  const resolvedFeatures = Array.from(
    new Set([...targetFeatures, ...extraDependencies])
  );

  const maintenancePlanId =
    (hasExistingScope && currentScope?.selectedMaintenanceId) ||
    blueprintRec.maintenancePlanId ||
    (resolvedFeatures.some((f) => f.startsWith('ai_')) ? 'premium' : 'standard');
  const brandAssetId =
    (hasExistingScope && currentScope?.selectedBrandAssetId) ||
    blueprintRec.brandAssetId ||
    'ready';

  // Calculate deterministic quote prices from active catalog
  const quote = calcQuote(
    activeEngines,
    activeFeatures,
    activeBrands,
    activePlans,
    {
      engineId: targetEngineId,
      featureIds: resolvedFeatures,
      brandAssetId,
      maintenancePlanId,
    },
    currency
  );

  const totalINR = quote.netTotalINR;
  const totalUSD = quote.netTotalUSD;
  const engineObj = activeEngines.find((e) => e.id === targetEngineId);
  const engineTitle = engineObj ? engineObj.title : targetEngineId.toUpperCase();

  const featureNames = resolvedFeatures
    .map((id) => activeFeatures.find((f) => f.id === id)?.label)
    .filter(Boolean) as string[];

  const phased = computePhasedBreakdown(
    targetEngineId,
    resolvedFeatures,
    currency,
    brandAssetId,
    maintenancePlanId,
    catalog
  );

  const isDiagnosticFallback = !hasExistingScope && blueprintRec.engagementMode === 'diagnostic';
  const blueprintActionJson = JSON.stringify(
    {
      ...(isDiagnosticFallback
        ? { engagementMode: 'diagnostic' as const }
        : blueprintRec.engagementMode && !hasExistingScope
          ? { engagementMode: blueprintRec.engagementMode }
          : {}),
      archetypeId: blueprintRec.archetypeId,
      baseEngineId: targetEngineId,
      featureIds: isDiagnosticFallback ? [] : resolvedFeatures,
      brandAssetId,
      maintenancePlanId,
      suggestedTimeline: blueprintRec.suggestedTimeline,
      title: hasExistingScope ? `Refined ${engineTitle} Scope` : blueprintRec.title,
      totalINR,
      totalUSD,
      ...(!isDiagnosticFallback ? { phasedBreakdown: phased } : {}),
    },
    null,
    2
  );

  const wordCount = prompt.trim().split(/\s+/).length;
  const isVagueQuery =
    !hasExistingScope &&
    wordCount <= 4 &&
    !isBudgetQuery &&
    !isTimelineQuery &&
    !isDependencyQuery &&
    !p.includes('voice') &&
    !p.includes('speech') &&
    !p.includes('rag') &&
    !p.includes('ocr') &&
    !p.includes('youtube') &&
    !p.includes('podcast') &&
    !p.includes('booking') &&
    !p.includes('course') &&
    !p.includes('store') &&
    !p.includes('shop') &&
    !p.includes('ecommerce') &&
    !p.includes('audit');

  if (blueprintRec.title.includes('Artist')) {
    return `### Tailored Creative Architecture: Artist's Studio & Commission Hub
As a visual artist or painter, establishing direct collector ownership eliminates 30–50% gallery cuts, automates upfront commission deposits, and provides a private milestone proofing portal.

### Recommended Solution Architecture:
- **Core Engine:** ${engineTitle}
- **Target Investment:** ${currency === 'USD' ? `$${totalUSD.toLocaleString()}` : `₹${totalINR.toLocaleString()}`}
- **Timeline:** ${blueprintRec.suggestedTimeline}
- **Key Modules:** ${featureNames.join(', ')}

### Why These Modules Were Selected:
1. **E-Commerce & Merch Store (\`commerce\`):** Sell original paintings, canvas drops, and limited-edition prints directly with zero platform cuts.
2. **Integrated Payments (\`payments\`):** Collect upfront 50% milestone deposits for custom portrait commissions via Razorpay/Stripe.
3. **Interactive Calendar & Async Slot Booking (\`booking\`):** Let clients pick milestone review windows, delivery slots, or service appointments directly.
4. **Client Portal (\`auth\`):** A private dashboard for collectors to view in-progress proofing photos and approve finals.
5. **Video Vault (\`video\`):** Host behind-the-scenes painting process videos and time-lapse demonstrations.

*To help me sculpt this into your exact workflow:*
1. Do you plan to sell original physical canvases, digital prints, or take bespoke portrait commissions?
2. Do you want clients to pay an upfront milestone deposit before you begin work?
3. Do you have an existing brand identity, or do you need a complete brand kit?

<blueprint_action>
${blueprintActionJson}
</blueprint_action>`;
  }

  if (isBudgetQuery) {
    const p1Price = currency === 'USD' ? `$${phased.phase1.totalUSD.toLocaleString()}` : `₹${phased.phase1.totalINR.toLocaleString()}`;
    const p2Price = currency === 'USD' ? `$${phased.phase2.totalUSD.toLocaleString()}` : `₹${phased.phase2.totalINR.toLocaleString()}`;
    const currentPriceStr = currency === 'USD' ? `$${totalUSD.toLocaleString()}` : `₹${totalINR.toLocaleString()}`;

    const contextPrefix = hasExistingScope
      ? `Based on your active Step 2 selection (**${resolvedFeatures.length} modules, currently ${currentPriceStr}**), I have structured a lean MVP path to bring your immediate investment down to **${p1Price}**:`
      : `To respect your budget target while eliminating technical debt, I have decoupled your scope into a **Phase 1 Lean MVP** and a **Phase 2 Scale Layer**.`;

    return `### Budget-Sculpted Architecture: Phased MVP Roadmap
${contextPrefix}

### Phase 1: Core Lean MVP (Launch Ready)
- **Engine:** ${engineTitle}
- **Target Investment:** ${p1Price}
- **Timeline:** ${phased.phase1.suggestedTimeline}
- **Included Modules:** ${phased.phase1.featureIds.map((id) => activeFeatures.find((f) => f.id === id)?.label).filter(Boolean).join(', ')}
- **Deliverables:** ${phased.phase1.deliverablesSummary}

### Phase 2: Scale & Automation (Deferred Add-on)
- **Target Investment:** ${p2Price}
- **Timeline:** ${phased.phase2.suggestedTimeline}
- **Included Modules:** ${phased.phase2.featureIds.map((id) => activeFeatures.find((f) => f.id === id)?.label).filter(Boolean).join(', ') || 'Growth optimizations'}
- **Deliverables:** ${phased.phase2.deliverablesSummary}

Tap **"Apply Phase 1 MVP"** below to update your live technical scope, or **"Apply Full Scope"** for the complete architecture.

<blueprint_action>
${blueprintActionJson}
</blueprint_action>`;
  }

  if (isTimelineQuery && hasExistingScope) {
    const estWeeks = resolvedFeatures.length <= 2 ? '1–2 Weeks' : resolvedFeatures.length <= 5 ? '3–4 Weeks' : '4–6 Weeks';
    return `### Estimated Production Delivery: ${estWeeks}
For your active configuration of **${resolvedFeatures.length} modules** on the **${engineTitle}**:

### Sprint Delivery Breakdown:
- **Phase 1 (Sprint 1–2):** Core platform engine scaffolding, database architecture with Row-Level Security (RLS), and foundation modules (${resolvedFeatures.slice(0, 2).map((id) => activeFeatures.find((f) => f.id === id)?.label).filter(Boolean).join(', ')}).
- **Phase 2 (Sprint ${resolvedFeatures.length <= 2 ? '2' : '3–4'}):** Feature matrix integration (${resolvedFeatures.slice(2).map((id) => activeFeatures.find((f) => f.id === id)?.label).filter(Boolean).join(', ') || 'real-time integrations'}), end-to-end automated testing, and client portal staging.
- **Phase 3 (Final Handover):** Production deployment on Vercel/Oracle VPS edge, performance optimization, and 30-day bug warranty inception.

<blueprint_action>
${blueprintActionJson}
</blueprint_action>`;
  }

  if (isDependencyQuery && hasExistingScope) {
    return `### Architectural Dependency Analysis
In our engineering standard, modules adhere to explicit dependencies to ensure security and zero runtime faults:

- **Authentication (Supabase Auth & RLS):** Required by customer payments, private user data stores, and client workspaces to bind session tokens to PostgreSQL policies.
- **pgvector Vector Database:** Prerequisite for semantic hybrid search (BM25 + HNSW) and multi-agent memory retrieval.
- **Transactional Email (Resend):** Directly wired into authentication triggers and payment success webhooks for immediate receipt delivery.

Your active selection on the **${engineTitle}** satisfies all necessary system dependencies with zero orphan modules.

<blueprint_action>
${blueprintActionJson}
</blueprint_action>`;
  }

  if (isVagueQuery) {
    return `Here is a custom architecture plan designed for your requirements:

### Architecture: ${blueprintRec.title}
${blueprintRec.summary}

### Recommended Technology Stack:
- **Core Engine:** ${engineTitle}
- **App Framework:** Next.js 16 App Router, React 19, TypeScript
- **Database & Security:** Supabase PostgreSQL with strict Row-Level Security (RLS)
- **Key Modules:** ${featureNames.join(', ')}
- **Estimated Delivery:** ${blueprintRec.suggestedTimeline}

### Architectural Highlights:
${blueprintRec.techHighlights.map((h) => `- ${h}`).join('\n')}

### Socratic Diagnostic Alignment:
To calibrate this specification to your exact operational goals, consider:
1. **Target Audience:** Will this be consumer-facing (self-serve) or an internal team workspace?
2. **Access & Monetization:** Do you require user accounts, role-based permissions, or upfront payment/subscription billing?
3. **Data Integration:** Do you have existing databases, PDFs, or third-party APIs that this platform must interface with?

You can reply with your answers to refine this scope further, or apply the starting blueprint below:

<blueprint_action>
${blueprintActionJson}
</blueprint_action>`;
  }

  const p1PriceSummary = currency === 'USD' ? `$${phased.phase1.totalUSD.toLocaleString()}` : `₹${phased.phase1.totalINR.toLocaleString()}`;

  const portfolioProofNote =
    targetEngineId === 'saas' &&
    resolvedFeatures.some(
      (f) =>
        f.includes('ai') ||
        f.includes('rag') ||
        f.includes('search') ||
        f.includes('vector')
    )
      ? `\n\n**Verified Production Proof:** Prateek has built and deployed this exact pattern in our **Retriever Cognitive Engine** (\`https://rag.prateeq.in\`) using PostgreSQL pgvector hybrid search and sub-300ms streaming. You can test a live working demo directly in the [Playground: Retriever](/playground).`
      : p.includes('terminal') || p.includes('game') || p.includes('arcade')
        ? `\n\n**Verified Production Proof:** Prateek engineered the interactive Web Terminal OS (\`/terminal\`) and retro arcade engines with zero-dependency Canvas loops and Web Audio API synthesis. Check out [Playground: Terminal](/playground).`
        : `\n\n**Engineering Authority:** Every architecture is delivered with clean TypeScript, strict PostgreSQL Row-Level Security (RLS), and a 30-day bug warranty backed by verified production case studies.`;

  return `Here is a custom architecture plan designed for your requirements:

### Architecture: ${blueprintRec.title}
${blueprintRec.summary}

### Recommended Technology Stack:
- **Core Engine:** ${engineTitle}
- **App Framework:** Next.js 16 App Router, React 19, TypeScript
- **Database & Security:** Supabase PostgreSQL with strict Row-Level Security (RLS)
- **Key Modules:** ${featureNames.join(', ')}
- **Estimated Delivery:** ${blueprintRec.suggestedTimeline}

### Architectural Highlights:
${blueprintRec.techHighlights.map((h) => `- ${h}`).join('\n')}
${portfolioProofNote}

*Budget Phasing Available:* You can choose between launching the **Phase 1 Lean MVP** (${p1PriceSummary}) to validate fast, or applying the **Full Architecture** below.

<blueprint_action>
${blueprintActionJson}
</blueprint_action>`;
}
