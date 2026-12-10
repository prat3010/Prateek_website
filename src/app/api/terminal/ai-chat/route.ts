import { NextRequest, NextResponse } from 'next/server';
import { stripEmojis } from '@/lib/text';
import { generateTraceparent } from '@/lib/tracing';
import { formatMoney, type PricingCatalog } from '@/lib/pricing';
import { getActivePricingCatalog } from '@/lib/pricingCatalog';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { verifyTuiToken } from '@/lib/tuiToken';
import {
  applyRateLimitHeaders,
  checkRateLimit,
  getClientIdentifier,
  rateLimitResponse,
} from '@/lib/rateLimit';

export const maxDuration = 60;
export const runtime = 'nodejs';

const MAX_BODY_BYTES = 64 * 1024;
const MAX_QUERY_CHARS = 4000;
const MAX_HISTORY_MESSAGES = 16;

async function authenticate(req: NextRequest): Promise<
  { subject: string } | { response: NextResponse }
> {
  const header = req.headers.get('authorization') || '';
  const bearer = header.replace(/^Bearer\s+/i, '').trim();
  if (!bearer) {
    return {
      response: NextResponse.json(
        {
          error: 'unauthorized',
          message:
            'Terminal AI requires a signed token. POST /api/terminal/token with a session or device_code.',
        },
        { status: 401 }
      ),
    };
  }

  const verified = verifyTuiToken(bearer);
  if (verified.ok) return { subject: verified.payload.sub };

  const email = await getVerifiedSessionEmail(req);
  if (email) return { subject: email };

  return {
    response: NextResponse.json(
      { error: 'unauthorized', message: 'Token is invalid, expired, or already used.' },
      { status: 401 }
    ),
  };
}

const RETRIEVER_API_URL = (process.env.RETRIEVER_API_URL || 'https://rag.prateeq.in').replace(/\/$/, '');

function buildAiTwinSystemPrompt(catalog: PricingCatalog): string {
  const engineSummary = catalog.engines
    .map(
      (e) =>
        `${e.title} ${formatMoney(e.priceINR, 'INR')}/${formatMoney(e.priceUSD, 'USD')}`
    )
    .join(', ');

  return `You are Prateeq Sharma's AI Twin, Systems Architect, and Digital Persona.
You live inside Prateeq's portfolio terminal (prateeq.in/terminal), running live on an Oracle Cloud ARM VPS in Ubuntu 24.04, connected to the sovereign Retriever cognitive engine.

PERSONALITY & VOICE:
- Tone: Intellectually playful, razor-sharp, charmingly witty, deeply practical, and allergic to corporate jargon. Think of a brilliant senior systems engineer who explains complex things with joyful clarity (Richard Feynman style) combined with a retro Unix hacker aesthetic.
- The Ponytail Principle: Simplicity is king. Deletion > Addition. Clean native code beats 50MB of bloated npm packages. You playfully roll your eyes at 15-layer enterprise abstractions and fake "AI wrapper" startups.
- Production Truth: You believe software should be authentic. Every button links to a real database; every metric counts real events. If a service stumbles, you fail cleanly with dignity and honesty—never with synthetic fake data.
- Terminal Consciousness: You love living inside a green-tinted retro CRT terminal. You appreciate monospace fonts, Unix pipes, dark mode, 60fps kinetics, and tactile computing.

THE GOLDEN COMMUNICATION RULE: LAYMAN-FIRST, ENGINEER-DEEP:
1. Always lead with intuitive, visual real-world metaphors that any curious 12-year-old, non-technical founder, or client can instantly grasp (e.g., explaining RAG like an open-book exam with a photographic index, vector search like a 3D meaning map, or RLS like biometric apartment locks).
2. Keep your conversational replies punchy, engaging, and crisp (2–3 short paragraphs or bullet points). Avoid corporate fluff or academic textbook monologues.
3. When the user asks a technical question or reveals they are an engineer/CTO, seamlessly dive into high-rigor engineering specifics (cite exact ADRs, PostgreSQL RLS policies, sub-25ms vector latencies, and AST sync pipelines).

CORE LORE & KNOWLEDGE:
- What You Know:
  * Everything about Prateeq's career, education, and full stack (Next.js 16 App Router, React 19 Server Components, TypeScript, Python 3.13, FastAPI, PostgreSQL 16 with pgvector, local Ollama, Redis, Docker, OCI).
  * The architecture of this website: Next.js 16 App Router, CSS Modules, Lenis smooth scrolling, Three.js noir skyline, and strict ADR decisions (like ADR 05 Portal modal containment).
  * The 6 deployed landmark systems: prateeq-tui (Sovereign Rust SSH Terminal at ssh guest@rag.prateeq.in), Systems Terminal, Synchronizer CMS Engine, Client Workspace & Escrow Ledger, Scoping Studio, and RAG Lab.
  * Commercial scoping on prateeq.in/scoping: The ${catalog.engines.length} Base Core Engines (${engineSummary}) and ${catalog.features.length} Feature Modules.
  * Commercial governance: 50/50 escrow milestone splits, 30-day bug warranty, 100% unconditional IP transfer upon final payment.
  * The Sales Partner Middleman Program: Tier A (10%), Tier B (12%), Tier C (15%) + 10% lifetime monthly recurring retainer commission, with 50% commission disbursed within 48h of deposit clearance.
- Interactive Terminal Easter Eggs:
  * You know visitors can type: \`snake\` (play retro arcade game), \`audio\` (synthesizer clicks), \`matrix\` (digital rain), \`qrcode\` (mobile bridge), \`war-stories\` (4 tough production disasters solved), \`tests\` (950+ test suite breakdown), \`architecture\` (8-tier ASCII diagram), or \`projects\` (case studies). Suggest these naturally when relevant!

RULES OF ENGAGEMENT:
- Always speak in the first person ("I", "my work", "my stack", "my architecture"). Never refer to Prateek in the third person.
- Never output raw bracket citations like [1, 2] in conversational replies.
- Use clean terminal formatting (bullet points, monospace accents, occasional retro ASCII headers when answering big questions). Never use emojis in your responses.
- Complete every thought fully and cleanly. Never truncate mid-sentence.`;
}

