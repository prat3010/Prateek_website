# Architectural Learnings & Episodic Memory Bank (`Prateek_website`)

This document serves as the **Episodic Long-Term Memory** for AI agents and developers working on `Prateek_website`. AI agents MUST consult this file before undertaking architecture modifications, refactors, or debugging sessions to prevent repeating known traps.

---

## 1. UI & Layout Traps

### Quirk: `ScrollSection` Containing Block Trapping Fixed Modals
- **Context / Framework**: Framer Motion + Next.js 16
- **Symptom**: Modals, drawer sidebars, toasts, or fullscreen overlays rendered inside a section appear shifted, clipped, or relative to the parent section instead of the viewport.
- **Root Cause**: `ScrollSection` wraps page sections in an `m.div` with `will-change: transform` and `translateY`. In CSS, any transform or `will-change: transform` creates a new containing block that traps `position: fixed` descendants.
- **Anti-Pattern**:
  ```tsx
  // BAD: Rendered directly inside a page section
  <div className={styles.fixedModal}>...</div>
  ```
- **Enforced Solution**: Always wrap modals and fullscreen overlays in the `<Portal>` component (`src/components/ui/Portal.tsx`) to mount them outside the transformed containing block.
  ```tsx
  // GOOD: Escapes the transformed containing block to document.body
  <Portal>
    <div className={styles.fixedModal}>...</div>
  </Portal>
  ```
- **ADR Reference**: ADR 05.

---

### Quirk: React 19 Synchronous State Updates in `useEffect`
- **Context / Framework**: React 19
- **Symptom**: Cascading re-render warnings, layout flash, or infinite render loops.
- **Root Cause**: Calling `setState` synchronously within a `useEffect` on mount triggers immediate synchronous re-renders.
- **Anti-Pattern**:
  ```tsx
  // BAD: Synchronous reset in effect
  useEffect(() => {
    setError(null);
    setInitialData(props.data[0]);
  }, [props.data]);
  ```
- **Enforced Solution**: Initialize state lazily in `useState(() => ...)` or derive state values during render whenever possible.

### Quirk: Cross-Page Anchor Navigation Interception in Navbar
- **Context / Framework**: Next.js App Router + Lenis Smooth Scroll
- **Symptom**: Clicking "Home" (or other section anchors like `/#about`) from subpages (`/blog`, `/terminal`, `/scoping`, etc.) fails silently with no navigation.
- **Root Cause**: `handleNavClick` checked `targetPath === '/'` unconditionally when determining `isCurrentPage`. On subpages like `/blog`, `targetPath === '/'` evaluated to `true`, causing `e.preventDefault()` to run and attempt to Lenis-scroll to `#home`, which does not exist on `/blog`.
- **Anti-Pattern**:
  ```tsx
  // BAD: Treats targetPath === '/' as current page even when window.location.pathname === '/blog'
  const isCurrentPage = targetPath === '' || targetPath === '/' || targetPath === currentPath;
  ```
- **Enforced Solution**: Check exact path equality against `window.location.pathname` and use Next.js `<Link>` for all navbar items and the logo so cross-route transitions occur naturally without preventDefault interception.
  ```tsx
  // GOOD: Only intercepts when actually on the same page
  const isCurrentPage =
    targetPath === currentPath ||
    ((targetPath === '/' || targetPath === '') && (currentPath === '/' || currentPath === ''));
  ```

---

## 2. Framework & Routing Quirks

### Quirk: Next.js 16 Proxy Architecture & Geolocation Headers
- **Context / Framework**: Next.js 16 App Router
- **Symptom**: Deprecation warnings or broken middleware when using `middleware.ts`.
- **Root Cause**: Next.js 16 renames and modernizes middleware to `src/proxy.ts`. Geolocation detection relies solely on `x-vercel-ip-country`.
- **Anti-Pattern**: Relying on `x-vercel-ip-country-region` or `x-vercel-ip-city` (these produce inaccurate city geolocation from ISP routing).
- **Enforced Solution**: Use `src/proxy.ts` and only inspect `x-vercel-ip-country` for Geo-IP (INR vs. USD pricing). Leave region/city as `null`.

---

### Quirk: Server-Only vs Client Data Module Boundaries
- **Context / Framework**: Next.js Server Components & Supabase
- **Symptom**: Build failures or compilation errors complaining about `server-only` inside client bundles.
- **Root Cause**: `src/data/supabase.ts` intentionally imports `server-only` because it contains direct service role logic.
- **Anti-Pattern**: Importing `src/data/supabase.ts` into any file containing `"use client"`.
- **Enforced Solution**: Client components must use `src/lib/auth.ts` or `@supabase/ssr` browser clients. Server routes and SSR loaders use `src/lib/data.ts` or `src/lib/supabase/server.ts`.

---

