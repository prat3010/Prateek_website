# Project Agent Guide

This is Prateek Sharma's personal portfolio, built with Next.js 16 App Router, React 19, TypeScript, CSS Modules, Supabase analytics, Resend contact email, Lenis scrolling, Framer Motion, and selective Three.js effects.

## Read First

- This project uses Next.js 16. Do not assume older Next.js behavior (e.g., middleware has been deprecated/renamed to proxy). Before changing routing, layouts, metadata, proxy/middleware, server components, or route handlers, read the relevant local docs in `node_modules/next/dist/docs/`.
- Prefer the existing App Router structure under `src/app/`.
- Keep server-only code server-only. `src/data/supabase.ts` intentionally imports `server-only` and must not be pulled into client components.
- Do not make broad refactors unless the task explicitly asks for them.
- **Enforced Codebase Patterns:** Always follow the learned architectural conventions documented in `.agents/rules/patterns.md`.

### ScrollSection Containing Block
`ScrollSection` wraps every page section in an `m.div` with `will-change: transform` and a Framer Motion `translateY`. Both properties create a CSS containing block that traps `position: fixed` descendants. Any modal, overlay, or fullscreen element rendered inside a `ScrollSection` **must** use the `<Portal>` component (`src/components/ui/Portal.tsx`) to escape this containing block. See `docs/99_DECISIONS.md` ADR 05.

### Modal Accessible Containment & Lenis Scroll Lock
Modals and fullscreen overlays rendered via `<Portal>` must implement WCAG 2.1 AA keyboard focus containment (`Tab` / `Shift+Tab`), <kbd>Escape</kbd> dismissal, and Lenis smooth scroll isolation. Use `useLenis()` to call `lenis?.stop()` on mount and `lenis?.start()` on unmount, and add `data-lenis-prevent` to inner scrollable containers to prevent event leakage to background page scroll listeners. See `docs/99_DECISIONS.md` ADR 47.

### Identity State Propagation
The selected audience profile and visual theme are propagated through server-side cookie checks and React context:
```text
       [Root Layout (Server)]  ← Parses Cookies (theme, audience)
             │
             ▼
     ┌────────────────┐
     │  ThemeProvider │  ── Tracks: Visual Theme (Azure/Noir), Communication Identity (Dev/Business)
     └───────┬────────┘
             ▼
     ┌────────────────┐
     │  LenisProvider │  ── Initializes client-side smooth scroll container
     └───────┬────────┘
             ▼
       [Page Content]
```
- **Server-First Preference:** Theme and audience state are extracted from HTTP cookies on the server to prevent layout jumps or flashing (CLS).
- **Lazy Client Sync:** Initialize state in ThemeProvider using server-propagated cookie values. Synchronize `localStorage` values client-side on mount.
- **Independent States:** Setting the theme must not alter the active communication identity, and vice versa.

### React 19 & Next.js 16 Best Practices
- **Synchronous Effects:** Do not call `setState` synchronously within a `useEffect` body (e.g., initializing state from array items or resetting error states on mount). This triggers cascading renders. Instead, calculate initial values lazily during state initialization or use callbacks/event handlers.
- **Client-Side Data Loading:** Prefer Server Components for static/dynamic database fetching. For interactive client components, prefer passing initial data as props or using React 19 Suspense patterns.

- **Pragmatic Architecture & Simplicity (Ponytail Principle):** Choose the simplest solution that works. Never add speculative abstractions, unrequested layers, or simulated features. Deletion is preferred over addition.
- **Strict Multi-Tenancy & Data Security:** Public content tables are public-read only; client workspace endpoints must verify session tokens server-side via `sessionVerify.ts`. Always respect PostgreSQL Row-Level Security (RLS).
- **Design System Parity (Azure & Noir):** Preserve full contrast and styling parity across both themes. Use semantic CSS tokens (`--color-text`, `--surface-card`, `--surface-elevated`) rather than hardcoded hex colors.
- **Production Truth (No Fakes or Simulated Toys):** Every UI feature and endpoint must connect to authentic backend services. If an external service or key is absent, return a clear, honest error rather than fabricating synthetic mock data.
- **Verification & Code Hygiene:** Before finishing tasks, verify that `npx tsc --noEmit`, `npm test`, and `npm run lint` pass cleanly with zero errors. Avoid tampering with `package-lock.json` directly.

## Deployment and Infrastructure Topology

