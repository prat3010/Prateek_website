import json
import os
import re
import urllib.request
import streamlit as st

from sync_json import atomic_write_json
from sync_tabs.shared import trigger_revalidation

RETRIEVER_PRICING_API = "https://rag.prateeq.in/v1/config/pricing"
RETRIEVER_ADMIN_PRICING_API = "https://rag.prateeq.in/v1/admin/config/pricing"
ADMIN_KEY = "dev-admin-master-key-change-in-production"
FALLBACK_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    "src",
    "data",
    "retrieverPricing.json",
)


def _parse_price_numeric(price_str, fallback=0):
    cleaned = re.sub(r"[^0-9.]", "", str(price_str or ""))
    if not cleaned:
        return fallback
    val = float(cleaned)
    return int(val) if val.is_integer() else val


def _infer_tier(plan, idx):
    tier = (plan.get("tier") or "").strip().lower()
    if tier in ("starter", "pro", "business"):
        return tier
    ident = f"{plan.get('id', '')} {plan.get('name', '')}".lower()
    if "business" in ident or "enterprise" in ident:
        return "business"
    if "pro" in ident or "growth" in ident:
        return "pro"
    if "starter" in ident:
        return "starter"
    return ("starter", "pro", "business")[min(idx, 2)]


def _load_fallback_pricing():
    try:
        with open(FALLBACK_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
            return {
                "inr": data.get("inr", {"currency": "INR", "symbol": "₹", "plans": []}),
                "usd": data.get("usd", {"currency": "USD", "symbol": "$", "plans": []}),
                "licenses": data.get("licenses", []),
            }
    except Exception:
        return {
            "inr": {"currency": "INR", "symbol": "₹", "plans": []},
            "usd": {"currency": "USD", "symbol": "$", "plans": []},
            "licenses": [],
        }


def fetch_rag_pricing():
    try:
        req = urllib.request.Request(RETRIEVER_PRICING_API)
        with urllib.request.urlopen(req, timeout=5) as response:
            if response.status == 200:
                return json.loads(response.read().decode("utf-8"))
    except Exception:
        pass
    return None


def save_rag_pricing(pricing_payload, admin_key):
    url = RETRIEVER_ADMIN_PRICING_API
    data = json.dumps({"pricing": pricing_payload}).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={
            "Content-Type": "application/json",
            "X-Admin-Master-Key": admin_key,
        },
        method="PUT",
    )
    with urllib.request.urlopen(req, timeout=8) as response:
        if response.status == 200:
            return True
    return False