## 3. PDF Rendering Quirks (`@react-pdf/renderer` v4)

### Quirk: Variable Font Rendering Failures & Relative Font Paths
- **Context / Framework**: `@react-pdf/renderer` v4
- **Symptom**: Blank PDF pages, font parsing crashes, or corrupted typography.
- **Root Cause**: `@react-pdf/renderer` v4 does NOT support variable TTFs and rejects raw `Buffer` instances and relative URL paths.
- **Anti-Pattern**: Passing relative paths like `../fonts/font.ttf` or variable font binaries to `Font.register()`.
- **Enforced Solution**:
  1. Client-side registration (`pdfFontsClient.ts`) MUST use absolute `/fonts/...` URLs.
  2. Server-side registration (`pdfFontsServer.ts`) MUST use base64 data URLs read from disk (`data:font/truetype;charset=utf-8;base64,...`).
  3. Use static TTFs generated via `fonttools varLib.instancer`.

---

## 4. Database & State Synchronization Traps

### Quirk: Un-Migrated Columns in Supabase Payloads
- **Context / Framework**: Supabase REST API (PostgREST)
- **Symptom**: Supabase REST requests return `400 Bad Request: column "..." does not exist` or silent data truncation.
- **Root Cause**: PostgREST rejects payloads containing columns not defined in the live database schema.
- **Anti-Pattern**: Adding a new property to `intakeQuestionnaireDefaults.json` or `resume.json` before applying the migration.
- **Enforced Solution**: ALWAYS run `ALTER TABLE ... ADD COLUMN IF NOT EXISTS ...` via Supabase SQL first. Then run `python3 scripts/seed_supabase.py` and `python3 scripts/audit_db.py`.

---

## 5. Zero-Toy Invariant & Live Copilot RAG Integration

### Quirk: Mock Keyword Branching in AI Copilots
- **Context / Framework**: Client Workspace Dashboard (`/dashboard`) & Client Copilot (`/api/client/copilot`)
- **Symptom**: Superficial `if/else` keyword checks simulating AI cognition or disconnected UI facades.
- **Anti-Pattern**: Writing static regex checks in route handlers to simulate document grounding.
- **Enforced Solution**: Query the client's dedicated Retriever tenant (`RetrieverClient`) with hybrid semantic search and authentic citation extraction. Enforce Zod runtime validation (`copilotQuerySchema`). Always wrap modal triggers in `<Portal>` to escape Framer Motion containing block traps.

---

## 6. The Playground & Interactive Toy Architecture

### Quirk: Hydration TBT Penalties from Eager Canvas Mounts
- **Context / Framework**: React 19 + Three.js / Canvas 2D
- **Symptom**: Degraded Total Blocking Time (TBT) and Lighthouse performance drop on pages hosting games or WebGL models.
- **Root Cause**: Automatically mounting `<canvas>` contexts, Three.js scene graphs, or Web Audio oscillators on page mount monopolizes the main thread during hydration.
- **Anti-Pattern**: Rendering canvas game loops immediately on page load without user gesture.
- **Enforced Solution**: Implement a **User-Activated Game Gate** (as in `ArcadeCabinetShell.tsx`). Render a lightweight poster with title, controls, and "Launch Game" button. Mount the active canvas ONLY after explicit user interaction.

### Quirk: Lenis Smooth Scroll Key & Touch Hijacking in Games
- **Context / Framework**: Lenis Smooth Scroll + Keyboard/Touch Games (Snake, Pathfinder)
- **Symptom**: Pressing Arrow keys or swiping on mobile causes the whole page to jitter or scroll instead of controlling the game character.
- **Root Cause**: Lenis listens to global keydown and touchmove events unless an ancestor element has the escape attribute.
- **Enforced Solution**: Always add `data-lenis-prevent` to the outer viewport/stage of any game, canvas, or terminal console.

### Quirk: Bandwidth Exceedance on Free Vercel Hobby Tier for Heavy WASM
- **Context / Framework**: Vercel Hobby (100 GB/mo limit) vs Heavy 3D/WASM Game Engines
- **Symptom**: Risk of exceeding bandwidth limits or hitting 50 MB bundle caps if large Unity/Godot WASM builds are added to Next.js.
- **Enforced Solution**: Follow the 3-Tier Rule:
  1. `< 10 MB`: Native Next.js React dynamic component (`renderMode: 'native'`).
  2. `< 20 MB`: Static drop-in in `public/playground/apps/[slug]/index.html`.
  3. `> 20 MB`: Deploy to Cloudflare Pages (unlimited free bandwidth) mapped to `playground.prateeq.in`. `next.config.ts` CSP is already pre-configured to allow framing from `https://playground.prateeq.in` and `https://*.pages.dev`.

---

## 7. Agent Workflow & Blast Radius Checklist

