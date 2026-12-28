import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../scoping/parse-intent/route';

describe('POST /api/scoping/parse-intent', () => {
  it('returns 400 when prompt is empty', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/parse-intent', {
      method: 'POST',
      body: JSON.stringify({ prompt: '' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('Prompt is required');
  });

  it('correctly classifies a RAG / AI Knowledge Base prompt with dependencies', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/parse-intent', {
      method: 'POST',
      body: JSON.stringify({
        prompt: 'Build a private AI knowledge base with vector search, citations, and client portal',
        currency: 'USD',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.archetypeId).toBe('ai_rag_app');
    expect(data.baseEngineId).toBe('saas');
    expect(data.featureIds).toContain('ai_rag');
    expect(data.featureIds).toContain('auth');
    expect(data.featureIds).not.toContain('search');
    expect(data.confidenceScore).toBeGreaterThan(0.75);
    expect(data.confidenceScore).toBeLessThan(0.95);
    expect(data.telemetry).toBeDefined();
    expect(data.telemetry.tenantId).toBeUndefined();
    expect(data.telemetry.latencyMs).toBeGreaterThan(0);
  });

  it('correctly classifies a Voice AI bot prompt', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/parse-intent', {
      method: 'POST',
      body: JSON.stringify({
        prompt: 'Autonomous Voice AI calling bot with ElevenLabs integration',
        currency: 'INR',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.archetypeId).toBe('voice_ai_agent_app');
    expect(data.featureIds).toContain('ai_voice_agent');
    expect(data.featureIds).toContain('ai_rag');
  });

  it('correctly classifies an E-Commerce storefront prompt with integrations', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/parse-intent', {
      method: 'POST',
      body: JSON.stringify({
        prompt: 'Modern e-commerce brand store with product catalog, cart, and Razorpay checkout',
        currency: 'INR',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.archetypeId).toBe('ecommerce');
    expect(data.baseEngineId).toBe('multipage');
    expect(data.featureIds).toContain('commerce');
    expect(data.featureIds).toContain('payments');
    expect(data.featureIds).toContain('integrations');
    expect(data.featureIds).not.toContain('analytics');
  });

  it('correctly classifies an LMS course academy with cms instead of blog', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/parse-intent', {
      method: 'POST',
      body: JSON.stringify({
        prompt: 'Online education academy with course lessons, video player, and student memberships',
        currency: 'USD',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.archetypeId).toBe('lms_portal');
    expect(data.featureIds).toContain('lms');
    expect(data.featureIds).toContain('cms');
    expect(data.featureIds).not.toContain('blog');
  });

  it('correctly classifies a single-page landing page prompt', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/parse-intent', {
      method: 'POST',
      body: JSON.stringify({
        prompt: 'High converting landing page for my product launch waitlist',
        currency: 'USD',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.archetypeId).toBe('landing_page');
    expect(data.baseEngineId).toBe('landing');
  });

  it('correctly uses fallback with valid catalog IDs (cms, pwa) for generic business query', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/parse-intent', {
      method: 'POST',
      body: JSON.stringify({
        prompt: 'A general corporate company website profile',
        currency: 'USD',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.archetypeId).toBe('business_multipage');
    expect(data.featureIds).toContain('cms');
    expect(data.featureIds).toContain('pwa');
    expect(data.featureIds).not.toContain('blog');
    expect(data.featureIds).not.toContain('analytics');
  });

  it('correctly uses live Retriever classification when available', async () => {
    const mockIntentResponse = {
      success: true,
      data: {
        archetype_id: 'vision_ocr_saas',
        base_engine_id: 'saas',
        feature_ids: ['ai_vision_ocr', 'auth', 'payments'],
        brand_asset_id: 'basic',
        maintenance_plan_id: 'standard',
        suggested_timeline: '3 to 4 Weeks',
        confidence_score: 0.94,
        summary_rationale: 'Live classification from Retriever engine.',
        retriever_engine_recommended: true,
        unrecognized_requirements: [],
      },
      model: 'meta-llama/llama-3.3-70b-instruct',
      provider: 'groq',
      inputTokens: 120,
      outputTokens: 60,
      latencyMs: 145,
    };

    const originalFetch = global.fetch;
    const prevTenant = process.env.RETRIEVER_SCOPING_TENANT_ID;
    const prevKey = process.env.RETRIEVER_SCOPING_API_KEY;

    process.env.RETRIEVER_SCOPING_TENANT_ID = 'test_scoping';
    process.env.RETRIEVER_SCOPING_API_KEY = 'test_key';

    global.fetch = async () =>
      new Response(JSON.stringify(mockIntentResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

    try {
      const req = new NextRequest('http://localhost:3000/api/scoping/parse-intent', {
        method: 'POST',
        body: JSON.stringify({
          prompt: 'Need a document OCR scanner with automated invoice parsing',
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.telemetry.fallbackMode).toBe(false);
      expect(data.telemetry.modelUsed).toBe('meta-llama/llama-3.3-70b-instruct');
      expect(data.archetypeId).toBe('vision_ocr_saas');
      expect(data.featureIds).toContain('ai_vision_ocr');
    } finally {
      global.fetch = originalFetch;
      if (prevTenant === undefined) delete process.env.RETRIEVER_SCOPING_TENANT_ID; else process.env.RETRIEVER_SCOPING_TENANT_ID = prevTenant;
      if (prevKey === undefined) delete process.env.RETRIEVER_SCOPING_API_KEY; else process.env.RETRIEVER_SCOPING_API_KEY = prevKey;
    }
  });

  it('uses word boundaries so "invoice OCR parser", "photo storage app", and "of course" are not misclassified', async () => {
    const prevTenant = process.env.RETRIEVER_SCOPING_TENANT_ID;
    const prevKey = process.env.RETRIEVER_SCOPING_API_KEY;
    delete process.env.RETRIEVER_SCOPING_TENANT_ID;
    delete process.env.RETRIEVER_SCOPING_API_KEY;

    try {
      const reqInvoice = new NextRequest('http://localhost:3000/api/scoping/parse-intent', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.2.1' },
        body: JSON.stringify({ prompt: 'Need an invoice OCR parser for accounting PDFs' }),
      });
      const invoiceData = await (await POST(reqInvoice)).json();
      expect(invoiceData.archetypeId).toBe('vision_ocr_saas');
      expect(invoiceData.featureIds).toContain('ai_vision_ocr');
      expect(invoiceData.featureIds).not.toContain('ai_voice_agent');

      const reqStorage = new NextRequest('http://localhost:3000/api/scoping/parse-intent', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.2.2' },
        body: JSON.stringify({ prompt: 'Simple photo storage app for family albums' }),
      });
      const storageData = await (await POST(reqStorage)).json();
      expect(storageData.archetypeId).not.toBe('ai_rag_app');
      expect(storageData.featureIds).not.toContain('ai_rag');

      const reqCourse = new NextRequest('http://localhost:3000/api/scoping/parse-intent', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.2.3' },
        body: JSON.stringify({ prompt: 'Of course we just need a simple company profile site' }),
      });
      const courseData = await (await POST(reqCourse)).json();
      expect(courseData.archetypeId).toBe('business_multipage');
    } finally {
      if (prevTenant !== undefined) process.env.RETRIEVER_SCOPING_TENANT_ID = prevTenant;
      if (prevKey !== undefined) process.env.RETRIEVER_SCOPING_API_KEY = prevKey;
    }
  });

  it('marks fallbackMode: true and modelUsed: rule-based-fallback on network error', async () => {
    const originalFetch = global.fetch;
    global.fetch = async () => {
      throw new Error('Connection refused to rag.prateeq.in');
    };

    try {
      const req = new NextRequest('http://localhost:3000/api/scoping/parse-intent', {
        method: 'POST',
        body: JSON.stringify({
          prompt: 'Autonomous Voice AI bot with ElevenLabs integration',
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.telemetry.fallbackMode).toBe(true);
      expect(data.telemetry.modelUsed).toBe('rule-based-fallback');
      expect(data.archetypeId).toBe('voice_ai_agent_app');
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('does not misclassify real estate agent or multi-space "of  course" as AI agents or LMS', async () => {
    const prevTenant = process.env.RETRIEVER_SCOPING_TENANT_ID;
    const prevKey = process.env.RETRIEVER_SCOPING_API_KEY;
    delete process.env.RETRIEVER_SCOPING_TENANT_ID;
    delete process.env.RETRIEVER_SCOPING_API_KEY;

    try {
      const agentReq = new NextRequest('http://localhost:3000/api/scoping/parse-intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.91' },
        body: JSON.stringify({ prompt: 'Modern website for a real estate agent' }),
      });
      const agentData = await (await POST(agentReq)).json();
      expect(agentData.archetypeId).toBe('business_multipage');

      const courseReq = new NextRequest('http://localhost:3000/api/scoping/parse-intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.92' },
        body: JSON.stringify({ prompt: 'Of  course we want a clean company website' }),
      });
      const courseData = await (await POST(courseReq)).json();
      expect(courseData.archetypeId).toBe('business_multipage');
    } finally {
      if (prevTenant === undefined) delete process.env.RETRIEVER_SCOPING_TENANT_ID; else process.env.RETRIEVER_SCOPING_TENANT_ID = prevTenant;
      if (prevKey === undefined) delete process.env.RETRIEVER_SCOPING_API_KEY; else process.env.RETRIEVER_SCOPING_API_KEY = prevKey;
    }
  });

  it('forwards live catalog_context and currentContext to Retriever and validates quick-service fields', async () => {
    const originalFetch = global.fetch;
    const prevTenant = process.env.RETRIEVER_SCOPING_TENANT_ID;
    const prevKey = process.env.RETRIEVER_SCOPING_API_KEY;
    process.env.RETRIEVER_SCOPING_TENANT_ID = 'test_scoping';
    process.env.RETRIEVER_SCOPING_API_KEY = 'test_key';

    let capturedBody: Record<string, unknown> | null = null;
    global.fetch = async (_url, init) => {
      capturedBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            engagement_mode: 'quick',
            archetype_id: 'custom',
            base_engine_id: 'standalone_embed',
            feature_ids: [],
            quick_service_ids: ['speed_optimization', 'seo_audit', 'fake_service'],
            brand_asset_id: 'ready',
            maintenance_plan_id: 'self',
            target_audience: 'Boutique D2C jewelry store',
            suggested_timeline: '3 to 5 Days',
            confidence_score: 0.92,
            summary_rationale: 'Targeted speed and SEO sprints for existing site.',
            retriever_engine_recommended: false,
            unrecognized_requirements: ['Shopify theme migration'],
          },
          model: 'llama-3.3-70b',
          provider: 'groq',
          inputTokens: 100,
          outputTokens: 50,
          latencyMs: 110,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    try {
      const req = new NextRequest('http://localhost:3000/api/scoping/parse-intent', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.0.95' },
        body: JSON.stringify({
          prompt: 'Our existing Shopify site is slow and not ranking on Google',
          currentContext: { existingEngineId: 'multipage', existingFeatureIds: ['commerce'] },
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      const data = await res.json();

      expect(data.engagementMode).toBe('quick');
      expect(data.quickServiceIds).toEqual(['speed_optimization', 'seo_audit']);
      expect(data.targetAudience).toBe('Boutique D2C jewelry store');
      expect(data.unrecognizedRequirements).toEqual(['Shopify theme migration']);

      expect(capturedBody).toBeTruthy();
      expect(String(capturedBody!.catalog_context)).toContain('credits_ledger');
      expect(String(capturedBody!.catalog_context)).toContain('ai_strategy_audit');
      expect(String(capturedBody!.catalog_context)).toContain('speed_optimization');
      expect(String(capturedBody!.prompt)).toContain('Engine=multipage');
      expect(String(capturedBody!.prompt)).toContain('commerce');
    } finally {
      global.fetch = originalFetch;
      if (prevTenant === undefined) delete process.env.RETRIEVER_SCOPING_TENANT_ID; else process.env.RETRIEVER_SCOPING_TENANT_ID = prevTenant;
      if (prevKey === undefined) delete process.env.RETRIEVER_SCOPING_API_KEY; else process.env.RETRIEVER_SCOPING_API_KEY = prevKey;
    }
  });

  it('treats upstream Retriever provider="fallback" as local rule-based fallback', async () => {
    const originalFetch = global.fetch;
    const prevTenant = process.env.RETRIEVER_SCOPING_TENANT_ID;
    const prevKey = process.env.RETRIEVER_SCOPING_API_KEY;
    process.env.RETRIEVER_SCOPING_TENANT_ID = 'test_scoping';
    process.env.RETRIEVER_SCOPING_API_KEY = 'test_key';

    global.fetch = async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: {
            archetype_id: 'ai_rag_app',
            base_engine_id: 'saas',
            feature_ids: ['ai_rag', 'auth'],
            confidence_score: 0.95,
          },
          model: 'meta-llama/llama-3.3-70b-instruct',
          provider: 'fallback',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );

    try {
      const req = new NextRequest('http://localhost:3000/api/scoping/parse-intent', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.0.99' },
        body: JSON.stringify({ prompt: 'Invoice OCR parser for accounting PDFs' }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.telemetry.fallbackMode).toBe(true);
      expect(data.telemetry.modelUsed).toBe('rule-based-fallback');
      expect(data.archetypeId).toBe('vision_ocr_saas');
      expect(data.confidenceScore).toBeLessThan(0.95);
    } finally {
      global.fetch = originalFetch;
      if (prevTenant === undefined) delete process.env.RETRIEVER_SCOPING_TENANT_ID; else process.env.RETRIEVER_SCOPING_TENANT_ID = prevTenant;
      if (prevKey === undefined) delete process.env.RETRIEVER_SCOPING_API_KEY; else process.env.RETRIEVER_SCOPING_API_KEY = prevKey;
    }
  });
});