def render_rag_pricing_tab():
    st.header("💳 RAG SaaS Pricing Manager")
    st.caption("Manage live INR & USD pricing packages, feature bullet points, and Razorpay plan IDs for prateeq.in/rag")

    fallback_pricing = _load_fallback_pricing()
    pricing_data = fetch_rag_pricing()
    if not pricing_data:
        st.warning("Could not fetch pricing data from Retriever API. Displaying local retrieverPricing.json fallback.")
        pricing_data = fallback_pricing

    admin_key = st.text_input("Admin Master Key", value=ADMIN_KEY, type="password", help="Master key for authenticating admin pricing writes")

    st.markdown("---")

    col_inr, col_usd = st.columns(2)

    with col_inr:
        st.subheader("🇮🇳 Indian Rates (INR)")
        inr_plans = pricing_data.get("inr", {}).get("plans", [])
        fb_inr_plans = fallback_pricing.get("inr", {}).get("plans", [])
        updated_inr_plans = []
        for i, plan in enumerate(inr_plans):
            tier = _infer_tier(plan, i)
            fb_match = next((p for p in fb_inr_plans if p.get("tier") == tier or p.get("id") == plan.get("id")), {})
            with st.expander(f"Plan {i+1}: {plan.get('name', 'Plan')} ({plan.get('price', '0')} INR)", expanded=True):
                name = st.text_input("Plan Name", value=plan.get("name", ""), key=f"inr_name_{i}")
                price = st.text_input("Price (INR)", value=plan.get("price", ""), key=f"inr_price_{i}")
                desc = st.text_area("Description", value=plan.get("description", ""), key=f"inr_desc_{i}")
                summary = st.text_input("Summary", value=plan.get("summary") or fb_match.get("summary", ""), key=f"inr_summary_{i}")
                popular = st.checkbox("Popular Badge", value=plan.get("popular", False), key=f"inr_pop_{i}")
                features_str = st.text_area("Features (1 per line)", value="\n".join(plan.get("features", [])), key=f"inr_feat_{i}")
                plan_ref = st.text_input("Razorpay Plan ID / Reference", value=plan.get("planId") or plan.get("stripeUrl") or fb_match.get("planId", ""), key=f"inr_plan_{i}")

                updated_inr_plans.append({
                    "id": plan.get("id", f"{tier}_inr"),
                    "tier": tier,
                    "name": name,
                    "price": price,
                    "priceNumeric": _parse_price_numeric(price, plan.get("priceNumeric") or fb_match.get("priceNumeric", 0)),
                    "period": plan.get("period", "/month"),
                    "popular": popular,
                    "description": desc,
                    "summary": summary,
                    "features": [f.strip() for f in features_str.split("\n") if f.strip()],
                    "cta": plan.get("cta", "Subscribe"),
                    "planId": plan_ref,
                    "envKey": plan.get("envKey") or fb_match.get("envKey") or f"RAZORPAY_PLAN_{tier.upper()}_INR",
                })

    with col_usd:
        st.subheader("🌐 Global Rates (USD)")
        usd_plans = pricing_data.get("usd", {}).get("plans", [])
        fb_usd_plans = fallback_pricing.get("usd", {}).get("plans", [])
        updated_usd_plans = []
        for i, plan in enumerate(usd_plans):
            tier = _infer_tier(plan, i)
            fb_match = next((p for p in fb_usd_plans if p.get("tier") == tier or p.get("id") == plan.get("id")), {})
            with st.expander(f"Plan {i+1}: {plan.get('name', 'Plan')} (${plan.get('price', '0')} USD)", expanded=True):
                name = st.text_input("Plan Name", value=plan.get("name", ""), key=f"usd_name_{i}")
                price = st.text_input("Price (USD)", value=plan.get("price", ""), key=f"usd_price_{i}")
                desc = st.text_area("Description", value=plan.get("description", ""), key=f"usd_desc_{i}")
                summary = st.text_input("Summary", value=plan.get("summary") or fb_match.get("summary", ""), key=f"usd_summary_{i}")
                popular = st.checkbox("Popular Badge", value=plan.get("popular", False), key=f"usd_pop_{i}")
                features_str = st.text_area("Features (1 per line)", value="\n".join(plan.get("features", [])), key=f"usd_feat_{i}")
                plan_ref = st.text_input("Razorpay Plan ID / Reference", value=plan.get("planId") or plan.get("stripeUrl") or fb_match.get("planId", ""), key=f"usd_plan_{i}")

                updated_usd_plans.append({
                    "id": plan.get("id", f"{tier}_usd"),
                    "tier": tier,
                    "name": name,
                    "price": price,
                    "priceNumeric": _parse_price_numeric(price, plan.get("priceNumeric") or fb_match.get("priceNumeric", 0)),
                    "period": plan.get("period", "/month"),
                    "popular": popular,
                    "description": desc,
                    "summary": summary,
                    "features": [f.strip() for f in features_str.split("\n") if f.strip()],
                    "cta": plan.get("cta", "Subscribe"),
                    "planId": plan_ref,
                    "envKey": plan.get("envKey") or fb_match.get("envKey") or f"RAZORPAY_PLAN_{tier.upper()}_USD",
                })

    st.markdown("---")
    if st.button("💾 Save Live Pricing Packages", type="primary", use_container_width=True):
        licenses = pricing_data.get("licenses") or fallback_pricing.get("licenses", [])
        new_pricing_payload = {
            "inr": {"currency": "INR", "symbol": "₹", "plans": updated_inr_plans},
            "usd": {"currency": "USD", "symbol": "$", "plans": updated_usd_plans},
            "licenses": licenses,
        }
        try:
            success = save_rag_pricing(new_pricing_payload, admin_key)
            if success:
                atomic_write_json(FALLBACK_PATH, new_pricing_payload)
                trigger_revalidation()
                st.success("🎉 Successfully updated live RAG SaaS pricing, retrieverPricing.json, and cache!")
            else:
                st.error("Failed to save pricing data. Please check admin master key.")
        except Exception as e:
            st.error(f"Error saving pricing: {e}")
