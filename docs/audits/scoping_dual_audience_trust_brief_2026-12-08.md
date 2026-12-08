# Scoping Lab — Dual-Audience Trust Brief

**Document ID:** `AUD-SCOPING-DUAL-AUDIENCE-2026-12-08`  
**Date:** 2026-12-08  
**Status:** Phase 0 Complete — **Phase 1 Ready** (Verified 2026-12-08: `tsc`, `117` test suites / `981` tests, `eslint`, and headless Chromium desktop+mobile `390px–1440px` / Azure+Noir checks passed). Phases 1–3 not started.  
**Target:** `Prateek_website` → `/scoping` (`Navbar`, `ScopingHeader`, `IntakeForm`, `src/components/Intake/*`, `/api/scoping/*`, `terminalScoping.ts`)  
**Related specs:** [`06_Adaptive_Identity_System.md`](../06_Adaptive_Identity_System.md), [`25_SOTA_Scoping_Engine_PRD.md`](../25_SOTA_Scoping_Engine_PRD.md), [`SCOPING_COPILOT_SOTA_ROADMAP.md`](../SCOPING_COPILOT_SOTA_ROADMAP.md), [`playbooks/BRAND_TONE_GUIDELINES.md`](../playbooks/BRAND_TONE_GUIDELINES.md)  
**Purpose:** Single source of truth for improving `/scoping` across Phases 0–3 for both non-technical buyers and technical evaluators — incorporating the 2026-12-08 codebase audit corrections and all 11 locked decisions.

---

## How to use this document

This is not a generic UX review. It is a decision brief with three parts:

1. **Evidence** — what the code actually does today, with file references.
2. **Model** — the "one ledger, two voices" architecture that resolves the client/engineer tension.
3. **Execution** — phased, minimal changes with acceptance criteria, test impact, and copy that can be shipped.

