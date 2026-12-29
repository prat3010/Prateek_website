# DESIGN.md — prateeq.in

> Visual design contract for **Prateek Sharma's Adaptive Portfolio** (`prateeq.in`), pairing with [`AGENTS.md`](./AGENTS.md): `AGENTS.md` tells coding agents *how to build*, and `DESIGN.md` tells agents *how it should look and feel*.
>
> **Direction chosen:** **Editorial Paper × Machined Charcoal** — synthesized from third-party design analyses in [`VoltAgent/awesome-design-md`](https://github.com/VoltAgent/awesome-design-md) (MIT / `getdesign.md` analyses, not affiliated with Anthropic, Retool, or PlanetScale):
> - **Azure (`data-theme="light"`)** adopts **Anthropic-inspired** zero-shadow warm paper editorial restraint.
> - **Noir (`data-theme="noir"`)** adopts **Retool-inspired** warm matte charcoal surfaces and `1px` precision hairline grids.
> - **Technical Proofs (`/terminal`, `/rag/benchmarks`)** borrow **PlanetScale-inspired** monospaced manual discipline (`1px` boxed cells, dotted rules, ASCII schematics).

---

## 1. Visual Theme & Atmosphere

`prateeq.in` serves two independent identity layers documented in [`docs/06_Adaptive_Identity_System.md`](./docs/06_Adaptive_Identity_System.md):
- **Visual Identity** (`light` / **Azure** vs. `noir` / **Noir**) sets material, palette, and typography mood.
- **Communication Identity** (`developer` vs. `business`) sets headlines, CTAs, and proof emphasis without altering visual tokens.

Both themes obey [`docs/architecture_nodes/AN_Tactile_Design_Rubric.md`](./docs/architecture_nodes/AN_Tactile_Design_Rubric.md): Dieter Rams functional honesty, Swiss typographic hierarchy, Bauhaus truth to materials, **zero glassmorphism**, and **zero fake neon halos**.

- **Azure feels like:** Cold-press editorial paper (`#F7F2E8`, matched seamlessly to the skyline SVG `#f6f2e7`), quiet oat surfaces, crisp ink hairlines, zero drop-shadow clutter, and serif prose anchored by uppercase monospace system labels.
- **Noir feels like:** Machined matte charcoal hardware (`#111110`), tonal surface elevation (`#0E0E0E` inset bay → `#111110` canvas → `#1C1C1B` card → `#242423` raised), bone ink (`#E9EBDF`), and `1px` structural hairlines (`#2E2F2D` / `#52524E`) instead of thick comic outlines.

---

## 2. Color Palette & Semantic Roles

Always reference CSS custom properties from [`src/app/globals.css`](./src/app/globals.css) — never hardcode ad-hoc hex/rgba colors in component CSS modules.

### Azure (`:root` / `data-theme="light"`)

| Role | Token | Value | Usage |
| :--- | :--- | :--- | :--- |
| Canvas | `--color-bg` / `--pop-cream` | `#F7F2E8` | Page background (matches skyline `#f6f2e7`) |
| Surface Card | `--surface-card` / `--pop-white` | `#FAF9F6` | Primary opaque panels, modals, inputs |
| Surface Oat | `--surface-oat` | `#F0ECE1` | Subtle tonal callouts, inactive pill fills, quote bays |
| Surface Elevated | `--surface-elevated` | `#FFFFFF` | High-focus form inputs and active overlays |
| Ink Primary | `--color-text` / `--pop-black` | `#2B2B36` | Headlines, body prose, primary pill CTA fill |
| Ink Muted | `--color-text-muted` | `#525060` | Metadata, secondary copy (≥ 4.5:1 on paper) |
| Ink Dim | `--color-text-dim` | `#444252` | Tertiary labels and captions |
| Hairline | `--border-hairline` | `rgba(43, 43, 54, 0.16)` | Card borders, list dividers, horizontal rules |
| Border Control | `--border-muted` | `rgba(43, 43, 54, 0.42)` | Inputs, interactive pills, focus outlines |
| Accent Slate | `--pop-blue` | `#5A8EB6` | Links, secondary active indicators, icons |
| Accent Rose | `--pop-red` | `#D95D67` | Editorial headline highlight, cursor, accent rule |
| Accent Ochre | `--pop-yellow` | `#F4DC95` | Selection fill and quiet highlight tags |
| Accent Sage | `--pop-green` | `#79B48B` | Pinpoint status dot and success indicators |
| Primary CTA Fill | `--app-btn-primary-bg` | `#2B2B36` | Single primary action per view (`#FAF9F6` text) |

### Noir (`[data-theme="noir"]`)

| Role | Token | Value | Usage |
| :--- | :--- | :--- | :--- |
| Canvas | `--color-bg` / `--pop-cream` | `#111110` | Warm matte charcoal base |
| Recessed Bay | `--surface-hardware-recessed` | `#0E0E0E` | Quote bays, code wells, inset telemetry slots |
| Surface Primary | `--surface-primary` | `#171716` | Primary opaque panels |
| Surface Card | `--surface-card` | `#1C1C1B` | Standard cards, modal bodies, raised chips |
| Surface Elevated | `--surface-elevated` | `#242423` | Active keycaps, hover states, floating menus |
| Ink Primary | `--color-text` | `#E9EBDF` | Bone ink headlines, body prose, primary pill CTA fill |
| Ink Muted | `--color-text-muted` | `#B6B8AF` | Secondary copy and metadata (≥ 7:1 on `#111110`) |
| Ink Dim | `--color-text-dim` | `#989991` | Tertiary labels and timestamps (≥ 5.5:1 on `#111110`) |
| Hairline Cell | `--surface-hardware-border` | `#2E2F2D` | Structural `1px` dividers and grid rules |
| Border Control | `--border-muted` | `#52524E` | Interactive card borders and input edges |
| Border Strong | `--border-accent-light` | `#6B6B65` | High-emphasis controls and hover edges (≥ 3:1) |
| Signal Blue | `--accent-color` / `--neon-cyan` | `#518DD2` | Links, registration marks, focused controls (zero glow) |
| Signal Coral | `--neon-pink` | `#E26A6A` | Restrained editorial accent / destructive state |
| Signal Amber | `--neon-yellow` | `#D9B66C` | Restrained edition/method labels |
| Signal Green | `--neon-green` | `#6FBF86` | Pinpoint status dot and healthy telemetry |
| Primary CTA Fill | `--app-btn-primary-bg` | `#E9EBDF` | Single primary bone pill per view (`#151515` text) |

---

## 3. Typography Rules

Existing `next/font/google` assets in [`src/app/layout.tsx`](./src/app/layout.tsx) are reused with zero extra font payload:

| Register | Azure | Noir | Weight / Tracking / Leading |
| :--- | :--- | :--- | :--- |
| Display Headline | `Playfair Display` | `JetBrains Mono` | `700` / `-0.02em` (tight) / `1.08` |
| Body Prose | `Lora` (serif) | System UI Sans (`ui-sans-serif, -apple-system, ...`) | `400` / `0` / `1.55` |
| UI Labels & Eyebrows | `JetBrains Mono` | `JetBrains Mono` | `500–600` / `+0.08em` uppercase / `1.3` |
| Code & Metrics | `JetBrains Mono` | `JetBrains Mono` | `400–600` / `tabular-nums` / `1.45` |

**Rules:**
- Maintain clear contrast between display headings and body prose in **both** themes (never use the same font family + weight for both).
- Always apply `font-variant-numeric: tabular-nums` to latency numbers, QPS readouts, prices, and tables.
- Keep `p { max-width: 72ch; text-wrap: pretty; }` and `h1–h6 { text-wrap: balance; }`.

---

## 4. Component Stylings

- **Primary Button (`.ctaButton`, `.app-btn-primary`):** Full pill (`9999px`) on marketing/hero views (`1px` crisp edge, solid `--app-btn-primary-bg` fill, high-contrast `--app-btn-primary-text` ink, zero drop shadow). Maximum **one** primary button per above-the-fold view.
- **Secondary Button / Telemetry Pill:** Opaque surface fill (`--surface-oat` / `--surface-card`), `1px solid var(--border-muted)`, subtle hover border shift and tonal step.
- **Cards & Panels (`.comic-panel`):** Opaque surface (`--surface-primary` / `--surface-card`), `1px solid var(--border-hairline)` (Azure) or `1px solid var(--surface-hardware-border)` (Noir), `border-radius: 12px` (or `4px` inside technical manual views). Zero `backdrop-filter`, zero offset cartoon shadow.
- **Badges & Stamps:** Flat hairline dashed or solid `1px` frames, upright (`transform: none`) for Swiss alignment, zero colored box-shadow halos.
- **Status Indicator Dot:** Solid `8px` pinpoint circle (`--pop-green` / `--neon-green` or `--neon-cyan`) with subtle opacity pulse only — **no** expanding colored `box-shadow` rings.
- **Modals & Drawers:** Rendered via `<Portal>` with `useLenis()` scroll lock and `data-lenis-prevent`. Backdrop scrims use solid semi-transparent ink (`rgba(43, 43, 54, 0.62)` Azure / `rgba(14, 14, 14, 0.80)` Noir) with **no** `backdrop-filter`.

---

## 5. Layout Principles & Spacing

- Retain the existing `--space-xs` (`0.25rem`) through `--space-5xl` (`8rem`) scale and `--max-width: 1280px`.
- Prefer hairline horizontal rules (`border-top` / `border-bottom`) over nested rounded boxes when listing deployments, capabilities, or changelog items.
- Keep `main section` backgrounds transparent so the decoupled skyline layer breathes cleanly behind content; content containers remain solid opaque surfaces.

---

## 6. Depth & Elevation

Hierarchy is communicated through **tonal steps + `1px` hairlines**, not blur or heavy drop shadows:
- **Azure:** `#F7F2E8` canvas → `#F0ECE1` recessed oat → `#FAF9F6` card → `#FFFFFF` elevated.
- **Noir:** `#0E0E0E` recessed bay → `#111110` canvas → `#1C1C1B` card → `#242423` raised keycap.
- `--shadow-comic*` tokens resolve to `none` (or minimal neutral hairline bevels `--surface-hardware-bevel`) across standard surfaces; only floating menus/popovers may use subtle neutral `0 8px 24px rgba(0, 0, 0, ...)` elevation.

---

## 7. Do's and Don'ts

### Do
- Keep Azure on `#F7F2E8` warm paper and Noir on `#111110` matte charcoal so both integrate cleanly with the skyline SVG.
- Use `1px` hairlines and tonal surface shifts before reaching for shadows.
- Use `--color-text-muted` / `--color-text-dim` values verified at ≥ 4.5:1 text contrast.
- Keep `data-theme="light"` and `data-theme="noir"` fully independent from `audience` (`developer` / `business`).
- Apply PlanetScale-style `1px` collapsed boxes, dotted dividers, and ASCII schematics in technical manual views (`/terminal`, `/rag/benchmarks`).

### Don't
- **Never** add `backdrop-filter` anywhere under `src/`.
- **Never** re-introduce glowing neon rings, colored `box-shadow` stamps, or hardcoded `rgba(255, 23, 68, ...)` / `rgba(255, 42, 85, ...)` / `rgba(0, 240, 255, ...)` accents.
- **Never** duplicate custom property declarations within the same theme selector block.
- **Never** use positive letter-spacing on large display headlines (`≥ 2rem`).
- **Never** tilt body copy containers or multi-line badges with arbitrary CSS rotations.
- **Never** stack three or more nested rounded cards inside each other.

---

## 8. Responsive Behavior

- **Mobile (`≤ 768px`):** Single-column layout, upright stamps (`transform: none`), centered hero stack, skyline switched to `meet` aspect ratio, no horizontal overflow.
- **Tablet (`769px–1024px`):** Asymmetric 2-column hero (`1.2fr 0.8fr`), relaxed container gutters.
- **Desktop (`≥ 1025px`):** Full `1280px` reading container with generous vertical rhythm and balanced `<= 72ch` prose width.
- **Motion:** Honor `@media (prefers-reduced-motion: reduce)` by disabling keyframe pulses and transform transitions.

---

## 9. Agent Prompt Guide

When adding or modifying UI in `Prateek_website`:
1. Read `DESIGN.md` and `src/app/globals.css` before writing CSS.
2. Style components exclusively with semantic CSS variables (`--color-bg`, `--surface-card`, `--surface-oat`, `--surface-hardware-*`, `--border-hairline`, `--border-muted`, `--app-btn-primary-*`).
3. Verify visual parity in both `data-theme="light"` (Azure) and `data-theme="noir"` (Noir), and check both `developer` and `business` copy modes.
4. Before finishing, verify zero `backdrop-filter` rules, zero hardcoded neon shadow hexes/rgbas, and clean `npx tsc --noEmit`, `npm run lint`, and `npm test`.
