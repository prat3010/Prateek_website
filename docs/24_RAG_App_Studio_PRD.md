# PRD: Retriever RAG SaaS App Studio Revamp (`/rag/app`)

**Status:** ✅ Fully Implemented, Audited & Certified  
**Version:** 2.3 (Subscription Revamp, Frictionless Onboarding & Commercial Parity)  
**Target Release:** Q3 2026  
**Platform:** Next.js 16 (App Router), React 19, TypeScript, Supabase Auth & RLS, Razorpay Subscriptions, FastAPI (`retriever` engine)

---

## 1. Executive Summary & Vision

The **Retriever RAG SaaS App Studio** (`/rag/app`) is being completely revamped from the ground up to transform it into an enterprise-grade, multi-tenant B2B AI knowledge management and evaluations studio.

While the existing landing page (`/rag`) serves as the product marketing engine, the new `/rag/app` will serve as a unified, high-performance workspace where businesses, developers, and teams can ingest documents, test multi-model RAG pipelines, inspect keyword/semantic vector search results, visualize GraphRAG entity triples, run automated Ragas quality benchmarks, fine-tune semantic caches, customize embeddable widgets with live previews, manage team permissions, and monitor token financial spend.

### Core Value Propositions
1. **Zero Hallucination Guarantee:** Built on hybrid HNSW vector + BM25 keyword search, Cohere reranking, and Self-Aware Corrective RAG (CRAG).
2. **GraphRAG & Knowledge Graphs:** Multi-hop entity traversal and triple extraction (`Subject ➔ Predicate ➔ Object`).
3. **Automated RAG Benchmarks:** Ragas & DeepEval scoring for Faithfulness, Relevancy, and Recall metrics.
4. **Instant 1-Line Deployment:** Embed fully custom AI chatbots on any website, Shopify store, or app with 1 line of script.
5. **Seamless Dual Account Identity:** One unified login via Google OAuth on `prateeq.in` gives users access to both their **Client Project Tracking** (`/dashboard`) and their **RAG SaaS Workspaces** (`/rag/app`).
6. **No-Risk 7-Day Trial:** Automatic 7-day trial of the Starter tier without upfront credit card requirements.

---

## 2. User Personas & Dual Account Architecture

The `prateeq.in` ecosystem caters to two distinct user journeys. Authentication and profile identity are unified under the central `clients` table and Supabase Auth.

```
                         [User Authentication (Google OAuth)]
                                        │
                                        ▼
                             [Central `clients` Profile]
                                        │
          ┌─────────────────────────────┴─────────────────────────────┐
          ▼                                                           ▼
  【Scoping & Dev Clients】                                  【RAG SaaS Subscribers】
  • Access: `/dashboard`                                     • Access: `/rag/app`
  • Purpose: Project tracking, interactive customizer,        • Purpose: Ingest knowledge, test chat,
    milestones, invoices, PDF proposals.                       configure widgets, evaluate RAG, manage keys.
  • Data Model: `client_scopes`, `invoices`                  • Data Model: `rag_tenants`, `rag_subscriptions`
```

### Account Interaction Rules
1. **Single Sign-On (SSO):** A user logging in with Google OAuth receives a single session cookie (`prateeq_active_user`).
2. **Auto-Workspace Provisioning:** Accessing `/rag/app` for the first time checks for existing membership in `rag_tenant_members`. If none exists, a default workspace (`<Name>'s Workspace`) is auto-provisioned in `rag_tenants` and linked to `clients.id`.
3. **Workspace Switcher:** A persistent topbar component (`<WorkspaceSwitcher />`) allows 1-click toggling between **Client Progress Dashboard** (`/dashboard`) and **RAG SaaS Studio** (`/rag/app`).

---

## 3. 7-Day Trial & Subscription Paywall Engine

### Trial Lifecycle
1. **Day 1–7 (Instant Starter Trial):** Upon initial login to `/rag/app`, the workspace is assigned `plan_tier: starter_trial`. No payment details are requested. Users receive full access to Starter features (up to 20 documents, 1,000 chat queries/month, 1 workspace).
2. **Countdown Telemetry:** A top bar banner displays active trial status (e.g. `⏱️ 5 Days Remaining on Free Trial — Upgrade to Pro`).
3. **Day 8 (Soft Paywall Lockout):** If no active Razorpay subscription is linked by Day 8:
   - Document upload forms are disabled.
   - Chat playground sends enter read-only mode (`Trial Expired — Please upgrade to continue`).
   - Widget script requests return standard 402 Payment Required status.
   - Read-only data inspection (viewing uploaded files, reading search logs, inspecting widget configuration) remains open.
