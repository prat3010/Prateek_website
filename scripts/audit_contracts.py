#!/usr/bin/env python3
"""
audit_contracts.py

Automated Contract, Catalog Schema, and Pricing Literal Integrity Auditor.
Verifies:
1. intakeQuestionnaireDefaults.json schema & referential integrity.
2. JSON fallback synchronization (intakeQuestionnaireDefaults.json vs. resume.json).
3. commissionConfig.json & middlemanAgreementDefaults.json contracts.
4. No unallowlisted hardcoded currency literals (₹<digits> / $<digits>) in runtime TS/TSX.

Usage:
    python3 scripts/audit_contracts.py
"""

import json
import re
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT_DIR / "src"
DEFAULTS_PATH = SRC_DIR / "data" / "intakeQuestionnaireDefaults.json"
RETRIEVER_PRICING_PATH = SRC_DIR / "data" / "retrieverPricing.json"
RESUME_PATH = SRC_DIR / "data" / "resume.json"
COMMISSION_PATH = SRC_DIR / "data" / "commissionConfig.json"
MIDDLEMAN_DEFAULTS_PATH = SRC_DIR / "data" / "middlemanAgreementDefaults.json"

CURRENCY_LITERAL_RE = re.compile(r"(?:₹\s*[0-9]|(?<![A-Za-z0-9_'\"`])\$[1-9][0-9,]*)")
JSONLD_PRICE_LITERAL_RE = re.compile(
    r"""(?:["']price["']|\bprice)\s*:\s*(?:["'][0-9]+(?:\.[0-9]+)?["']|[0-9]+(?:\.[0-9]+)?\b)"""
)

# Relative paths under src/ paired with regexes matching specific non-catalog currency lines
# (zero-balance notice, QR cap, prompt chips, milestone badge, third-party cloud/vendor TCO benchmarks)
LITERAL_LINE_ALLOWLIST = {
    "lib/emailNotification.ts": re.compile(r"\$0\.00"),
    "app/api/terminal/qrcode/route.ts": re.compile(r"maximum single transaction limit of ₹500,000"),
    "components/Intake/InlineScopingChatCard.tsx": re.compile(
        r"Cut ~?\$1,000|cut ~?\$1,000 / ₹75,000|Sculpt Lean MVP|lean Phase 1 MVP under \$3,000"
    ),
    "components/Intake/StepCommercials.tsx": re.compile(r"Recommended for ₹1\.5L\+ / \$2k\+"),
    "components/pdf/ScopingBriefPDF.tsx": re.compile(r"\$(?:0|5)\s*-\s*\$(?:20|25|40)/mo"),
    "components/rag/ArchitectureComparisonCanvas.tsx": re.compile(r"\$70 to \$500\+/mo|\$1\.00 per 1,000|~\$1,420 / mo|\$0 – \$79 / mo"),
    "components/rag/GatewayPanel.tsx": re.compile(r"Claude 3\.5 Sonnet \(\$5\.00/1K\)"),
    "components/rag/TcoCalculator.tsx": re.compile(r"Pinecone \$70|Cohere Rerank \$1\.00|base VPS compute"),
}

ALLOWED_RESUME_INTAKE_KEYS = {
    "title",
    "subtitle",
    "categories",
    "featureOptions",
    "timelineOptions",
    "assetOptions",
    "termsAndConditions",
    "middlemanAgreement",
    "engines",
    "features",
    "goals",
    "brandAssets",
    "maintenancePlans",
    "quickServices",
}


