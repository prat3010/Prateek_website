import { NextRequest, NextResponse } from 'next/server';
import { type Currency } from '@/lib/pricing';
import { RetrieverClient } from '@/lib/rag-client';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { getIpHash } from '@/lib/security';
import { logScopingChatTrace } from '@/lib/scopingObservability';
import {
  buildCanonicalBlueprintBlock,
  classifyPromptForBlueprint,
  hasActiveScopeEditIntent,
  parseLlmBlueprintCandidate,
  type ScopeContext,
} from '@/lib/scoping/blueprintCatalog';
import {
  buildFallbackResponseText,
  buildScopingArchitectSystemPrompt,
} from '@/lib/scoping/promptBuilder';
import { getActivePricingCatalog } from '@/lib/pricingCatalog';
import {
  createBlueprintTagFilter,
  createTextStream,
  createUpstreamSseReader,
} from '@/lib/scoping/sseBridge';
import { getVerifiedSessionUser } from '@/lib/sessionVerify';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const SCOPING_CONNECT_TIMEOUT_MS = 25_000;
const SCOPING_STREAM_IDLE_TIMEOUT_MS = 25_000;
const MAX_MESSAGE_CHARS = 8_000;
const MAX_HISTORY_MESSAGES = 16;
const MAX_HISTORY_MESSAGE_CHARS = 8_000;
const MAX_HISTORY_TOTAL_CHARS = 32_000;
const ANONYMOUS_TURN_LIMIT = 4;

