/**
 * Explicit, browser-safe column whitelists for client-facing scope and
 * invoice endpoints (M1). Never use `select('*')` on these tables: rows can
 * carry legacy plaintext Retriever keys in `metadata` or internal FK
 * bookkeeping that collaborator seats and browsers do not need.
 */
export const CLIENT_SCOPE_COLUMNS = [
  'id',
  'scope_code',
  'client_email',
  'company_name',
  'client_phone',
  'base_engine',
  'features',
  'brand_asset',
  'maintenance_plan',
  'total_cost_inr',
  'total_cost_usd',
  'currency',
  'timeline',
  'status',
  'delivery_stage',
  'deposit_paid',
  'beta_paid',
  'beta_amount_inr',
  'beta_amount_usd',
  'beta_paid_at',
  'beta_payment_id',
  'balance_paid',
  'is_fully_paid',
  'balance_amount_inr',
  'balance_amount_usd',
  'balance_paid_at',
  'final_payment_id',
  'business_kpi',
  'payment_structure',
  'signed_at',
  'signed_by_email',
  'onboarding_checklist',
  'sow_hash',
  'catalog_version',
  'pricing_snapshot',
  'retriever_tenant_id',
  'metadata',
  'maintenance_subscription_id',
  'maintenance_status',
  'maintenance_current_period_end',
  'architecture_decisions',
  'service_registry',
  'handover_pack',
  'valid_until',
  'blocker_status',
  'discovery',
  'parent_scope_id',
  'created_at',
  'updated_at',
].join(', ');

export const SCOPE_CHANGE_ORDER_COLUMNS = [
  'id',
  'scope_id',
  'change_order_number',
  'requested_by_email',
  'added_features',
  'removed_features',
  'price_delta_inr',
  'price_delta_usd',
  'timeline_impact',
  'status',
  'invoice_id',
  'metadata',
  'created_at',
  'updated_at',
].join(', ');

export const CLIENT_INVOICE_COLUMNS = [
  'id',
  'invoice_number',
  'scope_id',
  'customer_name',
  'customer_email',
  'customer_phone',
  'customer_gstin',
  'billing_address',
  'shipping_address',
  'place_of_supply',
  'is_gst',
  'line_items',
  'tax_breakup',
  'milestone_name',
  'milestone_type',
  'amount',
  'amount_paid',
  'currency',
  'payment_status',
  'razorpay_order_id',
  'razorpay_payment_id',
  'razorpay_invoice_id',
  'payment_url',
  'issue_date',
  'due_date',
  'expiry_date',
  'customer_notes',
  'terms_and_conditions',
  'allow_partial',
  'paid_at',
  'created_at',
  'updated_at',
].join(', ');

const SENSITIVE_METADATA_KEY =
  /(api[_-]?key|apikey|secret|password|passwd|token|private[_-]?key|credential|ciphertext|sow[_-]?hash|authorization|internal[_-]?notes?|notes[_-]?internal|admin[_-]?notes?)/i;

const SECRET_VALUE_PATTERN =
  /\b(ret_live_[A-Za-z0-9_-]+|rzp_(?:live|test)_[A-Za-z0-9]+|sk_(?:live|test)_[A-Za-z0-9]+|whsec_[A-Za-z0-9]+)\b/i;

function sanitizeMetadataValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeMetadataValue(item));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_METADATA_KEY.test(key)) continue;
      out[key] = sanitizeMetadataValue(nested);
    }
    return out;
  }
  if (typeof value === 'string' && SECRET_VALUE_PATTERN.test(value)) {
    return '[redacted]';
  }
  return value;
}

/**
 * Deep-clones scope/change-order metadata while dropping legacy key material
 * (e.g. `retriever_api_key`), secret-like fields, and secret-looking values.
 */
export function sanitizeReturnedMetadata(metadata: unknown): Record<string, unknown> {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return {};
  }
  return sanitizeMetadataValue(metadata) as Record<string, unknown>;
}