If you are auditing this report, start with [§14 Audit checklist](#14-audit-checklist). Every factual claim is tagged:

- **[V]** Verified in code on 2026-12-08.
- **[I]** Inferred from code or product behavior; verify before acting.
- **[D]** Decision required from Prateek; do not "fix" unilaterally.

---

## 1. Executive verdict

The Scoping Lab is not failing because it is too technical. It is failing because **it is the highest-intent commercial surface that still sits outside the site's own dual-identity system.**

The site already has:

- a persistent **communication identity** (`developer` / `business`) stored in a cookie and localStorage;
- dual copy in the Hero, About, Skills, Projects, Resume, Contact, Playground, Footer, and AlphaPager;
- a persona classifier that explicitly routes commercial buyers to `/scoping`;
- a first-visit selector that tells business visitors the scoping wizard is where they start a project.

But `/scoping`:

- hides the DEV/BIZ switch entirely;
- reads only the visual theme, never the communication identity;
- has a dual-voice header component whose two voices are **identical strings**;
- presents technical labels before plain explanations in every module card;
- exposes internal telemetry (latency, cache, tenant ID) to clients;
- has no human anchor above the fold;
- and, for a guest who leaves the email blank, still says "Scope Saved Successfully."

**The fix is not a simpler scoping lab. It is a bilingual one.**

> **One ledger, two voices.** The catalog, prices, dependencies, scope payload, and PDF stay singular. Only vocabulary, information order, default disclosure, and navigation emphasis change with the existing communication identity.

The human layer is the exception: **the author is singular in both voices.** A technical buyer also trusts a named person. Do not hide Prateek in developer mode.

**Verdict:** With the changes in §10, the lab can serve a non-technical buyer at roughly **8/10** and a technical evaluator at **9.5/10** without forking the product. Without them, the non-technical path remains a **3–4/10** experience that depends on the client tolerating vocabulary they did not sign up for.

---

## 2. What already exists (do not rebuild)

These are real assets. The brief below deliberately builds on them.

| Asset | Where | Why it matters |
|---|---|---|
| Dual communication identity with persistence | `src/context/ThemeContext.tsx` | `audience` is already cookie/localStorage-backed and passed from the server. No new state model needed. |
| Dual-voice copy pattern | `Scrambler`, `HeroClient`, `About`, `Skills`, `Projects`, `Resume`, `Contact`, `Playground`, `Footer`, `AlphaPager` | The pattern is established: `texts.developer` / `texts.business`, with theme variants. |
| Persona routing to the lab | `src/lib/persona.ts` → `commercial_buyer` → `/scoping` | High-intent commercial traffic is already being sent here. |
| First-visit audience selector | `src/components/ui/OnboardingSelector.tsx`, shown only on `/` when `audience === null` | Business visitors are told the scoping wizard is their path. |
| Natural-language scoping copilot | `AiScopingPromptBar.tsx`, `InlineScopingChatCard.tsx`, `/api/scoping/chat` | The "simple mode" already exists. It needs promotion, not replacement. |
| Layman + technical copy per item | `src/data/intakeQuestionnaireDefaults.json` (`laymanDescription`, `techSpecs`) | Both layers already exist for 5 engines, 20 modules, 4 care plans, 3 brand options. |
| "i" popovers | `StepTechnicalScope.tsx`, `StepCommercials.tsx` | The depth layer exists. Only its label, order, and default visibility need work. |
| Terminal scoping CLI | `src/lib/terminalScoping.ts`, `src/components/ui/useTerminalCommands.ts` | `scope analyze/add/remove/cart/export/checkout/open` already operates on the same catalog and pricing engine. |
| Terminal → lab state bridge | `localStorage['prateeq_pending_scope']`, read in `useIntakeFormState.ts` | A dev can build a scope in the terminal and open it in the visual lab. |
| Shareable three-page PDF | `ScopingBriefPDF.tsx` | Carries "Prateek Sharma \| Engineering & Custom Web Builds", contact fields, and a signature block. Strong tangible proof. |
| Confirmation email with a human promise | `src/lib/emailNotification.ts` | "I personally review all signals and will get back to you within 24 hours." The page does not say this. |

**Implication:** most of the work is hierarchy, wiring, and copy. Avoid new abstractions, new catalog fields, or a second wizard.

---

## 3. The structural finding: the lab is outside the identity system

### 3.1 The switch is hidden exactly where the buyer decides

`Navbar.tsx` renders the DEV/BIZ control only when **both** conditions are true:

```tsx
{audience && isAudiencePage && ( ... )}
```

```tsx
const isAudiencePage = useMemo(() => {
  return pathname === '/' || !pathname || pathname.startsWith('/blog');
}, [pathname]);
```

**[V]** On `/scoping`, `isAudiencePage` is false, so the control never renders. On `/terminal`, also false. On `/services`, also false.

**[V]** If `audience` is `null` (first visit, direct link, ad, referral, incognito), the control also does not render — even on `/`.

**[V]** `ClientLayout` shows `OnboardingSelector` only when `audience === null && isHomeRoute`. A visitor who lands directly on `/scoping` never sees the selector; components then fall back to `activeAudience = audience || 'developer'`.

**Consequence:** the highest-intent commercial page is the one page that:

- cannot be switched to business voice;
- defaults to developer voice for direct traffic;
- and has no visible author above the fold.

### 3.2 The lab was designed to be bilingual, then never wired

`ScopingHeader.tsx`:

```tsx
const SCOPING_TITLE_TEXTS: ScramblerProps['texts'] = {
  developer: {
    light: 'PROJECT SCOPING LAB // INSTANT QUOTE',
    noir: 'PROJECT SCOPING LAB // ARCHITECTURE LAB',
  },
  business: {
    light: 'PROJECT SCOPING LAB // INSTANT QUOTE',
    noir: 'PROJECT SCOPING LAB // ARCHITECTURE LAB',
  },
};
```

**[V]** The `business` branch exists but is a copy of `developer`. `Scrambler` already animates between audience variants; this component is a stub waiting for real copy.

### 3.3 The wizard reads theme, not audience

`IntakeForm.tsx`:

```tsx
const { theme } = useTheme();
const isNoir = theme === 'noir';
const state = useIntakeFormState(resumeData, initialPreset, user, isNoir);
```

**[V]** No `audience` is read. Every step, label, tooltip, and CTA is identical in both identities. The lab is theme-aware but not communication-aware.

### 3.4 The broken promise at the front door

`OnboardingSelector.tsx`, "Need a Website" card:

> "Review freelance services, web application options, and **the project scoping wizard** so you can start a project or request a quote."

**[V]** Selecting "Need a Website" sets `audience = 'business'`, then renders the same lab with the same developer-default vocabulary. The promise is made, then dropped.

### 3.5 The navigation is developer-shaped on a commercial page

**[V]** `/scoping` nav: Home, Services, Playground, Retriever AI, Terminal, Client Portal. No Contact.

**[V]** `/terminal` nav: Home, Services, Playground, Scoping Lab, Retriever AI, Contact.

The commercial page sends the client to a CLI and hides the contact link. The developer page has the contact link. This is inverted relative to intent.

### 3.6 Why this matters commercially

The lab's own promise is "Zero Sales Calls." That is a trust differentiator for a buyer who fears being pushed into a call. But the page simultaneously puts "CPQ," "archetype," "greenfield," "engine," "module," "RBAC," "RAG," "SLA," and "fast-pass" in the first layer — with the plain explanation below the price and the technical spec one click away.

Some of those words are legitimate proof (`RBAC`, `RAG`, `SLA`) and should stay in the second layer. The problem is not their existence; it is that they are the first thing the buyer reads.

The buyer does not conclude "this person is rigorous." The buyer concludes **"this is not for me."** The technical buyer, meanwhile, is not repelled by plain labels; they are repelled by vagueness. A plain label backed by a dense spec is *more* credible, because it proves translation.

---

## 4. The model: one ledger, two voices

### 4.1 Five layers, one source of truth

| Layer | Client voice (`business`) | Engineer voice (`developer`) | Shared? |
|---|---|---|---|
| **State** | Same wizard state, same scope code, same draft | Same | **Yes** |
| **Catalog & pricing** | Same engines, modules, dependencies, bundle tiers, GST rules | Same | **Yes** |
| **Vocabulary** | Outcome words first; technical terms in details | Technical labels first; outcome sentence second | No |
| **Hierarchy** | What you get → why it matters → what's under the hood | What it is → specs → price | No |
| **Default depth** | All 4 feature categories visible; plain sentence first; "Details" closed | Full module matrix; specs visible | No |
| **Surface** | Visual lab | Visual lab + Terminal bridge | Optional |

### 4.2 Invariants (non-negotiable)

1. **Price, scope, dependencies, taxes, and legal terms are identical in both voices.** Never let "business mode" look cheaper or simpler than it is.
2. **No caveat is hidden in either voice.** Estimates, GST, payment splits, warranty, IP transfer, and jurisdiction stay visible.
3. **The author is present in both voices.** Name, face, and the 24-hour review promise are not "business decoration."
4. **Switching voice never loses state.** The audience toggle must not reset the wizard, cart, chat, or currency.
5. **No duplicated catalog.** Labels may vary; IDs, prices, and `dependsOn` must not.
6. **The lab remains the lab.** Do not replace the noir/azure, editorial, terminal-adjacent identity with generic agency copy.

### 4.3 What "best of both worlds" actually means

Not: a simple page for clients and a technical page for engineers.

But: **the same page, with the client's door in front and the engineer's door one click away.**

- In client voice, the first screen is a description box, a plain goal picker, and a human.
- In engineer voice, the first screen is the module matrix, the topology map, and the CLI bridge.
- Both can reach the other without losing work.

This is exactly what `06_Adaptive_Identity_System.md` already mandates: communication identity influences "messaging, terminology, content priorities, navigation emphasis, calls to action, generated documents, storytelling" — and must not alter visual identity.

---

## 5. The two doors, concretely

### 5.1 Client voice (`business`)

**Locked decision for `/scoping` when `audience === null`:** Default `/scoping` locally to `'business'` **without** persisting cookie/`localStorage` on mount (via a `defaultAudience="business"` fallback prop in `ScopingHeader`/`Scrambler`/`IntakeForm`). That keeps direct `/scoping` visitors in client voice while preserving `OnboardingSelector` if they later visit `/`; clicking the `DEV`/`BIZ` switch in `Navbar` persists the chosen identity immediately. In Phase 1, pair the compact navbar `DEV`/`BIZ` pill with a clear inline voice cue inside `/scoping` (`Plain-English client guide · Switch to engineer view`) so cold visitors know what it controls.

**Hero**

- Eyebrow: `FIXED-SCOPE SOFTWARE & AI`
- H1: `Tell me what you need. See the price.`
- Sub: `See an itemized estimate upfront — I'll review your scope personally and send a fixed quote within 24 hours, with zero sales pitches.`
- Human strip: see §6.
- Primary CTA: `Describe your project` (scrolls to chat).
- Secondary: `Or build it manually ↓`.

**Gate**

- `Start something new` / `Improve an existing site` (replaces "Full Project Build" / "Quick Service").
- One-line helper under each: "A new website, app, or AI tool." / "Redesign, rebuild, or add to what you have."

**Step 1**

- Title: `What are you building?`
- Replace "Or Manually Select Primary Goal Archetype" with `Or pick the closest match`.
- Replace the "PAID DISCOVERY WEDGE" badge with `NOT SURE YET? — Paid Architecture Audit` and move it **below** the goal grid.
- Replace "SELECT DISCOVERY WEDGE" / "ACTIVE WEDGE" with `Start with a paid architecture audit` / `Selected` — framed explicitly as an async 3-page build plan delivered within 48 hours (removing ambiguous `"60-minute working session"` wording that clashes with `"zero sales pitches"`).
- Replace "greenfield / legacy refactor" with `Starting from scratch` / `Improving an existing site`.
- Target audience: `Who is this for?` with an example placeholder (`e.g. homeowners in Pune, or HR teams at mid-size companies`) and a hint: `This helps me choose the right features and write the scope in your language.`

**Step 2**

- Title: `What should it do?`
- Keep **all 4 feature categories visible** (no hidden/collapsed modules and no new catalog flags). Visually highlight modules matched to the Step 1 goal and keep optional enterprise add-ons visually quieter so all 20 items don't feel like a flat wall of SaaS complexity.
- Each card: **plain outcome first** (`laymanDescription`), technical label as a small caption, price at right, and a visible `Details` trigger (`≥ 44px` touch target; fix nested `<button>` inside `role="radio"` accessibility bug).
- Locked modules explain the outcome, not the dependency: `Most business sites need this so you can receive enquiries.` (not "Required component for Multi-Page").
- `Details` opens a popover whose first line is `laymanDescription`, followed by `Under the hood` and `techSpecs`.

**Step 3**

- Title: `Design & content`
- Lead with: `What do you already have?` and the practical consequence (`If you have a logo and copy, we can start faster and keep the cost down.`).

**Step 4**

- Title: `Price & ongoing care`
- Total label: `Estimated build investment` + `excluding applicable taxes` (in both INR and USD, across `StepCommercials`, `QuickServiceFlow`, and `StickyPriceBar`).
- Maintenance: `What happens after launch?` with plain descriptions first; SLA specs in details.
- Payment: `50% to start, 50% at launch` / `40% to start, 30% at staging, 30% at launch`.
- Terms checkbox: `I agree to the commercial terms below` + a real button/link expanding the terms accordion.
- CTA: `Send my brief for review` (matching `"Your brief is with me"` on the success screen — instead of `"Save my scope"`, which sounds like saving a local draft rather than notifying Prateeq).

**Success**

- See §6.3. Remove **both** the `1200ms` full-project redirect and the `0ms` logged-in Quick Service redirect in `useIntakeFormState.ts`.

### 5.2 Engineer voice (`developer`)

Keep today's lab almost intact:

- technical labels first;
- full module matrix visible;
- tech specs and topology map prominent;
- telemetry visible;
- terminal bridge visible;
- confidence score and module IDs visible.

Add only:

- a one-line outcome subtitle under each technical label (already exists as `laymanDescription`, just keep it visible);
- `Open this scope in Terminal ↗` (state already serializes via `prateeq_pending_scope`);
- a link back from terminal to the lab (already exists as `scope open`).

### 5.3 Terminal is the engineer's native surface, not a fork

**[V]** `terminalScoping.ts` already implements:

- `scope analyze "<idea>"` → `/api/scoping/parse-intent`;
- `scope add/remove` with dependency resolution;
- `scope cart` → formatted ledger from the same `calcQuote`;
- `scope export` → PDF;
- `scope checkout` → deposit QR / fast-pass;
- `scope open` → `/scoping` with the cart in `prateeq_pending_scope`.

**[V]** `useIntakeFormState.ts` rehydrates from `prateeq_pending_scope` only when no preset query params are present, and currently leaves `serviceType === null` (landing the user back on `ServiceTypeGate`). Also, `terminalScoping.ts` `scope analyze` reads stale `parse-intent` keys (`suggestedEngineId`, `suggestedFeatureIds`, `rationale`, `confidence` instead of `baseEngineId`, `featureIds`, `summaryRationale`, `confidenceScore`).

**[V]** The lab never links to `/terminal`. The bridge is one-way.

**Locked decision (Phase 3):** Fix the `terminalScoping.ts` `parse-intent` key mapping and auto-enter `'full'` mode when `prateeq_pending_scope` rehydrates. Add `Open this scope in Terminal` in **developer** voice (serializing to `prateeq_pending_scope`) and `View as client` in Terminal. Do **not** add Terminal links in client voice, and do not build a second scoping engine.

### 5.4 Navigation by voice

| Client voice (`business`) | Engineer voice (`developer`) |
|---|---|
| Home (`/`) | Home (`/`) |
| Services (`/#services`) | Services (`/#services`) |
| How it works (`/async`) | Playground (`/playground`) |
| Scoping Lab (`/scoping`) | Retriever AI (`/rag`) |
| Client Portal (`/dashboard`) | Terminal (`/terminal`) |
| **Contact (`/#contact`)** | Client Portal (`/dashboard`) |
| | **Contact (`/#contact`)** |

**Locked decision:** Phase 0 adds `Contact` (`/#contact`) to `/scoping` nav in both voices and unhides the `DEV`/`BIZ` switch on `/scoping`. Phase 1 swaps the `/scoping` nav link set by voice: `business` shows `Home`, `Services`, `How it works` (`/async`), `Client Portal`, and `Contact` (hiding `Terminal` and `Playground` from top nav while keeping them in `Footer`); `developer` keeps all technical links plus `Contact`.

---

## 6. The human layer

### 6.1 Why it belongs on the page, not only on the landing page

**[V]** The only visible mention of "Prateeq" inside the wizard content is an anonymous testimonial at the bottom of Step 4:

> "Prateeq delivered our SaaS MVP in 3 weeks. The scoping brief was spot-on." — **B2B SaaS Founder**

There is an `OPEN PROPOSAL PDF` button in the wizard's actions footer, and that PDF carries the name, contact details, and signature block. But the name is inside a download, not on the page; the footer has it, far below a long wizard. A direct `/scoping` visitor — from an ad, a referral, a blog deep link, or the persona banner — may never see the home page. The lab must be self-contained.

### 6.2 The strip (both voices, one author)

Place it directly under the hero subtitle, before the gate, using existing portrait assets (`/images/profile-comic.webp` for Azure, `/images/profile-noir.webp` for Noir). Use the canonical portfolio spelling **`Prateeq Sharma`** consistently across the strip, downloaded PDF (`ScopingBriefPDF.tsx`), and confirmation email (`emailNotification.ts`), keeping `Prateek Sharma` only in legal entity clauses where required. Desktop: one row. Mobile: stacked.

```text
[portrait]  Prateeq Sharma — Independent Full-Stack & AI Engineer
            I design and build every project myself — no account managers, no handoffs.
            Share your project below and I'll review it personally and write back within 24 hours.
            Just want to ask something first? Message me →  (/#contact)
```

Do not make it a floating chat bubble or a loud button competing with the wizard CTA right above the gate; keep `Message me →` as a quiet inline link and keep `within 24 hours` consistent across all 7 days (matching `emailNotification.ts`).

### 6.3 The success screen is the trust peak — stop skipping it

Current behavior **[V]**:

- Guest: stays on `Scope Saved Successfully!` / `CONTINUE TO DASHBOARD` → `/login` (with pre-submit PDF available via `OPEN PROPOSAL PDF`), generic next step, no email shown, no 24-hour promise.
- Logged-in (Full Project): same screen, then `window.location.href = redirectUrl` after **1200 ms**.
- Logged-in (Quick Service): redirects at **0 ms** (`useIntakeFormState.ts:1292-1294`), skipping `setSubmitted(true)` altogether.
- The confirmation email says: "I personally review all signals and will get back to you within 24 hours." The screen does not.

Replace with a single explicit, non-redirecting success card (for both Full Project and Quick Service):

```text
Your brief is with me.

I'll review this scope personally and reply within 24 hours
at {email}. Your PDF is ready now — keep it for your records.

[Download Proposal PDF]   [Continue to Dashboard]   [Send a message]
```

Implementation notes:

- Remove **both** the `1200ms` full-project redirect and the `0ms` logged-in Quick Service redirect; replace with explicit `[Continue to Dashboard]` (for logged-in users) / Google Sign-In portal CTA.
- If guest email is validated before submit (§9.1), `{email}` is always present; `[Send a message]` links to `/#contact`.
- The PDF button downloads immediately without login (reusing `ScopingBriefPDF` via `handleDownloadPDF`).
- Omit any `[Book a 15-min call]` CTA — there is no external scheduling link and `/async` is strictly no-call-first.

### 6.4 Replace the anonymous testimonial without adding a checkout funnel leak

Anonymous `.socialProofBox` (`"B2B SaaS Founder"`) sits directly underneath the final submit button (`IntakeForm.tsx:706-708`). Replacing it with an outbound `/rag` promo link two inches below Submit risks pulling a ready-to-submit buyer out of checkout and reads like an internal product ad.

**Locked decision:** Remove the anonymous `.socialProofBox` quote and replace that checkout slot with a quiet, non-link human reassurance:

> *"Every brief goes straight to my inbox — I review scope, timeline, and budget myself before we confirm anything."*

Reserve live product proof (`Retriever AI at rag.prateeq.in` / `/rag`) for portfolio/services sections or post-submission surfaces rather than the checkout CTA area.

---

## 7. Jargon triage

### 7.1 Three buckets

**Keep — proof vocabulary.** These signal real engineering. Keep them in both voices, but in the second layer (details/specs), not the first.

`Next.js`, `React`, `PostgreSQL`, `pgvector`, `RLS`, `Supabase`, `Vercel`, `Razorpay`, `WebRTC`, `SSE`, `HNSW`, `RBAC`, `OAuth`, `webhooks`.

**Translate — process vocabulary.** These are internal or sales-ops words. Translate in client voice; keep in engineer voice.

| Today | Client voice | Engineer voice |
|---|---|---|
| CPQ | instant pricing / itemized estimate | CPQ |
| archetype | project type | archetype |
| greenfield | starting from scratch | greenfield |
| legacy refactor | improving an existing site | legacy refactor |
| engine | package / starting point | engine |
| module | add-on / feature | module |
| bundle tier | volume discount | bundle tier |
| additive pricing | pay only for what you add | additive pricing |
| discovery wedge | paid discovery session | discovery sprint |
| fast-pass | save & continue with Google | fast-pass |
| SOW | scope document | SOW |
| SLA | response-time guarantee | SLA |
| maintenance care plan | ongoing care | care plan |

**Remove — empty vocabulary.** No client or engineer benefits:

- "PAID DISCOVERY WEDGE" / "ACTIVE WEDGE" / "SELECT DISCOVERY WEDGE"
- "Live Pure Additive Arithmetic Formula"
- "MOUNT_DEV_DOSSIER" in transactional client copy (keep the metaphor on the home selector if it is part of the brand)
- "Tenant: prateeq_scoping" in client view
- "Semantic Cache: Active (HNSW pgvector)" in client view
- "Multimodal Discovery & Intent Copilot" as the client-facing title

### 7.2 The "i" button is the credibility vault — flip the order

Current card order **[V]**:

```text
[technical label] [i] [REQUIRED]              +₹25,000
[plain layman sentence]
```

The "i" opens `TECHNICAL ARCHITECTURE SPECS` with `techSpecs`. The tooltip says `Click to view Technical Engineering Specs`.

Client-voice order:

```text
[plain outcome sentence, 2-line clamp]         +₹25,000
[technical label, small mono caption] [Details]
```

Popover in client voice:

```text
What this gives you
Customers can pay by card, UPI, or subscription, and get an automatic receipt.

Under the hood
Razorpay webhooks, idempotent settlement, PCI-compliant hosted checkout.
```

Popover in engineer voice: reverse the two blocks; keep the spec first.

Also:

- Visible `Details` text on mobile (icon-only is undiscoverable on touch).
- `aria-label` should match the voice: `What this includes` vs `Technical specifications`.
- The `REQUIRED` badge should explain the outcome in client voice, not the dependency.

### 7.3 What not to simplify

- Do not remove the technical labels from the engineer voice.
- Do not remove `techSpecs` from the popovers.
- Do not hide GST, estimates, payment splits, warranty, or IP terms.
- Do not turn "Take payments online" into "money thing." Specificity is the trust signal.
- Do not rewrite the PDF into marketing prose; it is a commercial artifact.

---

## 8. The chatbox as the client front door

### 8.1 What is wrong today

**[V]** `AiScopingPromptBar.tsx`:

- Title: `Multimodal Discovery & Intent Copilot`.
- Placeholder: `Describe your project in plain English (e.g. 'Build an AI SaaS platform with pgvector search & Stripe billing')...`
- Pills: `Real Estate RAG Portal`, `Healthcare Voice Bot`, `Headless E-Commerce`, `SaaS MVP with Billing`, `Course LMS Portal`.
- Label: `Quick Blueprints:`.
- Telemetry row: `Latency: {ms}ms`, `Semantic Cache: Warm` (`parse-intent/route.ts:246` hardcodes `semanticCacheHit = false`), `Tenant: {tenantId}`.
- It sits inside Step 1, after the service gate and after the discovery banner.

**[V]** `InlineScopingChatCard.tsx` greets as `"Lead Solutions Architect"`, hardcodes badge `Retriever • Gemini 3.8 Flash` (`L694`, even in offline fallback or when tenant config uses another model), and receives streaming prose from `promptBuilder.ts:32-51` instructing Retriever to cite Next.js 16 / RLS / pgvector stack specifics and raw catalog IDs.

The chatbox is the simple mode. It is presented as the most technical thing on the page.

### 8.2 What to change (verified against `retriever`; no Retriever backend deploy required)

**[V] Verified against `retriever` (`chat.py`, `tenant.py`, `intent.py`):**

- `POST /v1/tenants/{tenantId}/chat/completions` (`retriever/apps/api/src/routers/chat.py:590, 676-679`) respects the caller's `system` message (`buildScopingArchitectSystemPrompt`) and keys Redis semantic cache on the full `messages` array (`_chat_cache_key`, `L544-556`) — so branching the system prompt by `audience` isolates client vs developer voices with zero stale cache leaks and zero edits to `retriever`.
- `src/app/api/scoping/chat/route.ts:316, 375` strips any upstream `<blueprint_action>` tag from Retriever's stream and appends `buildCanonicalBlueprintBlock()` (`src/lib/scoping/blueprintCatalog.ts`), which currently emits only `baseEngineId`, `featureIds`, `brandAssetId`, `maintenancePlanId`, and `timeline` (not `summaryRationale` or `unrecognizedRequirements`).
- **Critical schema reality:** `/api/scoping/parse-intent` calls Retriever's `POST /v1/tenants/{tenantId}/intent/classify` (`retriever/apps/api/src/routers/tenant.py:503`), whose Pydantic model (`schemas/intent.py:47-50`) defines `summary_rationale` as `"Technical rationale for the selected architecture"`, and whose fallbacks (`tenant.py:558-698` and `parse-intent/route.ts:53-203`) return technical jargon and `unrecognizedRequirements: []`.

**Locked decision (Phase 2):** Keep changes strictly inside `Prateek_website` (`prateeq_scoping` Retriever core remains generic per `retriever/AGENTS.md`):

1. Pass `audience` from `InlineScopingChatCard.tsx` -> `/api/scoping/chat` -> `buildScopingArchitectSystemPrompt(catalog, audience)` + `buildFallbackResponseText(..., audience)` (and soften `chat/route.ts:91` out-of-scope escrow copy), so Retriever's streaming chat prose itself speaks plain client language in `business` mode.
2. Extend `buildCanonicalBlueprintBlock()` (`blueprintCatalog.ts`) and `ParsedBlueprint` (`InlineScopingChatCard.tsx`) cleanly, and **compose the client summary card from the selected engine + module `laymanDescription` strings** in `business` voice (tucking Retriever's technical `summaryRationale` under `"See the technical blueprint"` rather than displaying technical copy verbatim).
3. Render `unrecognizedRequirements` conditionally (`if (unrecognizedRequirements.length > 0)`), inviting conversational clarification in chat since deterministic fallbacks emit `[]`.
4. Replace the hardcoded `Retriever • Gemini 3.8 Flash` header badge (`InlineScopingChatCard.tsx:694`) and misleading cache status with honest runtime telemetry behind closed `Engine details` in client voice (`engine` / fallback status).

**Client voice**

- Title: `Describe your project`
- Sub: `Tell me what you need in plain English. I'll turn it into a technical scope and an itemized estimate. You can change everything.`
- Placeholder: `I run an interior design studio. I need a portfolio site with an enquiry form and online payments.`
- Pills: `Portfolio website`, `Online store`, `Booking system`, `Client portal`, `AI assistant`.
- After parsing, show a **plain summary**, not a match card:

```text
Here's what I understood:

A 5-page portfolio with a project gallery, an enquiry form, and online payments.
I've selected the Multi-Page Website package, Payments, and Email Workflows.
Estimated total: ₹1,15,000 (excluding applicable taxes).

Why these:
• Payments — so customers can pay you online.
• Email Workflows — so you get an enquiry notification and the client gets a receipt.

I wasn't sure about: blog, multi-language — reply with a sentence on what you have in mind, or adjust them in Step 2 below.
[Review & adjust]   [See the technical blueprint]
```

- Use `laymanDescription` for each selected feature. Do not invent new copy.
- Replace "87% match" with `I'm fairly confident — please review the 2 items I flagged.` Show the percentage only in engineer voice.
- Move latency/cache/tenant into `Engine details` (closed by default) or omit in client voice. Keep one proof line: `Live estimate powered by my Retriever engine.`

**Engineer voice**

- Keep `Intent Copilot`, technical pills, confidence score, module IDs, latency, cache, tenant.
- Add a `View as client` link that switches voice without losing state.

### 8.3 Position

- Client voice: chat **above** the manual goal grid. The grid becomes `Or pick manually`.
- Engineer voice: grid first; chat remains the alternative.

This is the "two doors" within one page. It does not duplicate the chat or the wizard.

---

## 9. Commercial clarity fixes

### 9.1 The guest email leak (trust + revenue)

**[V]** `StepCommercials.tsx` labels the field `Contact Email (Required to save proposal)`.

**[V]** `useIntakeFormState.ts` (`handleSubmitOnline`) validates only if the field is non-empty:

```ts
if (!user && formData.contactEmail && !emailRegex.test(formData.contactEmail.trim())) {
```

So an empty email passes. The flow then:

- persists the lead with `contact_email: 'lead@unauthenticated.client'` (`/api/client/intake-draft`);
- may trigger an admin alert if the company name is custom;
- sends the contact notification to `lead@unauthenticated.client`;
- shows `Scope Saved Successfully!` with no way to reply.

**Fix:** require a valid email for guest full-project submissions, matching the quick flow. Importantly, `IntakeForm.tsx:684, 694` and `QuickServiceFlow.tsx:610, 621` currently set `disabled={submitting || !formData.agreedToTerms}` on **both** Submit and Google Fast-Pass buttons, which prevents clicking either button to trigger inline validation (`agreedToTermsError` in `StepCommercials.tsx:596` is unreachable!). Remove `!agreedToTerms` from `disabled` on all four submit/fast-pass buttons (keep `disabled={submitting}`), validate guest email (`#intake-contact-email` with `required`, `aria-required="true"`, `aria-invalid`, `.inputError`, `.focus()`) + terms acceptance before `intake-draft`, and check `res.ok` on `/api/contact` rather than firing and forgetting (`useIntakeFormState.ts:1127-1141`, `L1249-1263`).

### 9.2 "Instant quote" vs "estimate"

**[V]** The page metadata and hero say `Instant Quote`. The total says `TOTAL BUILD INVESTMENT (ESTIMATE)`. The PDF and `ESTIMATE_DISCLAIMER` say estimate. The terms say a formal quote follows review.

**Locked copy standard:** Use `"Instant estimate"` / `"Estimated build investment"` (`Fixed price after review`) everywhere in `/scoping` UI; keep `"Instant Quote"` only in SEO metadata (`src/app/scoping/page.tsx`) if needed for search intent.

- Hero: `See an itemized estimate upfront — I'll review your scope personally and send a fixed quote within 24 hours, with zero sales pitches.`
- Total: `Estimated build investment` + `excluding applicable taxes`.
- Success: `I'll review this scope personally and reply within 24 hours at {email}.`
- Keep async-first positioning without sounding abrupt.

### 9.3 GST is conditional, but the total is not

**[V]** The 18% GST explanation appears only when `taxInvoicingPreference === 'corporate_gst'`. With `Standard Digital Receipt`, the total shows no tax note — and neither `StickyPriceBar.tsx` nor `QuickServiceFlow.tsx` shows a tax caveat next to their totals.

**Fix:** Always display `excluding applicable taxes` next to totals in **both** INR and USD across `StepCommercials.tsx`, `QuickServiceFlow.tsx`, and `StickyPriceBar.tsx`, while keeping the 18% GST detail under `corporate_gst`.

### 9.4 The MSA is not linked

**[V]** The checkbox says `I agree to the Master Services Agreement & Standard Commercial Terms`, but the text is not a link. The eight clauses are in an expander above.

**Fix:** make the phrase a clickable `<button type="button">` link that expands/scrolls to the existing terms accordion (`termsExpanded`), without introducing a separate legal page.

### 9.5 Navigation and contact

**[V]** `/scoping` nav has no Contact. Add `Contact` (`/#contact`) in both voices in Phase 0; in Phase 1, tailor the `/scoping` nav links by voice (see §5.4).

### 9.6 Logged-in auto-redirect (Full Project + Quick Service)

**[V]** Logged-in users in `handleSubmitOnline` redirect after `1200ms` (`useIntakeFormState.ts:1173-1177`), and logged-in users in `handleQuickSubmit` redirect at **`0ms`** (`useIntakeFormState.ts:1292-1294`), skipping the success screen entirely.

**Fix:** Remove **both** redirects and render the explicit success card with `[Download Proposal PDF]`, `[Continue to Dashboard]`, and `[Send a message]`.

---

## 10. Implementation plan

### Phase 0 — Trust quick wins (`[x]` Implemented & Verified 2026-12-08)

| Status | Change | Files | Acceptance | Tests |
|---|---|---|---|---|
| `[x]` | Show the DEV/BIZ switch on `/scoping` without resetting state | `Navbar.tsx` (`isAudiencePage`, render condition, fallback active value) | Switch visible on `/scoping` even when `audience === null` (desktop + mobile drawer); switching does not reset wizard | `Navbar.test.tsx`, `IntakeForm.test.tsx` |
| `[x]` | Default `/scoping` locally to `'business'` when `audience === null` | `Scrambler.tsx` (`defaultAudience?: Audience`), `ScopingHeader.tsx`, `IntakeForm.tsx`, `src/app/scoping/page.tsx` | Direct visitor sees client copy (`Instant estimate`) without persisting cookie/`localStorage` on mount; Home still shows `OnboardingSelector` | `ScopingHeader.test.tsx`, `Navbar.test.tsx`, `IntakeForm.test.tsx` |
| `[x]` | Add the human strip | `ScopingHeader.tsx` + `scoping.module.css` | Portrait (`/images/profile-comic.webp` / `profile-noir.webp`), `Prateeq Sharma — Independent Full-Stack & AI Engineer`, warm first-person note + `within 24 hours` promise, quiet inline `Message me →` (`/#contact`) above gate | `ScopingHeader.test.tsx` |
| `[x]` | Add Contact to `/scoping` nav | `Navbar.tsx` | `Contact` (`/#contact`) present in `/scoping` nav in both voices | `Navbar.test.tsx` |
| `[x]` | Fix success screen & remove both redirects | `IntakeForm.tsx`, `useIntakeFormState.ts`, `drawers.module.css` | Guest & logged-in (Full Project + Quick Service) stay on success screen; CTA `Send my brief for review`; shows submitted email, 24h promise, `[Download Proposal PDF]`, `[Continue to Dashboard]`, `[Send a message]`; zero `1200ms` or `0ms` auto-redirects; fixed `prevStepRef` initial-mount Lenis scroll bug so visitors land at `scrollY = 0` seeing Hero + Human Strip | `useIntakeFormState.test.tsx`, `QuickServiceFlow.test.tsx`, `IntakeForm.test.tsx` |
| `[x]` | Require valid guest email & enable inline submit/fast-pass validation | `useIntakeFormState.ts`, `IntakeForm.tsx`, `StepCommercials.tsx`, `QuickServiceFlow.tsx` | Empty/invalid guest email blocks full-project submit, focuses `#intake-contact-email` (`aria-invalid` + `.inputError`); `disabled={submitting}` on Submit & Fast-Pass allows `agreedToTermsError` & email validation to trigger; checks `/api/contact` response | `useIntakeFormState.test.tsx`, `StepCommercials.test.tsx`, `QuickServiceFlow.test.tsx`, `IntakeForm.test.tsx` |
| `[x]` | Always show tax note & normalize "estimate" copy | `StepCommercials.tsx`, `QuickServiceFlow.tsx`, `StickyPriceBar.tsx`, `ScopingHeader.tsx`, `styles/*.module.css` | `excluding applicable taxes` always shown in both INR & USD (`corporate_gst` retains 18% GST note); `Instant estimate` used across UI | `StepCommercials.test.tsx`, `QuickServiceFlow.test.tsx`, `StickyPriceBar.test.tsx`, `ScopingHeader.test.tsx` |
| `[x]` | Link the MSA to existing terms expander | `StepCommercials.tsx`, `drawers.module.css` | Clicking terms phrase opens & scrolls to `#intake-commercial-terms-list` (`termsExpanded`) | `StepCommercials.test.tsx` |
| `[x]` | Replace anonymous `.socialProofBox` quote | `IntakeForm.tsx`, `wizard.module.css` | Anonymous `"B2B SaaS Founder"` removed; replaced with non-link `.checkoutReassurance` under Submit (no outbound funnel leak) | `IntakeForm.test.tsx` |
| `[x]` | Rename "discovery wedge" copy | `StepGoalArchetype.tsx` | Client-visible copy uses `NOT SURE YET? — Paid Architecture Audit` / `Start with a paid architecture audit` (async 3-page plan, no `"wedge"` or ambiguous `"60-minute working session"`) | `StepGoalArchetype.test.tsx` |

#### Phase 0 Execution Record & Discovered Phase 1 Notes

- **Modified runtime files:**
  - `src/components/ui/Navbar.tsx`, `src/components/ui/Navbar.module.css` (`isScopingPage`, `showAudienceToggle`, `activeAudienceValue`, `Contact` `/#contact`, responsive `<= 1100px` hamburger + `1101px–1440px` Noir/Azure zero-overflow nav sizing)
  - `src/components/ui/Scrambler.tsx` (`defaultAudience?: Audience`)
  - `src/app/scoping/page.tsx`, `src/app/scoping/ScopingHeader.tsx`, `src/app/scoping/scoping.module.css`
  - `src/components/Intake/IntakeForm.tsx`, `src/components/Intake/useIntakeFormState.ts`, `src/components/Intake/StepCommercials.tsx`, `src/components/Intake/QuickServiceFlow.tsx`, `src/components/Intake/StickyPriceBar.tsx`, `src/components/Intake/StepGoalArchetype.tsx`
  - `src/components/Intake/styles/wizard.module.css`, `src/components/Intake/styles/steps.module.css`, `src/components/Intake/styles/drawers.module.css` (`.termsSectionAnchor { scroll-margin-top: 90px; }`)
- **Modified / added test files:**
  - `src/components/ui/__tests__/Navbar.test.tsx`
  - `src/components/Intake/__tests__/ScopingHeader.test.tsx`
  - `src/components/Intake/__tests__/useIntakeFormState.test.tsx` *(includes `#recaptcha-script` injection, token passing, `onerror`/retry, Step 1 `emailSubmitAttempted` guard)*
  - `src/components/Intake/__tests__/StepCommercials.test.tsx` *(includes MSA terms focus + re-scroll when already expanded)*
  - `src/components/Intake/__tests__/QuickServiceFlow.test.tsx` *(includes valid-email server-error guard + `#quick-contact-email-error`)*
  - `src/components/Intake/__tests__/StickyPriceBar.test.tsx`
  - `src/components/Intake/__tests__/StepGoalArchetype.test.tsx`
  - `src/components/Intake/__tests__/IntakeForm.test.tsx` *(new — includes valid-email guard when `/api/contact` returns `"email"` in error)*
  - `src/lib/__tests__/seo.test.ts` *(verified compatible — no change needed)*
- **Discovered notes for Phases 1–2:**
  1. **Remaining `"60-minute"` / `"discovery wedge"` catalog copy outside Phase 0 scope:** Found in `src/data/intakeQuestionnaireDefaults.json:36` (`ai_strategy_audit` engine tagline/description — keep synced with Supabase seed/audit when updated), `src/data/resume.json:264`, `src/lib/scoping/blueprintCatalog.ts:384-386`, `src/app/services/page.tsx:77`, and `src/content/posts/how-much-does-a-custom-nextjs-saas-mvp-cost-in-2026.md:23`. Address catalog copy cleanup in Phase 1/2 (note Supabase parity rules).
  2. **Initial mount scroll & MSA scroll isolation in `IntakeForm.tsx` / `StepCommercials.tsx`:** Replaced `isFirstMountRef` with `prevStepRef` on `[currentStep, lenis]` because `LenisProvider` populates `lenis` after initial render, which previously auto-scrolled visitors past `ScopingHeader` + the Human Strip on page load. Added `.termsSectionAnchor { scroll-margin-top: 90px; }` and `pendingTermsScrollRef` `useEffect` in `StepCommercials.tsx` so clicking `#intake-terms-link` scrolls `#intake-commercial-terms` cleanly below the sticky `Navbar` and moves keyboard focus to `#intake-commercial-terms-list`. Keep both patterns when touching `IntakeForm.tsx` / `StepCommercials.tsx` in Phase 1.
  3. **reCAPTCHA v3 script lifecycle on `/scoping` (`useIntakeFormState.ts` + `IntakeForm.tsx`):** Restored `<script id="recaptcha-script">` dynamic loading (`injectRecaptchaScript` + `loadRecaptchaScript(true)` retry), reading `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` at execution time so `/api/contact` receives a valid `recaptchaToken` whenever reCAPTCHA is configured (and surfaces `recaptchaUnavailable` + Retry UI if blocked).
  4. **Noir/Azure `SegmentedToggle` & CSS `:hover` note:** `SegmentedToggle` does not set `id` on its DOM container (`layoutId` only), and CSS hover rules on inline links (`Message me →`, MSA terms button) use opacity shifts so Noir cyan (`--neon-cyan`) / Azure accent stays recognizable on hover. Note `Navbar.module.css` uses `<= 1100px` for mobile/tablet hamburger drawer so `1024px` iPad landscape in Noir monospace fits with `0px` horizontal overflow.

### Phase 1 — Client voice (3–5 days)

| Change | Files | Acceptance |
|---|---|---|
| `data-audience` attribute on the wizard root + inline voice cue | `IntakeForm.tsx`, `intakeStyles.ts`, `ScopingHeader.tsx` | CSS targets `[data-audience='business']`; quiet inline link explains `Plain-English client guide · Switch to engineer view` alongside top-nav `DEV`/`BIZ` |
| Flip Step 2 card hierarchy (all 4 categories visible + Step 1 goal highlight) | `StepTechnicalScope.tsx`, `steps.module.css` | All 4 feature categories remain visible; modules matched to the Step 1 goal are visually highlighted and optional enterprise add-ons softened; client voice shows `laymanDescription` first, technical label small caption, price right, visible `Details` trigger (`≥ 44px` target); fixes nested `<button>` inside `role="radio"` a11y issue |
| Rename step titles and gate | `StepGoalArchetype.tsx`, `ServiceTypeGate.tsx` | "What are you building?", "Start something new", "Improve an existing site" in client voice |
| Locked module explanations & `Details` popover order | `StepTechnicalScope.tsx`, `StepCommercials.tsx` | Outcome language in client voice (`REQUIRED`), dependency language in developer voice; popover leads with `laymanDescription` in client voice and `techSpecs` in developer voice |
| Voice-differentiated `/scoping` navigation | `Navbar.tsx` | `business`: `Home`, `Services`, `How it works` (`/async`), `Client Portal`, `Contact` (hides `Terminal` & `Playground` from top nav); `developer`: full technical nav + `Contact` |
| Copy pass on Step 3/4 & resolved funnel attribution column | `StepBrandKit.tsx`, `StepCommercials.tsx`, `useIntakeFormState.ts`, `supabase/migrations/`, `supabase_schema.sql`, `/api/client/intake-draft`, `/admin` | Zero "CPQ", "archetype", "wedge", "SOW" in client-visible labels; `communication_identity` persists the wizard's resolved `activeAudience` (`audience ?? 'business'`, never raw `null` cookie) on `intake_leads` (verified via `npm run db:audit` and `audit_contracts.py`) |

### Phase 2 — Chat as the front door (3–5 days, `Prateek_website` only — Retriever-verified)

| Change | Files | Acceptance |
|---|---|---|
| Audience-aware Retriever system prompt & streaming fallback | `InlineScopingChatCard.tsx`, `src/app/api/scoping/chat/route.ts`, `src/lib/scoping/promptBuilder.ts` | Passes `audience` to `/api/scoping/chat`; `business` system prompt instructs Retriever to avoid raw catalog IDs & RLS/pgvector jargon; leverages `chat.py` `_chat_cache_key` isolation with zero Retriever redeploy; cleans escrow fallback tone (`chat/route.ts:91`) |
| Client-voice title, placeholder, pills & honest header badge | `AiScopingPromptBar.tsx`, `InlineScopingChatCard.tsx` | Plain-English examples; no `pgvector` in client placeholder; replaces hardcoded `Retriever • Gemini 3.8 Flash` badge (`L694`) with truthful runtime/client status |
| Unified `<blueprint_action>` schema + `laymanDescription` summary card | `src/lib/scoping/blueprintCatalog.ts`, `InlineScopingChatCard.tsx`, `AiScopingPromptBar.tsx` | Extends `buildCanonicalBlueprintBlock()` & `ParsedBlueprint`; client summary composes headline/bullets from engine + module `laymanDescription` (keeping Retriever's technical `summaryRationale` under `"See the technical blueprint"`); conditionally invites follow-up when `unrecognizedRequirements` is non-empty |
| Per-module "why" & confidence handling | `InlineScopingChatCard.tsx` | Selected modules show one plain sentence (`laymanDescription`); client voice uses `"review these items"` instead of bare match percentage |
| Move telemetry & position chat above grid in client voice | `AiScopingPromptBar.tsx`, `StepGoalArchetype.tsx` | Client voice: one proof line + closed `Engine details` (truthful about `parse-intent` latency/fallback instead of `Active` cache), chat first above manual grid (`Or pick manually`); developer voice unchanged |

### Phase 3 — Engineer continuity and PDF (2–4 days)

| Change | Files | Acceptance |
|---|---|---|
| Fix Terminal `scope analyze` keys & rehydration bypass | `src/lib/terminalScoping.ts`, `useIntakeFormState.ts` | `scope analyze` reads `baseEngineId`, `featureIds`, `summaryRationale`, `confidenceScore`; `prateeq_pending_scope` sets `serviceType = 'full'` automatically, bypassing `ServiceTypeGate` |
| Two-way Terminal continuity | `IntakeForm.tsx`, `useIntakeFormState.ts`, `terminalScoping.ts` | Developer voice shows `Open this scope in Terminal` (writes `prateeq_pending_scope`); Terminal offers `View as client` (switches `audience` to `'business'` and opens `/scoping` without clearing cart) |
| Executive vs SOW PDF selection & preview | `StepCommercials.tsx`, `ProposalExecutiveBriefPDF.tsx`, `ScopingBriefPDF.tsx`, `pdf-smoke.test.ts` | Offer existing 1-page Executive Brief alongside 3-page Scoping Brief in Step 4; `pdf-smoke.test.ts` pinned page counts preserved in both themes |

### Phase ordering rationale

Phase 0 removes the trust leaks and makes the page human. Phase 1 changes hierarchy without touching data. Phase 2 promotes what already exists. Phase 3 is optional and should not block the first three.

---

## 11. Measurement

Track the funnel by communication identity. Minimum viable instrumentation:

| Metric | Source | Why |
|---|---|---|
| `/scoping` entry → gate selection | `page_visits` + client event | Is the new gate clearer? |
| Gate → Step 2 → Step 4 → submit | client events | Where does the client drop? |
| Chat prompt → blueprint applied → submit | `scoping_chat_traces` + client event | Is the chat actually the front door? |
| Guest email capture rate | `intake_leads.contact_email` | Is the leak fixed? |
| PDF downloads on success | client event | Is the tangible artifact being used? |
| `Details` opens | client event | Are clients seeking depth, or ignoring it? |
| Voice switch rate | `audience` cookie change | Is the default right? |

**Locked decision (Phase 1 DB schema update):** Add a `communication_identity` column (`TEXT`, nullable, `'business' | 'developer'`) to `intake_leads` via a real Supabase migration (`supabase/migrations/YYYYMMDDHHMMSS_...`, executed via `apply_migration`, synced into `supabase_schema.sql`, wired through `/api/client/intake-draft` and `/admin` views, and verified with `npm run db:audit` + `python3 scripts/audit_contracts.py`). Crucially, send the wizard's **resolved `activeAudience`** (`audience ?? 'business'`), not the raw cookie, so direct `/scoping` visitors are attributed accurately instead of logging `null`.

Do not optimize for "time on page." The goal is a confident submission, not dwell time.

---

## 12. Risks and anti-patterns

| Risk | Why it hurts | Mitigation |
|---|---|---|
| Building a second "simple" wizard | Doubles maintenance, splits state, diverges pricing | One wizard, two voices |
| Adding a `businessLabel` field to every catalog item | Schema, sync, PDF, and tests all change | Reuse `laymanDescription`; reorder, don't duplicate |
| Hiding technical depth in business mode | Technical buyers feel talked down to; trust drops | Keep `Details` and the engineer switch visible |
| Using AI to generate testimonials or proof | Destroys credibility if discovered | Real names, real links, or nothing |
| Auto-redirecting on success | The trust peak is skipped | Explicit `Continue` button |
| Making "BIZ" mean "cheap" or "dumbed down" | The client feels patronized | "Client view" = outcome-first, not less truthful |
| Removing Terminal from the product | Loses a genuine differentiator | Keep it; isolate it from the client path |
| Over-simplifying labels to vagueness | Engineers read it as marketing | Outcome + spec, always |

---

## 13. Resolved decisions (Locked 2026-12-08)

All open audit questions were verified against the codebase and resolved on 2026-12-08:

1. **Full roadmap scope:** All 4 phases (Phases 0–3) are approved in sequence; Phase 0 starts first in isolation.
2. **Default `/scoping` voice (`audience === null`):** Default `/scoping` locally to `'business'` **without** persisting cookie/`localStorage` on mount (so Home still shows `OnboardingSelector`; clicking `DEV`/`BIZ` persists).
3. **Navigation by voice:** Phase 0 unhides the `DEV`/`BIZ` toggle and adds `Contact` (`/#contact`) to `/scoping` in both voices. Phase 1 splits `/scoping` nav: `business` shows `Home`, `Services`, `How it works` (`/async`), `Client Portal`, `Contact` (leaving `Terminal` & `Playground` in `Footer`); `developer` keeps the full engineering nav + `Contact`.
4. **Human strip author & promise:** `Prateeq Sharma — Independent Full-Stack & AI Engineer` (canonical public spelling matching `Navbar`, `About`, `Footer`, `ScopingBriefPDF`, and `notifications@prateeq.in`), `within 24 hours` (7 days, matching `emailNotification.ts:211`), warm first-person prose + quiet inline `Message me →` (`/#contact`), using `/images/profile-comic.webp` (Azure) and `/images/profile-noir.webp` (Noir).
5. **Proof & checkout reassurance:** Remove `.socialProofBox` anonymous `"B2B SaaS Founder"` quote under Submit and replace that checkout slot with a quiet non-link human reassurance (keeping live `/rag` product proof in portfolio/services or post-submission surfaces rather than leaking checkout traffic right below Submit).
6. **Success screen, Submit CTA & Quick Service parity:** Name the Step 4 CTA `Send my brief for review` (matching `"Your brief is with me"`), enable inline validation on both Submit and Google Fast-Pass (`disabled={submitting}`), and remove both the `1200ms` full-project redirect AND the `0ms` logged-in Quick Service redirect (`useIntakeFormState.ts:1173-1177, 1292-1294`). Unified card shows email, 24h promise, `[Download Proposal PDF]`, `[Continue to Dashboard]`, `[Send a message]` (`/#contact`). No `[Book a 15-min call]` link.
7. **Quote vs estimate & Discovery wording:** Use `"Instant estimate"` / `"Estimated build investment"` (`Fixed price after review`) across `/scoping` UI; reword the Step 1 discovery box as an async `Paid Architecture Audit` (3-page build plan in 48h, removing ambiguous `"60-minute working session"` copy).
8. **Tax caveat:** Always show `excluding applicable taxes` next to totals in both INR & USD across `StepCommercials`, `QuickServiceFlow`, and `StickyPriceBar`, while keeping 18% GST details under `corporate_gst`.
9. **Step 2 visibility & inline voice cue (Phase 1):** Keep all 4 feature categories visible; flip card hierarchy (`laymanDescription` first, technical label caption, visible `Details` trigger) while visually highlighting Step 1-matched modules and softening optional enterprise add-ons; add an inline voice cue alongside top-nav `DEV`/`BIZ`.
10. **Chat schema & Retriever parity (Phase 2):** Keep Retriever backend unchanged (`chat.py` already honors caller `system` messages and hashes Redis cache by full `messages`); pass `audience` into `/api/scoping/chat` -> `buildScopingArchitectSystemPrompt(catalog, audience)` / `buildFallbackResponseText`, extend `blueprintCatalog.ts` `<blueprint_action>` + `ParsedBlueprint`, compose client summary cards from `laymanDescription` (relegating Retriever's technical `summaryRationale` to `"See the technical blueprint"`), gate flagged items on `unrecognizedRequirements.length > 0`, and replace the hardcoded `Gemini 3.8 Flash` badge (`InlineScopingChatCard.tsx:694`).
11. **Funnel attribution & Phase 3 continuity:** Persist resolved `activeAudience` (`audience ?? 'business'`) into `intake_leads.communication_identity` via Supabase migration (`npm run db:audit` + `audit_contracts.py`). In Phase 3, align `terminalScoping.ts` `scope analyze` keys, bypass `ServiceTypeGate` when `prateeq_pending_scope` rehydrates, add two-way Terminal links (`Open this scope in Terminal` / `View as client`), and offer 1-page `ProposalExecutiveBriefPDF.tsx` alongside 3-page `ScopingBriefPDF.tsx`.

---

## 14. Audit checklist (Verified 2026-12-08)

Verified against code before Phase 0 implementation:

### Identity and routing

- [x] `Navbar.tsx`: `isAudiencePage` excludes `/scoping` and `/terminal` (allows `/` and `/blog*` only).
- [x] `Navbar.tsx`: toggle gated by `audience && isAudiencePage` on both desktop (`L665`) and mobile (`L806`).
- [x] `ThemeContext.tsx`: `audience` persists via cookie + localStorage; `setAudience` is independent from `theme`.
- [x] `ClientLayout.tsx`: `OnboardingSelector` renders only on `/` when `audience === null`.
- [x] `OnboardingSelector.tsx`: "Need a Website" card promises the project scoping wizard (`L112`).
- [x] `ScopingHeader.tsx`: `developer` and `business` strings are identical.
- [x] `IntakeForm.tsx`: reads only `theme` (`L54`), not `audience`.
- [x] `Navbar.tsx`: `/scoping` nav has no Contact and includes Terminal (`L127-136`).

### Wizard content

- [x] `StepGoalArchetype.tsx`: "PAID DISCOVERY WEDGE", "SELECT DISCOVERY WEDGE", "ACTIVE WEDGE", "Or Manually Select Primary Goal Archetype".
- [x] `StepTechnicalScope.tsx`: Step 2 title, `TECHNICAL ARCHITECTURE SPECS`, card order (label → info → price → layman), dependency-based `REQUIRED` badges, plus nested `<button>` inside `role="radio"` and `18×18` `.infoBtn`.
- [x] `StepCommercials.tsx`: `TOTAL BUILD INVESTMENT (ESTIMATE)`, conditional 18% GST note, non-linked MSA checkbox, `QuickServiceFlow` & `StickyPriceBar` also omit universal tax caveat.
- [x] `IntakeForm.tsx`: generic guest success copy, `1200ms` redirect (`useIntakeFormState.ts`), `0ms` Quick Service redirect (`useIntakeFormState.ts:1292-1294`), anonymous `"B2B SaaS Founder"` `.socialProofBox`.
- [x] `StickyPriceBar.tsx`: "Live Pure Additive Arithmetic Formula".

### Chat, prompt builder, and Retriever integration

- [x] `AiScopingPromptBar.tsx`: technical title, `pgvector`/`Stripe` placeholder, telemetry bar; `parse-intent/route.ts:246` hardcodes `semanticCacheHit = false` (so `Active (HNSW pgvector)` cache badge never fires there).
- [x] `InlineScopingChatCard.tsx`: `"Lead Solutions Architect"` greeting, technical prompts, hardcoded `Retriever • Gemini 3.8 Flash` badge (`L694`), and no `audience` sent to `/api/scoping/chat`.
- [x] `src/lib/scoping/promptBuilder.ts`: single technical system prompt (`L32-51`) & fallback builder (`buildFallbackResponseText`) regardless of audience.
- [x] **Verified against `retriever`:** `chat.py:544-556, 590, 676-679` uses caller's `system` prompt and caches by full `messages` array; `tenant.py:503, 520-696` & `schemas/intent.py:47-58` hardcode `"CPQ Intent Classifier"` and technical `summary_rationale` (with `unrecognized_requirements: []` in fallbacks); `buildCanonicalBlueprintBlock()` (`blueprintCatalog.ts`) omits `summaryRationale` / `unrecognizedRequirements`.

### Submission and follow-up

- [x] `useIntakeFormState.ts`: guest email validation skipped when empty (`L1079`), `'lead@unauthenticated.client'` fallback (`L1132`), `1200ms` redirect (`L1173-1177`), `0ms` quick redirect (`L1292-1294`), `/api/contact` not checked for `res.ok`, `disabled={submitting || !agreedToTerms}` blocks validation triggers (`IntakeForm.tsx:694`, `QuickServiceFlow.tsx:621`).
- [x] `/api/client/intake-draft/route.ts`: persists lead with fallback email.
- [x] `/api/contact/route.ts`: calls `sendContactConfirmationNotification` when email is valid & reCAPTCHA passes (or no secret key).
- [x] `emailNotification.ts`: `"within 24 hours"` promise (`L211`, 7 days).

### Terminal bridge

- [x] `terminalScoping.ts`: `scope analyze/add/remove/cart/export/checkout/open` implemented; `scope analyze` reads stale `parse-intent` keys (`suggestedEngineId`, `suggestedFeatureIds`, `rationale`, `confidence`).
- [x] `useTerminalCommands.ts`: `triggerOpenVisualScoping` writes `prateeq_pending_scope` and navigates.
- [x] `useIntakeFormState.ts`: rehydrates `prateeq_pending_scope` when no preset params, but keeps `serviceType === null` (lands on gate).
- [x] No link from `/scoping` to `/terminal` exists.

### Tests to update (across Phases 0–3)

- [ ] `Navbar.test.tsx` (`[x]` Phase 0: audience toggle visibility on `/scoping` desktop+mobile when `audience === null`, `Contact` link; `[ ]` Phase 1 voice-specific links).
- [x] `ScopingHeader.test.tsx` (Phase 0 complete: business default when `audience === null`, estimate copy, human strip + Azure/Noir portraits).
- [ ] `useIntakeFormState.test.tsx` (`[x]` Phase 0: required guest email + focus, no `1200ms`/`0ms` auto-redirects, `res.ok` contact error check; `[ ]` Phase 3 `prateeq_pending_scope` `serviceType`).
- [x] `StepCommercials.test.tsx`, `QuickServiceFlow.test.tsx`, `StickyPriceBar.test.tsx`, `IntakeForm.test.tsx` (Phase 0 complete: `excluding applicable taxes`, clickable MSA terms link, validation triggers without `!agreedToTerms` disable lock, non-link checkout reassurance, unified CTA & explicit success card).
- [ ] `StepGoalArchetype.test.tsx` (`[x]` Phase 0: Paid Architecture Audit copy without `"wedge"`; `[ ]` Phase 1/2 layout).
- [ ] `StepTechnicalScope.test.tsx` (Phase 1 card hierarchy flip, visible `Details` trigger, nested button fix).
- [ ] `AiScopingPromptBar.test.tsx`, `InlineScopingChatCard.test.tsx`, `scoping-chat.test.ts` (Phase 2 schema & client summary).
- [ ] `terminalScoping.test.ts`, `intake-draft.test.ts` (Phase 3 key fixes & `communication_identity` column).
- [ ] `scoping-smoke.test.ts`, `seo.test.ts`, `pdf-smoke.test.ts` (pricing invariants, link names, Phase 3 PDF choice; `seo.test.ts` verified passing in Phase 0).

---

## 15. Appendix A — Code map (as of 2026-12-08)

| Concern | File | Symbols / notes |
|---|---|---|
| Audience state | `src/context/ThemeContext.tsx` | `audience`, `setAudience`, cookie + localStorage |
| Server identity | `src/app/layout.tsx`, `src/proxy.ts` | `x-audience`, cookie parsing |
| Toggle visibility | `src/components/ui/Navbar.tsx` | `isAudiencePage`, `audience && isAudiencePage` |
| Scoping nav | `src/components/ui/Navbar.tsx` | `pathname.startsWith('/scoping')` |
| First-visit selector | `src/components/ui/OnboardingSelector.tsx` | Home only |
| Scoping header | `src/app/scoping/ScopingHeader.tsx` | Identical dev/biz strings |
| Wizard shell | `src/components/Intake/IntakeForm.tsx` | Reads `theme` only; success card |
| Wizard state | `src/components/Intake/useIntakeFormState.ts` | Submit, guest email, redirect, PDF |
| Gate | `src/components/Intake/ServiceTypeGate.tsx` | "Full Project Build" / "Quick Service" |
| Step 1 | `src/components/Intake/StepGoalArchetype.tsx` | Archetype, greenfield, discovery wedge |
| Step 2 | `src/components/Intake/StepTechnicalScope.tsx` | Module matrix, info popovers, locks |
| Step 3 | `src/components/Intake/StepBrandKit.tsx` | Brand readiness |
| Step 4 | `src/components/Intake/StepCommercials.tsx` | Total, GST, MSA, payment split |
| Sticky bar | `src/components/Intake/StickyPriceBar.tsx` | "Architecture Cart" |
| Chat prompt | `src/components/Intake/AiScopingPromptBar.tsx` | Pills, placeholder, telemetry |
| Chat card | `src/components/Intake/InlineScopingChatCard.tsx` | Greeting, blueprint card |
| Chat API | `src/app/api/scoping/chat/route.ts` | Streaming via Retriever `/chat/completions`, fallback, escrow line (`L91`), trace |
| Chat prompts | `src/lib/scoping/promptBuilder.ts` | `buildScopingArchitectSystemPrompt`, `buildFallbackResponseText` |
| Intent parser | `src/app/api/scoping/parse-intent/route.ts` | Calls Retriever `/intent/classify` (`schemas/intent.py`); `semanticCacheHit = false` |
| Retriever engine | `retriever/apps/api/src/routers/chat.py`, `tenant.py`, `schemas/intent.py` | Caller `system` + `_chat_cache_key` isolation; technical `ScopingIntentResult` |
| Catalog | `src/data/intakeQuestionnaireDefaults.json` | 5 engines, 20 features, 4 care plans, 3 brand options |
| Pricing | `src/lib/pricing.ts` | `calcQuote`, dependencies, `ESTIMATE_DISCLAIMER` |
| Terminal CLI | `src/lib/terminalScoping.ts` | `scope` command family |
| Terminal bridge | `src/components/ui/useTerminalCommands.ts` | `triggerOpenVisualScoping` |
| PDF | `src/components/pdf/ScopingBriefPDF.tsx` | Name, contact, signature |
| Email | `src/lib/emailNotification.ts` | 24-hour promise |
| Lead persistence | `src/app/api/client/intake-draft/route.ts` | `lead@unauthenticated.client` fallback |

---

## 16. Appendix B — Copy bank

Use these as starting points; keep the brand voice. Do not paste all of them at once.

### Hero (client)

```text
FIXED-SCOPE SOFTWARE & AI

Tell me what you need.
See the price.

See an itemized estimate upfront — I'll review your scope personally
and send a fixed quote within 24 hours, with zero sales pitches.

[Describe your project]   [Or build it manually ↓]
```

### Human strip

```text
Prateeq Sharma — Independent Full-Stack & AI Engineer

I design and build every project myself — no account managers, no handoffs.
Share your project below and I'll review it personally and write back within 24 hours.

Just want to ask something first? Message me →
```

### Gate

```text
Start something new
A new website, web app, or AI tool.

Improve an existing site
Redesign, rebuild, or add to what you already have.
```

### Step 1 — Paid discovery banner (bottom of manual options)

```text
Not sure what fits?
Start with a paid architecture audit — share your workflow and get a
3-page custom build plan within 48 hours, with no obligation to build.
```

### Step 2 card (client)

```text
Customers can pay you online.
Payment Gateway Integration (Razorpay)   +₹25,000   [Details]
```

### Details popover (client)

```text
What this gives you
Customers can pay by card, UPI, or subscription, and get an automatic receipt.

Under the hood
Razorpay webhooks, idempotent settlement, PCI-compliant hosted checkout.
```

### Chat summary (client)

```text
Here's what I understood:

A 5-page portfolio with a project gallery, an enquiry form, and online payments.
I've selected the Multi-Page Website package, Payments, and Email Workflows.
Estimated total: ₹1,15,000 (excluding applicable taxes).

Why these:
• Payments — so customers can pay you online.
• Email Workflows — so you get an enquiry notification and the client gets a receipt.

I wasn't sure about: blog, multi-language — reply with a sentence on what you have in mind, or adjust them in Step 2 below.
[Review & adjust]   [See the technical blueprint]
```

### Success

```text
Your brief is with me.

I'll review this scope personally and reply within 24 hours
at {email}. Your PDF is ready now — keep it for your records.

[Download Proposal PDF]   [Continue to Dashboard]   [Send a message]
```

### Terms

```text
I agree to the commercial terms below.
50% to start, 50% at launch. 30-day warranty. Liability capped at fees paid.
New Delhi jurisdiction. 100% IP transfer on final payment.
```

---

## 17. Appendix C — One-page summary for the next agent

**Do this, in order:**

1. **Phase 0:** Show the `DEV`/`BIZ` switch on `/scoping`; default local un-persisted `audience === null` to `'business'`; add Contact to `/scoping` nav; add the human strip (`Prateeq Sharma — Independent Full-Stack & AI Engineer`, warm first-person note + `within 24 hours`, `/images/profile-comic.webp` / `profile-noir.webp`, quiet inline `Message me →`); remove anonymous `.socialProofBox` under Submit (non-link human reassurance, zero outbound leak); use `Send my brief for review` + inline validation on Submit & Fast-Pass; fix success screen + remove `1200ms` & `0ms` redirects; require guest email + check `/api/contact`; always show `excluding applicable taxes`; link MSA checkbox to terms expander; rename `"discovery wedge"` to async `Paid Architecture Audit`.
2. **Phase 1:** Wire `data-audience` into the wizard + quiet inline voice cue alongside navbar `DEV`/`BIZ`; keep all 4 Step 2 categories visible while highlighting Step 1-matched modules, flipping card hierarchy (`laymanDescription` first, `Details` trigger, nested-button a11y fix); split `/scoping` top nav by voice; clean Step 1/3/4 client copy; persist resolved `activeAudience` into `intake_leads.communication_identity` via Supabase migration.
3. **Phase 2:** Pass `audience` through `/api/scoping/chat` into `promptBuilder.ts` (zero Retriever redeploy needed thanks to `_chat_cache_key`); extend `blueprintCatalog.ts` `<blueprint_action>`; compose plain summaries from `laymanDescription` instead of Retriever's technical `summary_rationale`; guard `unrecognizedRequirements` when empty; remove hardcoded `Gemini 3.8 Flash` badge; position chat above manual grid in client voice.
4. **Phase 3:** Fix `terminalScoping.ts` `scope analyze` keys + `prateeq_pending_scope` `serviceType` bypass; add two-way Terminal links (`Open this scope in Terminal` in `developer` voice / `View as client` in Terminal); offer 1-page `ProposalExecutiveBriefPDF` alongside 3-page `ScopingBriefPDF`.

**Do not:**

- build a second wizard or a separate "simple" page;
- duplicate catalog fields (`businessLabel`) or hide feature categories behind collapsed groups;
- hide specs, taxes, or caveats;
- fabricate proof or link unbacked call schedulers;
- replace the lab identity with generic agency copy.

**Definition of done:**

A non-technical buyer can describe their project, understand what was selected and why, see a price with tax clarity, see a real person, submit with a working email, and download a PDF — without ever seeing "CPQ", "archetype", "wedge", or "tenant ID."

A technical buyer can still see the module matrix, specs, topology, telemetry, and terminal bridge — and can switch to client voice without losing the scope.

---

## 18. Change log

| Date | Change |
|---|---|
| 2026-12-08 | Initial brief. Analysis only; no code changes. |
| 2026-12-08 (v2) | Audited against codebase and finalized all 11 decisions across Phases 0–3 (`Default local business without persistence`, human strip copy & real portraits, live `/rag` proof card, `0ms` + `1200ms` redirect removal, no call-booking link, universal tax note, `communication_identity` migration, Step 2 full-category visibility, `<blueprint_action>` schema extension, Terminal key/rehydration fixes, and verified test impact). |
| 2026-12-08 (v3) | Human-touch & conversion polish: removed outbound `/rag` leak beneath Submit in favor of non-link checkout reassurance, aligned Step 4 CTA (`Send my brief for review`), fixed `Prateeq Sharma` spelling parity across UI/PDF/email, moved async `Paid Architecture Audit` to Step 1 (removing `"60-minute working session"` clash), updated Submit + Fast-Pass disabled parity, smoothed Hero/Human Strip/Chat copy, added Phase 1 inline voice cue + Step 2 visual matching highlight + resolved `activeAudience` DB attribution. |
| 2026-12-08 (v4) | Verified against `retriever` (`chat.py`, `tenant.py`, `schemas/intent.py`): confirmed caller `system` message + `_chat_cache_key` isolation require zero Retriever backend edits; fixed Phase 2 to adapt `promptBuilder.ts` by `audience`, compose client summary cards from `laymanDescription` instead of Retriever's technical `summary_rationale`, guard empty `unrecognizedRequirements`, and replace hardcoded `Gemini 3.8 Flash` badge and `parse-intent` cache telemetry claims. Phase 0 unaffected. |
| 2026-12-08 (v5) | **Phase 0 Complete — Phase 1 Ready:** Implemented and verified all Phase 0 trust quick wins (`Navbar` + responsive `<= 1100px`/`1101px–1440px` sizing, `Scrambler`, `ScopingHeader` + human strip, `IntakeForm` + `prevStepRef` scroll fix + Retry reCAPTCHA reload, `useIntakeFormState` + `#recaptcha-script` injection, `StepCommercials` + `.termsSectionAnchor` + focus/scroll, `QuickServiceFlow` + inline email guard, `StickyPriceBar`, `StepGoalArchetype`, CSS modules, and 8 component/hook tests including new `IntakeForm.test.tsx`). Passed `npx tsc --noEmit`, `npm test` (`117/117` files, `981/981` tests), `npm run lint`, and headless Chromium visual checks (`Azure`/`Noir`, `390px–1440px` desktop/mobile, `BIZ`/`DEV`). Recorded remaining out-of-scope `"60-minute"` catalog occurrences (`intakeQuestionnaireDefaults.json`, `resume.json`, `blueprintCatalog.ts`, `services/page.tsx`) for Phases 1–2. |
