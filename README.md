# Prateek Sharma's Portfolio

A highly interactive, storyteller-driven personal portfolio website designed with a custom **premium card / cyber-noir visual aesthetic**. Features include responsive layouts, dynamic paper texture overlays, smooth scrolling, custom cursor trails, a live 3D skyline theme transition, and hands-free hand gesture scrolling.

## 🚀 Tech Stack

- **Framework:** Next.js 16 (App Router) & React 19
- **Logic & Types:** TypeScript
- **Styling:** CSS Modules & global unified card theme system (with fallback variables)
- **Database / Analytics:** Supabase (portfolio content storage + custom telemetry logging via Next.js Proxy) & Vercel Web Analytics / Speed Insights
- **Contact Service:** Resend Email API
- **Animations & Micro-Interactions:** Framer Motion, Lenis smooth scroll, `@number-flow/react` (odometer price tickers), `canvas-confetti` (brief submission explosions), `sonner` (theme-aware toasts), and MediaPipe Hands API (loaded dynamically)
- **3D & Visual Effects:** Three.js (Pizza Rat) and SVG filter distortions

---

## 🌐 Application Routes

| Route | Description |
|-------|-------------|
| `/` | Home page — all portfolio sections (hero, about, skills, projects, resume, blog, contact) |
| `/terminal` | Interactive diagnostics terminal console (supports commands like `git-info`, `qrcode`, `projects`, `system`, `analytics`) |
| `/scoping` | Project Scoping Lab & Instant Quote wizard page (deep-linkable via `?engine=landing\|multipage\|saas` or `?goal=<archetype id>`) |
| `/dashboard` | Client Workspace Dashboard (Google OAuth profile confirmation, active project scopes, interactive feature customizer, zero-secret onboarding checklist, milestone progress tracker, invoice ledger, project messages, project file uploads, PDF proposal exporter, and direct scope confirmation CTA) |
| `/admin` | Master Admin Control Center (Google OAuth auth gate, Autonomous Outreach queue, client scopes & ledgers, signed-up accounts, RAG subscribers, project messages, promo codes) |
| `/analytics` | Visitor analytics dashboard |
| `/rag` | Retriever AI SaaS Product Landing Page — Hero, live mini-RAG sandbox, feature grid, 1-line embed snippet, and dynamic Geo-IP pricing (INR vs. USD) |
| `/rag/app` | Login-required SaaS App Studio Workspace — Chat Studio, Document Library, Search Inspector, Embed Configurator, Vector Sharding, ZKP Verifiable Grounding, Enterprise Identity Federation & RB-VAC, Continuous DPO / ORPO Tuning, and role-gated admin link |
| `/rag/login` | RAG SaaS login / authentication page |
| `/blog` | Blog listing page |
| `/blog/[slug]` | Individual blog post page |
| `/privacy` | Privacy policy page |
| `/Middleman_Partnership_Agreement.pdf` | Server-rendered Sales Partner Agreement PDF (follows the visitor's active azure/noir theme) |

The client-side commercial PDFs (Scoping Brief, Services & Pricing Guide, Sales Partner Agreement) are brand-themed: they follow the visitor's azure/noir theme and embed the site's brand fonts (Playfair Display / Lora / JetBrains Mono in `public/fonts/`) plus the gremlin logo mark via `src/components/pdf/` (`pdfTheme.ts`, `PdfBrandHeader.tsx`, `PdfGremlinLogo.tsx`, `PdfFooter.tsx`). The `/scoping` intake submission renders the same branded Scoping Brief client-side and attaches it as a PDF to the `/api/contact` notification email via `generateQuestionnairePDFBase64()` in `src/utils/pdfGenerator.ts`.

### API Routes

| Endpoint | Methods | Description |
|----------|---------|-------------|
| `/api/skills` | GET | List all skills |
| `/api/skills/[id]` | GET, PUT, DELETE | Manage a single skill |
| `/api/projects` | GET | List all projects |
| `/api/projects/[slug]` | GET, PUT, DELETE | Manage a single project |
| `/api/certificates` | GET | List all certificates |
| `/api/certificates/[id]` | GET, PUT, DELETE | Manage a single certificate |
| `/api/profile` | GET | Get resume profile |
| `/api/git-log` | GET | Read generated commit log |
| `/api/analytics-summary` | GET | Aggregated visitor stats |
| `/api/contact` | POST | Send contact form email |
| `/api/terminal/qrcode` | GET | Generate ASCII / PNG QR code for terminal |
| `/api/terminal/ai-chat` | POST | Stream the portfolio AI Twin reply from Retriever (SSE; `stream: false` returns JSON) |
| `/api/client/save-scope` | POST | Upsert client scope with Zod validation (requires Supabase `Bearer` session token) |
| `/api/client/get-scopes` | GET | List scopes for the verified session email (requires Supabase `Bearer` session token) |
| `/api/client/delete-scope` | DELETE | Delete draft/unpaid scope (session-gated) |
| `/api/client/copilot` | POST | Grounded AI copilot querying client's Retriever RAG tenant (`scopeCode` selectable for multi-scope clients; dynamic `40/30/30` vs `50/50` fallback; 40s budget) |
| `/api/client/change-orders` | GET, POST, PATCH | Submit, list, approve, or settle Phase 2 Change Orders (both standard engines & Quick Service modules) |
| `/api/messages` | GET, POST, PATCH | Session-gated client↔operator project messages; role derived from the verified token (`?all=true` is admin-only) |
| `/api/events` | GET, POST | Session-gated build log; clients read visible entries, admins post entries and trigger immediate `milestone_email`-gated client alerts |
| `/api/milestone-approvals` | GET, POST | Session-gated milestone sign-off; dispatches admin alert on approval and never mutates payment flags |
| `/api/notification-preferences` | GET, PUT | Session-gated email toggles for project messages, milestone changes, and the Friday digest |
| `/api/files` | GET, POST, PUT | Session-gated project file registry; signed upload/download URLs (`project-files` bucket) and `PUT` email alerts to admin/client |
| `/api/client/intake-draft` | POST | Save unauthenticated scoping draft to intake_leads with Zod validation |
| `/api/client/create-razorpay-order` | POST | Initiate scope deposit Razorpay order (50%/40% milestone deposit, or 100% flat FDE diagnosis fee) |
| `/api/client/verify-razorpay-payment`| POST | Verify Razorpay payment signature and return `202`; the signed webhook is the sole authority that marks the ledger paid |
| `/api/client/create-razorpay-subscription` | POST | Initiate RAG SaaS recurring subscription |
| `/api/client/create-razorpay-invoice` | POST | Generate GST Razorpay invoice (`email_notify: 0`) and send Resend invoice email with hosted payment URL |
| `/api/client/get-invoices` | GET | Retrieve itemized invoice ledger for client |
| `/api/client/collaborators` | GET, POST, DELETE | Session-gated scope collaborator invites and access management |
| `/api/client/qa-revisions` | GET, POST, PATCH | Session-gated staging QA revision rounds (`open` / `in_progress` / `fixed` / `verified`) |
| `/api/client/request-quote-refresh` | POST | Session-gated request to refresh an expired quote |
| `/api/client/playground-licenses` | GET, POST | Session-gated Playground order licenses (`GET`) and GitHub repo collaborator invites (`POST`) |
| `/api/rag/invite` | POST | Dispatch team member invitation email |
| `/api/rag/members` | GET, DELETE | Manage RAG tenant team memberships |
| `/api/rag/telemetry` | GET | Fetch real-time RAG usage telemetry & cache stats |
| `/api/rag/guest/[...path]` | POST | Server-side guest proxy for read-only chat/session/search; injects the guest tenant key, rate-limits, and streams SSE |
| `/api/webhooks/razorpay` | POST | Verify webhook signature and process payment/subscription events |
| `/api/revalidate` | POST, GET | Purge Next.js cache (requires `SYNC_API_KEY`) |
| `/api/cron/warmup` | POST, GET | Warm Retriever embedding/vector/Redis pools and generation path (requires `CRON_SECRET`; returns `200` only when every configured tenant is warm, `503` on any failure or when none are configured) |
| `/api/cron/weekly-digest` | GET | Friday written digest for clients with a settled deposit; honors `digest_email`, logs to `email_logs`, requires `CRON_SECRET` |
| `/api/cron/lifecycle-checks` | GET, POST | Daily `10:00 UTC` cron auditing overdue invoices and expiring/expired trials; sends deduped Resend reminders (`email_logs`) and admin summary, requires `CRON_SECRET` |
| `/api/scoping/chat` | POST | Stream live Retriever tokens for the scoping copilot with a local blueprint fallback |
| `/api/scoping/session` | POST | Scoping copilot session creation |
| `/api/scoping/parse-intent` | POST | AI intent classification for scoping copilot |
| `/api/scoping/parse-rfp` | POST | AI extraction of scope from uploaded RFP documents (PDF, DOCX, Markdown, or plain text) |
| `/api/scoping/estimate-timeline` | POST | Deterministic scope timeline estimate (always flagged `isFallback: true` / deterministic model) |
| `/api/scoping/validate-promo` | POST | Validate promotional discount codes |
| `/api/admin/allot-scope` | POST | Admin-assisted scope allotment to a client account (rejects signed/paid scopes) |
| `/api/admin/promo-codes` | GET, POST, PATCH | Admin-only promo code management (create, edit, activate/deactivate; no hard delete) |
| `/api/admin/accounts` | GET | Admin-only view of signed-up accounts merged with client profiles and project scopes |
| `/api/rag/tenant` | GET, POST | Manage RAG tenant workspace configuration |
| `/api/rag/admin-subscribers` | GET | Admin-only workspace subscriber roster (paid / trial / expired) |
| `/api/outreach/prospect` | POST | Generate AI outreach prospect leads |
| `/api/outreach/get-leads` | GET | Retrieve stored outreach leads |
| `/api/outreach/dispatch` | POST | Dispatch approved outreach messages |
| `/api/blog/publish` | POST | Publish draft blog post (requires `SYNC_API_KEY`) |
| `/api/terminal/query` | POST | Process terminal diagnostic queries |
| `/api/terminal/snake-leaderboard` | GET, POST | Terminal snake game high score leaderboard |

---

## 🛠️ Getting Started

### 1. Environment Setup

Create a `.env.local` file in the root directory and add the following keys:

```env
# Supabase (Analytics + Portfolio Data)
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key

# Contact Form
RESEND_API_KEY=your_resend_api_key
CONTACT_EMAIL_TO=your_recipient_email

# Google reCAPTCHA v3 (spam protection on contact form)
NEXT_PUBLIC_RECAPTCHA_SITE_KEY=your_recaptcha_site_key
RECAPTCHA_SECRET_KEY=your_recaptcha_secret_key

# Gemini AI (for local Synchronizer engine)
GEMINI_API_KEY=your_gemini_api_key

# Shared secret for synchronizer / API route writes (any string)
SYNC_API_KEY=your_sync_api_key

# Shared secret for the external Retriever warm-up canary
# Add the same value as a GitHub Actions repository secret named CRON_SECRET.
# The primary five-minute warm-up runs from the systemd timer on the Oracle VM.
CRON_SECRET=your_cron_secret

# Retriever cognitive engine (server-side)
RETRIEVER_API_URL=https://rag.prateeq.in
# Live scoping copilot. If any of these are absent, /api/scoping/chat
# uses the deterministic local blueprint engine instead.
RETRIEVER_SCOPING_TENANT_ID=your_scoping_tenant_id
RETRIEVER_SCOPING_API_KEY=your_scoping_api_key
RETRIEVER_SCOPING_USER_ID=your_scoping_user_id
# Guest RAG proxy. Dedicated credentials are recommended; if omitted, the
# scoping credentials above are used. Never expose either key to the browser.
RETRIEVER_GUEST_TENANT_ID=your_guest_tenant_id
RETRIEVER_GUEST_API_KEY=your_guest_api_key
# Optional: UUID of a dedicated user row in the guest tenant. When omitted,
# RETRIEVER_SCOPING_USER_ID is reused.
RETRIEVER_GUEST_USER_ID=your_guest_user_id
# Warm-up targets
RETRIEVER_PORTFOLIO_TENANT_ID=your_portfolio_tenant_id
RETRIEVER_PORTFOLIO_API_KEY=your_portfolio_api_key

# AES-256-GCM key (base64, 32 bytes) used to encrypt RAG workspace API keys at rest.
# Generate with: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
RAG_KEY_ENCRYPTION_KEY=your_base64_32_byte_key

# Optional GitHub Token (to avoid anonymous rate limit on status tracker)
GITHUB_TOKEN=your_github_token
```

### 2. Next.js Web App

Install dependencies and run the development server:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

> **First time setup:** Run the SQL from `supabase_schema.sql` in your Supabase dashboard SQL Editor (this creates all tables, indexes, and stored procedures for analytics aggregation), then seed data with `npm run db:seed`.
>
> **Existing project:** Apply files under `supabase/migrations/` in timestamp order through the Supabase MCP `apply_migration` tool (or the Supabase CLI), then verify with `npm run db:audit`. Do not run `supabase db push` unless the live migration history matches the local filenames.
> 
> **Backup/Pull live data:** If you edit data in the Supabase Dashboard directly, pull down live database entries and update local fallback JSON files by running `npm run db:backup`.

### 3. Local Synchronizer (Content-Management Helper)

The project includes a Streamlit-based local dashboard to manage resume details, upload certificates, sync GitHub repositories, update project photos, and write blog posts with Gemini AI assistance.

> 💡 **Offline Mode:** By default, saving changes commits to the Supabase database first and updates local JSON files only on success. Deletes are propagated to Supabase explicitly, generated AI payloads are validated before writes, local JSON/Markdown writes are atomic, certificate files are staged before being moved into public assets, and Git publishing only commits intended synchronizer paths. If you are developing offline or without a database connection, check the **Offline Mode (Local JSON Only)** toggle in the sidebar to bypass database writes and modify local files directly.

The synchronizer entry point is `scripts/synchronizer.py`. Tab-specific views and helper functions reside under `scripts/sync_tabs/`. Shared safety helpers live in `scripts/sync_supabase.py`, `scripts/sync_json.py`, `scripts/sync_validation.py`, `scripts/sync_assets.py`, and `scripts/sync_git.py`. Additionally, `scripts/oracle_ampere_grabber.py` provides an automated Oracle Cloud Ampere host capacity grabber with multi-channel alerts (Telegram, Discord, Resend Email).

The **🧾 Scoping Questionnaire** tab edits the `/scoping` wizard's config (base engine tiers, feature modules incl. `dependsOn` prerequisites, goal archetypes, brand asset tiers, care plans incl. SLA fields, timeline options) via editable grids, with validation before persistence and a reset-to-defaults button backed by `src/data/intakeQuestionnaireDefaults.json`. The **Middleman Agreement** manager shows the commission band schedule read-only from `src/data/commissionConfig.json` (via `src/lib/commission.ts`) instead of free-text tier inputs, and exposes editable agreement prose with a reset-to-defaults button.

#### Run the Synchronizer:

```bash
# Install Python dependencies
pip install streamlit pillow

# Run the local server
npm run cms
```

---

## 🧪 Running Tests

The project uses [Vitest](https://vitest.dev/) with React Testing Library for unit and integration testing.

```bash
npm test              # Single run
npm run test:watch    # Watch mode
npm run test:coverage # With coverage report
```

Full 10-Gate Workspace Validation Suite:

```bash
npm run verify # or ./scripts/verify.sh
```

Executes the automated quality gates:
1. **Git Cleanliness Check** (flags uncommitted modifications)
2. **Next.js Build Cache Cleanup** (`.next` purge)
3. **TypeScript Type Safety** (`tsc --noEmit`)
4. **ESLint Static Code Quality** (`npm run lint`)
5. **Vitest Unit & Integration Suite** (`npm test`)
6. **Knip Dead Code & Dependency Audit** (`npx knip --reporter compact`)
7. **Portal Containing Block Safety Audit** (`scripts/audit_portal_safety.py` ADR 05)
8. **Secret & Credential Leak Scanner** (`scripts/audit_secrets.py`)
9. **Data Contract Integrity & Graph Sync** (`scripts/audit_contracts.py` & `sync_graph_with_code.py`)
10. **Zero-Toy & Anti-Mock Invariant Audit** (`scripts/audit_zero_toy.py` - blocks synthetic fakes)

---

## 📦 Production Builds

When compiling the web app for deployment, the build process automatically executes a script to generate your commit history and writes it to `src/data/git-log.json`:

```bash
npm run build
```

This ensures the terminal telemetry console on the portfolio site (accessible at `/terminal`) displays your actual git log. The interactive terminal console also supports a `qrcode` command to render a payment/donation QR code inline.

The public `/api/git-log` route reads only the generated `src/data/git-log.json` artifact and does not execute `git` commands at request time.

---

## 🤖 Agent Customizations & Skills

This project includes workspace-scoped agent customization tools located in the `.agents/` directory:

- **Ponytail Mode (`.agents/skills/ponytail/`)**: Guides the AI coding assistant to act like a "lazy senior developer" to minimize code bloat, leverage standard libraries, and prefer native platform features (YAGNI). Triggered dynamically by mentioning `"ponytail"`, `"yagni"`, or `"be lazy"`.
- **Ponytail Review (`.agents/skills/ponytail-review/`)**: A specialized code review tool focusing exclusively on detecting and purging over-engineering. Triggered via `"review for over-engineering"` or `"/ponytail-review"`.

---

## 🌐 Deployment & Hosting

The website is fully deployed and hosted on **Vercel**.
- **Production Domain:** [https://prateeq.in](https://prateeq.in)
- **Domain Registry:** GoDaddy (configured with DNS records pointing to Vercel)
- **Automatic Deploys:** Vercel automatically deploys updates on every push to the `main` branch.

### Retriever Warm-Up

The primary warm-up scheduler is a systemd timer on the Retriever Oracle VM (`retriever-warmup.timer`, every five minutes). It calls the local API directly and reads credentials from `/etc/retriever-warmup.env`. The `.github/workflows/warmup.yml` workflow is an hourly external canary for the public Vercel path, not the primary scheduler.

---

## 🤖 CI/CD Database Sync

The project includes an automated GitHub Actions workflow (`.github/workflows/db_sync.yml`) that triggers on pushes to the `main` branch. 

If any changes are made to the fallback JSON data files (`src/data/*.json`), this workflow will automatically execute `scripts/seed_supabase.py` in the runner to update your live database records on Supabase.

Content tables expose public read policies only. Runtime API routes and local tooling perform writes with `SUPABASE_SERVICE_ROLE_KEY`; do not add anonymous insert/update/delete policies when applying `supabase_schema.sql`. Authenticated content write API routes revalidate the relevant Next.js cache tags after successful mutations.

### Required GitHub Secrets:
To enable this action, make sure to add these Repository Secrets in your GitHub repository configuration (`Settings > Secrets and variables > Actions`):
- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
