"use client";

import { useState, useEffect, useCallback } from "react";
import { m } from "framer-motion";
import { AlertTriangle } from "lucide-react";
import MagneticButton from "@/components/ui/MagneticButton";
import { stripEmojis } from "@/lib/text";
import styles from "./HeroCognitiveSandbox.module.css";

interface SearchResultItem {
  chunkId: string;
  documentId: string;
  content: string;
  score: number;
  metadata?: {
    filename?: string;
    section_title?: string;
  };
}

interface SearchStages {
  embeddingMs?: number;
  searchMs?: number;
  fusionMs?: number;
}

interface SearchResponseDto {
  query: string;
  results: SearchResultItem[];
  searchMeta?: {
    strategy?: string;
    totalCandidates?: number;
    returnedResults?: number;
    durationMs?: number;
    stages?: SearchStages;
  };
}

interface SandboxTelemetry {
  strategy: string;
  serverDurationMs: number;
  clientTransitMs: number;
  totalDurationMs: number;
  stages?: SearchStages;
  totalCandidates: number;
  returnedResults: number;
}

const PRESET_QUERIES = [
  "What are the payment terms, milestone split, and deliverable standards for a SaaS build?",
  "How does hybrid HNSW + BM25 search rank technical documentation?",
  "How does Ebbinghaus memory prevent catastrophic forgetting in long-horizon sessions?",
  "How does PostgreSQL Row-Level Security (RLS) isolate tenant vector data?",
];

const GUEST_SEARCH_ENDPOINT = "/api/rag/guest/search";
const CLIENT_SEARCH_TIMEOUT_MS = 35_000;

async function formatHttpError(res: Response): Promise<string> {
  let detail = "";
  try {
    const body = (await res.json()) as { error?: string; message?: string };
    detail = body.message || body.error || "";
  } catch {
    detail = "";
  }

  if (res.status === 429) {
    return "Rate limit reached (HTTP 429). Wait a moment and tap Retry.";
  }
  if (res.status === 503) {
    return detail
      ? `Service unavailable (HTTP 503): ${detail}`
      : "Guest RAG service is not configured or rate limiting is unavailable (HTTP 503).";
  }
  if (res.status === 502 || res.status === 504) {
    return `Oracle RAG engine is slow or unavailable (HTTP ${res.status}). Tap Retry.`;
  }
  if (res.status === 401 || res.status === 403) {
    return `Guest session rejected (HTTP ${res.status}). Refresh the page and try again.`;
  }
  return detail
    ? `Search failed (HTTP ${res.status}): ${detail}`
    : `Search failed (HTTP ${res.status}).`;
}

function formatThrownError(err: unknown): string {
  if (err instanceof DOMException && (err.name === "AbortError" || err.name === "TimeoutError")) {
    return `Search timed out after ${CLIENT_SEARCH_TIMEOUT_MS / 1000}s — the Oracle VPS may be cold or busy. Tap Retry.`;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return "Network error reaching guest RAG proxy. Check connection.";
}

function formatFusionStageLabel(strategy?: string): string {
  if (!strategy) return "3. Score Fusion";
  const s = strategy.toLowerCase();
  if (s.includes("convex")) return "3. Convex Fusion";
  if (s.includes("rrf")) return "3. RRF Fusion (k=60)";
  if (s.includes("cache")) return "3. Cache Bypass";
  return "3. Score Fusion";
}

function buildTelemetry(data: SearchResponseDto, elapsedMs: number): SandboxTelemetry {
  const serverDuration = data.searchMeta?.durationMs ?? 0;
  const transitMs = Math.max(0, Math.round((elapsedMs - serverDuration) * 10) / 10);
  return {
    strategy: data.searchMeta?.strategy || "hybrid_fusion_rrf",
    serverDurationMs: Math.round(serverDuration * 10) / 10,
    clientTransitMs: transitMs,
    totalDurationMs: elapsedMs,
    stages: data.searchMeta?.stages,
    totalCandidates: data.searchMeta?.totalCandidates || data.results?.length || 0,
    returnedResults: data.results?.length || 0,
  };
}

function computeServerOverheadMs(telemetry: SandboxTelemetry | null): number | null {
  if (!telemetry || telemetry.strategy === "exact_cache_hit") return null;
  const s = telemetry.stages;
  if (!s) return null;
  const accounted = (s.embeddingMs ?? 0) + (s.searchMs ?? 0) + (s.fusionMs ?? 0);
  const diff = Math.round((telemetry.serverDurationMs - accounted) * 10) / 10;
  return diff > 0 ? diff : 0;
}

function formatStrategy(strategy: string): string {
  switch (strategy) {
    case "exact_cache_hit":
      return "EXACT CACHE HIT";
    case "semantic_cache_hit":
      return "SEMANTIC CACHE HIT";
    case "hybrid_fusion_rrf":
      return "HYBRID HNSW + BM25 FUSION";
    case "vector_only_degraded_reranked":
      return "VECTOR HNSW + MAXSIM RERANK";
    case "vector_only_degraded":
      return "VECTOR DEGRADED (FALLBACK)";
    default:
      return strategy.replace(/_/g, " ").toUpperCase();
  }
}

function parseChunkSourceAndContent(
  rawContent: string,
  metadata?: { filename?: string; section_title?: string }
) {
  let filename = metadata?.filename;
  const sectionTitle = metadata?.section_title;
  let cleanContent = rawContent;

  const docMatch = cleanContent.match(/^\[Document:\s*([^\]]+)\]\s*\n?/);
  if (docMatch) {
    if (!filename) {
      filename = docMatch[1].trim();
    }
    cleanContent = cleanContent.slice(docMatch[0].length);
  }

  return {
    filename: stripEmojis(filename || "source_knowledge.md") || "source_knowledge.md",
    sectionTitle: sectionTitle ? stripEmojis(sectionTitle) : sectionTitle,
    content: stripEmojis(cleanContent),
  };
}

