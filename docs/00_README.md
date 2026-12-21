# **00. Documentation Directory Guide**

Welcome to the canonical documentation directory for **Prateek Sharma's Engineering Platform & Adaptive Portfolio (`prateeq.in`)**.

This folder houses the living architecture specifications, Product Requirements Documents (PRDs), ADRs, commercial playbooks, and operational runbooks. Completed milestone roadmaps and point-in-time audits are preserved in [`archive/`](archive/), while genuinely unbuilt work across all ecosystem repos lives in [`../../Prateek_Ecosystem_Vault/BACKLOG.md`](../../Prateek_Ecosystem_Vault/BACKLOG.md).

---

## **1. Master Index, Architecture & Decisions**

| Document | Scope & Purpose |
| :--- | :--- |
| [00_ARCHITECTURE_INDEX.md](00_ARCHITECTURE_INDEX.md) | AST-generated index of all live system architecture nodes and API endpoints |
| [ARCHITECTURE_DEPENDENCY_MAP.md](ARCHITECTURE_DEPENDENCY_MAP.md) | Component-to-data dependency matrix across Data, Web App, PDF, and CMS layers |
| [AUTHENTICATION_ARCHITECTURE.md](AUTHENTICATION_ARCHITECTURE.md) | Universal Auth Blueprint: Google OAuth PKCE, Email+Password, `/auth/confirm`, Safari ITP dual storage & Retriever connection |
| [99_DECISIONS.md](99_DECISIONS.md) | Architecture Decision Records (ADRs 01–63) |
| [LEARNINGS.md](LEARNINGS.md) | Episodic memory bank and framework failure postmortems |
| [../ROADMAP.md](../ROADMAP.md) | Repo-root milestone summary (`M86–M130+`) |
| [MASTER_ARCHITECTURE_MAP.canvas](MASTER_ARCHITECTURE_MAP.canvas) | Interactive 8-Tier Master Architecture Canvas (see also Commerce, RAG & Outreach canvases) |

---

## **2. Core System Specifications (`01`–`23`) & Section Specs**

* **Vision & Adaptive UX:**
  * [01_Vision_and_Philosophy.md](01_Vision_and_Philosophy.md) • [03_Product_Goals_Objectives_and_Success_Metrics.md](03_Product_Goals_Objectives_and_Success_Metrics.md)
  * [04_Adaptive_Portfolio_Experience.md](04_Adaptive_Portfolio_Experience.md) • [05_User_Experience_and_Interaction_Design.md](05_User_Experience_and_Interaction_Design.md)
  * [06_Adaptive_Identity_System.md](06_Adaptive_Identity_System.md) • [07_Content_Strategy.md](07_Content_Strategy.md) • [08_Information_Architecture.md](08_Information_Architecture.md)
* **Architecture & Operations:**
  * [10_Content_Platform_Architecture.md](10_Content_Platform_Architecture.md) • [11_Content_Management_System.md](11_Content_Management_System.md)
  * [12_AI_Integration_Strategy.md](12_AI_Integration_Strategy.md) • [13_Telemetry_and_Analytics.md](13_Telemetry_and_Analytics.md)
  * [14_Razorpay_Payments_and_Invoicing.md](14_Razorpay_Payments_and_Invoicing.md) • [15_Performance_and_Accessibility.md](15_Performance_and_Accessibility.md)
  * [16_Security_and_Privacy.md](16_Security_and_Privacy.md) • [17_SEO_Strategy.md](17_SEO_Strategy.md)
  * [18_Codebase_Modernization_and_Refactoring.md](18_Codebase_Modernization_and_Refactoring.md) • [19_Testing_and_Quality_Assurance.md](19_Testing_and_Quality_Assurance.md)
  * [20_Deployment_Strategy.md](20_Deployment_Strategy.md) • [23_Glossary.md](23_Glossary.md)
* **Section Specifications:** [`09_Section_Specifications/README.md`](09_Section_Specifications/README.md) (Hero through Retriever Product Landing; `07_Pricing.md` retained as removed historical reference).

---

## **3. Product Requirements Documents (PRDs)**