4. **Subscription Activation:** Users can upgrade to **Starter**, **Pro**, or **Business** at any time via Razorpay checkout integration (supporting both INR ₹ and USD $ pricing).

---

## 4. App Shell & Navigation Architecture

The revamped `/rag/app` uses a modern **SaaS Left Sidebar + Dedicated Sub-Views Shell**.

```
┌─────────────────────────────────────────────────────────────────────────────────────────────────┐
│ [≡] RETRIEVER AI   [ Workspace Switcher: RAG Studio ▾ ]  [ Active Workspace: Acme Corp ▾ ] [⏱️ Trial] │
├──────────────┬──────────────────────────────────────────────────────────────────────────────────┤
│ 📊 Overview  │                                                                                  │
│ 💬 Chat      │                                                                                  │
│ 📄 Knowledge │                              ACTIVE SUB-VIEW PANEL                               │
│ 🔍 Search/Eval│                                                                                  │
│ ⚡ Cache      │                                                                                  │
│ ⚙️ Widget    │                                                                                  │
│ 👥 Team/Audit│                                                                                  │
└──────────────┴──────────────────────────────────────────────────────────────────────────────────┘
```

### The 6 Core Sub-Views (Expanded Feature Suite)

#### View 1: Overview & Financial Analytics Dashboard (`OverviewView`)
- **Key Metrics Cards:** Total Documents Ingested, Monthly Query Usage Progress Bar, Semantic Cache Hit Rate (%), Average Latency (ms).
- **Token Financial Spend Chart:** Financial breakdown showing token consumption and dollar spend grouped by model provider (*Gemini 3.6 Flash*, *Llama 3.3 70B*, *GPT-4o*, *Claude 3.5 Sonnet*) and API Key tags.
- **Quickstart Checklist:** Upload document -> Test chat -> Evaluate RAG -> Customize widget -> Embed on website.
- **Query Volume & Cache Latency Charts:** Real-time time-series telemetry.

#### View 2: Multi-Model Chat Studio (`ChatStudioView`)
- **Interactive Chat Interface:** Streaming SSE responses with character-by-character token rendering.
- **Model Selector Dropdown:** Toggle dynamically between `Llama 3.3 70B`, `Gemini 3.6 Flash`, `GPT-4o`, and `Claude 3.5 Sonnet`.
- **System Prompt Profile Switcher:** Select default system prompt preset (`default`, `strict_factual`, `customer_support`, `developer_docs`).
- **Citation Cards & Download Links:** Each assistant response lists source document citations with 1-click presigned PDF download buttons.
- **Feedback Logging:** Thumbs up/down buttons logging feedback directly to `chat_message_feedback` database.

#### View 3: Knowledge Base, GraphRAG & Cloud Connectors (`KnowledgeBaseView`)
- **Drag-and-Drop Uploader:** Supports PDF, DOCX, TXT, MD, CSV, and code files.
- **🕸️ GraphRAG Entity Traversal Visualizer:** An interactive node-link graph UI displaying extracted knowledge triples (`Subject ➔ Predicate ➔ Object`). Traces multi-hop relationships across indexed documents.
- **📋 Structured Schema Extractor (Doc-to-JSON):** Upload unstructured files (invoices, contracts, medical reports) and specify a JSON Schema to transform document contents into validated JSON with 1-click export.
- **👁️ Multi-Modal OCR & Chart Inspector:** View extracted tables, charts, and image diagrams parsed by Baidu PP-OCRv4 and LLM Vision fallback.
- **Interactive Chunking Auditor:** Preview document chunking algorithms (`sliding`, `semantic`, `hierarchical`) and character offsets before indexing.
- **🔌 Cloud Data Connectors & Web Crawler:** Configure background sync for Notion, Google Drive, automated website crawling (`https://docs.example.com`), and REST webhooks.

#### View 4: Search Inspector, Experiments & RAG Evaluator (`SearchInspectorView`)
- **Hybrid Search Debugger:** Enter natural language test queries to inspect raw retrieval results side-by-side.
- **Score Breakdown:** View HNSW dense vector cosine similarity scores, BM25 sparse keyword scores, and Cohere rerank confidence scores.
- **🧪 Ragas & DeepEval Automated Benchmark Suite:** Run automated benchmark test suites against uploaded document sets to measure:
  - **Faithfulness Score** (Is the answer strictly backed by source documents?)
  - **Answer Relevancy Score** (Does the answer directly address the prompt?)
  - **Context Recall Score** (Did retrieval pull all relevant text chunks?)
