---
id: API_scoping_validate_promo
tier: 4_api_gateway
platform: Prateek_Website
status: production
auth_level: public
blast_radius: high
file_path: src/app/api/scoping/validate-promo/route.ts
ide_cursor_uri: "cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/scoping/validate-promo/route.ts"
ide_vscode_uri: "vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/scoping/validate-promo/route.ts"
runbook: docs/runbooks/RUNBOOK_NEW_CPQ_FEATURE_OR_ENGINE.md
tags:
  - tier/4_api_gateway
  - security/public
  - domain/commerce
  - platform/website
invariants:
  - "All pricing figures MUST source strictly from intakeQuestionnaireDefaults.json via calcQuote()."
  - "Feature dependencies (dependsOn) MUST be transitively resolved before calculating final quote."
  - "Commercial PDF exports MUST strictly match the interactive Web Scoping Lab totals (0 discrepancy)."
test_suites:
  - src/lib/__tests__/pricing.test.ts
  - src/lib/__tests__/pdf-smoke.test.ts
---

# API: `POST /api/scoping/validate-promo`

> [!NOTE] Quick IDE Jump
> ⚡ **[Open in Cursor](cursor://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/scoping/validate-promo/route.ts)** &nbsp;|&nbsp; 💻 **[Open in VS Code](vscode://file/Users/prateeksharma/Developer/Prateek_website/src/app/api/scoping/validate-promo/route.ts)**

#api #scoping #promo #discount #commerce

> **Promotional Voucher & Partner Referral Validation Endpoint.**

- **Endpoint:** `POST /api/scoping/validate-promo`
- **Path:** `src/app/api/scoping/validate-promo/route.ts`
- **Authentication:** Public (protected by sliding-window IP rate limit via `checkRateLimit` — 20 requests/60s)
- **Validation & Pricing Engine:** Exact uppercase `.eq('code', ...)` lookup against Supabase table `promo_codes` (`percentage`, currency-locked `fixed`, or currency-locked `fixed_price` total override) computed via `computePromoDiscount()` against post-bundle subtotals (`grossTotal - bundleDiscount`). Dev/test environments fall back cleanly to `FALLBACK_PROMO_CODES` when no DB record matches and no DB error occurred; database outages return `503`.

## 🛡️ Non-Negotiable Invariants & Safety Constraints
> **Blast Radius:** `HIGH` &nbsp;|&nbsp; 📖 **Runbook:** [RUNBOOK_NEW_CPQ_FEATURE_OR_ENGINE](../runbooks/RUNBOOK_NEW_CPQ_FEATURE_OR_ENGINE.md)

1. **All pricing figures MUST source strictly from intakeQuestionnaireDefaults.json via calcQuote().**
2. **Feature dependencies (dependsOn) MUST be transitively resolved before calculating final quote.**
3. **Commercial PDF exports MUST strictly match the interactive Web Scoping Lab totals (0 discrepancy).**