| PRD | Title | Key Platform Capability |
| :---: | :--- | :--- |
| **24** | [24_RAG_App_Studio_PRD.md](24_RAG_App_Studio_PRD.md) | RAG SaaS Studio (`/rag/app`), Document Library, Citations & Embed Customizer |
| **25** | [25_SOTA_Scoping_Engine_PRD.md](25_SOTA_Scoping_Engine_PRD.md) | CPQ Scoping Lab (`/scoping`), Cart Drawer, Algorithmic Pricing & RFP Parser |
| **26** | [26_Autonomous_Outreach_Engine_PRD.md](26_Autonomous_Outreach_Engine_PRD.md) | Lead prospecting, ICP scoring, `/admin` review queue & Resend dispatch |
| **27** | [27_Client_Workspace_and_Escrow_Ledger_PRD.md](27_Client_Workspace_and_Escrow_Ledger_PRD.md) | Client Portal (`/dashboard`), 50% escrow billing, Razorpay orders & SHA-256 SOWs |
| **28** | [28_Automated_AI_Blogging_Engine_PRD.md](28_Automated_AI_Blogging_Engine_PRD.md) | Automated technical blog generation, Markdown publishing & RSS syndication |
| **29** | [29_Commercial_PDF_Generation_Engine_PRD.md](29_Commercial_PDF_Generation_Engine_PRD.md) | `@react-pdf/renderer` commercial PDF suite (Scoping Briefs, Invoices, Agreements) |
| **30** | [30_Interactive_Diagnostics_Terminal_PRD.md](30_Interactive_Diagnostics_Terminal_PRD.md) | Interactive diagnostics terminal (`/terminal`), QR billing & hacker CLI |
| **31** | [31_Synchronizer_CMS_and_Local_Control_Plane_PRD.md](31_Synchronizer_CMS_and_Local_Control_Plane_PRD.md) | Local Streamlit control plane (`scripts/synchronizer.py`) |
| **32** | [32_Universal_Model_Context_Protocol_PRD.md](32_Universal_Model_Context_Protocol_PRD.md) | Universal Model Context Protocol (MCP) Server (SSE + JSON-RPC 2.0) |
| **33** | [33_Empirical_Load_Benchmarking_and_Production_Stress_Testing_PRD.md](33_Empirical_Load_Benchmarking_and_Production_Stress_Testing_PRD.md) | Empirical load benchmarks & `/rag/benchmarks` showcase |
| **34** | [34_Multimodal_Vision_GraphRAG_and_Schematic_Ingestion_PRD.md](34_Multimodal_Vision_GraphRAG_and_Schematic_Ingestion_PRD.md) | Architectural schematic extraction, bounding boxes & visual lightbox |
| **40** | [40_Enterprise_Identity_Federation_and_RBVAC_PRD.md](40_Enterprise_Identity_Federation_and_RBVAC_PRD.md) | SAML 2.0 / SCIM 2.0 directory sync & pre-retrieval RB-VAC |
| **45** | [45_Enterprise_SaaS_Connectors_and_ACL_Inheritance_PRD.md](45_Enterprise_SaaS_Connectors_and_ACL_Inheritance_PRD.md) | Google Drive, Notion, Confluence, Jira, M365 delta crawlers & JSONB ACL filtering |
| **46** | [46_Visual_DAG_Workflow_Canvas_PRD.md](46_Visual_DAG_Workflow_Canvas_PRD.md) | Visual DAG Workflow Canvas & Kahn's cycle detection |
| **48** | [48_The_Playground_Universal_Creation_Showcase_PRD.md](48_The_Playground_Universal_Creation_Showcase_PRD.md) | The Playground showcase & [Commerce Infrastructure](specs/PRD_PLAYGROUND_COMMERCE.md) |

---

## **4. Commercial, Playbooks & Runbooks**

* **Commercial (`docs/commercial/`):**
  * [HIGH_TICKET_COMMERCIAL_PLAYBOOK.md](commercial/HIGH_TICKET_COMMERCIAL_PLAYBOOK.md) • [REVENUE_EXECUTION_PLAN.md](commercial/REVENUE_EXECUTION_PLAN.md)
  * [PRATEEQ_ENGINEERING_CATALOG_SOW_KNOWLEDGE.md](commercial/PRATEEQ_ENGINEERING_CATALOG_SOW_KNOWLEDGE.md) • [MIDDLEMAN_PARTNERSHIP_AGREEMENT.md](commercial/MIDDLEMAN_PARTNERSHIP_AGREEMENT.md)