- **⚖️ A/B Testing & Variant Playground:** Create experiment variants comparing 2 retrieval configurations (e.g. *Hybrid Search + Cohere Rerank* vs *GraphRAG + BM25*) or system prompt presets with side-by-side latency, cost, and accuracy metrics.
- **Self-Querying Metadata Inspector:** Test how natural language temporal/category filters parse into PostgreSQL JSONB filters.

#### View 5: Semantic Cache & Performance Fine-Tuning (`CachePerformanceView`)
- **⚡ Sub-50ms Semantic Cache Management:** Real-time cache hit ratio telemetry.
- **Cosine Similarity Threshold Slider:** Fine-tune vector cache hit sensitivity ($0.90 - 0.99$ cosine similarity).
- **1-Click Cache Flush:** Purge cached vector responses on demand when knowledge documents are updated.

#### View 6: Live Visual Widget Studio & API Deployment (`WidgetStudioView`)
- **Live Visual Customizer Panel:**
  - Brand Theme Color Picker (primary color, background mode).
  - Launcher Icon & Position (bottom-right vs bottom-left).
  - Bot Avatar Image & Display Title.
  - Initial Welcome Greeting & Suggested Starter Questions.
- **Side-by-Side Live Widget Preview:** Real-time mock preview reflecting style edits instantly.
- **Multi-Platform Snippet Generator:**
  - 1-Line Script Tag (`<script src="https://prateeq.in/widget.js" ...>`)
  - React / Next.js Component Snippet (`<RetrieverWidget tenantId="..." />`)
  - cURL & REST API Examples
- **Domain CORS Whitelisting:** Security input to restrict widget script execution to verified domain origins (e.g. `https://mysite.com`).

#### View 7: Team Multi-Tenancy, Billing & Compliance Audit (`TeamBillingView`)
- **Team Member Management:** Invite team members by email with role assignment (`Owner`, `Admin`, `Member`).
- **Role Permissions:**
  - `Owner`: Billing control, workspace deletion, full admin settings.
  - `Admin`: Document uploads, API key generation, widget customizer.
  - `Member`: Chat playground testing, document inspection.

#### View 8: Ecosystem Plugins & Integrations (`IntegrationsPanel` — Milestone 90)
- **💬 Native Slack Workspace Bot:**
  - `/ask-retriever <query>` slash command for team channels.
  - Cryptographic HMAC-SHA256 signature verification (`v0={hash}`).
  - Grounded Block Kit message format with clickable citation link pills and interactive `👍 Helpful` / `👎 Inaccurate` telemetry buttons.
- **🌐 1-Click Chrome Ingestion Extension (Manifest V3):**
  - Instant `.zip` bundle download link (`/v1/integrations/extension/bundle`).
  - Active browser DOM reader-mode extraction with tag stripping (`<script>`, `<nav>`, `<footer>`).
  - Fast-path ingestion directly into tenant document library via `POST /v1/tenants/{tenantId}/documents/raw`.
- **📁 Google Drive 2-Way Sync:**
  - Google Drive v3 REST API folder synchronization.
  - Automatic Google Docs (`application/vnd.google-apps.document`) to plain text conversion.
  - Differential change detection via `modifiedTime` and MD5 checksums.
- **📝 Notion Workspace Connector:**
  - Notion API v1 recursive block children tree traversal (`/v1/blocks/{id}/children`).
  - Conversion of headings, lists, quotes, and code blocks to clean GitHub Flavored Markdown.
  - Differential sync using `last_edited_time`.
- **Razorpay Plan Subscription & Invoices:** Upgrade/downgrade subscription tiers (Starter, Pro, Business), view billing history, and download tax invoices.
- **📜 Cryptographic SHA-256 Audit Log Exporter:** Download verifiable, tamper-evident audit logs of all queries, document uploads, and configuration changes for HIPAA/GDPR compliance audits.

#### View 9: Agentic Multi-Agent Orchestration Studio (`AgentStudioPanel` — Milestone 91)
- **🤖 Autonomous Prompt Launchpad:**
  - Multi-turn execution goal entry with step limit configuration ($1-10$ iterations).
  - Dynamic tool catalog selector toggling safe tools (`calculator`, `hybrid_search`, `document_reader`, `system_metrics`) and sensitive actions (`document_delete`, `tenant_prompt_update`, `api_key_revoke`).
- **🔄 Live Cyclic Execution Trace:**
  - Step-by-step visual trace cards with step indices, thoughts, tool inputs, and observation badges.
  - Final grounded synthesis card with total step count and duration telemetry.