export async function POST(req: NextRequest) {
  const startTime = performance.now();

  // 1. Sliding window rate limit check (25 requests / min)
  const rateLimit = await checkRateLimit(req, {
    scope: 'scoping_chat',
    limit: 25,
    windowSeconds: 60,
    requireSharedStore: true,
  });

  if (!rateLimit.success) {
    return rateLimitResponse(rateLimit);
  }

  try {
    const body = await req.json().catch(() => ({}));
    const rawMessage = body.message ?? body.query ?? '';
    const prompt = typeof rawMessage === 'string' ? rawMessage.trim() : '';
    const rawHistory: unknown[] = Array.isArray(body.history) ? body.history : [];
    const sessionId = (body.sessionId || '').trim() || null;
    const scopeCode = (body.scopeCode || (body.currentScope as ScopeContext)?.scopeCode || '').trim();
    const turnIndex = typeof body.turnIndex === 'number' ? body.turnIndex : (rawHistory.length ? Math.floor(rawHistory.length / 2) + 1 : 1);
    const currency: Currency = body.currency === 'USD' ? 'USD' : 'INR';
    const currentScope = (body.currentScope as ScopeContext) || null;

    if (!prompt) {
      return NextResponse.json(
        { error: 'Message is required for scoping chat.' },
        { status: 400 }
      );
    }

    if (typeof rawMessage !== 'string' || rawMessage.length > MAX_MESSAGE_CHARS) {
      return NextResponse.json(
        { error: `Message must be ${MAX_MESSAGE_CHARS} characters or fewer.` },
        { status: 400 }
      );
    }

    if (rawHistory.length > MAX_HISTORY_MESSAGES) {
      return NextResponse.json(
        { error: `History must contain at most ${MAX_HISTORY_MESSAGES} messages.` },
        { status: 400 }
      );
    }

    let historyChars = 0;
    const history: Array<{ role: string; content: string }> = [];
    for (const rawEntry of rawHistory) {
      const entry =
        rawEntry && typeof rawEntry === 'object'
          ? (rawEntry as { role?: unknown; content?: unknown })
          : {};
      const content =
        typeof entry.content === 'string' ? entry.content : String(entry.content ?? '');
      if (content.length > MAX_HISTORY_MESSAGE_CHARS) {
        return NextResponse.json(
          { error: `Each history message must be ${MAX_HISTORY_MESSAGE_CHARS} characters or fewer.` },
          { status: 400 }
        );
      }
      historyChars += content.length;
      if (historyChars > MAX_HISTORY_TOTAL_CHARS) {
        return NextResponse.json(
          { error: `History must be ${MAX_HISTORY_TOTAL_CHARS} total characters or fewer.` },
          { status: 400 }
        );
      }
      history.push({
        role: entry.role === 'assistant' ? 'assistant' : 'user',
        content,
      });
    }

    const visitorCountry = req.headers.get('x-vercel-ip-country') || 'Unknown';
    const rawIp = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || '127.0.0.1';
    const ipHash = await getIpHash(rawIp);
    const userAgent = req.headers.get('user-agent') || '';
    const cookieSessionId = req.cookies.get('prateeq_chat_session_id')?.value;
    const secureFlag = process.env.NODE_ENV === 'production' ? '; Secure' : '';

    // Server-side freemium turn gate for anonymous guests (verified Bearer token lifts the limit)
    const verifiedUser = await getVerifiedSessionUser(req);
    const historyUserTurns = history.filter((m) => m.role === 'user').length;
    const cookieTurnRaw = Number(req.cookies.get('prateeq_guest_turns')?.value || 0);
    const cookieGuestTurns = Number.isFinite(cookieTurnRaw) && cookieTurnRaw > 0 ? Math.floor(cookieTurnRaw) : 0;
    const priorGuestTurns = Math.max(historyUserTurns, cookieGuestTurns);

    let effectivePriorTurns = priorGuestTurns;
    if (!verifiedUser) {
      if (priorGuestTurns >= ANONYMOUS_TURN_LIMIT) {
        return NextResponse.json(
          {
            error: `Free guest turn limit reached (${ANONYMOUS_TURN_LIMIT} turns). Sign in with Google to continue scoping.`,
            code: 'GUEST_TURN_LIMIT',
            turnLimit: ANONYMOUS_TURN_LIMIT,
          },
          { status: 429 }
        );
      }

      const guestSessionKey = cookieSessionId || sessionId;
      if (guestSessionKey) {
        const sessionTurnLimit = await checkRateLimit(req, {
          scope: 'scoping_guest_session',
          limit: ANONYMOUS_TURN_LIMIT,
          windowSeconds: 86400,
          identifier: guestSessionKey,
          requireSharedStore: false,
        });
        if (!sessionTurnLimit.success) {
          return NextResponse.json(
            {
              error: `Free guest turn limit reached (${ANONYMOUS_TURN_LIMIT} turns). Sign in with Google to continue scoping.`,
              code: 'GUEST_TURN_LIMIT',
              turnLimit: ANONYMOUS_TURN_LIMIT,
            },
            { status: 429 }
          );
        }
        effectivePriorTurns = Math.max(
          effectivePriorTurns,
          sessionTurnLimit.limit - sessionTurnLimit.remaining - 1
        );
      }
    }

    const nextGuestTurnCount = effectivePriorTurns + 1;
    const buildStreamHeaders = (sid: string, fallbackMode: boolean): Headers => {
      const headers = new Headers({
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Session-ID': sid,
        'X-Fallback-Mode': fallbackMode ? 'true' : 'false',
        'X-Accel-Buffering': 'no',
      });
      headers.append(
        'Set-Cookie',
        `prateeq_chat_session_id=${encodeURIComponent(sid)}; Path=/; Max-Age=2592000; SameSite=Lax; HttpOnly${secureFlag}`
      );
      if (!verifiedUser) {
        headers.append(
          'Set-Cookie',
          `prateeq_guest_turns=${nextGuestTurnCount}; Path=/; Max-Age=86400; SameSite=Lax; HttpOnly${secureFlag}`
        );
        headers.set('X-Guest-Turns-Remaining', String(Math.max(0, ANONYMOUS_TURN_LIMIT - nextGuestTurnCount)));
      }
      return headers;
    };

    // Extract preliminary intent & reasoning for deep observability
    const blueprintRec = classifyPromptForBlueprint(prompt);

    const tenantId = process.env.RETRIEVER_SCOPING_TENANT_ID || '';
    const apiKey = process.env.RETRIEVER_SCOPING_API_KEY || '';
    const apiUrl = (
      process.env.RETRIEVER_API_URL || 'https://rag.prateeq.in'
    ).replace(/\/$/, '');
    const userId = process.env.RETRIEVER_SCOPING_USER_ID || '';

    // Check if the user query is an explicit physical labor request (never hijack valid software apps like "car wash booking app")
    const pLower = prompt.toLowerCase();
    const mentionsSoftware = /\b(?:app|website|web\s+app|site|portal|platform|saas|software|dashboard|booking|store|shop|bot|widget|api|cms|crm)\b/.test(pLower);
    const isPhysicalOutOfScope =
      !mentionsSoftware &&
      /\b(?:paint|clean|repair|fix|plumb|mow|wash|remodel)\b/.test(pLower) &&
      /\b(?:wall|walls|living\s+room|bedroom|kitchen|bathroom|roof|house|plumbing|sink|car|garage|lawn)\b/.test(pLower);

    if (isPhysicalOutOfScope) {
      const escrowText = `Your unique request has been logged directly into Prateek Sharma's executive escrow queue. Because this requires bespoke personal handling outside our automated software scoping modules, Prateek will review your inquiry personally. To receive a personal response and evaluation from Prateek, please enter your email or sign up below.`;
      const fallbackSessionId =
        sessionId || `scoping_escrow_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const escrowStream = createTextStream(escrowText, 10, req.signal);

      const elapsed = Math.round(performance.now() - startTime);
      logScopingChatTrace({
        sessionId: fallbackSessionId,
        scopeCode,
        turnIndex,
        userQuery: prompt,
        assistantResponse: escrowText,
        agentIntent: 'escrow_escalation',
        agentReasoning: 'Physical or non-software task routed to executive escrow review queue.',
        modelUsed: 'escrow-escalation-router',
        latencyMs: elapsed,
        isFallback: false,
        currency,
        currentEngine: currentScope?.baseEngineId || 'saas',
        selectedFeatures: currentScope?.selectedFeatures || [],
        quoteINR: currentScope?.totalINR || 0,
        quoteUSD: currentScope?.totalUSD || 0,
        visitorIpHash: ipHash,
        visitorCountry,
        visitorUserAgent: userAgent,
      }).catch((err) => console.warn('Escrow trace logging warning:', err));

      return new Response(escrowStream, {
        headers: buildStreamHeaders(fallbackSessionId, false),
      });
    }

    const resolvedSessionId =
      sessionId ||
      cookieSessionId ||
      `scoping_session_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    const catalog = await getActivePricingCatalog();

    let promptWithContext = prompt;
    if (currentScope) {
      const ctxParts: string[] = [];
      const totalDisplay = currency === 'USD' ? `$${currentScope.totalUSD ?? 0}` : `₹${currentScope.totalINR ?? 0}`;
      if (currentScope.engagementMode === 'quick' && currentScope.selectedQuickServices?.length) {
        const quickLabels = currentScope.selectedQuickServices
          .map((id) => catalog.quickServices.find((q) => q.id === id)?.label || id)
          .join(', ');
        ctxParts.push('Mode=quick', `QuickServices=${quickLabels}`);
        if (currentScope.selectedMaintenanceId) {
          const planName =
            catalog.maintenancePlans.find((m) => m.id === currentScope.selectedMaintenanceId)?.name ||
            currentScope.selectedMaintenanceId;
          ctxParts.push(`CarePlan=${planName}`);
        }
        if (currentScope.paymentStructure) ctxParts.push(`PaymentSplit=${currentScope.paymentStructure}`);
        if (currentScope.promoCode) ctxParts.push(`Promo=${currentScope.promoCode}`);
        ctxParts.push(`NetTotal=${totalDisplay}`);
      } else if (currentScope.selectedFeatures?.length) {
        const activeLabels = currentScope.selectedFeatures
          .map((id) => catalog.features.find((f) => f.id === id)?.label || id)
          .join(', ');
        ctxParts.push(
          `Engine=${currentScope.baseEngineId || 'multipage'}`,
          `Modules=${activeLabels}`
        );
        if (currentScope.selectedBrandAssetId) {
          const brandLabel =
            catalog.brandAssets.find((b) => b.id === currentScope.selectedBrandAssetId)?.label ||
            currentScope.selectedBrandAssetId;
          ctxParts.push(`BrandKit=${brandLabel}`);
        }
        if (currentScope.selectedMaintenanceId) {
          const planName =
            catalog.maintenancePlans.find((m) => m.id === currentScope.selectedMaintenanceId)?.name ||
            currentScope.selectedMaintenanceId;
          ctxParts.push(`CarePlan=${planName}`);
        }
        if (currentScope.scopeStartType) ctxParts.push(`StartType=${currentScope.scopeStartType}`);
        if (currentScope.targetAudience) ctxParts.push(`Audience=${currentScope.targetAudience}`);
        if (currentScope.timeline) ctxParts.push(`Timeline=${currentScope.timeline}`);
        if (currentScope.paymentStructure) ctxParts.push(`PaymentSplit=${currentScope.paymentStructure}`);
        if (currentScope.bundleDiscountPercent && currentScope.bundleDiscountPercent > 0) {
          ctxParts.push(`BundleDiscount=${currentScope.bundleDiscountPercent}%`);
        }
        if (currentScope.promoCode) ctxParts.push(`Promo=${currentScope.promoCode}`);
        ctxParts.push(`NetTotal=${totalDisplay}`);
      }
      if (ctxParts.length > 0) {
        promptWithContext = `[Client Step ${currentScope.currentStep || 2} Context: ${ctxParts.join(', ')}]\n\nUser Question: ${prompt}`;
      }
    }

    // 2. Determine whether the user is refining an active scope vs starting fresh
    const hasExistingScope = hasActiveScopeEditIntent(pLower, currentScope);

    const targetEngineId = hasExistingScope && currentScope?.baseEngineId ? currentScope.baseEngineId : blueprintRec.baseEngineId;
    const targetFeatures = hasExistingScope && currentScope?.selectedFeatures?.length
      ? currentScope.selectedFeatures
      : blueprintRec.featureIds;

    // 3. Attempt true token streaming from Retriever's cognitive engine.
    let usedRetriever = false;
    let upstreamReader: ReturnType<typeof createUpstreamSseReader> | null = null;
    let firstText = '';

    if (tenantId && apiKey && userId) {
      const client = new RetrieverClient({
        apiUrl,
        tenantId,
        apiKey,
        userId,
      });

      const systemPrompt = buildScopingArchitectSystemPrompt(catalog);
      const messages = [
        { role: 'system', content: systemPrompt },
        ...history.map((m: { role: string; content: string }) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: String(m.content || ''),
        })),
        { role: 'user', content: promptWithContext },
      ];

      const abortCtrl = new AbortController();
      const connectTimer = setTimeout(() => {
        abortCtrl.abort(
          new Error(`Retriever completions timeout (${SCOPING_CONNECT_TIMEOUT_MS / 1000}s limit)`)
        );
      }, SCOPING_CONNECT_TIMEOUT_MS);
      const onReqAbort = () => abortCtrl.abort();
      if (req.signal) {
        req.signal.addEventListener('abort', onReqAbort, { once: true });
      }

      try {
        const upstream = await client.completionsStream(messages, {
          enable_reranking: false,
          temperature: 0.4,
          max_tokens: 1024,
          top_k: 3,
          enable_query_rewriting: false,
          enable_self_query: false,
          enable_colbert_rerank: false,
          signal: abortCtrl.signal,
        });

        const reader = createUpstreamSseReader(
          upstream,
          SCOPING_STREAM_IDLE_TIMEOUT_MS
        );
        upstreamReader = reader;

        // Wait for the first token before committing to a 200 streaming
        // response, so a dead upstream can still use the deterministic local
        // blueprint fallback with truthful headers.
        while (true) {
          const event = await reader.next();
          if (event.error) throw new Error(event.error);
          if (event.done) break;
          if (event.text) {
            firstText = event.text;
            break;
          }
        }

        usedRetriever = firstText.length > 0;
        if (!usedRetriever) {
          reader.cancel();
          upstreamReader = null;
        }
      } catch (err) {
        console.warn(
          'Retriever stream failed or timed out; falling back to local blueprint engine:',
          err
        );
        upstreamReader?.cancel();
        upstreamReader = null;
      } finally {
        clearTimeout(connectTimer);
        if (req.signal) {
          req.signal.removeEventListener('abort', onReqAbort);
        }
      }
    }

    const logTrace = (
      assistantResponse: string,
      latencyMs: number,
      trace: {
        isFallback: boolean;
        modelUsed: string;
        agentIntent?: string;
        agentReasoning?: string;
        currentEngine?: string;
        selectedFeatures?: string[];
        quoteINR?: number;
        quoteUSD?: number;
      }
    ) => {
      logScopingChatTrace({
        sessionId: resolvedSessionId,
        scopeCode,
        turnIndex,
        userQuery: prompt,
        assistantResponse,
        agentIntent: trace.agentIntent || blueprintRec.archetypeId,
        agentReasoning: trace.agentReasoning || `${blueprintRec.title}: ${blueprintRec.summary}`,
        modelUsed: trace.modelUsed,
        latencyMs,
        isFallback: trace.isFallback,
        currency,
        currentEngine: trace.currentEngine || targetEngineId,
        selectedFeatures: trace.selectedFeatures || targetFeatures,
        quoteINR: trace.quoteINR ?? currentScope?.totalINR ?? 0,
        quoteUSD: trace.quoteUSD ?? currentScope?.totalUSD ?? 0,
        visitorIpHash: ipHash,
        visitorCountry,
        visitorUserAgent: userAgent,
      }).catch((err) => console.warn('Trace logging warning:', err));
    };

    // 4. Graceful Fallback Mode: Local Heuristic Rule-Based Blueprint Engine
    if (!usedRetriever || !upstreamReader) {
      const fallbackText = buildFallbackResponseText(prompt, currency, currentScope, catalog);
      const fallbackStream = createTextStream(fallbackText, 6, req.signal);

      logTrace(fallbackText, Math.round(performance.now() - startTime), {
        isFallback: true,
        modelUsed: 'heuristic-rule-engine',
      });

      return new Response(fallbackStream, {
        headers: buildStreamHeaders(resolvedSessionId, true),
      });
    }

    // 5. Proxy real Retriever tokens, stripping any upstream blueprint block,
    // then append the canonical catalog-strict card.
    const reader = upstreamReader;
    const tagFilter = createBlueprintTagFilter();
    let proseText = '';
    let finalText = '';
    let servedFallback = false;
    let streamClosed = false;
    let resolvedTraceMeta: {
      agentIntent?: string;
      agentReasoning?: string;
      currentEngine?: string;
      selectedFeatures?: string[];
      quoteINR?: number;
      quoteUSD?: number;
    } = {};

    const emitCanonicalBlueprint = (prose: string) => {
      const llmBlueprint = parseLlmBlueprintCandidate(tagFilter.getCaptured(), catalog);
      const blueprintBlock = buildCanonicalBlueprintBlock(
        prose,
        targetEngineId,
        targetFeatures,
        blueprintRec,
        currency,
        hasExistingScope,
        catalog,
        llmBlueprint,
        currentScope
      );
      if (blueprintBlock) {
        const match = blueprintBlock.match(/<blueprint_action>([\s\S]*?)<\/blueprint_action>/i);
        if (match) {
          try {
            const parsed = JSON.parse(match[1].trim()) as {
              archetypeId?: string;
              baseEngineId?: string;
              featureIds?: string[];
              quickServiceIds?: string[];
              title?: string;
              totalINR?: number;
              totalUSD?: number;
              engagementMode?: string;
            };
            resolvedTraceMeta = {
              agentIntent: parsed.archetypeId || blueprintRec.archetypeId,
              agentReasoning: llmBlueprint
                ? `llm_blueprint (${parsed.engagementMode || 'full'}): ${parsed.title || blueprintRec.title}`
                : `heuristic_fallback: ${blueprintRec.title}`,
              currentEngine: parsed.baseEngineId || targetEngineId,
              selectedFeatures:
                parsed.engagementMode === 'quick' && parsed.quickServiceIds?.length
                  ? parsed.quickServiceIds
                  : Array.isArray(parsed.featureIds)
                    ? parsed.featureIds
                    : targetFeatures,
              quoteINR: Number(parsed.totalINR) || 0,
              quoteUSD: Number(parsed.totalUSD) || 0,
            };
          } catch {
            // Keep default trace metadata if JSON parse unexpectedly fails
          }
        }
      }
      return blueprintBlock;
    };

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const encoder = new TextEncoder();
        const emit = (text: string) => {
          if (!text || streamClosed) return;
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ delta: text })}\n\n`));
        };

        const onAbort = () => {
          if (streamClosed) return;
          streamClosed = true;
          reader.cancel();
          try {
            controller.close();
          } catch {
            // already closed
          }
        };

        if (req.signal) {
          if (req.signal.aborted) {
            onAbort();
            return;
          }
          req.signal.addEventListener('abort', onAbort, { once: true });
        }

        try {
          const firstFiltered = tagFilter.push(firstText);
          if (firstFiltered) {
            proseText += firstFiltered;
            emit(firstFiltered);
          }

          while (!streamClosed) {
            const event = await reader.next();
            if (event.error) throw new Error(event.error);
            if (event.done) break;
            if (event.text) {
              const filtered = tagFilter.push(event.text);
              if (filtered) {
                proseText += filtered;
                emit(filtered);
              }
            }
          }

          const tail = tagFilter.flush();
          if (tail) {
            proseText += tail;
            emit(tail);
          }

          const blueprintBlock = emitCanonicalBlueprint(proseText);
          if (blueprintBlock) emit(blueprintBlock);
          finalText = proseText + blueprintBlock;

          if (!streamClosed) {
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
            controller.close();
            streamClosed = true;
          }
        } catch (err) {
          console.warn('Retriever token stream interrupted:', err);

          if (!proseText.trim()) {
            const fallbackText = buildFallbackResponseText(prompt, currency, currentScope, catalog);
            servedFallback = true;
            finalText = fallbackText;
            emit(fallbackText);
          } else {
            const interruption =
              '\n\nThe architecture stream was interrupted. Please retry.';
            const blueprintBlock = emitCanonicalBlueprint(proseText);
            finalText = proseText + interruption + blueprintBlock;
            emit(interruption);
            if (blueprintBlock) emit(blueprintBlock);
          }

          if (!streamClosed) {
            try {
              controller.enqueue(encoder.encode('data: [DONE]\n\n'));
              controller.close();
            } catch {
              // already closed
            }
            streamClosed = true;
          }
        } finally {
          if (req.signal) {
            req.signal.removeEventListener('abort', onAbort);
          }
          logTrace(finalText || proseText, Math.round(performance.now() - startTime), {
            isFallback: servedFallback,
            modelUsed: servedFallback ? 'heuristic-rule-engine' : 'retriever-vps',
            ...resolvedTraceMeta,
          });
        }
      },
      cancel() {
        streamClosed = true;
        reader.cancel();
      },
    });

    return new Response(stream, {
      headers: buildStreamHeaders(resolvedSessionId, !usedRetriever),
    });
  } catch (error) {
    console.error('Fatal scoping chat error:', error);
    return NextResponse.json({ error: 'Unable to process scoping chat request.', success: false }, { status: 500 });
  }
}