- **Web Application & Control Plane:** Fully deployed on Vercel, mapped to `prateeq.in`. Hosts the portfolio, `/scoping` engine, `/dashboard` client portal, and `/rag` product landing pages.
- **Retriever Cognitive Engine (FastAPI Backend):** Deployed on Oracle Cloud VPS (`130.210.35.134` Ubuntu 24.04), mapped to `https://rag.prateeq.in`. Runs FastAPI, pgvector storage, and local Ollama embeddings (`nomic-embed-text`).
- **Retriever Admin Dashboard:** Deployed at **[`https://admin.rag.prateeq.in`](https://admin.rag.prateeq.in)** (`retriever/apps/web`). The dedicated control center for tenant onboarding (`/onboard`), API key issuance, document vector ingestion, and system prompt configuration.
- **Proxy & Geolocation:** Geolocation detection in `src/proxy.ts` relies on Vercel-specific country header (`x-vercel-ip-country`). Region and city tracking headers (`x-vercel-ip-country-region`, `x-vercel-ip-city`) are intentionally ignored and logged as `null` to avoid inaccurate city geolocating from ISP routing. Do not alter or strip the `x-vercel-ip-country` header.

## Environment Variables

The project uses the following environment variables (stored in `.env.local` locally and configured in Vercel settings for production):
- `NEXT_PUBLIC_SUPABASE_URL`: The API endpoint URL for the Supabase instance.
- `SUPABASE_SERVICE_ROLE_KEY`: Secret service-role key for Supabase. **WARNING:** Never expose this key in client-side code; it bypasses Row-Level Security (RLS) to allow proxy telemetry writes and synchronization scripts.
- `RESEND_API_KEY`: API key for Resend email service, used to send emails from the contact form.
- `CONTACT_EMAIL_TO`: The email address that receives notifications from the contact form (default is `prateeqsharma@gmail.com`).
- `NEXT_PUBLIC_RECAPTCHA_SITE_KEY`: Google reCAPTCHA v3 site key (public). Loaded client-side by the contact form to obtain an invisible score-based challenge token.
- `RECAPTCHA_SECRET_KEY`: Google reCAPTCHA v3 secret key (server-only). Used by `/api/contact` to verify tokens via Google's `siteverify` endpoint. If absent, verification is skipped with a warning (dev/CI mode).
- `GEMINI_API_KEY`: Google AI Gemini API key (version `gemini-3.6-flash`), used by the local Synchronizer dashboard for certificate analysis and skill scanning.
- `SYNC_API_KEY`: Shared secret key used to authenticate requests to the Next.js API revalidation endpoint (`/api/revalidate`) and ensure secure cache purging.
- `CRON_SECRET`: Shared secret key used to authenticate `/api/cron/warmup`. The same value must be stored as a GitHub Actions repository secret so the hourly external canary in `.github/workflows/warmup.yml` can call the endpoint. The primary five-minute warm-up is the systemd timer on the Oracle VM.
- `RETRIEVER_API_URL`: Base URL for the Retriever API (defaults to `https://rag.prateeq.in`).
- `RETRIEVER_SCOPING_TENANT_ID`, `RETRIEVER_SCOPING_API_KEY`, `RETRIEVER_SCOPING_USER_ID`: Server-side credentials for the live scoping copilot. If any are missing, `/api/scoping/chat` falls back to the deterministic local blueprint engine. Never add a hardcoded fallback key.
- `RETRIEVER_GUEST_TENANT_ID`, `RETRIEVER_GUEST_API_KEY`, `RETRIEVER_GUEST_USER_ID`: Optional dedicated server-side credentials for `/api/rag/guest/*`. `RETRIEVER_GUEST_USER_ID` must be the UUID of a real `users` row in the guest tenant because Retriever enforces that foreign key for chat sessions and messages. When omitted, the scoping credentials and user ID are reused. Guest keys are never sent to the browser.
- `RETRIEVER_PORTFOLIO_TENANT_ID`, `RETRIEVER_PORTFOLIO_API_KEY`: Credentials used by `/api/cron/warmup` and the terminal AI twin to warm/query the portfolio tenant.
- `RAG_KEY_ENCRYPTION_KEY`: Base64-encoded 32-byte AES-256-GCM key used by `src/lib/secretBox.ts` to encrypt RAG workspace API keys before they are stored in `rag_tenants.api_key_ciphertext` / `rag_tenant_credentials.api_key_ciphertext`. Required for tenant provisioning; there is no fallback key.
- `GITHUB_TOKEN` (or `GITHUB_PAT` / `GH_TOKEN`): Optional GitHub personal access token, used by the local Synchronizer dashboard to raise the rate limit on deployment status checks.

## Caching & Cache Revalidation

- **Caching Layer:** Database data fetched via `src/lib/data.ts` (projects, skills, certificates, resume profile) is cached aggressively using Next.js `unstable_cache`.
- **Cache Tags:** All cache entries share the query tag `portfolio-data`, with specific tags like `projects`, `skills`, `certificates`, and `profile`.
- **Cache Invalidation:** Content write API routes revalidate relevant Next.js cache tags after successful mutations. When database data is modified outside those routes (for example directly in Supabase Dashboard or via one-off SQL), revalidate by sending a `POST` or `GET` request to `/api/revalidate?secret=YOUR_SYNC_API_KEY`.
- **Content Write Security:** Public content tables are public-read only. Writes are performed by server routes or local tooling with `SUPABASE_SERVICE_ROLE_KEY`, which bypasses RLS. Do not add anonymous insert/update/delete policies for portfolio content tables.

## Project Shape

- `.agents/` contains workspace custom skills and configuration rules (e.g., `skills/ponytail` and `skills/ponytail-review` for enforcing minimal code solutions).
- `.github/workflows/` contains CI/CD workflows (e.g. `db_sync.yml` to auto-sync JSON content to Supabase on push; also triggerable manually via the "Run workflow" button / `gh workflow run`). `warmup.yml` is an hourly external canary for `/api/cron/warmup`; the primary five-minute Retriever warm-up is `retriever-warmup.timer` on the Oracle VM (see `retriever/deploy/systemd/` and `docs/infrastructure/DEPLOYMENT.md`).
- `src/app/` contains routes, layouts, metadata, API routes, sitemap, robots, and the app shell.
  - `/` — home page (all portfolio sections).
  - `/terminal` — interactive diagnostics terminal console.
  - `/playground` and `/playground/[slug]` — The Playground universal creation showcase (Micro-SaaS prototypes, retro arcade games, AI prompt engineering showcases, and cognitive Retriever experiments). See `docs/runbooks/RUNBOOK_PLAYGROUND_ADD_ITEM.md`.
  - `/scoping` — Project Scoping Lab & Instant Quote wizard page (deep-linkable via `?engine=landing|multipage|saas` or `?goal=<goal archetype id>`).
  - `/dashboard` — Client Workspace Dashboard (Google OAuth profile confirmation, active project scopes, interactive feature customizer, milestone progress tracker, invoice ledger, PDF proposal exporter, and direct scope confirmation CTA).
  - `/admin` — Master Admin Control Center (Google OAuth auth gate, Autonomous Outreach queue, client scopes & ledgers, signed-up accounts, project messages, promo codes).
  - `/analytics` — public visitor analytics dashboard.
  - `/rag` — Retriever AI SaaS Product Landing Page (Hero, live mini-RAG sandbox, feature grid, 1-line embed snippet, Geo-IP pricing, server layout metadata in `src/app/rag/layout.tsx`).
  - `/rag/app` — login-required SaaS App Studio Workspace (Chat Studio, Document Library, Search Inspector, Embed Configurator, role-gated admin link). Unauthenticated visitors are redirected to `/login?context=rag&redirect_to=/rag/app`.
  - `/blog` and `/blog/[slug]` — blog listing and individual post pages.
  - `/privacy` — privacy policy page.
  - `/rag/login` — RAG SaaS login / authentication page.
- `src/app/api/` contains REST API routes for reading/writing portfolio & client data to Supabase: `skills`, `projects`, `certificates`, `profile`, `git-log`, `analytics-summary`, `contact`, `playground/chat`, `terminal/qrcode`, `terminal/ai-chat`, `terminal/query`, `terminal/snake-leaderboard`, `client/save-scope`, `client/get-scopes`, `client/delete-scope`, `client/copilot`, `client/change-orders`, `messages`, `events`, `milestone-approvals`, `notification-preferences`, `files`, `client/intake-draft`, `client/create-razorpay-order`, `client/verify-razorpay-payment`, `client/create-razorpay-subscription`, `client/cancel-razorpay-subscription`, `client/create-razorpay-invoice`, `client/get-invoices`, `scoping/chat`, `scoping/session`, `scoping/parse-intent`, `scoping/parse-rfp`, `scoping/estimate-timeline`, `scoping/validate-promo`, `rag/invite`, `rag/members`, `rag/telemetry`, `rag/tenant`, `rag/admin-subscribers`, `rag/guest/[...path]`, `outreach/dispatch`, `outreach/get-leads`, `outreach/prospect`, `webhooks/razorpay`, `blog/publish`, `cron/warmup`, `cron/lifecycle-checks`, `cron/weekly-digest`, `admin/accounts`, `admin/allot-scope`, `admin/promo-codes`, `admin/intake-leads`, `admin/draft-pitch`, `client/collaborators`, `client/qa-revisions`, `client/request-quote-refresh`, `client/playground-licenses`, and `revalidate`. The client scope routes (`/api/client/*`) are session-gated: callers must pass `Authorization: Bearer <supabase access_token>`, and `get-scopes`/`save-scope` derive the client email from the verified session token (never from request parameters) via `src/lib/sessionVerify.ts`.
- `src/app/auth/callback/route.ts` and `src/lib/supabase/server.ts` — Server-side PKCE OAuth callback route handler built with `@supabase/ssr` that exchanges authorization codes for sessions (`exchangeCodeForSession`), sets HTTP-only `prateeq_active_user` session cookies, handles OAuth errors, and canonicalizes redirects back to `/dashboard`.
- `src/lib/auth.ts` and `src/context/AuthContext.tsx` — Universal Supabase Auth layer with dual cookie + localStorage persistence adapter and direct JWT hash fragment parser for robust session restoration across Safari ITP & OAuth redirects.
- `src/proxy.ts` is the Next.js 16 proxy (formerly middleware) file that intercepts requests for telemetry logging.
- `src/components/rag/` contains the interactive RAG Lab playground and SaaS App Studio panels: `ChatPanel.tsx`, `DocumentsPanel.tsx`, `SearchPanel.tsx`, `ConfigPanel.tsx`, `PricingSection.tsx`, `OverviewPanel.tsx`, `CachePanel.tsx`, `VectorVisualizerPanel.tsx`, `TeamPanel.tsx`, `ComparisonSection.tsx`, `DeveloperApiSection.tsx`, `HeroCognitiveSandbox.tsx`, `FloatingChatWidget.tsx`, `InteractiveWidgetCustomizer.tsx`, and `ErrorBoundary.tsx` — all connected to the `retriever` backend via `src/lib/rag-client.ts` or the server-side `/api/rag/guest` proxy for public previews. Features include 👍/👎 message feedback (`submitFeedback`), clickable presigned citation downloads (`getDownloadUrl`), semantic cache badges (`⚡ Cached`), Geo-IP pricing (INR/USD), and Lenis smooth scroll isolation (`data-lenis-prevent`).
- `src/components/` contains portfolio sections, shared UI (like the interactive diagnostics terminal console at `/terminal` which supports commands such as `git-info` and `qrcode`, the `GestureScroll` floating gesture scroll controller, `ErrorBoundary.tsx` exporting `SectionErrorBoundary` for resilient client crash containment, and the `IntakeForm` client discovery scoping questionnaire with instant PDF export), and visual effects. Components follow the pattern `src/components/{ComponentName}/{ComponentName}.tsx` with co-located CSS modules. The `src/components/Intake/` directory houses the decomposed scoping wizard sub-components (`AiScopingPromptBar.tsx`, `ArchitectureCartDrawer.tsx`, `ArchitectureTopologyMap.tsx`, `DependencyCascadeModal.tsx`, `QuickServiceFlow.tsx`, `RfpUploaderModal.tsx`, `ServiceTypeGate.tsx`, `StepBrandKit.tsx`, `StepCommercials.tsx`, `StepGoalArchetype.tsx`, `StepTechnicalScope.tsx`, `StickyPriceBar.tsx`, and `useIntakeFormState.ts`).
- `src/components/ProjectFiles/ProjectFilesPanel.tsx` is the shared project-file panel used by the client scope cards, the client Project Messages tab, and the admin Messages inbox. It uploads through signed URLs, lists files with 10-minute signed download links, and never receives bucket credentials.
- `src/components/admin/PromoCodesTab.tsx` is the admin promo manager: create, edit, activate, and deactivate `promo_codes` through `/api/admin/promo-codes`. It never talks to Supabase directly. `src/components/admin/AccountsTab.tsx` is the read-only signed-up account view backed by `/api/admin/accounts`. `src/components/admin/SubscribersTab.tsx` renders the paid/trial/expired subscriber roster fetched by `/api/rag/admin-subscribers` (admin-gated, service-role reads).
- `src/components/effects/NoirSkyline.tsx` renders the fixed skyline backdrop (six 1920×1080 SVG layers). **Mobile vs desktop is decoupled**: `isMobile` (width ≤ 768 or coarse pointer) and `reducedMotion` (OS preference or < 4 cores) are tracked separately. On mobile the layers switch their `preserveAspectRatio` from `xMidYMax slice` to `xMidYMax meet` — the whole 1920-wide panorama is letterboxed and bottom-anchored, and `.mobileSkyline` paints the empty viewport area above the band with `var(--skyline-sky-bg)` (seamless sky extension with lightweight twinkling `.mobileStarfield`). Mobile retains the vertical scroll zoom parallax without horizontal panning, preventing oversized GPU texture allocation (VRAM exhaustion) and avoiding mobile Safari address-bar resize crash loops. `reducedMotion` freezes all life (CSS animations, characters). See ADR 10.
- `src/components/pdf/` contains the client-side commercial PDF renderers (`ScopingBriefPDF`, `ServicesAndPricingPDF`, `MiddlemanAgreementPDF`, `InvoicePDF`, `ProposalExecutiveBriefPDF`) plus shared brand-theme infrastructure: `pdfTheme.ts` (azure/noir token configs selected via `getPdfTheme(isNoir)`), `PdfBrandHeader.tsx` + `PdfGremlinLogo.tsx` (hero "PRATEEQ" banner with the navbar gremlin mark), `PdfFooter.tsx`, and `pdfFonts.ts`/`pdfFontsClient.ts`/`pdfFontsServer.ts` (Playfair Display / Lora / JetBrains Mono registration — client uses absolute `/fonts/…` URLs, server uses base64 data URLs from disk; react-pdf v4 rejects raw Buffers and relative URLs). Brand TTFs live in `public/fonts/` and were instantiated from Google variable fonts via `fonttools varLib.instancer` — do not regenerate without adding new weights. `DeveloperResumePDF.tsx` remains plain Helvetica (resume scope). The commercial guides have pinned page counts asserted by `pdf-smoke.test.ts` (pricing 6, scoping 3, middleman 3, in both themes) — the pricing guide's feature table must stay on page 2 and the brand section on page 3; adding modules or lengthening copy requires re-verifying those counts (see ADR 11/12).
- `src/data/` contains type definitions, Supabase client setup, taglines, and JSON fallback files (data values live in Supabase). `middlemanAgreementDefaults.json` holds the default prose for the Sales Partner Agreement (used by both PDF renderers and the synchronizer's reset button). `intakeQuestionnaireDefaults.json` holds the default scoping wizard config (base engines, feature modules, goal archetypes, brand assets, maintenance plans, and `thirdPartyRunningCosts` ongoing-cost benchmarks) shared by `IntakeForm.tsx`, `estimateMonthlyThirdPartyCosts`, the synchronizer's Scoping Questionnaire tab, and `seed_supabase.py` — keep the three in sync. `commissionConfig.json` is the single source of truth for the Middleman commission bands (A/B/C rates, recurring rate, deposit split, disbursement window, worked example), consumed via `src/lib/commission.ts`. `outreach_defaults.json` holds autonomous outreach template defaults. `seller.json` contains the seller/company entity details used in invoicing and PDFs.

- `src/lib/pricing.ts` is the shared commercial-pricing module: `Currency` (`'INR' | 'USD'`), `formatMoney`/`formatPricePair`, `resolveDefaultCurrency` (geo-IP `region` cookie → INR/USD), `calcQuote` (engine + features + brand + care totals), `resolveFeatureDependencies` (transitive `dependsOn`), `packageTotalForArchetype`/`packageTotals`, `PaymentStructure` (`'50/50' | '40/30/30' | '100%'`, where `'100%'` is the FDE diagnosis fee), `estimateMonthlyThirdPartyCosts`, `estimateScopeTimeline`/`checkTimelineFit`, and `ESTIMATE_DISCLAIMER`. Prices and running-cost benchmarks themselves live only in `intakeQuestionnaireDefaults.json`/`resume.json`, never in TS.
- `src/lib/data.ts` is the server-side data layer that fetches projects, skills, resume, and certificates from Supabase.
- `src/lib/skills.ts` exports the shared `Persona` type and `getSkillsHighlight` helper used by both `Resume.tsx` and `pdfGenerator.ts`.
- `src/lib/constants.ts` exports shared constants (e.g., `NAVBAR_SCROLL_OFFSET`).
- `src/lib/markdown.ts` parses blog posts from Supabase with local markdown fallback.
- `src/lib/sessionVerify.ts` verifies Supabase session tokens for protected API routes.
- `src/lib/clientOrder.ts` handles client change order processing logic, including `isFdeDiagnosticScope` / `isAiStrategyAuditEngine` helpers for the FDE Problem Diagnosis track.
- `src/lib/scoping/extractDocx.ts` extracts text from uploaded `.docx` (Office Open XML ZIP) RFPs using the existing `pako` dependency with bounded archive/entry/stream limits; `src/lib/scoping/intentClassifier.ts` is the shared word-boundary intent/RFP classifier used by `/api/scoping/parse-intent` and `/api/scoping/parse-rfp`.
- `src/lib/emailNotification.ts` provides email notification templates for Resend.
- `src/lib/invoicing.ts` contains invoice generation and Razorpay payment utilities.
- `src/lib/onboardingChecklist.ts` manages the async-first client onboarding workflow: mandatory non-payment items (including the Async Kickoff Brief, domain/registrar details, and service-ownership email) drive completion, while financial milestones remain webhook-controlled. Credential items are collaborator-first — they request invites, Project Files uploads, or 1Password/Doppler links, never raw API keys, passwords, or DB connection strings.
- `src/lib/pathfindingAlgorithms.ts` implements pathfinding algorithms for the terminal pathfinder game.
- `src/lib/rag-types.ts` defines shared TypeScript interfaces for RAG components (`SearchResult`, `DocumentMeta`, etc.).
- `src/lib/security.ts` provides security primitives and validation utilities.
- `src/lib/secretBox.ts` provides `encryptSecret`/`decryptSecret` (AES-256-GCM via Node `crypto`) and `hashSecret` (SHA-256 hex) for RAG workspace API keys. It reads `RAG_KEY_ENCRYPTION_KEY` on every call and throws when the key is missing or not 32 bytes; it never falls back to a hardcoded key.
- `src/lib/terminalAudio.ts` manages terminal sound effects and audio playback.
- `src/lib/terminalPresentation.ts` implements the terminal presentation/slideshow engine.
- `src/lib/terminalScoping.ts` provides terminal-based scoping command handlers.
- `src/data/git-log.json` contains generated commit logs and should not be modified manually.
- `src/content/posts/` contains markdown blog posts read by `src/lib/markdown.ts`.
- `src/context/` contains global client providers: `ThemeContext.tsx` (theme and communication identity), `LenisProvider.tsx` (smooth scroll), `AuthContext.tsx` (Supabase Auth state), and `PerformanceGovernor.tsx` (device capability detection and animation budget).
- `src/hooks/` contains shared client hooks (e.g., typewriter effects, scrambled text). `src/hooks/dashboard/` houses dashboard-specific hooks: `useDashboardScopes.ts` and `useDashboardInvoices.ts`.
- `src/utils/pdfGenerator.ts` generates the downloadable resume PDF client-side.
- `scripts/generate-git-log.js` writes generated commit data before builds.
- `scripts/generate-wobbly-paths.mjs` prebakes deterministic skyline wobble paths so the browser does not run the full displacement algorithm for normal skyline rendering.
- `scripts/synchronizer.py` is a local content-management helper. Treat it as tooling, not runtime app code.
- `scripts/sync_tabs/` contains tab-specific view modules for the Streamlit dashboard (`analytics.py`, `resume.py`, `projects.py`, `certificates.py`, `skills.py`, `photos.py`, `blog.py`, `blog_service.py`, `clients.py`, `rag_pricing.py`, `outreach.py`, `questionnaire.py`, `retriever_query.py`, and `shared.py` common parsing/utilities).
- `scripts/seed_supabase.py` populates Supabase tables from the TypeScript data files (one-time bootstrap or re-seed).
- `scripts/sync_supabase.py` shared REST API module used by the synchronizer to read, upsert, and explicitly delete Supabase records.
- `scripts/sync_json.py` provides atomic local JSON/text fallback writes for the synchronizer.
- `scripts/sync_validation.py` validates Gemini-generated project, certificate, and blog payloads before persistence.
- `scripts/sync_assets.py` stages synchronizer asset moves/deletes so public files are not mutated before data writes succeed.
- `scripts/sync_git.py` scopes synchronizer Git commits to intended paths and rejects unrelated staged changes.
- `scripts/backup_db.py` pulls live database data from Supabase and updates local JSON fallback files.
- `scripts/verify.sh` runs a single-command test verification (clears cache, checks types, checks linting, runs test build).
- `scripts/audit_db.py` runs a database schema audit comparing the local schema file against live Supabase tables.

## Telemetry and Analytics

- Analytics are tracked via `src/proxy.ts` using GDPR-compliant daily IP hashing and logged to Supabase `page_visits`.
- **Security Hardening:** Direct public anonymous database inserts to `page_visits` are blocked at the RLS level. Writes are securely processed server-side by the proxy middleware using the `SUPABASE_SERVICE_ROLE_KEY`.
- **Spam & Bot Filtering:** Automated crawler/bot user-agents and common honeypot scanning patterns (e.g., `.php`, `wp-admin`, `.env`) are discarded at the proxy level before any database write is initiated.
- **Data Retention:** An automated database function and trigger prunes logs older than 90 days probabilistically (on average ~1% of inserts to reduce CPU & locking write overhead) to limit database storage growth.
- **Aggregations & RPC Fast-Path**: The dashboard uses a custom SQL database function `get_analytics_summary(cutoff_time)` defined in `supabase_schema.sql`. This runs the aggregation on the database side in a single query pass.
- **Backwards-Compatible Fallback**: If the `get_analytics_summary` function is missing (e.g., before database migrations are run), the application automatically catches the database error and falls back to client-side aggregation (fetching up to 2,000 records).
- Database structure, policies, indexes, and stored procedures are defined in `supabase_schema.sql`.
- **Vercel Web Analytics & Speed Insights:** Integrated into `src/app/layout.tsx` to collect privacy-friendly visitor traffic and performance telemetry at the hosting level.

## The Synchronizer (Content-Management Helper)

A Streamlit-based local dashboard (`scripts/synchronizer.py`) for resume, portfolio, and content updates.
- **Running locally:** Execute `streamlit run scripts/synchronizer.py`. Requires `pip install streamlit` and `PIL/Pillow`.
- **AI Integration:** Uses `GEMINI_API_KEY` from `.env.local` to call `gemini-3.6-flash` for scanning missing skills and analyzing certificates.
- **Core Tabs:**
  - **Edit Resume Manually:** Writes resume data to Supabase (plus file fallback). Includes biography details, freelance quotation/engagement terms editing. (Static service-package "pricing" tiers were removed from the site in 2026-08; the interactive Project Scoping wizard in `src/components/Intake/IntakeForm.tsx` is now the only pricing path.) Also hosts the **Middleman Partnership Agreement** manager: partner identity (name/email), a read-only commission band schedule sourced from `src/data/commissionConfig.json`, payout rules, and fully editable agreement prose — the document's sections render from `middlemanAgreement.sections` in the profile data (fallback to `src/data/middlemanAgreementDefaults.json`), with a "Reset Agreement Prose to Defaults" button. The PDF renderers (`src/components/pdf/MiddlemanAgreementPDF.tsx` for the site, `scripts/generate-middleman-pdf.mjs` for the synchronizer) must stay in sync with each other and with the defaults JSON — both carry the azure/noir brand theme (`getPdfTheme(isNoir)` on the site; mirrored tokens + font registration inside the `.mjs`, selected by an azure/noir radio in the Partner & Scoping tab that passes `--theme azure|noir`).
  - **Sync Projects:** Syncs GitHub projects to Supabase (plus file fallback) and supports side-by-side editing of Developer and Business project copy.
  - **Sync Certificates:** Saves files to `public/certificates/` and metadata to Supabase (plus file fallback).
  - **Manage Skills:** Updates skills in Supabase (plus file fallback, including business outcome narratives) and displays pending auto-scanned tags.
  - **Update Photos:** Manages profile and project images (azure vs. noir variants) in `public/images/`. Includes Git integration to automatically stage, commit, and push updated images to GitHub when Dry-Run Mode is disabled.
  - **Blog Editor:** Writes markdown posts directly to `src/content/posts/` and features a codebase-aware brainstorming utility that parses local projects, skills, package dependencies, and recent git history to suggest relevant technical article ideas.
  - **Scoping Questionnaire:** Edits the Project Scoping Lab & Instant Quote wizard config (base engine tiers, feature modules with `dependsOn` prerequisites, goal archetypes with recommended engines and compulsory features, brand asset tiers, care/maintenance plans with SLA fields, timeline options) via `st.data_editor` grids. Saves through the same profile pipeline as the resume tab (Supabase `profile.data.intake` → `src/data/resume.json` → revalidation), validated by `validate_questionnaire()` in `scripts/sync_validation.py` before persistence. A "Reset to Defaults" button restores `src/data/intakeQuestionnaireDefaults.json` values. The wizard resolves config in this order: `intake.<section>` from profile data → JSON defaults → nothing (do not duplicate these defaults elsewhere in TS). The Services & Pricing Guide PDF (`src/components/pdf/ServicesAndPricingPDF.tsx`) renders its engine and care-plan tables from the same config, so price edits here also update the downloaded guide.
- **Sidebar Monitors:**
  - **CI/CD Deployment Status:** Automatically tracks Vercel build status via GitHub API, displaying status updates in IST (Indian Standard Time).
  - **Pending Skill Approvals:** Lists queue of AI-extracted skills for immediate addition.
- **Fallback Synchronization & Offline Mode:** The dashboard writes to both the database and the local JSON fallbacks in `src/data/` (e.g., `projects.json`, `skills.json`). To ensure consistency, the dashboard commits to the database *first* and uses atomic local writes after database success. Deletes must call explicit Supabase delete helpers before local fallback files are changed. AI-generated content must pass `scripts/sync_validation.py` validation before persistence. Asset imports should stage files before finalizing public paths, and Git publishing must use `scripts/sync_git.py` so unrelated staged changes are rejected. Check the **Offline Mode (Local JSON Only)** toggle in the Streamlit sidebar to disable database synchronization and force local-only modifications. If database connections fail at runtime in Next.js, the web app automatically falls back to reading these local JSON files. Future content features must maintain this dual JSON/database fallback contract.
- **Python / JS Decoupling:** Keep Python tools strictly as local content-management scripts. Do not attempt to invoke Python scripts or require Python dependencies (`streamlit`, `Pillow`) in any runtime web app paths or public API routes.


## Design And Content Principles

- This site is a portfolio first. Changes should improve trust, clarity, performance, or the quality of the showcased work.
- Preserve the premium card/cyber-noir visual identity (thin borders, rounded corners, soft shadows, neon glows), but do not add decorative effects at the cost of readability, accessibility, or load performance.
- Portfolio copy must be credible. Avoid inflated claims, unverifiable metrics, or absolute privacy/security/compliance language unless the implementation proves it.
- Project status, links, and descriptions must stay internally consistent. If a project is marked `soon`, do not present it as live.

## Privacy And Security

- Treat analytics data as sensitive. Do not publicly expose raw visitor activity, detailed referrers, location, browser, OS, or device data without an explicit product decision.
- Do not weaken `server-only` protections around Supabase service-role access.
- **Row-Level Security (RLS):** All Supabase tables (`page_visits`, `projects`, `skills`, `certificates`, `profile`, `posts`) must have Row-Level Security enabled. Public write access must remain disabled. Telemetry and content updates should only be performed server-side or via local scripts using the `SUPABASE_SERVICE_ROLE_KEY`. Do not introduce public write policies.
- **Client Scope APIs:** `/api/client/get-scopes` and `/api/client/save-scope` must stay session-gated. Client emails are always derived from the verified Bearer access token (`src/lib/sessionVerify.ts`), never from request params/bodies. `save-scope` must only ever update client-editable fields — server-managed fields (`status`, `delivery_stage`, `deposit_paid`) are set by tooling (`scripts/sync_tabs/clients.py`) and must be preserved on edit. Quick Service scopes (`quick_service` / `quickServices`) are edited and priced via `catalog.quickServices` in both `ScopeEditorModal` and `/api/client/change-orders` without colliding with standard `features`, and must retain at least 1 active module across drafts and non-admin Change Orders.
- **Client Copilot API:** `/api/client/copilot` accepts an optional `scopeCode` so multi-scope clients can select any owned scope (`404` if missing/unauthorized), and formats fallback schedules dynamically from the selected scope's `40/30/30` vs `50/50` payment terms.
- **Project Messages API:** `/api/messages` derives sender role and email from the verified token, allows clients to read/write only scopes where `client_scopes.client_email` matches, and restricts `?all=true` summaries to admin emails. RLS on `project_messages` mirrors the same client-ownership rule; do not add anon access.
- **Project Files API:** `/api/files` derives uploader identity and role from the verified token, mints short-lived signed upload URLs for the private `project-files` bucket, verifies every upload lives under the authorized scope's folder, and returns 10-minute download URLs. `PUT` dispatches non-blocking Resend alerts (admin email on client uploads; client email on admin uploads when `milestone_email` is enabled). `project_files` has client-ownership SELECT RLS only; all writes go through the service role. Never make the bucket public or accept a scope/email from request params.
- **Build Log API:** `/api/events` derives the caller from the verified token. Clients may read only `visible_to_client=true` rows for scopes where `client_scopes.client_email` matches; only admin emails may post. `POST` with `visibleToClient=true` sends an immediate client email notification (gated on `milestone_email`), in addition to the Friday digest. `author_email` is always the verified token email, never a request field. Internal-only entries must never leak to clients.
- **Milestone Approvals API:** `/api/milestone-approvals` allows only the verified scope owner to approve architecture, staging, or final sign-off, and only when the stage is ready. `POST` sends an immediate admin notification email, records acceptance with a checklist and notes, and must never mutate `deposit_paid`, `beta_paid`, `balance_paid`, or `is_fully_paid`. Payment state remains exclusive to the signed Razorpay webhook.
- **Invoice Creation API:** `/api/client/create-razorpay-invoice` sets `email_notify: 0` on Razorpay and sends the branded Resend invoice email (`sendClientInvoiceIssuedNotification`) containing the hosted payment URL and GST/line-item summary.
- **Notification Preferences API:** `/api/notification-preferences` is keyed by the verified token email. Missing rows mean all notifications enabled; never treat absence as opt-out. Only the three boolean toggles are writable.
- **Weekly Digest Cron:** `/api/cron/weekly-digest` requires `CRON_SECRET` (or `SYNC_API_KEY` fallback) via `timingSafeCompare`, only includes scopes with a settled deposit and a client email, skips `digest_email=false`, and writes a sent/failed `email_logs` row per client. Vercel schedules it Fridays 09:00 UTC via `vercel.json`.
- **Lifecycle Checks Cron:** `/api/cron/lifecycle-checks` is scheduled daily at `10:00 UTC` via `vercel.json` (`0 10 * * *`), authenticates with `CRON_SECRET` (or `SYNC_API_KEY`) via `timingSafeCompare`, sends overdue invoice reminders (ignoring zero-amount rows and falling back from `rag_tenant_members` to `clients.email` for trial owners), expiring/expired 7-day RAG trial alerts, and an admin lifecycle summary while deduplicating repeat sends via `email_logs`.
- **Admin Promo Codes API:** `/api/admin/promo-codes` is admin-only (`isAdminEmail` on the verified token). It creates, edits, and activates/deactivates `promo_codes` rows with service-role writes. Client-facing validation still happens through `/api/scoping/validate-promo`; never expose service-role promo writes to the browser. Codes are soft-disabled, not hard-deleted, so redemption history survives.
- **Admin Accounts API:** `/api/admin/accounts` is admin-only. It merges Supabase Auth users, `clients` profiles, and `client_scopes` by lowercased email for a read-only account view. It must never return service keys, passwords, or auth tokens.
- **Guest RAG Proxy:** Public chat/search on `/rag` must go through `/api/rag/guest/*`. That route injects server-side guest credentials, allows only `search`, `chat`, `chat/sessions`, and `chat/sessions/{id}/messages`, rate-limits per IP, and streams SSE without buffering. Never add `NEXT_PUBLIC_*` API keys or hardcoded `ret_live_*` credentials to client components. The full `/rag/app` workspace is login-only.
- **RAG Tenant API:** `GET /api/rag/tenant` is read-only (no provisioning, no writes) and returns tenant/membership metadata plus `hasApiKey`, never the raw key. `POST /api/rag/tenant` performs idempotent provisioning and is the only route that returns the workspace key. Provisioning runs on the Retriever engine before any Supabase write, returns `503` on engine failure with no tenant/membership/credential rows written, and never fabricates a local `ret_live_*` key. Store keys as `api_key_hash` (SHA-256) plus `api_key_ciphertext` (AES-256-GCM, `RAG_KEY_ENCRYPTION_KEY`), not plaintext `api_key`.
- Contact form changes must preserve input validation and HTML escaping.
- Do not introduce runtime shell execution or filesystem writes in public request paths unless there is a reason and the behavior is bounded.
- Be careful with comments that claim compliance. Describe what the code does, not what laws it satisfies.
- **Degraded Service States:** If third-party integrations (e.g., Resend, Gemini) fail or their environment keys are absent, fallback gracefully to informative debug messages or dummy success states. The core website layout/visitor page must never crash.

- **FDE Diagnostic Sign-Off & Payment Structure:** FDE diagnostic scopes (`discovery.mode === 'fde'` + AI strategy audit engine) pay a flat 100% diagnosis fee (`PaymentStructure = '100%'`, canonical, not prose). `SowSignoffModal` must never show the 50/50 vs 40/30/30 split for diagnostic scopes, and `create-razorpay-order` charges 100% for them; the Razorpay sheet and signed scope row must match. See `docs/99_DECISIONS.md` ADR 63.
- **Razorpay Webhook Ledger:** `/api/webhooks/razorpay` claims `processed_webhooks.event_id` before settlement. Failure paths delete the claim before returning `500` so a retry can settle; successful and intentional no-op events keep it. Do not move the insert after processing (loses the concurrency guard) or leave a claim on failure (strands paid invoices).

## Performance Expectations

- The app already has a heavy visual layer. Avoid adding default client-side work to the global shell unless necessary.
- Skyline hand-drawn lines are compiled directly into static SVG layers. Avoid introducing runtime procedural displacement algorithms on the main thread.
- Prefer server components for static content and client components only where interactivity/theme state requires them.
- Dynamic import heavyweight effects or optional widgets.
- Respect `prefers-reduced-motion` and keep animation work off the main user path when possible.
- Use `next/image` for images and keep `sizes`, dimensions, and priority choices intentional.

## Styling

- Use CSS Modules for component styles and `src/app/globals.css` only for global tokens/utilities.
- **CSS Modularity:** Keep all styling component-specific. Always use CSS Modules (`.module.css`) for new or modified components. Do not append ad-hoc utility classes to `globals.css` or write inline React styles unless dynamically necessary.
- Reuse existing CSS variables and visual language before adding new palettes or systems.
- Keep focus states and keyboard access intact.
- Avoid inline styles unless they are already part of a local pattern or are needed for CSS custom properties.

## Testing And Verification

- **Unit & Integration Tests:** Run `npm test` (Vitest) to execute all tests across test files (140 test files / 1,240 tests as of 2026-12-21; run the suite for the current count). Uses `pool: 'forks'` for proper `process.env` isolation between test files.
- **Watch Mode:** Run `npm run test:watch` during development for instant feedback.
- **Coverage:** Run `npm run test:coverage` to generate a V8 coverage report.
- **Workspace Verification:** Run `npm run verify` (or `./scripts/verify.sh`) to execute full workspace validation (cleaning caches, checking types, running lints, unit tests, and test builds).
- **Database Verification:** Run `npm run db:audit` (wrapper for `scripts/audit_db.py`) to compare your live database tables against the local `supabase_schema.sql` file and identify any missing schemas.
- **Database Backup:** Run `npm run db:backup` (wrapper for `scripts/backup_db.py`) to pull down live database records and update your local fallback JSON files in `src/data/`.
- Run `npx tsc --noEmit` after TypeScript changes.
- **Troubleshooting stale TypeScript types:** If type checking (`tsc`) fails with stale cache references to deleted or renamed routes (e.g., in `.next/types/...`), clear the cache directory first: `rm -rf .next && npx tsc --noEmit`.
- **Lint Verification:** Ensure the linter (`npm run verify` or `npm run lint`) passes cleanly (0 errors and warnings). All lint errors must be resolved before committing code.
- Be cautious with `npm run build`: it runs `scripts/generate-git-log.js`, which writes generated data under `src/data/`.
- For visual or interactive changes, run the dev server and inspect desktop and mobile behavior when feasible.

### Test File Locations
- `src/utils/__tests__/` — Pure utility functions (`escapeHtml`)
- `src/lib/__tests__/` — Data layer, skill helpers, pricing, commission, security, PDF smoke tests, portal safety, terminal modules
- `src/app/api/__tests__/` — API route handlers (skills, projects, certificates, profile, contact, revalidate, git-log, analytics-summary, client scopes, copilot, change orders, razorpay, RAG invite/telemetry, scoping parse-intent/parse-rfp, snake-leaderboard, outreach, validate-promo)
- `src/components/ClientDashboard/__tests__/` — Client dashboard scope cards, editor, maintenance/revision flows, and `SowSignoffModal` (standard 50/50 vs 100% FDE diagnosis fee)
- `src/components/admin/__tests__/` — Admin dashboard UI/UX regressions (subscribers, ledger, inbox unread filtering)
- `src/hooks/__tests__/` — Client hooks (`useTypewriter`, `useScrambledText`)
- `src/app/analytics/__tests__/` — Analytics dashboard utilities
- `src/components/Intake/__tests__/` — Scoping wizard sub-components (AiScopingPromptBar, ArchitectureCartDrawer, ArchitectureTopologyMap, DependencyCascadeModal)
- `src/components/rag/__tests__/` — RAG panels (VectorVisualizerPanel)
- `src/components/effects/skyline/__tests__/` — Skyline interaction components (InteractiveGargoyle)
- `src/components/ui/__tests__/` — Shared UI components (Navbar)
- `src/context/__tests__/` — Context utilities (isJwtExpired)

## Git And Generated Files

- Do not overwrite user changes. Check `git status --short` before editing.
- Do not commit unless explicitly asked.
- **Documentation Integrity:** Whenever introducing new features, scripts, database tables, local helpers, CLI commands, or key configuration parameters, the agent **must** update both `README.md` and `AGENTS.md` (specifically sections like Project Shape, setup steps, or verification guides) to reflect the new state of the project. Update `docs/99_DECISIONS.md` if key architectural changes were introduced.
- Do not edit generated outputs unless the task is specifically about generation behavior.
- Avoid touching `package-lock.json` unless dependencies actually changed.

## Comment Policy

- Comments may be stale. Verify them against implementation before relying on them.
- Add comments only where they clarify non-obvious behavior, lifecycle constraints, privacy reasoning, or performance tradeoffs.
- Remove or update comments that overclaim, repeat the code, or describe behavior that is no longer true.