- **🛡️ Human-in-the-Loop (HITL) Gate Modal (`<Portal>` Escaped):**
  - Traps sensitive tool calls before execution and renders an interactive approval drawer outside `ScrollSection` containing block.
  - Displays risk level badges (`low`, `high`, `critical`), tool parameters, and human operator feedback input.
  - Supports 1-click **Approve & Continue** and **Reject & Steer** actions via `POST /resume`.
- **⏪ Time-Travel Checkpoint Scrubber & Rollback:**
  - Timeline of immutable state snapshots loaded via `GET /history`.
  - Node indicators (`reasoner`, `hitl_gate`, `tool_executor`, `synthesizer`).
  - 1-click **Rollback to Here** restoring graph state and pruning subsequent steps via `POST /rollback`.

#### View 10: DSPy Declarative Prompt Optimization Studio (`PromptOptimizationPanel` — Milestone 92)
- **✨ Declarative Signatures & Modules:** Replaces static handcrafted prompts with programmatic DSPy Signatures (`Question -> Context -> Answer`).
- **🎯 Metric-Driven Optimization:** Automated teleprompter runs (`BootstrapFewShot` & `MIPROv2`) evaluating candidate few-shot exemplars against faithfulness and ground-truth validation scores.
- **⚡ Production Hot-Activation:** Versioned program persistence with 1-click activation and dynamic exemplar injection into runtime RAG queries.

#### View 11: Enterprise LLM Gateway & Smart Tool Economic Orchestrator (`GatewayPanel` — Milestones 93 & 105)
- **🔀 Multi-Provider Routing & Complexity Pre-Classification:** Unified gateway layer across OpenAI, Anthropic, Gemini, Groq, and local Ollama endpoints with dynamic task complexity pre-classification ($\le 0.65$ routes to cost-effective mid-tier models like Gemini 3.6 Flash / Claude 3.5 Haiku, while $> 0.65$ routes to frontier reasoning models).
- **📈 Counterfactual Arbitrage Ledger:** Real-time financial ledger tracking baseline frontier costs vs actual execution costs, displaying cumulative enterprise net dollar savings with `@number-flow/react` animated tickers and transaction ledgers.
- **⚡ Mid-Flight Escalation Decider & Circuit Breaking:** Autonomous mid-flight model elevation when agentic loops exceed depth thresholds ($\ge 3$ turns), cyclic tool loops are detected, or persistent errors occur, emitting streaming `model_escalation` SSE events with visual trace badges in Chat Studio.
- **🧪 Interactive Task Complexity Lab:** Tenant-isolated simulation sandbox for testing prompt routing decisions, confidence scores, and estimated arbitrage before production execution.
- **🔄 Dynamic Fallback Cascades:** Automated failover cascades on HTTP 429 rate limits or provider downtime.
- **💳 Virtual Tenant Budgets:** Hard/soft monthly and daily cost caps with configurable fallback behavior.

#### View 12: NVIDIA NeMo Guardrails & Safety Studio (`GuardrailsPanel` — Milestone 94)
- **🛡️ Colang Dialogue Steering:** Programmable `.co` flow definitions controlling dialogue direction and preventing off-topic scope drift.
- **⚡ Sub-20ms Fast-Path Input Rails:** Real-time heuristic scanning for DAN payloads, jailbreaks, and system extraction attempts.
- **🔍 Factual Grounding Output Rails:** Post-generation claim entailment scoring cross-referencing output against retrieved context chunks.

#### View 13: Durable Asynchronous Execution & Background AI Workflows (`WorkflowsPanel` — Milestone 95)
- **⚡ Step-Level Memoization:** Fault-tolerant execution of multi-step pipelines (vault bulk ingest, batch graph extraction, synthetic evaluation generation, bulk re-embedding). Completed step checkpoints replay in $<2\text{ms}$ with zero compute waste.
- **🔄 Resilient Exponential Backoff:** Automatic retries on transient errors with configurable concurrency controls.
- **📊 Interactive Visual DAG Timeline:** Directional execution graph visualizing step progress, retry attempts, execution time, and memoized state output.
- **🔍 Checkpoint Inspection Drawer:** Wrapped in `<Portal>` to escape containing blocks, displaying memoized JSON outputs and error traces.

#### View 14: 3D Vector Space Explorer (`VectorVisualizerPanel` — Milestone 82)
- **🪐 WebGL Point Cloud:** Interactive 3D visualization of high-dimensional document chunks reduced via PCA/UMAP.
- **🎯 Real-Time Query Raycasting:** Interactive inspection of document clusters, semantic centroids, and live query vector distances.