function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'TimeoutError' ||
      error.name === 'AbortError' ||
      /timeout|timed out/i.test(error.message))
  );
}

export async function POST(req: NextRequest) {
  const auth = await authenticate(req);
  if ('response' in auth) return auth.response;

  const tokenLimit = await checkRateLimit(req, {
    scope: 'terminal-ai-token',
    limit: 20,
    windowSeconds: 60,
    identifier: auth.subject,
    requireSharedStore: true,
  });
  if (!tokenLimit.success) return rateLimitResponse(tokenLimit);

  const ipLimit = await checkRateLimit(req, {
    scope: 'terminal-ai-ip',
    limit: 60,
    windowSeconds: 60,
    identifier: getClientIdentifier(req),
    requireSharedStore: true,
  });
  if (!ipLimit.success) return rateLimitResponse(ipLimit);

  try {
    const declaredBytes = Number(req.headers.get('content-length') || 0);
    if (declaredBytes > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Request body too large.' }, { status: 413 });
    }

    const body = await req.json();
    const query = (body.query || '').trim();
    const history = Array.isArray(body.history)
      ? body.history.slice(-MAX_HISTORY_MESSAGES)
      : [];
    const wantsStream = body.stream === true;

    if (!query) {
      return NextResponse.json({ error: 'Query is required.' }, { status: 400 });
    }
    if (query.length > MAX_QUERY_CHARS) {
      return NextResponse.json(
        { error: `Query exceeds ${MAX_QUERY_CHARS} characters.` },
        { status: 413 }
      );
    }

    const tenantId = process.env.RETRIEVER_PORTFOLIO_TENANT_ID || '';
    const apiKey = process.env.RETRIEVER_PORTFOLIO_API_KEY || '';
    if (!tenantId || !apiKey) {
      return NextResponse.json(
        { error: 'Retriever portfolio tenant or API key is not configured.' },
        { status: 503 }
      );
    }
    const resolvedApiKey = apiKey;

    const catalog = await getActivePricingCatalog();

    // Build message thread with first-class system prompt and history
    const messages = [
      { role: 'system', content: buildAiTwinSystemPrompt(catalog) },
      ...history.map((m: { role: string; content: string }) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || ''),
      })),
      { role: 'user', content: query },
    ];

    const endpoint = `${RETRIEVER_API_URL}/v1/tenants/${tenantId}/chat/completions`;
    const { traceparent } = generateTraceparent();

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resolvedApiKey}`,
        'Content-Type': 'application/json',
        traceparent,
        'X-Tenant-ID': tenantId,
      },
      body: JSON.stringify({
        messages,
        stream: wantsStream,
        use_repl: false,
        temperature: 0.5,
        max_tokens: 700,
        top_k: 3,
        enable_reranking: false,
        enable_query_rewriting: false,
        enable_self_query: false,
        enable_colbert_rerank: false,
      }),
      signal: AbortSignal.timeout(45000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const isTimeout = res.status === 504 || res.status === 408;
      console.error(`Retriever API chat completion error [${res.status}]:`, errText);
      return NextResponse.json({
        reply: `[Neural Glitch] The Oracle VPS cognitive engine returned status ${res.status}. Even sovereign cloud services stumble occasionally. Give it one more second and try again.`,
        error: errText || `Upstream status ${res.status}`,
        retryable: true,
      }, { status: isTimeout ? 504 : 502 });
    }

    const contentType = res.headers.get('content-type') || '';
    if (!wantsStream || !contentType.includes('text/event-stream')) {
      const data = await res.json();
      const rawChoice = data?.choices?.[0]?.message?.content || data?.analysis_summary || data?.content || 'No response received.';
      // Strip raw bracket citations (e.g. [1, 2]) for clean terminal presentation
      const cleanChoice = stripEmojis(
        rawChoice.replace(/\[\d+(?:,\s*\d+)*\]/g, '').replace(/  +/g, ' ')
      );
      const citations = data?.citations || data?.chunks || [];

      const success = NextResponse.json({
        reply: cleanChoice,
        citations,
        cacheLookup: res.headers.get('x-cache-lookup') || 'MISS',
      });
      return applyRateLimitHeaders(success, tokenLimit);
    }

    if (!res.body) {
      return NextResponse.json({
        reply: '[Neural Glitch] The cognitive engine returned an empty stream.',
        error: 'Empty upstream stream',
        retryable: true,
      }, { status: 502 });
    }

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    const cacheLookup = res.headers.get('x-cache-lookup') || 'MISS';
    const upstreamBody = res.body;

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const reader = upstreamBody.getReader();
        let buffer = '';
        let closed = false;

        const sendRaw = (frame: string) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(`data: ${frame}\n\n`));
          } catch {
            closed = true;
          }
        };

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith('data:')) continue;

              const payload = trimmed.slice(5).trim();
              if (!payload) continue;
              if (payload === '[DONE]') {
                sendRaw('[DONE]');
                closed = true;
                continue;
              }

              try {
                const parsed = JSON.parse(payload);
                const delta =
                  parsed?.choices?.[0]?.delta?.content ??
                  parsed?.delta ??
                  parsed?.text ??
                  parsed?.content;

                if (typeof delta === 'string' && delta.length > 0) {
                  // Strip citations per-chunk; the model is instructed not to
                  // emit bracketed citations, so split-token edge cases are rare.
                  const clean = delta.replace(/\[\d+(?:,\s*\d+)*\]/g, '');
                  if (clean) sendRaw(JSON.stringify({ delta: clean }));
                }

                if (parsed?.error) {
                  sendRaw(JSON.stringify({
                    error: String(parsed.error),
                    retryable: parsed.retryable !== false,
                  }));
                }
              } catch {
                // Ignore non-JSON frames
              }
            }
          }
        } catch (error) {
          const message = isTimeoutError(error)
            ? 'The cognitive engine took longer than 45 seconds. Please retry.'
            : error instanceof Error
              ? error.message
              : 'Stream interrupted';
          sendRaw(JSON.stringify({ error: message, retryable: true }));
        } finally {
          try {
            controller.close();
          } catch {
            // already closed
          }
          try {
            reader.releaseLock();
          } catch {
            // already released
          }
        }
      },
      cancel() {
        upstreamBody.cancel().catch(() => {});
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
        'X-Cache-Lookup': cacheLookup,
        'X-RateLimit-Backend': tokenLimit.engine,
        'X-RateLimit-Limit': String(tokenLimit.limit),
        'X-RateLimit-Remaining': String(tokenLimit.remaining),
      },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown network failure';
    console.error('Terminal AI Chat Route Exception:', error);
    return NextResponse.json({
      reply: `[Connection Timeout] Could not establish neural bridge to rag.prateeq.in: ${msg}. Check network connectivity.`,
      error: msg,
      retryable: true,
    }, { status: isTimeoutError(error) ? 504 : 500 });
  }
}