* **Playbooks (`docs/playbooks/`):**
  * [BRAND_TONE_GUIDELINES.md](playbooks/BRAND_TONE_GUIDELINES.md) • [BLOG_DEEP_LINKING_MAP.md](playbooks/BLOG_DEEP_LINKING_MAP.md)
  * [DEMO_PLAYBOOK_AND_SHOWCASE_GUIDE.md](playbooks/DEMO_PLAYBOOK_AND_SHOWCASE_GUIDE.md) • [rag-lab.md](playbooks/rag-lab.md)
* **Runbooks (`docs/runbooks/`):**
  * [RUNBOOK_PLAYGROUND_ADD_ITEM.md](runbooks/RUNBOOK_PLAYGROUND_ADD_ITEM.md) • [RUNBOOK_DATABASE_MIGRATION.md](runbooks/RUNBOOK_DATABASE_MIGRATION.md)
  * [RUNBOOK_NEW_API_ENDPOINT.md](runbooks/RUNBOOK_NEW_API_ENDPOINT.md) • [RUNBOOK_NEW_CPQ_FEATURE_OR_ENGINE.md](runbooks/RUNBOOK_NEW_CPQ_FEATURE_OR_ENGINE.md)
  * [RUNBOOK_RAG_TENANT_ONBOARDING.md](runbooks/RUNBOOK_RAG_TENANT_ONBOARDING.md) • [RUNBOOK_GUEST_RAG_PROXY.md](runbooks/RUNBOOK_GUEST_RAG_PROXY.md)

---

## **5. Open-Source Cognitive Core (`retriever`)**

* **Retriever Roadmap & Ops:** [`../../retriever/ROADMAP.md`](../../retriever/ROADMAP.md) • [`../../retriever/docs/operations/LEAN_MODE.md`](../../retriever/docs/operations/LEAN_MODE.md) • [`../../retriever/CONTRIBUTING.md`](../../retriever/CONTRIBUTING.md)
* **Security Whitepaper:** [`../../retriever/docs/security/ENTERPRISE_RAG_SECURITY_WHITEPAPER.md`](../../retriever/docs/security/ENTERPRISE_RAG_SECURITY_WHITEPAPER.md)

---

## **6. Archive (`docs/archive/`)**

Completed roadmaps, superseded discovery docs, and point-in-time audits:
* [archive/UNIFIED_MASTER_ROADMAP.md](archive/UNIFIED_MASTER_ROADMAP.md) (historical M1–M129 ledger)
* [archive/CLIENT_DASHBOARD_ROADMAP.md](archive/CLIENT_DASHBOARD_ROADMAP.md) • [archive/AI_OUTREACH_AGENT_ROADMAP.md](archive/AI_OUTREACH_AGENT_ROADMAP.md) • [archive/AUTOMATED_AI_BLOGGING_ROADMAP.md](archive/AUTOMATED_AI_BLOGGING_ROADMAP.md) • [archive/SCOPING_COPILOT_SOTA_ROADMAP.md](archive/SCOPING_COPILOT_SOTA_ROADMAP.md) • [archive/21_Future_Roadmap.md](archive/21_Future_Roadmap.md)
* [archive/SCOPING_AUDIT_ROADMAP_COMPLETED.md](archive/SCOPING_AUDIT_ROADMAP_COMPLETED.md) • [archive/MASTER_CODEBASE_AUDIT_CHECKLIST.md](archive/MASTER_CODEBASE_AUDIT_CHECKLIST.md)
* [archive/audits/account_observability_flow_audit.md](archive/audits/account_observability_flow_audit.md) • [archive/audits/scoping_dual_audience_trust_brief_2026-12-08.md](archive/audits/scoping_dual_audience_trust_brief_2026-12-08.md)
* [archive/00_EXECUTIVE_SUMMARY.md](archive/00_EXECUTIVE_SUMMARY.md) • [archive/02_Existing_Product_Analysis_and_Discovery.md](archive/02_Existing_Product_Analysis_and_Discovery.md) • [archive/14_Engineering_Architecture.md](archive/14_Engineering_Architecture.md) • [archive/22_Implementation_Guidelines_for_AI_Agents.md](archive/22_Implementation_Guidelines_for_AI_Agents.md)