def load_json(filepath):
    try:
        with open(filepath, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        print(f"❌ Failed to load JSON from {filepath}: {e}")
        sys.exit(1)


def audit_catalog_schema():
    """Verify intakeQuestionnaireDefaults.json and retrieverPricing.json structural integrity."""
    errors = []
    defaults = load_json(DEFAULTS_PATH)

    for sec in ("engines", "features", "brandAssets", "maintenancePlans", "goals", "quickServices"):
        if not isinstance(defaults.get(sec), list) or len(defaults[sec]) == 0:
            errors.append(f"intakeQuestionnaireDefaults.json missing or empty section '{sec}'.")

    price_sections = ("engines", "features", "brandAssets", "maintenancePlans", "quickServices")
    for sec in price_sections:
        seen_ids = set()
        for item in defaults.get(sec, []):
            item_id = item.get("id")
            if not item_id or not isinstance(item_id, str):
                errors.append(f"{sec}: item missing string 'id'.")
                continue
            if item_id in seen_ids:
                errors.append(f"{sec}: duplicate id '{item_id}'.")
            seen_ids.add(item_id)
            for pk in ("priceINR", "priceUSD"):
                val = item.get(pk)
                if not isinstance(val, (int, float)) or val < 0:
                    errors.append(f"{sec}.{item_id} has invalid {pk}={val!r}.")

    engine_ids = {e["id"] for e in defaults.get("engines", []) if isinstance(e, dict) and "id" in e}
    feature_ids = {f["id"] for f in defaults.get("features", []) if isinstance(f, dict) and "id" in f}

    for feat in defaults.get("features", []):
        for dep in feat.get("dependsOn") or []:
            if dep not in feature_ids:
                errors.append(f"features.{feat.get('id')} references unknown dependsOn '{dep}'.")

    for goal in defaults.get("goals", []):
        rec_engine = goal.get("recommendedEngineId")
        if rec_engine not in engine_ids:
            errors.append(f"goals.{goal.get('id')} references unknown recommendedEngineId '{rec_engine}'.")

    ret = load_json(RETRIEVER_PRICING_PATH)
    for curr in ("inr", "usd"):
        plans = ret.get(curr, {}).get("plans", [])
        if not isinstance(plans, list) or len(plans) == 0:
            errors.append(f"retrieverPricing.json missing plans for '{curr}'.")
        for plan in plans:
            if not isinstance(plan.get("priceNumeric"), (int, float)) or plan["priceNumeric"] < 0:
                errors.append(f"retrieverPricing.json {curr}.{plan.get('id')} invalid priceNumeric.")
            if plan.get("tier") not in ("starter", "pro", "business"):
                errors.append(f"retrieverPricing.json {curr}.{plan.get('id')} missing/invalid tier.")
            if not plan.get("envKey") or not isinstance(plan.get("envKey"), str):
                errors.append(f"retrieverPricing.json {curr}.{plan.get('id')} missing envKey.")

    licenses = ret.get("licenses")
    if not isinstance(licenses, list) or len(licenses) == 0:
        errors.append("retrieverPricing.json missing or empty 'licenses' list.")
    else:
        seen_lic = set()
        for lic in licenses:
            lic_id = lic.get("id") if isinstance(lic, dict) else None
            if not lic_id or not isinstance(lic_id, str):
                errors.append("retrieverPricing.json license missing string 'id'.")
                continue
            if lic_id in seen_lic:
                errors.append(f"retrieverPricing.json duplicate license id '{lic_id}'.")
            seen_lic.add(lic_id)
            if not lic.get("name") or not isinstance(lic.get("name"), str):
                errors.append(f"retrieverPricing.json licenses.{lic_id} missing 'name'.")
            for pk in ("priceINR", "priceUSD"):
                val = lic.get(pk)
                if not isinstance(val, (int, float)) or val < 0:
                    errors.append(f"retrieverPricing.json licenses.{lic_id} invalid {pk}={val!r}.")

    return errors


def audit_intake_sync():
    """Audit intakeQuestionnaireDefaults.json vs resume.json intake object."""
    errors = []
    defaults = load_json(DEFAULTS_PATH)
    resume = load_json(RESUME_PATH)

    resume_intake = resume.get("intake", {})
    if not resume_intake:
        errors.append("resume.json is missing top-level 'intake' key.")
        return errors

    unknown_keys = set(resume_intake.keys()) - ALLOWED_RESUME_INTAKE_KEYS
    if unknown_keys:
        errors.append(f"resume.json intake has unexpected extra keys: {sorted(unknown_keys)}")

    sections = [
        ("engines", "priceINR", "priceUSD"),
        ("features", "priceINR", "priceUSD"),
        ("goals",),
        ("brandAssets", "priceINR", "priceUSD"),
        ("maintenancePlans", "priceINR", "priceUSD"),
        ("quickServices", "priceINR", "priceUSD"),
    ]

    for sec_tuple in sections:
        sec = sec_tuple[0]
        price_keys = sec_tuple[1:]
        def_items = {item["id"]: item for item in defaults.get(sec, [])}
        res_items = {item["id"]: item for item in resume_intake.get(sec, [])}

        missing = set(def_items.keys()) - set(res_items.keys())
        if missing:
            errors.append(f"resume.json intake.{sec} missing IDs: {missing}")

        extra = set(res_items.keys()) - set(def_items.keys())
        if extra:
            errors.append(f"resume.json intake.{sec} has stale extra IDs: {extra}")

        for item_id, def_item in def_items.items():
            if item_id in res_items:
                res_item = res_items[item_id]
                for pk in price_keys:
                    if def_item.get(pk) != res_item.get(pk):
                        errors.append(
                            f"Section '{sec}' item '{item_id}' price mismatch on '{pk}': "
                            f"defaults={def_item.get(pk)} vs resume.json={res_item.get(pk)}"
                        )
                if sec == "goals":
                    for goal_key in ("label", "compulsoryFeatureLabels"):
                        if def_item.get(goal_key) != res_item.get(goal_key):
                            errors.append(
                                f"Goal '{item_id}' mismatch on '{goal_key}': "
                                f"defaults={def_item.get(goal_key)} vs resume.json={res_item.get(goal_key)}"
                            )

    if defaults.get("termsAndConditions") != resume_intake.get("termsAndConditions"):
        errors.append("resume.json intake.termsAndConditions mismatch with intakeQuestionnaireDefaults.json")

    return errors


def audit_commission_config():
    """Verify commissionConfig.json exists and has mandatory fields."""
    errors = []
    config = load_json(COMMISSION_PATH)
    required_keys = ["bands", "recurringRate", "depositSplit", "disbursementWindow"]
    for key in required_keys:
        if key not in config:
            errors.append(f"commissionConfig.json is missing required key '{key}'.")
    return errors


def audit_middleman_sync():
    """Audit middlemanAgreementDefaults.json vs resume.json middlemanAgreement sections."""
    errors = []
    defaults = load_json(MIDDLEMAN_DEFAULTS_PATH)
    resume = load_json(RESUME_PATH)
    res_mm = resume.get("intake", {}).get("middlemanAgreement", {})
    if res_mm and "sections" in res_mm:
        def_sections = {s["key"]: s for s in defaults.get("sections", [])}
        res_sections = {s["key"]: s for s in res_mm.get("sections", []) if isinstance(s, dict) and "key" in s}
        for key, def_sec in def_sections.items():
            if key in res_sections:
                if def_sec.get("lines") != res_sections[key].get("lines"):
                    errors.append(
                        f"middlemanAgreement section '{key}' lines mismatch between middlemanAgreementDefaults.json and resume.json"
                    )
    return errors


def audit_currency_literals():
    """Scan runtime TS/TSX files for hardcoded currency or JSON-LD price literals outside allowlist."""
    errors = []
    for sub in ("app", "components", "lib"):
        base = SRC_DIR / sub
        if not base.exists():
            continue
        for path in list(base.rglob("*.ts")) + list(base.rglob("*.tsx")):
            if "__tests__" in path.parts or ".test." in path.name:
                continue
            rel = str(path.relative_to(SRC_DIR))
            if rel.startswith("components/effects/"):
                continue
            text = path.read_text(encoding="utf-8", errors="ignore")
            allowed_line_re = LITERAL_LINE_ALLOWLIST.get(rel)
            for idx, line in enumerate(text.splitlines(), start=1):
                if CURRENCY_LITERAL_RE.search(line) and not (allowed_line_re and allowed_line_re.search(line)):
                    errors.append(
                        f"Hardcoded currency literal in src/{rel}:{idx} -> {line.strip()[:100]}"
                    )
                if JSONLD_PRICE_LITERAL_RE.search(line):
                    errors.append(
                        f"Hardcoded JSON-LD price literal in src/{rel}:{idx} -> {line.strip()[:100]}"
                    )
    return errors


def main():
    print("🔍 Auditing codebase data contracts, schemas & pricing literals...")

    all_errors = (
        audit_catalog_schema()
        + audit_intake_sync()
        + audit_commission_config()
        + audit_middleman_sync()
        + audit_currency_literals()
    )

    if all_errors:
        print("\n❌ CONTRACT AUDIT FAILED with errors:")
        for err in all_errors:
            print(f"  - {err}")
        return 1

    print("✓ All pricing schemas, JSON fallbacks, contracts, and literal guards passed!")
    return 0


if __name__ == "__main__":
    sys.exit(main())