> **Implementation Reality Note (`/rag/app`):** The live client studio at [`src/app/rag/app/page.tsx`](../src/app/rag/app/page.tsx) currently mounts **13 active frontend tabs** (`OverviewPanel`, `ChatPanel`, `DocumentsPanel`, `SearchPanel`, `CachePanel`, `ConfigPanel`, `ApiKeysPanel`, `TeamPanel`, `VectorVisualizerPanel`, `WorkflowsPanel`, `IntegrationsPanel`, `GatewayPanel`, `GuardrailsPanel`). Views 16, 18, 21, 22, and 23 document active backend engine capabilities (`33` canonical batteries in `BatteryService`) with planned frontend panels (`EdgeSyncPanel`, `VoiceStudioPanel`, `ZkpAttestationPanel`, `IdentityFederationPanel`, `ContinuousTuningPanel` are not yet mounted in `/rag/app`); **View 15 (`FeatureStudioPanel` / M97), View 17 (`MultiCloudPanel` / M99), View 19 micro-enclave/mesh features, and View 20 (`VectorShardingPanel` / M117) were purged under the Zero-Toy Grounding Audit (ADRs 33, 35, 37–38)**, and there is no standalone `McpPanel.tsx` component (MCP configuration is surfaced via `DeveloperApiSection` and the `/v1/mcp/*` API + `@prat3010/retriever-mcp`).

#### View 15: Capability Studio & Autonomous FDE Metaprogrammer *(Purged in Zero-Toy Grounding Audit — ADR 33)*
- *(Retired in favor of static AST Hexagonal enforcement via `tests/test_architecture.py` and verified backend adapters.)*

#### View 16: Sovereign Edge SQLite & Offline-First Node Sync (`EdgeSyncPanel` — Milestone 98)
- **💾 Embedded Edge Hybrid Search:** Zero-daemon in-process SQLite 3 FTS5 BM25 search combined with binary float32 vector BLOBs executing in $<2\text{ms}$.
- **📦 1-Click Standalone Database Export:** Direct generation of standalone `.sqlite` bundles with SHA-256 state checksums and Lamport LWW offline mutation reconciler.

#### View 17: Distributed Multi-Cloud Failover *(Purged — Superseded by Single-Region PgVector Core)*
- *(Removed during Zero-Toy Grounding Audit: `MultiCloudClusterNodeDb` / `multicloud` frontend panel and enclave/mesh simulations were retired in favor of reliable single-region Oracle VPS PostgreSQL + pgvector execution.)*

#### View 18: Sovereign Edge Voice & WebRTC Neural Synthesis (`VoiceStudioPanel` — Milestone 100)
- **🎙️ Full-Duplex WebRTC Voice Deck:** Bidirectional conversational speech with zero third-party cloud audio egress, preserving strict HIPAA/GDPR data sovereignty.
- **🎯 RMS Energy & ZCR VAD Endpointing:** Real-time mathematical speech boundary detection, local Whisper ASR, streaming neural TTS with sub-250ms TTFAB, animated 16-bar frequency visualizer, and turn latency ledger.

#### View 19: Universal MCP Server (Backend `/v1/mcp/*` & `packages/retriever-mcp` — Milestones 103, 106)
- **🔌 Model Context Protocol Discovery & Invocation:** Standard JSON-RPC 2.0 / REST MCP server exposing platform battery tools via `/v1/mcp/tools`, `/v1/mcp/call`, and `packages/retriever-mcp`. *(Distributed Tool Mesh and scale-to-zero Micro-Enclave features were purged in the Zero-Toy Grounding Audit; no standalone `McpPanel.tsx` exists in `/rag/app`.)*

#### View 20: Decentralized Multi-Tenant Vector Sharding *(Purged in Zero-Toy Grounding Audit — Milestone 117 Retired)*
- *(Removed during Zero-Toy Grounding Audit in favor of unified PostgreSQL 16 + `pgvector` HNSW indexes with database-level Row-Level Security across single-region multi-tenant tables.)*

#### View 21: Zero-Knowledge Proof (ZKP) Vector Attestation & Verifiable Grounding (`ZkpAttestationPanel` — Milestone 118)
- **👑 Merkle Tree Explorer:** Real-time visual DAG inspector for tenant documents, displaying root commitments ($R_{\text{doc}}$), leaf node commitments ($h_i$), depth metrics, and sub-millisecond inclusion paths ($\pi_i$).
- **🛡️ Live Zero-Knowledge Verifier:** Interactive verification sandbox validating Ed25519 digital signatures, turn query/response SHA-256 hashes, cosine similarity thresholds, and Merkle tree root mathematical equivalence without disclosing underlying confidential chunk text.
- **📜 Compliance Audit Ledger:** Verifiable cryptographic attestation token ledger with 1-click JSON certificate export for enterprise HIPAA, GDPR, and algorithmic accountability audits.