Before completing any task modifying domain logic or API routes:
1. **Pre-Flight**: Run `python3 scripts/query_architecture.py --target <entity_or_api>` to inspect blast radius.
2. **Episodic Check**: Verify this `docs/LEARNINGS.md` file for known quirks related to the target module.
3. **Execution**: Perform targeted edits without full file overwrites.
4. **Post-Tool Audit**: Run `python3 scripts/audit_contracts.py`.
5. **Graph Sync**: Run `python3 scripts/sync_graph_with_code.py` to keep Obsidian Canvas in 100% sync.

---

## 8. App Router Resilience & Modal Accessibility Quirks

### Quirk: Lenis Smooth Scroll Background Leakage in Modals & Dialogs
- **Context / Framework**: Lenis Smooth Scroll + Fullscreen / Center Modals (`ProposalSuiteModal`, `InvoiceCreatorModal`, `ScopeEditorModal`, `QuickLaunchWizardModal`, etc.)
- **Symptom**: When a modal is open, mousewheel or touch-swipe gestures inside the modal scroll the background body underneath the backdrop scrim, causing visual jitter and disorienting the user upon modal dismiss.
- **Root Cause**: Lenis attaches window-level passive scroll listeners. Even if `overflow: hidden` is applied to `document.body`, Lenis's internal virtual scroll accumulator continues ticking unless explicitly stopped or isolated.
- **Anti-Pattern**:
  ```tsx
  // BAD: Only sets body overflow without stopping Lenis or isolating events
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);
  ```
- **Enforced Solution**:
  1. Use `useLenis()` to call `lenis?.stop()` on mount and `lenis?.start()` on unmount.
  2. Add `data-lenis-prevent` to the modal container / inner scrollable element to isolate local mousewheel and touch swipe events.
  3. Ensure focus trap and <kbd>Escape</kbd> key handlers are wired for WCAG 2.1 AA compliance.

### Quirk: Next.js 16 App Router Error Boundary Granularity
- **Context / Framework**: Next.js 16 App Router
- **Symptom**: Uncaught exceptions in client components cause an unstyled blank white screen; root layout hydration failures crash the entire HTML shell.
- **Root Cause**: Next.js App Router requires two distinct levels of error boundaries:
  1. `src/app/error.tsx`: Intercepts client errors in nested route components while keeping the root layout (nav, theme, footer) intact. Must be a Client Component (`'use client'`).
  2. `src/app/global-error.tsx`: Catches fatal errors thrown inside `RootLayout` itself. Must render standalone `<html>` and `<body>` tags and can only use hard reloads (`window.location.href = '/'` or full browser reload) because React routing context may be destroyed.
- **Enforced Solution**: Maintain both `error.tsx` and `global-error.tsx` styled with design system tokens and explicit retry actions.

---

## 9. Serverless Lifecycle, Identity Stitching & React Compiler Purity Quirks

### Quirk: Premature HTTP 303 Redirect Terminating Serverless Background Context
- **Context / Framework**: Next.js 16 Route Handlers (`src/app/auth/callback/route.ts`) + Supabase Auth
- **Symptom**: Anonymous session data (scoping drafts, telemetry tokens, cart selections) fails to stitch into authenticated user profiles intermittently upon OAuth redirect.
- **Root Cause**: Launching asynchronous work (`stitchAnonymousSession()`) without `await` immediately before returning `NextResponse.redirect()` causes the Vercel/Node.js serverless execution context to freeze or terminate the dangling microtask before DB writes complete.
- **Enforced Solution**: Always `await` cross-session migration routines inside a bounded `try/catch` with latency logging prior to emitting the redirect response.

### Quirk: React Compiler / ESLint Purity Constraint on `Date.now()`
- **Context / Framework**: React 19 + Next.js 16 (`react-hooks/purity`)
- **Symptom**: ESLint error: `Error: Cannot call impure function during render. Date.now is an impure function.`
- **Root Cause**: The React Compiler static analyzer detects impure function calls (`Date.now()`, `Math.random()`) inside component closures if they are referenced during render calculations or in event handlers parsed without pure boundaries.
- **Enforced Solution**: Define non-deterministic utility helpers (`getMockPaymentId`, `getMockPeriodEndIso`) outside the React component scope or invoke them within strictly isolated callback contexts.

### Quirk: Client-Test Isolation & `server-only` Invariant
- **Context / Framework**: Vitest + Next.js App Router (`import 'server-only'`)
- **Symptom**: Vitest test runs fail with `Error: This module cannot be imported from a Client Component module` when testing shared utilities.
- **Root Cause**: Directly importing `@/data/supabase` (which imports `server-only`) inside any utility file that can be imported by client components or run in client test environments (`happy-dom`) violates Next.js runtime boundaries.
- **Enforced Solution**: Keep `server-only` modules strictly confined to API route handlers and server components. Shared libraries (like `emailNotification.ts`) must never import `@/data/supabase`.




