export type EngagementModeChoice = 'full' | 'quick' | 'diagnostic';

export interface IntentClassificationResult {
  engagementMode?: EngagementModeChoice;
  archetypeId: string;
  baseEngineId: string;
  featureIds: string[];
  quickServiceIds?: string[];
  brandAssetId: string;
  maintenancePlanId: string;
  targetAudience?: string;
  suggestedTimeline: string;
  confidenceScore: number;
  summaryRationale: string;
  retrieverEngineRecommended: boolean;
  unrecognizedRequirements: string[];
}

export function normalizeEngagementMode(raw?: unknown): EngagementModeChoice {
  const lower = typeof raw === 'string' ? raw.toLowerCase().trim() : '';
  if (lower === 'quick' || lower === 'diagnostic' || lower === 'full') return lower;
  return 'full';
}

export function normalizeBrandAssetId(raw?: string): string {
  const lower = (raw || '').toLowerCase().trim();
  if (lower === 'scratch' || lower === 'comprehensive') return 'scratch';
  if (lower === 'copy' || lower === 'basic') return 'copy';
  return 'ready';
}

export function normalizeMaintenancePlanId(raw?: string): string {
  const lower = (raw || '').toLowerCase().trim();
  if (lower === 'premium') return 'premium';
  if (lower === 'standard' || lower === 'growth') return 'standard';
  if (lower === 'basic' || lower === 'essential') return 'basic';
  if (lower === 'self') return 'self';
  return 'standard';
}

function matchesAny(text: string, patterns: RegExp[]): boolean {
  return patterns.some((re) => re.test(text));
}

/**
 * Shared word-boundary fallback intent classifier used by both
 * /api/scoping/parse-intent and /api/scoping/parse-rfp when Retriever LLM is unavailable.
 *
 * Uses strict word boundaries to prevent substring collisions such as:
 * - "invoice" matching "voice"
 * - "storage" matching "rag"
 * - "of course" matching "course"
 */