#### View 22: Enterprise Identity Federation & Role-Based Vector Access Control (`IdentityFederationPanel` — Milestone 119)
- **🏢 SAML 2.0 Identity Provider Federation:** Enterprise IdP integration cockpit (Okta, Microsoft Entra ID / Azure AD, Google Workspace) supporting SP entity ID configuration, Single Sign-On ACS endpoints, X.509 cryptographic certificate verification, and dynamic SP metadata XML download.
- **🔄 RFC 7643 / 7644 SCIM 2.0 Directory Sync:** Stateful directory synchronization engine providing bearer-token authentication, User & Group schema parsing, complex attribute filtering, and dynamic user provision/deprovision tracking.
- **🛡️ Pre-Retrieval RB-VAC Simulator:** Interactive mathematical access control simulator verifying set intersection ($C_{\text{chunk}} \cap G_{\text{user}} \neq \emptyset$) and visual telemetry logging of chunks pruned before LLM context synthesis.
- *Full specification documented in [PRD 40: Enterprise Identity Federation & RB-VAC](40_Enterprise_Identity_Federation_and_RBVAC_PRD.md).*

#### View 23: Continuous DPO / ORPO Model Preference Tuning (`ContinuousTuningPanel` — Milestone 120)
- **📚 Preference Dataset Curator:** Pairwise dataset buffer $(x, y_w, y_l)$ harvested from live user chat interactions (👍/👎), ratings, and explicit corrections with prompt deduplication and buffer threshold auto-dispatch.
- **⚙️ Continuous Fine-Tuning Jobs & Convergence:** Visual state machine (`COLLECTING` $\to$ `QUEUED` $\to$ `TRAINING` $\to$ `EVALUATING` $\to$ `COMPLETED`) with epoch loss table tracking Bradley-Terry reward margins, odds ratios, and automated evaluation gate checks ($\ge 75\%$ validation accuracy).
- **🎯 LoRA Adapter Governance & Hot Rollback:** Parameter-efficient LoRA adapter registry with zero-downtime hot promotion and 1-click atomic rollback to prior checkpoints.
- **🔬 Real-Time DPO / ORPO Math Simulator:** Interactive parameter sliders for temperature $\beta$, ORPO weight $\lambda$, and token probabilities with live mathematical computation of implicit rewards, reward margin, and monolithic ORPO loss.
- **Signed Merkle Attestation (`M118`):** Vector grounding & Ed25519 attestation specs updated; legacy DPO/ORPO tuning (`M120`) retired under Remediation `R2.6`.

---

## 5. Hybrid LLM Key & Billing Strategy

To give subscribers flexibility, Retriever SaaS supports two operational billing modes:

1. **Managed Platform Credits (Default):**
   - Platform provides LLM inference (Gemini 3.6 Flash, Llama 3.3 70B, GPT-4o, Claude 3.5 Sonnet).
   - Queries are capped per subscription tier (Starter: 1,000/mo, Pro: 5,000/mo, Business: 20,000/mo).
2. **BYOK (Bring Your Own Key) Uncapped Mode:**
   - Subscribers can enter their own API key (Gemini, OpenAI, or Anthropic) in workspace settings.
   - Keys are encrypted server-side using **AES-256-GCM** before persistence and never exposed in client bundles or log outputs.
   - When BYOK is enabled, query usage does NOT count against monthly platform query quotas, unlocking uncapped inference.
3. **Multi-Currency Geo-IP Checkout & Webhook Engine:**
   - Detects user region via Vercel headers (`x-vercel-ip-country`) to dynamically select **INR (₹)** or **USD ($)** pricing.
   - Subscriptions and paywall status are synchronized asynchronously via Razorpay webhooks directly updating `rag_subscriptions`.

---

## 6. Architecture, Database Schema & Security Guardrails

### Architectural & Security Boundaries
1. **API Gateway Scoping:** The Next.js web application interacts exclusively with the FastAPI `retriever` engine via HTTPS and Server-Sent Events (SSE) using the `RetrieverClient` adapter (`src/lib/rag-client.ts`).
2. **Multi-Tenancy Isolation:** The backend strictly enforces `tenant_id` scoping across all PostgreSQL database queries and pgvector indices. Direct client-side vector database queries are prohibited.
3. **Audit Log Verifiability:** Cryptographic SHA-256 hash chains (`entry_hash = HASH(previous_hash + payload)`) guarantee tamper-evident audit trails for regulatory compliance (GDPR/HIPAA).