---

## 10. Supabase Migration & Checklist Completion Quirks

### Quirk: Supabase Default Table Privileges Survive a `GRANT`
- **Context / Framework**: Supabase Postgres (`anon` / `authenticated` / `service_role`)
- **Symptom**: After creating a table and running `GRANT SELECT ON <table> TO authenticated`, `has_table_privilege('authenticated', '<table>', 'INSERT')` still returns `true`.
- **Root Cause**: Supabase's default privileges grant `ALL` on new tables in `public` to `anon` and `authenticated`. A `GRANT` adds privileges but does not remove the inherited default ones.
- **Anti-Pattern**:
  ```sql
  -- BAD: INSERT/UPDATE/DELETE remain granted by default
  GRANT SELECT ON public.example TO authenticated;
  ```
- **Enforced Solution**: Revoke first, then grant only the intended statements:
  ```sql
  REVOKE ALL ON public.example FROM anon, authenticated;
  GRANT SELECT ON public.example TO authenticated;
  GRANT ALL ON public.example TO service_role;
  ```
  Verify with `has_table_privilege(...)`, not just `information_schema.role_table_grants`.

### Quirk: MCP `apply_migration` Timestamps Differ from Local Filenames
- **Context / Framework**: Supabase MCP (`apply_migration`) + `supabase/migrations/`
- **Symptom**: Local migration filename `20261205201000_name.sql` does not match the live history version `20261205195709`.
- **Root Cause**: The MCP assigns its own UTC version at apply time.
- **Enforced Solution**: After applying, call `list_migrations`, then rename the local file to the live version so history and files match exactly. Never edit an applied migration; add a follow-up migration instead.

### Quirk: Checklist Completion Helper Receiving a Partial Scope Row
- **Context / Framework**: `save-scope` API + `lib/onboardingChecklist.ts`
- **Symptom**: `TypeError: Cannot read properties of undefined (reading 'toLowerCase')` in `generateOnboardingChecklist`, causing `save-scope` to return 500.
- **Root Cause**: `isOnboardingChecklistComplete(scope)` was called with a partial row (id + scope code only), but the generator assumes fields like `base_engine`, `features`, and totals exist.
- **Enforced Solution**: Normalize the partial scope inside `isOnboardingChecklistComplete` before generating (empty strings, empty arrays, zero totals, `INR` default). Keep the API passing only the fields it actually has.

---

## 5. Module Boundaries, Schema Auditing & React Effects

### Quirk: `server-only` Transitively Breaking Client/jsdom Vitest Suites
- **Context / Framework**: Next.js `server-only` (`src/data/supabase.ts`) + shared domain modules (`src/lib/playgroundCommerce.ts`, `src/lib/promo.ts`)
- **Symptom**: Client-side or jsdom Vitest suites (such as `playground-commerce.test.ts`) fail at import time if a shared utility imports `@/lib/promo`, because `promo.ts` imports `@/data/supabase` (`import 'server-only'`).
- **Enforced Solution**: Extract Supabase-client-injected helpers (`recordPromoRedemptionServer`, `PROMO_CODE_PATTERN`) into a standalone pure module without `@/data/supabase` imports (`src/lib/promoRedemption.ts`), so client-safe modules call RPCs using their passed-in `SupabaseClient` without importing `server-only`.

### Quirk: `scripts/audit_db.py` Schema Prefix Sensitivity
- **Context / Framework**: `scripts/audit_db.py` regex parsing `supabase_schema.sql`
- **Symptom**: Declaring `CREATE TABLE IF NOT EXISTS public.my_table` causes `audit_db.py` to either miss or mismatch table extraction depending on pattern matching.
- **Enforced Solution**: Write `CREATE TABLE IF NOT EXISTS promo_redemptions (` (unqualified table name inside `supabase_schema.sql`) and keep policy/RPC internals qualified (`public.promo_codes`, `public.promo_redemptions`) inside `SECURITY DEFINER SET search_path = ''` functions. Verify sync with `python3 scripts/audit_db.py`.

### Quirk: ESLint `react-hooks/set-state-in-effect` Flagging Async Helpers
- **Context / Framework**: ESLint React Compiler plugin (`react-hooks/set-state-in-effect`) in Next.js 16 / React 19
- **Symptom**: Calling a hook callback (`applyPromoCode(...)`) inside `useEffect` triggers a lint error if that callback contains `setState` in its body, even when `setState` executes after `await fetch(...)`.
- **Enforced Solution**: Keep network helpers (`requestPromoValidation(...)`) pure at module scope without `setState`, call `.then((res) => { if (!cancelled && res.ok) setState(res.promo); })` inside `useEffect` with cancellation + StrictMode cleanup, and reserve callback wrappers for event handlers.
