import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/scopingObservability', () => ({
  logScopingChatTrace: vi.fn().mockResolvedValue(undefined),
  stitchAnonymousSession: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionUser: vi.fn().mockResolvedValue(null),
  getVerifiedSessionEmail: vi.fn().mockResolvedValue(null),
}));

import { NextRequest } from 'next/server';
import { POST } from '../scoping/chat/route';
import { RetrieverClient } from '@/lib/rag-client';

async function parseSseStream(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let accumulated = '';
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      if (line.startsWith('data: ')) {
        const raw = line.slice(6).trim();
        if (raw === '[DONE]') continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed.delta) accumulated += parsed.delta;
          else if (parsed.text) accumulated += parsed.text;
          else if (parsed.content) accumulated += parsed.content;
        } catch {
          // ignore non-json
        }
      }
    }
  }
  return accumulated;
}

function retrieverFrame(content: string): string {
  return `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
}

function createRetrieverSseStream(frames: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const frame of frames) controller.enqueue(encoder.encode(frame));
      controller.close();
    },
  });
}

describe('POST /api/scoping/chat', () => {
  beforeEach(() => {
    process.env.RETRIEVER_SCOPING_USER_ID = '11111111-1111-4111-8111-111111111111';
  });

  it('returns 400 when message is empty', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
      method: 'POST',
      body: JSON.stringify({ message: '' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('Message is required');
  });

  it('rejects an oversized chat message with 400', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
      method: 'POST',
      headers: { 'x-forwarded-for': '198.51.100.11' },
      body: JSON.stringify({ message: 'x'.repeat(20_001) }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('Message must be');
  });

  it('rejects oversized chat history with 400', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
      method: 'POST',
      headers: { 'x-forwarded-for': '198.51.100.12' },
      body: JSON.stringify({
        message: 'Build me a SaaS app',
        history: Array.from({ length: 16 }, () => ({
          role: 'assistant',
          content: 'y'.repeat(4_000),
        })),
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('History must be');
  });

  it('streams response with text/event-stream and X-Session-ID header', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
      method: 'POST',
      body: JSON.stringify({
        message: 'I want to build a SaaS MVP with billing and user auth',
        currency: 'USD',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/event-stream');
    expect(res.headers.get('X-Session-ID')).toBeTruthy();

    expect(res.body).toBeTruthy();
    const accumulatedText = await parseSseStream(res.body!);

    expect(accumulatedText).toContain('<blueprint_action>');
    expect(accumulatedText).toContain('</blueprint_action>');

    const match = accumulatedText.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/);
    expect(match).toBeTruthy();
    const blueprint = JSON.parse(match![1].trim());
    expect(blueprint.baseEngineId).toBe('saas');
    expect(blueprint.featureIds).toContain('auth');
    expect(blueprint.featureIds).toContain('payments');
    expect(blueprint.totalUSD).toBeGreaterThan(0);
    expect(blueprint.totalINR).toBeGreaterThan(0);
  });

  it('preserves existing sessionId in X-Session-ID header', async () => {
    const existingSessionId = 'test_session_existing_12345';
    const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
      method: 'POST',
      body: JSON.stringify({
        message: 'I need an e-commerce store with checkout',
        sessionId: existingSessionId,
        currency: 'INR',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Session-ID')).toBe(existingSessionId);

    const accumulatedText = await parseSseStream(res.body!);
    expect(accumulatedText).toContain('<blueprint_action>');
    const match = accumulatedText.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/);
    const blueprint = JSON.parse(match![1].trim());
    expect(blueprint.baseEngineId).toBe('multipage');
    expect(blueprint.featureIds).toContain('commerce');
    expect(blueprint.featureIds).toContain('payments');
  });

  it('handles creator YouTube VIP vault prompt with video and merch features', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
      method: 'POST',
      body: JSON.stringify({
        message:
          'I am a gaming YouTuber looking to sell custom merchandise and build a VIP vault for behind-the-scenes videos.',
        currency: 'INR',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const accumulatedText = await parseSseStream(res.body!);
    const match = accumulatedText.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/);
    expect(match).toBeTruthy();
    const blueprint = JSON.parse(match![1].trim());
    expect(blueprint.featureIds).toContain('video');
    expect(blueprint.featureIds).toContain('commerce');
    expect(blueprint.featureIds).toContain('auth');
    expect(blueprint.featureIds).toContain('payments');
  });

  it('handles voice AI calling bot prompt with speech features', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
      method: 'POST',
      body: JSON.stringify({
        message: 'Conversational voice AI agent calling bot with real-time audio',
        currency: 'USD',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const accumulatedText = await parseSseStream(res.body!);
    const match = accumulatedText.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/);
    expect(match).toBeTruthy();
    const blueprint = JSON.parse(match![1].trim());
    expect(blueprint.archetypeId).toBe('voice_ai_agent_app');
    expect(blueprint.featureIds).toContain('ai_voice_agent');
  });

  it('correctly classifies factory automation prompt from user screenshot', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
      method: 'POST',
      body: JSON.stringify({
        message: 'I have a factory, what can be automated?',
        currency: 'INR',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const accumulatedText = await parseSseStream(res.body!);
    const match = accumulatedText.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/);
    expect(match).toBeTruthy();
    const blueprint = JSON.parse(match![1].trim());
    expect(blueprint.archetypeId).toBe('autonomous_agents');
    expect(blueprint.featureIds).toContain('ai_agents');
    expect(blueprint.featureIds).toContain('admin');
    expect(blueprint.maintenancePlanId).toBe('premium');
    expect(blueprint.totalINR).toBeGreaterThan(0);
    expect(blueprint.totalUSD).toBeGreaterThan(0);
  });

  it('correctly classifies private AI knowledge base / RAG prompt', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
      method: 'POST',
      body: JSON.stringify({
        message: 'I need a private AI knowledge base for company documents with vector search and citations',
        currency: 'USD',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const accumulatedText = await parseSseStream(res.body!);
    const match = accumulatedText.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/);
    expect(match).toBeTruthy();
    const blueprint = JSON.parse(match![1].trim());
    expect(blueprint.archetypeId).toBe('ai_rag_app');
    expect(blueprint.featureIds).toContain('ai_rag');
    expect(blueprint.maintenancePlanId).toBe('premium');
  });

  it('handles client AbortSignal cancellation cleanly without unhandled rejections', async () => {
    const abortController = new AbortController();
    abortController.abort(); // already aborted

    const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
      method: 'POST',
      body: JSON.stringify({
        message: 'Test cancelled request',
        currency: 'USD',
      }),
      signal: abortController.signal,
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/event-stream');
  });

  it('streams live Retriever token frames directly when configured', async () => {
    process.env.RETRIEVER_SCOPING_TENANT_ID = 'test_tenant_live_123';
    process.env.RETRIEVER_SCOPING_API_KEY = 'test_api_key_live_456';

    const streamSpy = vi
      .spyOn(RetrieverClient.prototype, 'completionsStream')
      .mockResolvedValue(
        createRetrieverSseStream([
          retrieverFrame('Live Retriever guidance with '),
          retrieverFrame('custom architecture recommendations.'),
          'data: [DONE]\n\n',
        ])
      );

    try {
      const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: 'Can you recommend an architecture?',
          sessionId: 'session_mock_777',
          currency: 'USD',
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(res.headers.get('X-Session-ID')).toBe('session_mock_777');
      expect(res.headers.get('Content-Type')).toContain('text/event-stream');
      expect(res.headers.get('X-Fallback-Mode')).toBe('false');

      const text = await parseSseStream(res.body!);
      expect(text).toContain('Live Retriever guidance with custom architecture recommendations.');
      expect(text).toContain('<blueprint_action>');

      expect(streamSpy).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ role: 'user', content: expect.stringContaining('Can you recommend an architecture?') }),
        ]),
        expect.objectContaining({
          enable_reranking: false,
          max_tokens: 1024,
          top_k: 3,
          signal: expect.any(AbortSignal),
        })
      );
    } finally {
      streamSpy.mockRestore();
      delete process.env.RETRIEVER_SCOPING_TENANT_ID;
      delete process.env.RETRIEVER_SCOPING_API_KEY;
    }
  });

  it('forwards conversation history to Retriever completions', async () => {
    process.env.RETRIEVER_SCOPING_TENANT_ID = 'test_tenant_live_123';
    process.env.RETRIEVER_SCOPING_API_KEY = 'test_api_key_live_456';

    const streamSpy = vi
      .spyOn(RetrieverClient.prototype, 'completionsStream')
      .mockResolvedValue(
        createRetrieverSseStream([
          retrieverFrame('I remember our prior discussion about auth.'),
          'data: [DONE]\n\n',
        ])
      );

    try {
      const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: 'Can you now add stripe billing?',
          history: [
            { role: 'user', content: 'I need auth' },
            { role: 'assistant', content: 'Sure, Supabase auth is recommended' },
          ],
          currency: 'USD',
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(streamSpy).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ role: 'user', content: 'I need auth' }),
          expect.objectContaining({ role: 'assistant', content: 'Sure, Supabase auth is recommended' }),
          expect.objectContaining({ role: 'user', content: expect.stringContaining('Can you now add stripe billing?') }),
        ]),
        expect.objectContaining({ enable_reranking: false })
      );
    } finally {
      streamSpy.mockRestore();
      delete process.env.RETRIEVER_SCOPING_TENANT_ID;
      delete process.env.RETRIEVER_SCOPING_API_KEY;
    }
  });

  it('gracefully falls back to local blueprint generator when RetrieverClient throws', async () => {
    process.env.RETRIEVER_SCOPING_TENANT_ID = 'test_tenant_live_123';
    process.env.RETRIEVER_SCOPING_API_KEY = 'test_api_key_live_456';

    const streamSpy = vi
      .spyOn(RetrieverClient.prototype, 'completionsStream')
      .mockRejectedValue(new Error('Connection refused by VPS'));

    try {
      const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: 'Build me an online store with checkout',
          currency: 'INR',
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(res.headers.get('X-Fallback-Mode')).toBe('true');

      const text = await parseSseStream(res.body!);
      expect(text).toContain('<blueprint_action>');
      expect(text).toContain('Direct-to-Consumer E-Commerce Store');
    } finally {
      streamSpy.mockRestore();
      delete process.env.RETRIEVER_SCOPING_TENANT_ID;
      delete process.env.RETRIEVER_SCOPING_API_KEY;
    }
  });

  it('falls back locally without calling Retriever when no API key is configured', async () => {
    const streamSpy = vi.spyOn(RetrieverClient.prototype, 'completionsStream');

    try {
      const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: 'Build me an online store with checkout',
          currency: 'INR',
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(res.headers.get('X-Fallback-Mode')).toBe('true');
      expect(streamSpy).not.toHaveBeenCalled();

      const text = await parseSseStream(res.body!);
      expect(text).toContain('<blueprint_action>');
    } finally {
      streamSpy.mockRestore();
    }
  });

  it('strips an upstream blueprint block split across frames and appends the canonical card', async () => {
    process.env.RETRIEVER_SCOPING_TENANT_ID = 'test_tenant_live_123';
    process.env.RETRIEVER_SCOPING_API_KEY = 'test_api_key_live_456';

    const streamSpy = vi
      .spyOn(RetrieverClient.prototype, 'completionsStream')
      .mockResolvedValue(
        createRetrieverSseStream([
          retrieverFrame('Grounded architecture advice. <blueprint_'),
          retrieverFrame('action>{"featureIds":["hacked_module"]}</blueprint_action>'),
          retrieverFrame(' Keep the stack lean.'),
          'data: [DONE]\n\n',
        ])
      );

    try {
      const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: 'I need a private AI knowledge base with vector search',
          currency: 'USD',
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(res.headers.get('X-Fallback-Mode')).toBe('false');

      const text = await parseSseStream(res.body!);
      expect(text).toContain('Grounded architecture advice.');
      expect(text).toContain('Keep the stack lean.');
      expect(text).not.toContain('hacked_module');
      expect(text.match(/<blueprint_action>/g)).toHaveLength(1);

      const match = text.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/);
      expect(match).toBeTruthy();
      const blueprint = JSON.parse(match![1].trim());
      expect(blueprint.featureIds).toContain('ai_rag');
      expect(blueprint.featureIds).not.toContain('hacked_module');
    } finally {
      streamSpy.mockRestore();
      delete process.env.RETRIEVER_SCOPING_TENANT_ID;
      delete process.env.RETRIEVER_SCOPING_API_KEY;
    }
  });

  it('falls back when the upstream stream reports an error before any token', async () => {
    process.env.RETRIEVER_SCOPING_TENANT_ID = 'test_tenant_live_123';
    process.env.RETRIEVER_SCOPING_API_KEY = 'test_api_key_live_456';

    const streamSpy = vi
      .spyOn(RetrieverClient.prototype, 'completionsStream')
      .mockResolvedValue(
        createRetrieverSseStream([
          `data: ${JSON.stringify({ error: 'The cognitive engine stream was interrupted. Please retry.', retryable: true })}\n\n`,
          'data: [DONE]\n\n',
        ])
      );

    try {
      const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: 'Build me an online store with checkout',
          currency: 'INR',
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(res.headers.get('X-Fallback-Mode')).toBe('true');

      const text = await parseSseStream(res.body!);
      expect(text).toContain('Direct-to-Consumer E-Commerce Store');
      expect(text).not.toContain('cognitive engine stream was interrupted');
    } finally {
      streamSpy.mockRestore();
      delete process.env.RETRIEVER_SCOPING_TENANT_ID;
      delete process.env.RETRIEVER_SCOPING_API_KEY;
    }
  });

  it('handles budget de-escalation query and generates phased MVP breakdown', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
      method: 'POST',
      body: JSON.stringify({
        message: 'Can we sculpt a lean Phase 1 MVP under $3,000 / ₹2,50,000? What features can we de-scope?',
        currency: 'USD',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const accumulatedText = await parseSseStream(res.body!);
    expect(accumulatedText).toContain('Budget-Sculpted Architecture: Phased MVP Roadmap');
    expect(accumulatedText).toContain('Phase 1: Core Lean MVP');
    expect(accumulatedText).toContain('Phase 2: Scale & Automation');
    expect(accumulatedText).toContain('<blueprint_action>');

    const match = accumulatedText.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/);
    expect(match).toBeTruthy();
    const blueprint = JSON.parse(match![1].trim());
    expect(blueprint.phasedBreakdown).toBeDefined();
    expect(blueprint.phasedBreakdown.phase1).toBeDefined();
    expect(blueprint.phasedBreakdown.phase1.totalUSD).toBeGreaterThan(0);
    expect(blueprint.phasedBreakdown.phase1.featureIds.length).toBeGreaterThan(0);
    expect(blueprint.phasedBreakdown.phase2).toBeDefined();

    // Verify zero duplicate features between Phase 1 MVP and Phase 2 scale add-ons
    const phase1Set = new Set(blueprint.phasedBreakdown.phase1.featureIds);
    for (const fId of blueprint.phasedBreakdown.phase2.featureIds) {
      expect(phase1Set.has(fId)).toBe(false);
    }
  });

  it('provides Socratic diagnostic questions for brief/vague prompts', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
      method: 'POST',
      body: JSON.stringify({
        message: 'make app',
        currency: 'INR',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const accumulatedText = await parseSseStream(res.body!);
    expect(accumulatedText).toContain('Socratic Diagnostic Alignment');
    expect(accumulatedText).toContain('Target Audience');
    expect(accumulatedText).toContain('Access & Monetization');
    expect(accumulatedText).toContain('<blueprint_action>');
  });

  it('handles active currentScope context for budget sculpting on Step 2', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
      method: 'POST',
      body: JSON.stringify({
        message: 'How can I cut $1,000 without losing core UX?',
        currency: 'USD',
        currentScope: {
          currentStep: 2,
          baseEngineId: 'saas',
          selectedFeatures: ['auth', 'payments', 'ai_rag', 'admin'],
          totalINR: 350000,
          totalUSD: 4200,
        },
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const accumulatedText = await parseSseStream(res.body!);
    expect(accumulatedText).toContain('active Step 2 selection');
    expect(accumulatedText).toContain('Phase 1: Core Lean MVP');
    expect(accumulatedText).toContain('<blueprint_action>');

    const match = accumulatedText.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/);
    expect(match).toBeTruthy();
    const blueprint = JSON.parse(match![1].trim());
    expect(blueprint.baseEngineId).toBe('saas');
    expect(blueprint.phasedBreakdown).toBeDefined();
  });

  it('handles delivery timeline query with active currentScope context', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
      method: 'POST',
      body: JSON.stringify({
        message: 'What is the estimated delivery timeline for these exact modules?',
        currency: 'USD',
        currentScope: {
          currentStep: 2,
          baseEngineId: 'saas',
          selectedFeatures: ['auth', 'payments', 'ai_rag'],
          totalINR: 280000,
          totalUSD: 3400,
        },
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const accumulatedText = await parseSseStream(res.body!);
    expect(accumulatedText).toContain('Estimated Production Delivery');
    expect(accumulatedText).toContain('Sprint Delivery Breakdown');
    expect(accumulatedText).toContain('<blueprint_action>');
  });

  it('honors live LLM <blueprint_action> over keyword heuristics, strips invalid IDs, and avoids prose negation injection', async () => {
    process.env.RETRIEVER_SCOPING_TENANT_ID = 'test_tenant_live_123';
    process.env.RETRIEVER_SCOPING_API_KEY = 'test_api_key_live_456';

    const llmPayload = JSON.stringify({
      engagementMode: 'full',
      archetypeId: 'ecommerce',
      baseEngineId: 'multipage',
      featureIds: ['commerce', 'payments', 'email', 'integrations', 'hacked_module'],
      quickServiceIds: [],
      brandAssetId: 'copy',
      maintenancePlanId: 'standard',
      targetAudience: 'Local bakery selling custom cakes online',
      suggestedTimeline: '2–3 Weeks',
      title: 'Online Bakery Ordering Store',
      totalINR: 1, // deliberately bogus; server must recompute
      totalUSD: 1,
      unrecognizedRequirements: ['Same-day courier slot dispatch'],
    });

    const streamSpy = vi
      .spyOn(RetrieverClient.prototype, 'completionsStream')
      .mockResolvedValue(
        createRetrieverSseStream([
          retrieverFrame('For your bakery, I do not recommend ai_agents. Start lean with an online store. '),
          retrieverFrame('<blueprint_'),
          retrieverFrame(`action>${llmPayload}</blueprint_action>`),
          'data: [DONE]\n\n',
        ])
      );

    try {
      const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: 'Bakery shop needing online cake orders and automated WhatsApp follow-ups',
          currency: 'INR',
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(res.headers.get('X-Fallback-Mode')).toBe('false');

      const text = await parseSseStream(res.body!);
      expect(text).toContain('I do not recommend ai_agents.');
      expect(text).not.toContain('hacked_module');

      const match = text.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/);
      expect(match).toBeTruthy();
      const blueprint = JSON.parse(match![1].trim());
      expect(blueprint.engagementMode).toBe('full');
      expect(blueprint.archetypeId).toBe('ecommerce');
      expect(blueprint.baseEngineId).toBe('multipage');
      expect(blueprint.featureIds).toContain('commerce');
      expect(blueprint.featureIds).toContain('auth'); // resolved dependency of commerce
      expect(blueprint.featureIds).not.toContain('ai_agents');
      expect(blueprint.featureIds).not.toContain('hacked_module');
      expect(blueprint.title).toBe('Online Bakery Ordering Store');
      expect(blueprint.targetAudience).toBe('Local bakery selling custom cakes online');
      expect(blueprint.unrecognizedRequirements).toEqual(['Same-day courier slot dispatch']);
      expect(blueprint.totalINR).toBeGreaterThan(10000);
    } finally {
      streamSpy.mockRestore();
      delete process.env.RETRIEVER_SCOPING_TENANT_ID;
      delete process.env.RETRIEVER_SCOPING_API_KEY;
    }
  });

  it('prices live LLM quick-service and diagnostic blueprints deterministically', async () => {
    process.env.RETRIEVER_SCOPING_TENANT_ID = 'test_tenant_live_123';
    process.env.RETRIEVER_SCOPING_API_KEY = 'test_api_key_live_456';

    const quickSpy = vi
      .spyOn(RetrieverClient.prototype, 'completionsStream')
      .mockResolvedValueOnce(
        createRetrieverSseStream([
          retrieverFrame('Targeted fixes are cheaper than a rebuild. '),
          retrieverFrame(
            '<blueprint_action>{"engagementMode":"quick","quickServiceIds":["speed_optimization","seo_audit","nonexistent"],"targetAudience":"Existing SaaS marketing team","title":"Speed & SEO Sprint"}</blueprint_action>'
          ),
          'data: [DONE]\n\n',
        ])
      )
      .mockResolvedValueOnce(
        createRetrieverSseStream([
          retrieverFrame('Let us diagnose the workflow before quoting a build. '),
          retrieverFrame(
            '<blueprint_action>{"engagementMode":"diagnostic","targetAudience":"30-person freight brokerage","unrecognizedRequirements":["Custom TMS EDI connector"],"title":"Freight Ops Diagnosis"}</blueprint_action>'
          ),
          'data: [DONE]\n\n',
        ])
      );

    try {
      const quickRes = await POST(
        new NextRequest('http://localhost:3000/api/scoping/chat', {
          method: 'POST',
          body: JSON.stringify({ message: 'My site is slow and barely ranks on Google', currency: 'INR' }),
        })
      );
      const quickText = await parseSseStream(quickRes.body!);
      const quickBp = JSON.parse(quickText.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/)![1].trim());
      expect(quickBp.engagementMode).toBe('quick');
      expect(quickBp.quickServiceIds).toEqual(['speed_optimization', 'seo_audit']);
      expect(quickBp.totalINR).toBe(55000); // 25k + 30k from active catalog
      expect(quickBp.totalUSD).toBe(750);   // 350 + 400 from active catalog
      expect(quickBp.phasedBreakdown).toBeUndefined();

      const diagRes = await POST(
        new NextRequest('http://localhost:3000/api/scoping/chat', {
          method: 'POST',
          body: JSON.stringify({ message: 'Dispatchers copy PDFs across 6 spreadsheets', currency: 'USD' }),
        })
      );
      const diagText = await parseSseStream(diagRes.body!);
      const diagBp = JSON.parse(diagText.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/)![1].trim());
      expect(diagBp.engagementMode).toBe('diagnostic');
      expect(diagBp.baseEngineId).toBe('ai_strategy_audit');
      expect(diagBp.archetypeId).toBe('ai_strategy_consulting');
      expect(diagBp.targetAudience).toBe('30-person freight brokerage');
      expect(diagBp.unrecognizedRequirements).toEqual(['Custom TMS EDI connector']);
      expect(diagBp.totalUSD).toBe(300);
    } finally {
      quickSpy.mockRestore();
      delete process.env.RETRIEVER_SCOPING_TENANT_ID;
      delete process.env.RETRIEVER_SCOPING_API_KEY;
    }
  });

  it('preserves currentScope when cutting budget on a prompt that mentions "store"', async () => {
    const req = new NextRequest('http://localhost:3000/api/scoping/chat', {
      method: 'POST',
      body: JSON.stringify({
        message: 'Can we cut $500 from my store scope?',
        currency: 'USD',
        currentScope: {
          currentStep: 2,
          baseEngineId: 'multipage',
          selectedFeatures: ['commerce', 'payments', 'auth', 'email'],
          totalINR: 150000,
          totalUSD: 2000,
        },
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const text = await parseSseStream(res.body!);
    expect(text).toContain('active Step 2 selection');
    const bp = JSON.parse(text.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/)![1].trim());
    expect(bp.baseEngineId).toBe('multipage');
    expect(bp.featureIds).toContain('commerce');
  });

  it('does not misclassify "freight brokerage" as RAG or unrecognized bakery as expensive SaaS on fallback', async () => {
    const freightRes = await POST(
      new NextRequest('http://localhost:3000/api/scoping/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: 'We run a 30-person freight brokerage copying data across 6 spreadsheets',
          currency: 'USD',
        }),
      })
    );
    const freightText = await parseSseStream(freightRes.body!);
    const freightBp = JSON.parse(freightText.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/)![1].trim());
    expect(freightBp.archetypeId).not.toBe('ai_rag_app');
    expect(freightBp.featureIds).not.toContain('ai_rag');
    expect(freightBp.baseEngineId).toBe('multipage');

    const bakeryRes = await POST(
      new NextRequest('http://localhost:3000/api/scoping/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: 'Neighborhood bakery wanting online cake orders, delivery slots, and WhatsApp order reminders',
          currency: 'USD',
        }),
      })
    );
    const bakeryText = await parseSseStream(bakeryRes.body!);
    const bakeryBp = JSON.parse(bakeryText.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/)![1].trim());
    expect(bakeryBp.baseEngineId).toBe('multipage');
    expect(bakeryBp.archetypeId).toBe('business_multipage');
  });

  it('does not trigger physical escrow escalation on valid software apps like "car wash booking app"', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/scoping/chat', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.99.0.1' },
        body: JSON.stringify({
          message: 'Build a car wash booking app with online payments and reminders',
          currency: 'INR',
        }),
      })
    );
    expect(res.status).toBe(200);
    const text = await parseSseStream(res.body!);
    expect(text).not.toContain('Escrow');
    expect(text).not.toContain('physical service');
    const bp = JSON.parse(text.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/)![1].trim());
    expect(bp.featureIds).toContain('booking');
  });

  it('preserves active scope, brand kit, and care plan on edit verbs like "add"/"remove"', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/scoping/chat', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.99.0.2' },
        body: JSON.stringify({
          message: 'Please remove email and explain what changes',
          currency: 'USD',
          currentScope: {
            currentStep: 2,
            engagementMode: 'full',
            baseEngineId: 'multipage',
            selectedFeatures: ['commerce', 'payments', 'email'],
            selectedBrandAssetId: 'scratch',
            selectedMaintenanceId: 'premium',
            totalINR: 200000,
            totalUSD: 2600,
          },
        }),
      })
    );
    expect(res.status).toBe(200);
    const text = await parseSseStream(res.body!);
    const bp = JSON.parse(text.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/)![1].trim());
    expect(bp.baseEngineId).toBe('multipage');
    expect(bp.brandAssetId).toBe('scratch');
    expect(bp.maintenancePlanId).toBe('premium');
    expect(bp.featureIds).toContain('commerce');
  });

  it('returns lean diagnostic baseline without bloated AI/admin modules and routes artist stores to Fine Artist blueprint', async () => {
    const diagRes = await POST(
      new NextRequest('http://localhost:3000/api/scoping/chat', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.99.0.3' },
        body: JSON.stringify({
          message: 'I need an AI strategy audit and architecture diagnostic before building',
          currency: 'USD',
        }),
      })
    );
    expect(diagRes.status).toBe(200);
    const diagText = await parseSseStream(diagRes.body!);
    const diagBp = JSON.parse(diagText.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/)![1].trim());
    expect(diagBp.engagementMode).toBe('diagnostic');
    expect(diagBp.baseEngineId).toBe('ai_strategy_audit');
    expect(diagBp.featureIds).toEqual([]);

    const artistRes = await POST(
      new NextRequest('http://localhost:3000/api/scoping/chat', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.99.0.4' },
        body: JSON.stringify({
          message: 'I am an artist selling paintings in an online store with custom bookings',
          currency: 'USD',
        }),
      })
    );
    expect(artistRes.status).toBe(200);
    const artistText = await parseSseStream(artistRes.body!);
    const artistBp = JSON.parse(artistText.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/)![1].trim());
    expect(artistBp.title).toContain("Fine Artist's Studio Gallery");
  });

  it('forwards enriched currentScope context to Retriever and does not scrape feature IDs from prose when tag is omitted', async () => {
    process.env.RETRIEVER_SCOPING_TENANT_ID = 'scoping-test';
    process.env.RETRIEVER_SCOPING_API_KEY = 'ret_test_key';
    let capturedPrompt = '';

    const spy = vi.spyOn(RetrieverClient.prototype, 'completionsStream').mockImplementation(async (messages) => {
      capturedPrompt = messages.map((m) => m.content).join('\n');
      return createRetrieverSseStream([
        retrieverFrame('You do not need video or migration for this simple sprint.'),
        'data: [DONE]\n\n',
      ]);
    });

    try {
      const res = await POST(
        new NextRequest('http://localhost:3000/api/scoping/chat', {
          method: 'POST',
          headers: { 'x-forwarded-for': '10.99.0.5' },
          body: JSON.stringify({
            message: 'Can you review my current quick sprint quote?',
            currency: 'USD',
            currentScope: {
              currentStep: 2,
              engagementMode: 'quick',
              selectedQuickServices: ['seo_audit', 'speed_optimization'],
              selectedMaintenanceId: 'standard',
              promoCode: 'LAUNCH10',
              totalINR: 49500,
              totalUSD: 675,
            },
          }),
        })
      );
      expect(res.status).toBe(200);
      const text = await parseSseStream(res.body!);
      expect(capturedPrompt).toContain('Mode=quick');
      expect(capturedPrompt).toContain('QuickServices=');
      expect(capturedPrompt).toContain('CarePlan=');
      expect(capturedPrompt).toContain('Promo=LAUNCH10');
      const bp = JSON.parse(text.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/)![1].trim());
      expect(bp.engagementMode).toBe('quick');
      expect(bp.quickServiceIds).toEqual(['seo_audit', 'speed_optimization']);
      expect(bp.featureIds).not.toContain('video');
      expect(bp.featureIds).not.toContain('migration');
    } finally {
      spy.mockRestore();
      delete process.env.RETRIEVER_SCOPING_TENANT_ID;
      delete process.env.RETRIEVER_SCOPING_API_KEY;
    }
  });

  it('enforces 4-turn guest limit server-side via history, cookie, and sessionId', async () => {
    // 1. Forged history with 4 prior user turns is blocked with 429 GUEST_TURN_LIMIT
    const historyBlocked = await POST(
      new NextRequest('http://localhost:3000/api/scoping/chat', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.99.1.1' },
        body: JSON.stringify({
          message: 'Fifth turn should fail',
          turnIndex: 1,
          history: [
            { role: 'user', content: 'Turn 1' },
            { role: 'assistant', content: 'Reply 1' },
            { role: 'user', content: 'Turn 2' },
            { role: 'assistant', content: 'Reply 2' },
            { role: 'user', content: 'Turn 3' },
            { role: 'assistant', content: 'Reply 3' },
            { role: 'user', content: 'Turn 4' },
            { role: 'assistant', content: 'Reply 4' },
          ],
        }),
      })
    );
    expect(historyBlocked.status).toBe(429);
    const historyData = await historyBlocked.json();
    expect(historyData.code).toBe('GUEST_TURN_LIMIT');

    // 2. HttpOnly cookie prateeq_guest_turns=4 blocks even when client clears history
    const cookieBlocked = await POST(
      new NextRequest('http://localhost:3000/api/scoping/chat', {
        method: 'POST',
        headers: {
          'x-forwarded-for': '10.99.1.2',
          cookie: 'prateeq_guest_turns=4',
        },
        body: JSON.stringify({ message: 'Cleared client state retry', history: [] }),
      })
    );
    expect(cookieBlocked.status).toBe(429);
    expect((await cookieBlocked.json()).code).toBe('GUEST_TURN_LIMIT');

    // 3. First 4 guest requests under a sessionId succeed and return remaining header + cookie; 5th is 429
    const sid = `guest_limit_test_${Date.now()}`;
    for (let i = 1; i <= 4; i++) {
      const okRes = await POST(
        new NextRequest('http://localhost:3000/api/scoping/chat', {
          method: 'POST',
          headers: { 'x-forwarded-for': '10.99.1.3' },
          body: JSON.stringify({ message: `Build idea ${i}`, sessionId: sid }),
        })
      );
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get('X-Guest-Turns-Remaining')).toBe(String(4 - i));
      expect(okRes.headers.get('Set-Cookie')).toContain('prateeq_guest_turns=');
    }

    const fifthRes = await POST(
      new NextRequest('http://localhost:3000/api/scoping/chat', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.99.1.3' },
        body: JSON.stringify({ message: 'Turn 5 bypass attempt', sessionId: sid }),
      })
    );
    expect(fifthRes.status).toBe(429);
    expect((await fifthRes.json()).code).toBe('GUEST_TURN_LIMIT');
  });
});