### Database Schema Readiness
- **Supabase Core Tables & RLS (Active Migration: `20260814000000_rag_tenants_and_members.sql`):**
  - `clients`: Central user profiles (email, name, company, tax ID).
  - `rag_tenants`: SaaS workspace records (`tenant_id`, `client_id`, `name`, `plan_tier`, `is_active`).
  - `rag_tenant_members`: Team membership mapping (`tenant_id`, `user_id`, `email`, `role`). Row-Level Security policies active.
  - `rag_subscriptions`: Razorpay subscription state (`tenant_id`, `plan_tier`, `current_period_end`, `razorpay_subscription_id`).

- **Retriever Engine Tables (PostgreSQL / pgvector):**
  - `documents` & `document_chunks`: Stored chunks with pgvector embeddings (768-dim).
  - `semantic_cache`: Sub-50ms vector query cache.
  - `graph_triples`: Knowledge graph triples for GraphRAG traversal (`Subject ➔ Predicate ➔ Object`).
  - `eval_datasets`, `eval_questions`, `eval_runs`: Ragas & DeepEval evaluation test benchmarks.
  - `chat_message_feedback`: Thumbs up/down feedback log.
  - `audit_logs`: SHA-256 tamper-evident compliance audit chain (`entry_hash`, `previous_hash`).

---

## 7. Verification & Implementation Roadmap

| Phase | Description | Deliverables | Status |
|-------|-------------|--------------|--------|
| **Phase 1** | Architecture & PRD Alignment | Master PRD (`docs/24_RAG_App_Studio_PRD.md`) & Dependency Mapping | ✅ Complete |
| **Phase 2** | App Shell & Workspace Switcher | Revamped `/rag/app` shell with 7-view left sidebar, topbar switcher, and trial banner | ✅ Complete |
| **Phase 3** | Core & Advanced Sub-Views | Implementation of all 7 sub-views (Overview, Chat, Knowledge+Graph, Search+Eval, Cache, Widget, Team+Audit) | ✅ Complete |
| **Phase 4** | Subscription & Trial Integration | 7-day trial countdown engine & Razorpay soft paywall lockout | ✅ Complete |
| **Phase 5** | End-to-End Verification | Build verification, contract audits, unit tests, and final certification | ✅ Complete |
| **Phase 6** | Commercial Plumbing & Key Issuance | Razorpay subscription webhooks (`subscription.charged`, `activated`, `halted`), HMAC verification, dual-database provisioning to Oracle Cloud engine, and scoped API key issuance (`ret_live_...`) | ✅ Complete |
| **Phase 7** | Onboarding UX & Marketing Overhaul | Progressive disclosure (Core Essentials vs Advanced Batteries across 33 Canonical Platform Batteries), Quick Launch 3-step modal (`QuickLaunchWizardModal`), API Keys & SDKs panel, outcome-first hero copy, segmented personas section, and live dogfooding chat widget | ✅ Complete |
| **Phase 8** | AI Persona & Governance Policy Lock | Tenant-level Master System Prompt editing via `GET/PUT /v1/tenants/{id}/prompts/default`, Enterprise Governance Policy Lock (`is_locked: bool`) toggleable by cluster admins, 4 one-click persona presets, and locked alert banner | ✅ Complete |

---

### 7.1 Commercial Subscription & Onboarding Architecture (V2.3)

```
[Buyer on /rag or /rag/app]
        │
        ├─ Free Sandbox ──▶ Instant Access to /rag/app (7-Day Trial, no card required)
        │
        └─ Paid Plan (Starter / Pro / Business)
                 │
                 ▼
     [Razorpay Subscription Checkout]
                 │
                 ├─ Frontend Verification: POST /api/client/verify-razorpay-subscription
                 │   (HMAC SHA-256 signature check: payment_id|subscription_id)
                 │
                 └─ Asynchronous Webhook: POST /api/webhooks/razorpay
                     (Handles subscription.charged, activated, cancelled, halted)
                                 │
                                 ▼
                   [Database State Synchronization]
                   • rag_subscriptions (upsert with onConflict: tenant_id)
                   • rag_tenants.plan_tier (upgraded to pro/business)
                   • Oracle Cloud Retriever Engine (PATCH /v1/admin/tenants/{id})
                                 │
                                 ▼
                   [Instant Buyer Deliverables in Studio]
                   1. Sovereign pgvector tenant with PostgreSQL RLS
                   2. Scoped API Key (`ret_live_...`) for REST/SDK integration
                   3. Personalized 1-line script embed tag
                   4. Quick Launch 3-Step Wizard: Upload doc ➔ Test search ➔ Copy snippet
```

