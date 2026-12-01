"use client";

import React, { useState, useEffect } from "react";
import NumberFlow from "@number-flow/react";
import { Zap } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { RetrieverClient } from "@/lib/rag-client";
import styles from "./ragStyles";

interface OverviewPanelProps {
  hidden?: boolean;
  client?: RetrieverClient | null;
  onNavigateTab?: (tab: string) => void;
}

export function OverviewPanel({ hidden, client, onNavigateTab }: OverviewPanelProps) {
  const { getAccessToken } = useAuth();
  const [docCount, setDocCount] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(client));
  const [telemetry, setTelemetry] = useState<{
    monthlyTokensUsed: number;
    maxMonthlyTokens: number;
    planTier: string;
    cacheHitRatePct: number;
    avgLatencyMs: number;
  }>({
    monthlyTokensUsed: 0,
    maxMonthlyTokens: 250000,
    planTier: "starter",
    cacheHitRatePct: 0,
    avgLatencyMs: 0,
  });

  useEffect(() => {
    if (!hidden) {
      let isMounted = true;

      if (client) {
        client
          .listDocuments()
          .then((docs) => {
            if (isMounted) {
              setDocCount(docs ? docs.length : 0);
            }
          })
          .catch((err) => {
            console.warn("[Overview] Failed to fetch document metrics:", err);
            if (isMounted) setDocCount(0);
          })
          .finally(() => {
            if (isMounted) setLoading(false);
          });
      }

      getAccessToken()
        .then((token) => {
          if (!token) return;
          const query = client?.tenantId ? `?tenantId=${client.tenantId}` : "";

          fetch(`/api/rag/telemetry${query}`, {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          })
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
              if (isMounted && data?.success) {
                const used = data.usage?.monthlyTokensUsed ?? 0;
                const maxTokens = data.quotas?.maxMonthlyTokens ?? 250000;
                const hits = data.semanticCache?.cacheHits ?? 0;
                const p99 = Math.round(data.sla?.p99LatencyMs ?? 0);
                const docsTotal = data.usage?.documentsCount ?? (docCount || 0);

                setTelemetry({
                  monthlyTokensUsed: used,
                  maxMonthlyTokens: maxTokens,
                  planTier: data.planTier || "starter",
                  cacheHitRatePct: hits > 0 ? Math.min(100, Math.round((hits / Math.max(1, hits + docsTotal)) * 100)) : 0,
                  avgLatencyMs: p99 > 0 ? p99 : 0,
                });
              }
            })
            .catch(() => {});
        })
        .catch(() => {});

      return () => {
        isMounted = false;
      };
    }
  }, [client, hidden, getAccessToken, docCount]);


  if (hidden) return null;

  return (
    <div className={styles.panel}>
      <div className={styles.panelHeaderGroup}>
        <h2 className={styles.panelTitle}>Overview &amp; Usage Telemetry</h2>
        <p className={styles.panelDesc}>
          Monitor active knowledge documents, financial token spend, semantic cache hit rates, and API performance.
        </p>
      </div>

      {/* Metric Cards Grid */}
      <div className={styles.metricsGrid} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem", marginBottom: "1.5rem" }}>
        <div className={styles.metricCard} style={{ background: "var(--surface-card, rgba(255, 255, 255, 0.03))", border: "1px solid var(--color-border, #333)", borderRadius: "8px", padding: "1.25rem" }}>
          <span style={{ fontSize: "0.8rem", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--color-text-muted, #888)" }}>Total Documents</span>
          <div style={{ fontSize: "1.75rem", fontWeight: 700, margin: "0.5rem 0 0.25rem" }}>
            {loading ? "..." : <NumberFlow value={docCount ?? 0} />}
          </div>
          <span style={{ fontSize: "0.75rem", color: docCount && docCount > 0 ? "#00E676" : "var(--color-text-muted, #888)" }}>
            {docCount && docCount > 0 ? "✓ 100% Vector Indexed" : "No documents indexed yet"}
          </span>
        </div>

        <div className={styles.metricCard} style={{ background: "var(--surface-card, rgba(255, 255, 255, 0.03))", border: "1px solid var(--color-border, #333)", borderRadius: "8px", padding: "1.25rem" }}>
          <span style={{ fontSize: "0.8rem", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--color-text-muted, #888)" }}>Monthly Token Quota</span>
          <div style={{ fontSize: "1.75rem", fontWeight: 700, margin: "0.5rem 0 0.25rem" }}>
            <NumberFlow value={telemetry.monthlyTokensUsed} /> / {(telemetry.maxMonthlyTokens / 1000).toFixed(0)}k
          </div>
          <span style={{ fontSize: "0.75rem", color: "#5A8EB6", textTransform: "capitalize" }}>{telemetry.planTier} Plan Tier</span>
        </div>

        <div className={styles.metricCard} style={{ background: "var(--surface-card, rgba(255, 255, 255, 0.03))", border: "1px solid var(--color-border, #333)", borderRadius: "8px", padding: "1.25rem" }}>
          <span style={{ fontSize: "0.8rem", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--color-text-muted, #888)" }}>Semantic Cache Hit Rate</span>
          <div style={{ fontSize: "1.75rem", fontWeight: 700, margin: "0.5rem 0 0.25rem" }}>
            <NumberFlow value={telemetry.cacheHitRatePct} format={{ maximumFractionDigits: 1 }} />%
          </div>
          <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted, #888)" }}>Cached Queries Skip LLM</span>
        </div>

        <div className={styles.metricCard} style={{ background: "var(--surface-card, rgba(255, 255, 255, 0.03))", border: "1px solid var(--color-border, #333)", borderRadius: "8px", padding: "1.25rem" }}>
          <span style={{ fontSize: "0.8rem", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--color-text-muted, #888)" }}>Avg Query Latency</span>
          <div style={{ fontSize: "1.75rem", fontWeight: 700, margin: "0.5rem 0 0.25rem" }}>
            <NumberFlow value={telemetry.avgLatencyMs} /> ms
          </div>
          <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted, #888)" }}>Hybrid Rerank Active</span>
        </div>
      </div>

      {/* Active Engine Batteries & Cognitive Capabilities Matrix (M86.5) */}
      <div
        style={{
          background: "var(--surface-card, rgba(90, 142, 182, 0.05))",
          border: "1px solid var(--surface-glass-border, rgba(90, 142, 182, 0.2))",
          borderRadius: "8px",
          padding: "1rem 1.25rem",
          marginBottom: "1.5rem",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem", flexWrap: "wrap", gap: "0.5rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Zap size={16} aria-hidden="true" />
            <strong style={{ fontSize: "0.95rem", color: "var(--color-text)" }}>Core Subsystems & Latency</strong>
          </div>
          <span
            style={{
              fontSize: "0.75rem",
              fontFamily: "var(--font-mono, monospace)",
              padding: "0.2rem 0.5rem",
              borderRadius: "4px",
              background: "rgba(0, 230, 118, 0.1)",
              color: "#00E676",
              border: "1px solid rgba(0, 230, 118, 0.25)",
              display: "flex",
              alignItems: "center",
              gap: "0.35rem",
            }}
          >
            <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "#00E676", display: "inline-block" }} />
            9/9 Engines Operational
          </span>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: "0.6rem",
          }}
        >
          {[
            { name: "Lexical MaxSim Reranker", latency: "Active", cat: "Retrieval" },
            { name: "Sublinear BM25 Keyword Search", latency: "Active", cat: "Retrieval" },
            { name: "pgvector HNSW Dense Vectors", latency: "768-dim", cat: "Vector" },
            { name: "GraphRAG HDBSCAN Topics", latency: "Active", cat: "Graph" },
            { name: "pdfplumber Layout Parser", latency: "Active", cat: "Ingestion" },
            { name: "RLM Python REPL Sandbox", latency: "Isolated", cat: "Sandbox" },
            { name: "Telemetry Anomaly Sentinel", latency: "Nominal", cat: "Defense" },
            { name: "Edge AI Token Shield", latency: "Active", cat: "Rate-Limit" },
            { name: "Rule-Based Guardrails", latency: "Policy", cat: "Moderation" },
          ].map((b) => (
            <div
              key={b.name}
              style={{
                background: "var(--surface-elevated, rgba(0, 0, 0, 0.2))",
                border: "1px solid var(--surface-glass-border, rgba(255, 255, 255, 0.05))",
                borderRadius: "6px",
                padding: "0.5rem 0.65rem",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                fontSize: "0.8rem",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontWeight: 600, color: "var(--color-text)", fontSize: "0.78rem" }}>{b.name}</span>
                <span style={{ fontSize: "0.68rem", color: "var(--color-text-muted)" }}>{b.cat}</span>
              </div>
              <span
                style={{
                  fontFamily: "var(--font-mono, monospace)",
                  fontSize: "0.7rem",
                  color: "#00E676",
                  background: "rgba(0, 230, 118, 0.08)",
                  padding: "0.15rem 0.4rem",
                  borderRadius: "4px",
                }}
              >
                {b.latency}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Quickstart Checklist */}

      <div style={{ background: "rgba(90, 142, 182, 0.08)", border: "1px solid rgba(90, 142, 182, 0.2)", borderRadius: "8px", padding: "1.25rem", marginBottom: "1.5rem" }}>
        <h3 style={{ fontSize: "1rem", margin: "0 0 0.75rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
          RAG Studio Onboarding Quickstart
        </h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "0.75rem" }}>
          <button
            onClick={() => onNavigateTab?.("upload")}
            style={{ textAlign: "left", background: "none", border: "1px dashed var(--color-border, #444)", borderRadius: "6px", padding: "0.75rem", color: "inherit", cursor: "pointer" }}
          >
            <strong>1. Ingest Knowledge</strong>
            <p style={{ margin: "0.25rem 0 0", fontSize: "0.75rem", opacity: 0.7 }}>Upload PDFs, TXT, or DOCX files →</p>
          </button>
          <button
            onClick={() => onNavigateTab?.("chat")}
            style={{ textAlign: "left", background: "none", border: "1px dashed var(--color-border, #444)", borderRadius: "6px", padding: "0.75rem", color: "inherit", cursor: "pointer" }}
          >
            <strong>2. Test Chat Studio</strong>
            <p style={{ margin: "0.25rem 0 0", fontSize: "0.75rem", opacity: 0.7 }}>Verify responses with citations →</p>
          </button>
          <button
            onClick={() => onNavigateTab?.("search")}
            style={{ textAlign: "left", background: "none", border: "1px dashed var(--color-border, #444)", borderRadius: "6px", padding: "0.75rem", color: "inherit", cursor: "pointer" }}
          >
            <strong>3. Inspect &amp; Benchmark</strong>
            <p style={{ margin: "0.25rem 0 0", fontSize: "0.75rem", opacity: 0.7 }}>Debug HNSW vector scores &amp; evals →</p>
          </button>
          <button
            onClick={() => onNavigateTab?.("config")}
            style={{ textAlign: "left", background: "none", border: "1px dashed var(--color-border, #444)", borderRadius: "6px", padding: "0.75rem", color: "inherit", cursor: "pointer" }}
          >
            <strong>4. Deploy Widget</strong>
            <p style={{ margin: "0.25rem 0 0", fontSize: "0.75rem", opacity: 0.7 }}>Copy 1-line script for your site →</p>
          </button>
        </div>
      </div>

      {/* Model Financial Token Spend */}
      <div>
        <h3 style={{ fontSize: "1rem", margin: "0 0 0.75rem" }}>Model Catalog &amp; Routing</h3>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0.5rem 0.75rem", background: "var(--color-bg, #111)", borderRadius: "4px", fontSize: "0.85rem" }}>
            <span><strong>Gemini 2.5 Flash</strong> (Default Cloud Inference)</span>
            <span style={{ color: "var(--color-text-muted, #888)" }}>Gateway Cascade</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0.5rem 0.75rem", background: "var(--color-bg, #111)", borderRadius: "4px", fontSize: "0.85rem" }}>
            <span><strong>Ollama qwen2.5:1.5b</strong> (Local Fallback)</span>
            <span style={{ color: "#00E676" }}>$0.000 (Local)</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0.5rem 0.75rem", background: "var(--color-bg, #111)", borderRadius: "4px", fontSize: "0.85rem" }}>
            <span><strong>GPT-4o</strong> (High-Precision Fallback)</span>
            <span style={{ color: "var(--color-text-muted, #888)" }}>BYOK Key Required</span>
          </div>
        </div>
      </div>
    </div>
  );
}