export function classifyIntentFallback(
  rawText: string,
  options?: { sourceFilename?: string }
): IntentClassificationResult {
  const p = rawText.slice(0, 50_000).toLowerCase();
  const labelPrefix = options?.sourceFilename
    ? `RFP "${options.sourceFilename}"`
    : 'Configured';

  // 1. Document OCR / Invoice Parsing (checked before voice to prevent any overlap and prioritize explicit OCR intent)
  if (
    matchesAny(p, [
      /\bocr\b/,
      /\b(?:computer|ai|multimodal)\s+vision\b/,
      /\bvision\s+(?:ai|ocr|api|model|pipeline)\b/,
      /\binvoice\s+parser\b/,
      /\binvoice\s+extraction\b/,
      /\bextract\s+(?:an?\s+)?invoices?\b/,
      /\bextract\s+(?:from\s+)?pdfs?\b/,
      /\bdocument\s+scan(?:ner|ning)?\b/,
      /\breceipt\s+scan(?:ner|ning)?\b/,
    ])
  ) {
    return {
      archetypeId: 'vision_ocr_saas',
      baseEngineId: 'saas',
      featureIds: ['ai_vision_ocr', 'auth', 'payments', 'admin', 'email'],
      brandAssetId: 'copy',
      maintenancePlanId: 'standard',
      suggestedTimeline: '3 to 5 Weeks',
      confidenceScore: 0.78,
      summaryRationale: options?.sourceFilename
        ? `${labelPrefix} identifies document OCR extraction requirements. Configured with Layout OCR, JSON Schema pipelines, and payment billing.`
        : 'Configured with layout-aware document OCR, JSON schema data extraction pipelines, and authenticated client portal.',
      retrieverEngineRecommended: true,
      unrecognizedRequirements: [],
    };
  }

  // 2. Voice AI / Speech / Telephony
  if (
    matchesAny(p, [
      /\bvoice\b/,
      /\bspeech\b/,
      /\belevenlabs\b/,
      /\bdeepgram\b/,
      /\btelephony\b/,
      /\bcalling\s+bot\b/,
      /\bvoice\s+agent\b/,
      /\bwebrtc\b/,
      /\bphone\s+bot\b/,
    ])
  ) {
    return {
      archetypeId: 'voice_ai_agent_app',
      baseEngineId: 'saas',
      featureIds: ['ai_voice_agent', 'ai_rag', 'auth', 'admin', 'email'],
      brandAssetId: 'scratch',
      maintenancePlanId: 'premium',
      suggestedTimeline: '5 to 7 Weeks',
      confidenceScore: 0.8,
      summaryRationale: options?.sourceFilename
        ? `${labelPrefix} contains Voice AI specifications. Configured with conversational Voice AI, Retriever RAG knowledge base, and client portal.`
        : 'Configured with conversational Voice AI agent, Retriever RAG knowledge base, secure authentication, and real-time audio synthesis.',
      retrieverEngineRecommended: true,
      unrecognizedRequirements: [],
    };
  }

  // 3. Autonomous AI Agents (avoid matching bare "agent" in "real estate agent" / "travel agent")
  if (
    matchesAny(p, [
      /\bai\s+agents?\b/,
      /\bautonomous(?:\s+agents?)?\b/,
      /\bmulti-?agent\b/,
      /\bagentic\b/,
      /\blanggraph\b/,
      /\btool\s+calling\b/,
      /\breact\s+agent\b/,
    ])
  ) {
    return {
      archetypeId: 'autonomous_agents',
      baseEngineId: 'saas',
      featureIds: ['ai_agents', 'ai_rag', 'auth', 'admin', 'email', 'integrations'],
      brandAssetId: 'scratch',
      maintenancePlanId: 'premium',
      suggestedTimeline: '5 to 7 Weeks',
      confidenceScore: 0.78,
      summaryRationale: options?.sourceFilename
        ? `${labelPrefix} identifies autonomous AI multi-agent workflows. Configured with ReAct agents, tool execution, and vector memory.`
        : 'Configured for autonomous multi-agent tool execution, consensus reflection loops, background worker scheduling, and vector memory.',
      retrieverEngineRecommended: true,
      unrecognizedRequirements: [],
    };
  }

  // 4. AI RAG / Knowledge Base / Chatbot
  if (
    matchesAny(p, [
      /\brag\b/,
      /\bpgvector\b/,
      /\bvector\s+(?:db|database|search|index|embeddings?|memory)\b/,
      /\bknowledge\s+base\b/,
      /\bcitations?\b/,
      /\bretriever\b/,
      /\bsemantic\s+search\b/,
      /\bchat\s+with\s+docs?\b/,
      /\bchatbot\b/,
      /\bai\s+bot\b/,
      /\bai\s+assistant\b/,
    ])
  ) {
    return {
      archetypeId: 'ai_rag_app',
      baseEngineId: 'saas',
      featureIds: ['ai_rag', 'auth', 'admin', 'email'],
      brandAssetId: 'copy',
      maintenancePlanId: 'premium',
      suggestedTimeline: '4 to 5 Weeks',
      confidenceScore: 0.82,
      summaryRationale: options?.sourceFilename
        ? `${labelPrefix} identifies enterprise AI Knowledge Base / RAG requirements. Configured with Retriever pgvector search, citation downloads, and admin center.`
        : 'Configured with Retriever Enterprise RAG engine, pgvector semantic indexing, presigned citation downloads, and role-based admin center.',
      retrieverEngineRecommended: true,
      unrecognizedRequirements: [],
    };
  }

  // 5. LMS & Online Courses (strip conversational "of course" regardless of whitespace)
  const pWithoutOfCourse = p.replace(/\bof\s+course\b/g, ' ');
  if (
    matchesAny(pWithoutOfCourse, [
      /\blms\b/,
      /\bcourses?\b/,
      /\bstudents?\b/,
      /\blessons?\b/,
      /\bacademy\b/,
      /\beducation\b/,
      /\be-?learning\b/,
      /\bcurriculum\b/,
    ])
  ) {
    return {
      archetypeId: 'lms_portal',
      baseEngineId: 'saas',
      featureIds: ['lms', 'auth', 'payments', 'cms', 'email'],
      brandAssetId: 'scratch',
      maintenancePlanId: 'standard',
      suggestedTimeline: '4 to 6 Weeks',
      confidenceScore: 0.78,
      summaryRationale: options?.sourceFilename
        ? `${labelPrefix} outlines an Online Course & LMS Platform. Configured with student authentication, video player, and subscription billing.`
        : 'Configured for video course progression, student authentication, subscription billing, and downloadable certification.',
      retrieverEngineRecommended: false,
      unrecognizedRequirements: [],
    };
  }

  // 6. Booking & Appointments
  if (
    matchesAny(p, [
      /\bbooking(s)?\b/,
      /\bappointments?\b/,
      /\bdoctor(s)?\b/,
      /\bclinic(s)?\b/,
      /\bconsultations?\b/,
      /\bcalendar\b/,
      /\breservations?\b/,
      /\bscheduling\b/,
    ])
  ) {
    return {
      archetypeId: 'booking_appointments',
      baseEngineId: 'multipage',
      featureIds: ['booking', 'payments', 'auth', 'email'],
      brandAssetId: 'copy',
      maintenancePlanId: 'standard',
      suggestedTimeline: '2 to 4 Weeks',
      confidenceScore: 0.78,
      summaryRationale: options?.sourceFilename
        ? `${labelPrefix} specifies an appointment & booking system with real-time calendar synchronization and upfront payment deposits.`
        : 'Configured with real-time calendar appointment booking, upfront deposits, automated email confirmations, and client portal.',
      retrieverEngineRecommended: false,
      unrecognizedRequirements: [],
    };
  }

  // 7. E-Commerce Storefront
  if (
    matchesAny(p, [
      /\be-?commerce\b/,
      /\bstorefront\b/,
      /\bstore\b/,
      /\bshop\b/,
      /\bshopping\s+cart\b/,
      /\bcart\b/,
      /\bcheckout\b/,
      /\bproduct\s+catalog\b/,
      /\bselling\b/,
      /\bd2c\b/,
    ])
  ) {
    return {
      archetypeId: 'ecommerce',
      baseEngineId: 'multipage',
      featureIds: ['commerce', 'payments', 'auth', 'email', 'integrations'],
      brandAssetId: 'scratch',
      maintenancePlanId: 'standard',
      suggestedTimeline: '3 to 4 Weeks',
      confidenceScore: 0.8,
      summaryRationale: options?.sourceFilename
        ? `${labelPrefix} outlines an E-Commerce storefront with online cart, payments, customer accounts, and automated invoicing.`
        : 'Configured with product catalog, slide-over cart drawer, Razorpay/Stripe checkout, and inventory notifications.',
      retrieverEngineRecommended: false,
      unrecognizedRequirements: [],
    };
  }

  // 8. Internal CRM / Admin Operations
  if (
    matchesAny(p, [
      /\bcrm\b/,
      /\binternal\s+tools?\b/,
      /\badmin\s+portal\b/,
      /\badmin\s+dashboard\b/,
      /\boperations?\s+(?:portal|dashboard|platform)\b/,
      /\blead\s+management\b/,
      /\berp\b/,
    ])
  ) {
    return {
      archetypeId: 'crm_admin',
      baseEngineId: 'saas',
      featureIds: ['admin', 'auth', 'crm', 'migration', 'email'],
      brandAssetId: 'ready',
      maintenancePlanId: 'standard',
      suggestedTimeline: '3 to 5 Weeks',
      confidenceScore: 0.76,
      summaryRationale: options?.sourceFilename
        ? `${labelPrefix} specifies internal CRM/admin tooling. Configured with CRM pipelines, role-based access control, and data migration.`
        : 'Configured with internal CRM records, role-based access control, automated customer webhooks, and database migration.',
      retrieverEngineRecommended: false,
      unrecognizedRequirements: [],
    };
  }

  // 9. SaaS MVP / Platform
  if (
    matchesAny(p, [
      /\bsaas\b/,
      /\bmvp\b/,
      /\bsubscriptions?\b/,
      /\bbilling\b/,
      /\bmulti-?tenant\b/,
      /\bsaas\s+(?:web\s+)?app\b/,
    ])
  ) {
    return {
      archetypeId: 'saas_app',
      baseEngineId: 'saas',
      featureIds: ['auth', 'payments', 'admin', 'email'],
      brandAssetId: 'scratch',
      maintenancePlanId: 'standard',
      suggestedTimeline: '4 to 5 Weeks',
      confidenceScore: 0.74,
      summaryRationale: options?.sourceFilename
        ? `${labelPrefix} outlines a SaaS web application. Configured with Supabase PostgreSQL, OAuth login, billing, and admin center.`
        : 'Configured with Full-Stack SaaS MVP Core, Supabase PostgreSQL, Google OAuth PKCE, Razorpay recurring subscriptions, and role-based admin center.',
      retrieverEngineRecommended: false,
      unrecognizedRequirements: [],
    };
  }

  // 10. Single-Page Landing Page
  if (
    matchesAny(p, [
      /\blanding\s+page\b/,
      /\blanding\b/,
      /\bsingle[\s-]page\b/,
      /\bwaitlist\b/,
      /\blaunch\s+page\b/,
      /\bfunnel\b/,
    ])
  ) {
    return {
      engagementMode: 'full',
      archetypeId: 'landing_page',
      baseEngineId: 'landing',
      featureIds: ['email'],
      brandAssetId: 'copy',
      maintenancePlanId: 'basic',
      suggestedTimeline: '1 to 2 Weeks',
      confidenceScore: 0.8,
      summaryRationale: options?.sourceFilename
        ? `${labelPrefix} requests a high-converting single-page Landing Core Engine with lead capture and SEO schema.`
        : 'Configured with high-converting single-page Landing Core Engine, responsive motion UI, reCAPTCHA v3, and automated lead capture.',
      retrieverEngineRecommended: false,
      unrecognizedRequirements: [],
    };
  }

  // 11. Problem-first / Workflow Audit / Diagnostic requests
  if (
    matchesAny(p, [
      /\bworkflow\s+audit\b/,
      /\bai\s+(?:strategy|readiness|architecture)\s+audit\b/,
      /\bnot\s+sure\s+what\s+to\s+build\b/,
      /\bdiagnos(?:e|is|tic)\b/,
    ])
  ) {
    return {
      engagementMode: 'diagnostic',
      archetypeId: 'ai_strategy_consulting',
      baseEngineId: 'ai_strategy_audit',
      featureIds: [],
      brandAssetId: 'ready',
      maintenancePlanId: 'self',
      suggestedTimeline: '48 Hours',
      confidenceScore: 0.72,
      summaryRationale: options?.sourceFilename
        ? `${labelPrefix} calls for operational discovery before committing to a build. Recommending the 48-Hour Problem Diagnosis.`
        : 'Recommending a 48-Hour Problem Diagnosis to map workflows, root causes, and ROI before committing to a full build.',
      retrieverEngineRecommended: false,
      unrecognizedRequirements: [],
    };
  }

  // 12. Standalone Quick Services for existing websites
  const quickServiceIds: string[] = [];
  if (matchesAny(p, [/\bseo\s+audit\b/, /\btechnical\s+seo\b/, /\brank(?:s|ing)?\s+on\s+google\b/])) {
    quickServiceIds.push('seo_audit');
  }
  if (matchesAny(p, [/\bcore\s+web\s+vitals\b/, /\bspeed\s+optimi[sz]ation\b/, /\bsite\s+is\s+slow\b/])) {
    quickServiceIds.push('speed_optimization');
  }
  if (matchesAny(p, [/\bwcag\b/, /\baccessibility\s+audit\b/])) {
    quickServiceIds.push('accessibility_audit');
  }
  if (matchesAny(p, [/\bpwa\s+conversion\b/])) {
    quickServiceIds.push('pwa_conversion');
  }
  if (matchesAny(p, [/\bspf\b/, /\bdkim\b/, /\bdmarc\b/, /\btransactional\s+email\s+setup\b/])) {
    quickServiceIds.push('transactional_email');
  }
  if (quickServiceIds.length > 0 && !matchesAny(p, [/\bnew\s+website\b/, /\bfrom\s+scratch\b/, /\bfull\s+build\b/])) {
    return {
      engagementMode: 'quick',
      archetypeId: 'custom',
      baseEngineId: 'standalone_embed',
      featureIds: [],
      quickServiceIds,
      brandAssetId: 'ready',
      maintenancePlanId: 'self',
      suggestedTimeline: '3 to 7 Days',
      confidenceScore: 0.74,
      summaryRationale: options?.sourceFilename
        ? `${labelPrefix} targets focused fixes on an existing site. Routed to Quick Service sprints.`
        : 'Matched to targeted Quick Service sprints for your existing site without unnecessary full-build overhead.',
      retrieverEngineRecommended: false,
      unrecognizedRequirements: [],
    };
  }

  // Conservative Default Fallback: Multi-page Business Website (never default unrecognized docs to expensive SaaS + scratch brand kit)
  return {
    engagementMode: 'full',
    archetypeId: 'business_multipage',
    baseEngineId: 'multipage',
    featureIds: ['email', 'cms', 'pwa'],
    brandAssetId: 'copy',
    maintenancePlanId: 'standard',
    suggestedTimeline: '2 to 3 Weeks',
    confidenceScore: 0.55,
    summaryRationale: options?.sourceFilename
      ? `${labelPrefix} did not match a specialized archetype closely. Starting with a Multi-Page Business Website baseline — adjust modules freely in Step 2.`
      : 'Starting with a Multi-Page Business Website baseline with CMS, installable PWA shell, and lead capture — adjust modules freely in Step 2.',
    retrieverEngineRecommended: false,
    unrecognizedRequirements: [],
  };
}