---

### 7.2 AI Persona & Enterprise Governance Policy Lock Architecture (Phase 8)

```mermaid
sequenceDiagram
    autonumber
    participant Tenant as Workspace Subscriber (/rag/app)
    participant Web as Next.js Web Application
    participant API as Retriever Engine (/v1/tenants)
    participant DB as PostgreSQL (prompt_templates)
    participant Admin as Cluster Administrator (Admin Studio)

    Note over Admin,DB: Central Administrative Policy Enforcement
    Admin->>API: PUT /v1/admin/prompts/default {tenantId, isLocked: true}
    API->>DB: UPDATE prompt_templates SET is_locked = true
    DB-->>Admin: 200 OK {"name": "default", "status": "updated"}

    Note over Tenant,DB: Workspace Loads AI Persona Studio
    Tenant->>Web: Opens AI Persona & Widget Studio
    Web->>API: GET /v1/tenants/{tenantId}/prompts/default
    API->>DB: SELECT content, is_locked FROM prompt_templates
    DB-->>API: {content, is_locked: true}
    API-->>Web: 200 OK {name, content, isLocked: true}
    Web->>Tenant: Renders "Centrally Managed Enterprise Policy Active" Banner & Disables Textarea

    Note over Tenant,DB: Unauthorized Tenant Override Prevented
    Tenant->>Web: Attempts unauthorized edit (bypass UI)
    Web->>API: PUT /v1/tenants/{tenantId}/prompts/default {content: "bypass"}
    API->>API: Validates existing.is_locked == True
    API-->>Web: 403 Forbidden ("Master system prompt is locked by cluster administrator policy.")
```

#### Curated Persona Presets
The AI Persona Studio surfaces 4 out-of-the-box behavioral presets:
1. **🛒 E-Commerce & Customer Care:** Empathetic, brand-safe, order status and returns aware.
2. **💻 Strict Technical Docs:** Precise, concise markdown syntax blocks, spec-adherent, zero hallucination.
3. **🎯 B2B Sales & Discovery:** Inquisitive, value-led, guides prospects toward booking a discovery demo.
4. **⚖️ Compliance & Legal:** Disclaimer-rich, risk-averse, precise regulatory guidance.

---

### 7.3 Progressive Disclosure & Quick Launch UX (Phase 7)

To eliminate cognitive overload for new subscribers, the SaaS Studio implements a two-tier navigation structure:
1. **5 Core Essentials (Default View):**
   - 📊 **Overview & Usage:** Consumption meters, trial countdown, token burn rate.
   - 📄 **Knowledge & Documents:** Chunk inspector, real-time vector ingestion.
   - 💬 **Chat Studio:** Interactive RAG testing playground with citation highlights.
   - ⚙️ **AI Persona & Widget:** Persona preset configurator & live side-by-side widget preview.
   - 🔑 **API Keys & SDK:** Scoped tenant keys (`ret_live_...`) with Python/TypeScript snippets.
2. **Advanced Batteries (Toggleable Accordion):**
   - Visualizes and links to the 33 canonical engine batteries (RLM REPL Studio, GraphRAG Topology, ZKP Grounding, NeMo Guardrails, Durable Workflows, etc.).
3. **🚀 Quick Launch Wizard (`QuickLaunchWizardModal`):**
   - 3-step modal auto-triggered post-onboarding: Upload sample file $\to$ Run query test $\to$ Copy embed tag.

---

## **Related Architecture & Cross-References**

- [RAG Lab Showcase Overview](playbooks/rag-lab.md)
- [Scoping Lab Dogfooding Tenant (`prateeq_scoping`)](25_SOTA_Scoping_Engine_PRD.md)
- [Client Workspace & RAG Studio Auth](archive/CLIENT_DASHBOARD_ROADMAP.md)
- [SaaS Plan Subscriptions](14_Razorpay_Payments_and_Invoicing.md)
- [Multi-Tenant Isolation & RLS](16_Security_and_Privacy.md)
- [Master Roadmap (Phases B, D, G)](archive/UNIFIED_MASTER_ROADMAP.md)
- [Architecture Node: SaaS Studio](architecture_nodes/Route_rag_app.md)
- [Architecture Node: RAG Client SDK](architecture_nodes/Lib_rag_client.md)
- [Architecture Node: /v1/tenants/{tenantId}/chat/completions](architecture_nodes/Retriever_API_v1_chat.md)
- [Architecture Node: Tenants Schema](architecture_nodes/Schema_rag_tenants.md)