async function fetchGuestSearch(
  targetQuery: string,
  targetMode: "hybrid" | "cache" | "graph",
  externalSignal?: AbortSignal
): Promise<{ results: SearchResultItem[]; telemetry: SandboxTelemetry }> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), CLIENT_SEARCH_TIMEOUT_MS);
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

  const startTime = performance.now();
  try {
    const res = await fetch(GUEST_SEARCH_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: targetQuery,
        limit: 2,
        enable_hybrid: targetMode === "hybrid",
        enable_graph_search: targetMode === "graph",
      }),
      signal: controller.signal,
    });

    const elapsed = Math.round((performance.now() - startTime) * 10) / 10;

    if (!res.ok) {
      throw new Error(await formatHttpError(res));
    }

    const data: SearchResponseDto = await res.json();
    return {
      results: Array.isArray(data.results) ? data.results : [],
      telemetry: buildTelemetry(data, elapsed),
    };
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

export function HeroCognitiveSandbox() {
  const [query, setQuery] = useState(PRESET_QUERIES[0]);
  const [mode, setMode] = useState<"hybrid" | "cache" | "graph">("hybrid");
  const [loading, setLoading] = useState(true);
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [telemetry, setTelemetry] = useState<SandboxTelemetry | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleExecuteSearch = useCallback(
    async (
      targetQuery: string,
      targetMode: "hybrid" | "cache" | "graph" = mode
    ) => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const { results: nextResults, telemetry: nextTelemetry } =
          await fetchGuestSearch(targetQuery, targetMode);
        setResults(nextResults);
        setTelemetry(nextTelemetry);
      } catch (err) {
        setErrorMessage(formatThrownError(err));
        setTelemetry(null);
        setResults([]);
      } finally {
        setLoading(false);
      }
    },
    [mode]
  );

  useEffect(() => {
    const unmountController = new AbortController();
    fetchGuestSearch(PRESET_QUERIES[0], "hybrid", unmountController.signal)
      .then(({ results: nextResults, telemetry: nextTelemetry }) => {
        if (unmountController.signal.aborted) return;
        setResults(nextResults);
        setTelemetry(nextTelemetry);
      })
      .catch((err) => {
        if (unmountController.signal.aborted) return;
        setErrorMessage(formatThrownError(err));
        setTelemetry(null);
        setResults([]);
      })
      .finally(() => {
        if (!unmountController.signal.aborted) {
          setLoading(false);
        }
      });
    return () => {
      unmountController.abort();
    };
  }, []);

  const handleSelectPill = (q: string) => {
    setQuery(q);
    handleExecuteSearch(q);
  };

  const handleSelectMode = (
    newMode: "hybrid" | "cache" | "graph"
  ) => {
    setMode(newMode);
    handleExecuteSearch(query, newMode);
  };

  return (
    <div className={styles.sandboxContainer}>
      {/* 1. Terminal Window Header */}
      <div className={styles.windowHeader}>
        <div className={styles.windowDots}>
          <span className={styles.dotRed} />
          <span className={styles.dotYellow} />
          <span className={styles.dotGreen} />
          <span className={styles.windowTitle}>
            <span className={styles.liveIndicator} />
            LIVE COGNITIVE REPL • rag.prateeq.in
          </span>
        </div>

        {/* Mode Selector */}
        <div className={styles.modeTabs}>
          <button
            className={`${styles.modeTab} ${mode === "hybrid" ? styles.modeTabActive : ""}`}
            onClick={() => handleSelectMode("hybrid")}
          >
            {mode === "hybrid" && (
              <m.span
                layoutId="sandboxModeTab"
                className={styles.tabPill}
                transition={{ type: "spring", stiffness: 400, damping: 32 }}
              />
            )}
            Hybrid (HNSW+BM25)
          </button>
          <button
            className={`${styles.modeTab} ${mode === "cache" ? styles.modeTabActive : ""}`}
            onClick={() => handleSelectMode("cache")}
          >
            {mode === "cache" && (
              <m.span
                layoutId="sandboxModeTab"
                className={styles.tabPill}
                transition={{ type: "spring", stiffness: 400, damping: 32 }}
              />
            )}
            Semantic Cache
          </button>
          <button
            className={`${styles.modeTab} ${mode === "graph" ? styles.modeTabActive : ""}`}
            onClick={() => handleSelectMode("graph")}
          >
            {mode === "graph" && (
              <m.span
                layoutId="sandboxModeTab"
                className={styles.tabPill}
                transition={{ type: "spring", stiffness: 400, damping: 32 }}
              />
            )}
            GraphRAG
          </button>
        </div>
      </div>

      {/* 2. Interactive Body */}
      <div className={styles.sandboxBody}>
        {/* Prompt Bar */}
        <div className={styles.promptBar}>
          <input
            type="text"
            className={styles.promptInput}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleExecuteSearch(query)}
            placeholder="Ask a technical or architectural question..."
            aria-label="Cognitive Query Input"
          />
          <MagneticButton strength={0.25}>
            <button
              className={`comic-btn comic-btn-blue ${styles.executeBtn}`}
              onClick={() => handleExecuteSearch(query)}
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className={styles.loadingSpinner} />
                  Searching...
                </>
              ) : (
                "Run Query"
              )}
            </button>
          </MagneticButton>
        </div>

        {/* Live Tenant Context Pill */}
        <div className={styles.tenantContextRow}>
          <span className={styles.tenantContextPill}>
            <span className={styles.tenantLiveDot} />
            Querying Live Index: Prateeq Engineering SOW &amp; Scoping Knowledge
          </span>
        </div>

        {/* Preset Query Pills */}
        <div className={styles.pillsRow}>
          <span className={styles.pillsLabel}>Try Prompt:</span>
          {PRESET_QUERIES.map((q, idx) => (
            <button
              key={idx}
              className={styles.queryPill}
              onClick={() => handleSelectPill(q)}
              title={q}
            >
              {q.length > 40 ? `${q.slice(0, 38)}...` : q}
            </button>
          ))}
        </div>

        {/* Connection Notice banner on failure */}
        {errorMessage && (
          <div className={styles.errorNotice} role="alert">
            <span className={styles.errorIcon}><AlertTriangle size={16} aria-hidden="true" /></span>
            <div className={styles.errorText}>
              <strong>Connection Notice:</strong> {errorMessage}
            </div>
            <button
              type="button"
              className={styles.retryBtn}
              onClick={() => handleExecuteSearch(query)}
            >
              Retry
            </button>
          </div>
        )}

        {/* 3. Live Pipeline Waterfall */}
        <div className={styles.waterfallCard}>
          <div className={styles.waterfallHeader}>
            <span>
              RETRIEVAL PIPELINE STAGES
              {telemetry ? ` • ${formatStrategy(telemetry.strategy)}` : ""}
            </span>
            <span className={styles.waterfallBadge}>
              {loading
                ? "Executing Pipeline..."
                : telemetry
                  ? telemetry.strategy === "exact_cache_hit"
                    ? `${telemetry.serverDurationMs}ms Cache Hit (${telemetry.totalDurationMs}ms E2E)`
                    : `${telemetry.serverDurationMs}ms Engine (${telemetry.totalDurationMs}ms E2E)`
                  : "Offline"}
            </span>
          </div>
          <div className={styles.waterfallStages}>
            <div className={styles.stageItem}>
              <span className={styles.stageName}>1. Embedding (Ollama)</span>
              <span className={styles.stageValue}>
                {loading ? (
                  <span className={styles.stageSkeleton} />
                ) : telemetry?.strategy === "exact_cache_hit" ? (
                  "0.0 ms (cached)"
                ) : telemetry?.stages?.embeddingMs != null ? (
                  `${telemetry.stages.embeddingMs.toFixed(1)} ms`
                ) : (
                  "—"
                )}
              </span>
            </div>
            <div className={styles.stageItem}>
              <span className={styles.stageName}>2. HNSW + BM25</span>
              <span className={styles.stageValue}>
                {loading ? (
                  <span className={styles.stageSkeleton} />
                ) : telemetry?.strategy === "exact_cache_hit" ? (
                  "0.0 ms (cached)"
                ) : telemetry?.stages?.searchMs != null ? (
                  `${telemetry.stages.searchMs.toFixed(1)} ms`
                ) : (
                  "—"
                )}
              </span>
            </div>
            <div className={styles.stageItem}>
              <span className={styles.stageName}>
                {formatFusionStageLabel(telemetry?.strategy)}
              </span>
              <span className={styles.stageValue}>
                {loading ? (
                  <span className={styles.stageSkeleton} />
                ) : telemetry?.strategy === "exact_cache_hit" ? (
                  "0.0 ms (cached)"
                ) : telemetry?.stages?.fusionMs != null ? (
                  `${telemetry.stages.fusionMs.toFixed(1)} ms`
                ) : (
                  "—"
                )}
              </span>
            </div>
            <div className={styles.stageItem}>
              <span className={styles.stageName}>4. Rerank / Overhead</span>
              <span className={styles.stageValue}>
                {loading ? (
                  <span className={styles.stageSkeleton} />
                ) : telemetry?.strategy === "exact_cache_hit" ? (
                  "0.0 ms (cached)"
                ) : (() => {
                    const overhead = computeServerOverheadMs(telemetry);
                    return overhead != null ? `${overhead.toFixed(1)} ms` : "—";
                  })()}
              </span>
            </div>
            <div className={styles.stageItem}>
              <span className={styles.stageName}>5. Network Transit</span>
              <span className={styles.stageValue}>
                {loading ? (
                  <span className={styles.stageSkeleton} />
                ) : telemetry ? (
                  `${telemetry.clientTransitMs.toFixed(1)} ms`
                ) : (
                  "—"
                )}
              </span>
            </div>
          </div>
        </div>

        {/* 4. Retrieved Chunks with Verified Citations */}
        <div className={styles.resultsArea}>
          <div className={styles.resultsTitle}>
            <span>Grounded Evidence Chunks ({results.length})</span>
            {results.length > 0 && results[0]?.score != null && (
              <span className={styles.chunkScoreBadge}>
                Top Score: {results[0].score.toFixed(3)}
              </span>
            )}
          </div>

          {loading ? (
            <div className={styles.skeletonChunk}>
              <div className={styles.skeletonLineShort} />
              <div className={styles.skeletonLineFull} />
              <div className={styles.skeletonLineMedium} />
            </div>
          ) : results.length > 0 ? (
            results.map((chunk, idx) => {
              const parsed = parseChunkSourceAndContent(
                chunk.content,
                chunk.metadata
              );
              return (
                <div key={chunk.chunkId || idx} className={styles.chunkCard}>
                  <div className={styles.chunkHeader}>
                    <span className={styles.chunkSource}>
                      {parsed.filename}
                      {parsed.sectionTitle && ` • ${parsed.sectionTitle}`}
                    </span>
                    <span className={styles.chunkScoreBadge}>
                      Score: {chunk.score.toFixed(3)}
                    </span>
                  </div>
                  <div className={styles.chunkContent}>{parsed.content}</div>
                </div>
              );
            })
          ) : !errorMessage ? (
            <div className={styles.emptyResults}>
              No matching chunks returned from index. Try another query above.
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
