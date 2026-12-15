import { stripEmojis } from '@/lib/text';
import type { PricingSnapshot } from '@/lib/pricing';
import type { ScopeSeatRole } from '@/lib/scopePermissions';

export type ClientDeliveryStage = 'architecture' | 'engineering' | 'staging' | 'live';

export interface ArchitectureDecisionItem {
  layer: string;
  choice: string;
  rationale: string;
  est_monthly_cost: string;
}

export interface ServiceRegistryEntry {
  service: string;
  provider: string;
  owner_email: string;
  plan_tier: string;
  access_status: 'client_owned' | 'shared_collaborator' | 'pending_transfer';
  account_url?: string;
}

export interface HandoverPack {
  env_var_names?: string[];
  rotation_notes?: string;
  admin_login_url?: string;
  warranty_ends_at?: string;
  go_live_checklist?: Record<string, boolean>;
  care_log_summary?: {
    last_backup_check?: string;
    last_dependency_audit?: string;
    uptime_note?: string;
  };
}

export interface BlockerStatus {
  state: 'clear' | 'waiting_on_client' | 'waiting_on_third_party';
  reason?: string;
  since?: string;
}

export interface QaRevisionEntity {
  id: string;
  scope_id: string;
  reported_by_email: string;
  area: string;
  description: string;
  reference_url: string;
  status: 'open' | 'in_progress' | 'fixed' | 'verified';
  round_number: number;
  admin_note: string;
  client_note: string;
  created_at: string;
  updated_at: string;
}

export interface ClientScope {
  id: string;
  scope_code: string;
  client_email?: string;
  company_name: string;
  client_phone?: string;
  base_engine: string;
  features: string[];
  brand_asset: string;
  maintenance_plan: string;
  total_cost_inr: number;
  total_cost_usd: number;
  currency: string;
  timeline: string;
  status: string;
  delivery_stage?: ClientDeliveryStage;
  deposit_paid: boolean;
  beta_paid?: boolean;
  beta_amount_inr?: number;
  beta_amount_usd?: number;
  beta_paid_at?: string;
  beta_payment_id?: string;
  balance_paid?: boolean;
  is_fully_paid?: boolean;
  balance_amount_inr?: number;
  balance_amount_usd?: number;
  balance_paid_at?: string;
  final_payment_id?: string;
  business_kpi?: string;
  payment_structure?: '50/50' | '40/30/30' | string;
  signed_at?: string;
  signed_by_email?: string;
  signedAt?: string;
  signedByEmail?: string;
  design_readiness?: string;
  hosting_ownership?: string;
  tax_invoicing_preference?: string;
  inspiration_links?: string;
  onboarding_checklist?: Record<string, boolean | string>;
  sow_hash?: string;
  catalog_version?: number;
  pricing_snapshot?: PricingSnapshot | null;
  retriever_tenant_id?: string;
  maintenance_subscription_id?: string;
  maintenance_status?: 'inactive' | 'active' | 'paused' | 'cancelled';
  maintenance_current_period_end?: string;
  architecture_decisions?: ArchitectureDecisionItem[];
  service_registry?: ServiceRegistryEntry[];
  handover_pack?: HandoverPack;
  valid_until?: string | null;
  blocker_status?: BlockerStatus;
  deliverables?: DeliverableEntity;
  metadata?: Record<string, unknown>;
  viewer_role?: ScopeSeatRole;
  created_at: string;
}

export interface ScopeChangeOrderEntity {
  id: string;
  scope_id: string;
  change_order_number: string;
  requested_by_email: string;
  added_features: string[];
  removed_features: string[];
  price_delta_inr: number;
  price_delta_usd: number;
  timeline_impact?: string;
  status: 'pending' | 'approved' | 'rejected' | 'invoiced' | 'paid';
  invoice_id?: string;
  metadata?: Record<string, unknown>;
  created_at: string;
  updated_at?: string;
}

export interface ClientEntity {
  id: string;
  email: string;
  full_name?: string;
  company_name?: string;
  phone?: string;
  tax_id_gst?: string;
  country?: string;
  created_at: string;
}

export interface AddressDetails {
  street?: string;
  city?: string;
  state?: string;
  pincode?: string;
  country?: string;
}

export interface InvoiceLineItem {
  id?: string;
  name: string;
  description?: string;
  sac_hsn?: string;
  rate: number;
  quantity: number;
  tax_rate?: number;
  tax_type?: 'inclusive' | 'exclusive';
  subtotal: number;
  tax_amount: number;
  total: number;
}

export interface TaxBreakup {
  cgst_rate?: number;
  cgst_amount?: number;
  sgst_rate?: number;
  sgst_amount?: number;
  igst_rate?: number;
  igst_amount?: number;
  total_tax: number;
  is_interstate: boolean;
}

export interface InvoiceEntity {
  id: string;
  invoice_number: string;
  scope_id?: string;
  client_id?: string;
  customer_name?: string;
  customer_email?: string;
  customer_phone?: string;
  customer_gstin?: string;
  billing_address?: AddressDetails;
  shipping_address?: AddressDetails;
  place_of_supply?: string;
  is_gst?: boolean;
  line_items?: InvoiceLineItem[];
  tax_breakup?: TaxBreakup;
  milestone_name: string;
  amount: number;
  currency: 'INR' | 'USD' | 'EUR' | 'GBP' | string;
  payment_status: 'draft' | 'pending' | 'issued' | 'paid' | 'cancelled' | 'refunded' | 'expired';
  razorpay_order_id?: string;
  razorpay_payment_id?: string;
  razorpay_invoice_id?: string;
  payment_url?: string;
  issue_date?: string;
  due_date?: string;
  expiry_date?: string;
  customer_notes?: string;
  terms_and_conditions?: string;
  allow_partial?: boolean;
  paid_at?: string;
  created_at: string;
  updated_at?: string;
}

export interface CreateInvoiceInput {
  scope_code?: string;
  customer_name: string;
  customer_email: string;
  customer_phone?: string;
  customer_gstin?: string;
  billing_address?: AddressDetails;
  shipping_address?: AddressDetails;
  place_of_supply?: string;
  currency: 'INR' | 'USD' | 'EUR' | 'GBP' | string;
  line_items: {
    name: string;
    description?: string;
    sac_hsn?: string;
    rate: number;
    quantity: number;
    tax_rate?: number;
    tax_type?: 'inclusive' | 'exclusive';
  }[];
  milestone_name?: string;
  customer_notes?: string;
  terms_and_conditions?: string;
  issue_date?: string;
  expiry_date?: string;
  allow_partial?: boolean;
}

export interface DeliverableEntity {
  id: string;
  scope_id: string;
  staging_url?: string;
  production_url?: string;
  github_repo?: string;
  figma_url?: string;
  signoff_pdf_url?: string;
  // environment_variables is intentionally excluded: names live in
  // client_scopes.handover_pack.env_var_names and values are never returned.
  created_at: string;
}

export interface RagSubscriptionEntity {
  id: string;
  client_id: string;
  tenant_id: string;
  plan_tier: string;
  monthly_token_limit: number;
  tokens_used_this_month: number;
  api_key_hash?: string;
  is_active: boolean;
  current_period_end?: string;
  created_at: string;
}

export interface ClientOrderRow {
  id?: string;
  scope_code: string;
  client_id?: string;
  client_email?: string;
  company_name: string;
  client_phone?: string;
  base_engine: string;
  features?: string[] | unknown;
  brand_asset: string;
  maintenance_plan: string;
  total_cost_inr?: number | string;
  total_cost_usd?: number | string;
  currency?: string;
  timeline?: string;
  status?: string;
  delivery_stage?: ClientDeliveryStage;
  deposit_paid?: boolean;
  beta_paid?: boolean;
  beta_amount_inr?: number | string;
  beta_amount_usd?: number | string;
  beta_paid_at?: string;
  beta_payment_id?: string;
  balance_paid?: boolean;
  is_fully_paid?: boolean;
  balance_amount_inr?: number | string;
  balance_amount_usd?: number | string;
  balance_paid_at?: string;
  final_payment_id?: string;
  business_kpi?: string;
  payment_structure?: string;
  signed_at?: string;
  signed_by_email?: string;
  design_readiness?: string;
  hosting_ownership?: string;
  tax_invoicing_preference?: string;
  inspiration_links?: string;
  onboarding_checklist?: Record<string, boolean | string> | unknown;
  sow_hash?: string;
  catalog_version?: number;
  pricing_snapshot?: PricingSnapshot | null;
  retriever_tenant_id?: string;
  maintenance_subscription_id?: string;
  maintenance_status?: string;
  maintenance_current_period_end?: string | null;
  architecture_decisions?: unknown;
  service_registry?: unknown;
  handover_pack?: unknown;
  valid_until?: string | null;
  blocker_status?: unknown;
  deliverables?: DeliverableEntity | unknown;
  metadata?: Record<string, unknown>;
  created_at?: string;
}

export function isScopeCommerciallyLocked(scope: {
  signed_at?: string | null;
  sow_hash?: string | null;
  deposit_paid?: boolean | null;
  beta_paid?: boolean | null;
  balance_paid?: boolean | null;
}): boolean {
  return Boolean(
    scope.signed_at ||
      scope.sow_hash ||
      scope.deposit_paid ||
      scope.beta_paid ||
      scope.balance_paid
  );
}

/**
 * Canonical quote-expiry rule: only unsigned, un-deposited quotes expire.
 * Signed-but-unpaid and deposit-paid scopes ignore `valid_until`.
 */
export function isQuoteExpired(scope: {
  deposit_paid?: boolean | null;
  signed_at?: string | null;
  signedAt?: string | null;
  sow_hash?: string | null;
  valid_until?: string | null;
}): boolean {
  if (scope.deposit_paid || scope.signed_at || scope.signedAt || scope.sow_hash) {
    return false;
  }
  if (!scope.valid_until) {
    return false;
  }
  const trimmed = scope.valid_until.trim();
  const dateOnlyMatch = /^(\d{4}-\d{2}-\d{2})(?:T00:00:00(?:\.0+)?(?:Z|\+00:00))?$/i.exec(trimmed);
  const expiresAtMs = dateOnlyMatch
    ? Date.parse(`${dateOnlyMatch[1]}T23:59:59.999Z`)
    : new Date(trimmed).getTime();
  if (Number.isNaN(expiresAtMs)) {
    return false;
  }
  return expiresAtMs < Date.now();
}

/**
 * Returns true if a quote refresh request was logged within the last 24 hours.
 */
export function isQuoteRefreshRecentlyRequested(
  metadata: Record<string, unknown> | null | undefined,
  nowMs: number = Date.now()
): boolean {
  const requestedAt =
    typeof metadata?.quoteRefreshRequestedAt === 'string' ? metadata.quoteRefreshRequestedAt : null;
  if (!requestedAt) return false;
  const parsed = Date.parse(requestedAt);
  if (Number.isNaN(parsed)) return false;
  return nowMs - parsed < 24 * 60 * 60 * 1000;
}

export function dbToClientScope(row: ClientOrderRow): ClientScope {
  let checklistParsed: Record<string, boolean | string> = {};
  if (row.onboarding_checklist && typeof row.onboarding_checklist === 'object') {
    checklistParsed = row.onboarding_checklist as Record<string, boolean | string>;
  }

  const blockerStatusRaw = row.blocker_status;
  const blockerState =
    blockerStatusRaw && typeof blockerStatusRaw === 'object' && !Array.isArray(blockerStatusRaw)
      ? (blockerStatusRaw as Record<string, unknown>).state
      : undefined;
  const blockerStatus: BlockerStatus =
    blockerState === 'clear' ||
    blockerState === 'waiting_on_client' ||
    blockerState === 'waiting_on_third_party'
      ? (blockerStatusRaw as BlockerStatus)
      : { state: 'clear' };

  const maintenanceStatus: ClientScope['maintenance_status'] =
    row.maintenance_status === 'inactive' ||
    row.maintenance_status === 'active' ||
    row.maintenance_status === 'paused' ||
    row.maintenance_status === 'cancelled'
      ? row.maintenance_status
      : undefined;

  return {
    id: row.id || `scope-${row.scope_code}`,
    scope_code: row.scope_code,
    client_email: row.client_email,
    company_name: row.company_name,
    client_phone: row.client_phone,
    base_engine: row.base_engine,
    features: Array.isArray(row.features) ? row.features : [],
    brand_asset: row.brand_asset,
    maintenance_plan: row.maintenance_plan,
    total_cost_inr: Number(row.total_cost_inr) || 0,
    total_cost_usd: Number(row.total_cost_usd) || 0,
    currency: row.currency || 'INR',
    timeline: row.timeline || 'Standard Turnaround',
    status: row.status || 'Draft Proposal',
    delivery_stage: row.delivery_stage || 'architecture',
    deposit_paid: Boolean(row.deposit_paid),
    beta_paid: Boolean(row.beta_paid),
    beta_amount_inr: Number(row.beta_amount_inr) || 0,
    beta_amount_usd: Number(row.beta_amount_usd) || 0,
    beta_paid_at: row.beta_paid_at,
    beta_payment_id: row.beta_payment_id,
    balance_paid: Boolean(row.balance_paid),
    is_fully_paid: Boolean(row.is_fully_paid),
    balance_amount_inr: Number(row.balance_amount_inr) || 0,
    balance_amount_usd: Number(row.balance_amount_usd) || 0,
    balance_paid_at: row.balance_paid_at,
    final_payment_id: row.final_payment_id,
    business_kpi: stripEmojis(row.business_kpi || ''),
    payment_structure: row.payment_structure || '50/50',
    signed_at: row.signed_at || undefined,
    signed_by_email: row.signed_by_email || '',
    signedAt: row.signed_at || undefined,
    signedByEmail: row.signed_by_email || '',
    design_readiness: row.design_readiness || (checklistParsed.design_readiness as string) || undefined,
    hosting_ownership: row.hosting_ownership || (checklistParsed.hosting_ownership as string) || undefined,
    tax_invoicing_preference: row.tax_invoicing_preference || (checklistParsed.tax_invoicing_preference as string) || undefined,
    inspiration_links: row.inspiration_links || (checklistParsed.inspiration_links as string) || undefined,
    onboarding_checklist: checklistParsed,
    sow_hash: row.sow_hash,
    catalog_version: typeof row.catalog_version === 'number' ? row.catalog_version : undefined,
    pricing_snapshot:
      row.pricing_snapshot && typeof row.pricing_snapshot === 'object'
        ? (row.pricing_snapshot as PricingSnapshot)
        : null,
    retriever_tenant_id: row.retriever_tenant_id,
    maintenance_subscription_id: row.maintenance_subscription_id || undefined,
    maintenance_status: maintenanceStatus,
    maintenance_current_period_end: row.maintenance_current_period_end || undefined,
    architecture_decisions: Array.isArray(row.architecture_decisions)
      ? (row.architecture_decisions as ArchitectureDecisionItem[])
      : [],
    service_registry: Array.isArray(row.service_registry)
      ? (row.service_registry as ServiceRegistryEntry[])
      : [],
    handover_pack:
      row.handover_pack && typeof row.handover_pack === 'object' && !Array.isArray(row.handover_pack)
        ? (row.handover_pack as HandoverPack)
        : {},
    valid_until: row.valid_until ?? null,
    blocker_status: blockerStatus,
    deliverables:
      row.deliverables && typeof row.deliverables === 'object'
        ? (row.deliverables as DeliverableEntity)
        : undefined,
    metadata: (row.metadata as Record<string, unknown>) || {},
    created_at: row.created_at || new Date().toISOString(),
  };
}

// ── Strict Runtime Schema Validation Suite for Client API Routes ──────────────

export interface ValidationSuccess<T> {
  success: true;
  data: T;
}

export interface ValidationFailure {
  success: false;
  error: {
    message: string;
    issues: Array<{ field: string; message: string }>;
  };
}

export type SafeParseResult<T> = ValidationSuccess<T> | ValidationFailure;

export interface SaveScopePayload {
  scopeCode: string;
  companyName?: string;
  contactPhone?: string;
  baseEngineTitle?: string;
  selectedFeatures?: string[];
  brandAssetOption?: string;
  maintenancePlan?: string;
  totalCostINR?: number;
  totalCostUSD?: number;
  currency?: 'INR' | 'USD';
  timeline?: string;
  businessKPI?: string;
  paymentStructure?: '50/50' | '40/30/30' | string;
  signedAt?: string;
  signedByEmail?: string;
  resetSignature?: boolean;
  onboardingChecklist?: Record<string, unknown>;
  sowHash?: string;
  retrieverTenantId?: string;
  metadata?: Record<string, unknown>;
  designReadiness?: string;
  hostingOwnership?: string;
  taxInvoicingPreference?: string;
  inspirationLinks?: string;
  architectureDecisions?: ArchitectureDecisionItem[];
  serviceRegistry?: ServiceRegistryEntry[];
  handoverPack?: HandoverPack;
  validUntil?: string | null;
  blockerStatus?: BlockerStatus;
  targetClientEmail?: string;
  chatSessionId?: string;
  chatTranscript?: Array<{ role: string; content: string; timestamp?: string }>;
}

export const saveScopeSchema = {
  safeParse(input: unknown): SafeParseResult<SaveScopePayload> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return {
        success: false,
        error: { message: 'Invalid payload: body must be a JSON object.', issues: [{ field: 'body', message: 'Expected object' }] },
      };
    }

    const obj = input as Record<string, unknown>;
    const issues: Array<{ field: string; message: string }> = [];

    const scopeCode = typeof obj.scopeCode === 'string' ? obj.scopeCode.trim() : '';
    if (!scopeCode) {
      issues.push({ field: 'scopeCode', message: 'scopeCode is required and must be a non-empty string.' });
    }

    const currency = obj.currency === 'USD' ? 'USD' : 'INR';
    const totalCostINR = typeof obj.totalCostINR === 'number' ? obj.totalCostINR : Number(obj.totalCostINR) || 0;
    const totalCostUSD = typeof obj.totalCostUSD === 'number' ? obj.totalCostUSD : Number(obj.totalCostUSD) || 0;

    if (totalCostINR < 0 || totalCostUSD < 0) {
      issues.push({ field: 'totalCost', message: 'Total cost figures must not be negative.' });
    }

    let selectedFeatures: string[] = [];
    if (Array.isArray(obj.selectedFeatures)) {
      selectedFeatures = obj.selectedFeatures.filter((f): f is string => typeof f === 'string');
    }

    const chatTranscript = Array.isArray(obj.chatTranscript)
      ? obj.chatTranscript.filter((item): item is { role: string; content: string; timestamp?: string } =>
          item !== null && typeof item === 'object' && typeof (item as Record<string, unknown>).role === 'string' && typeof (item as Record<string, unknown>).content === 'string'
        )
      : undefined;

    const rawArchitectureDecisions =
      obj.architectureDecisions !== undefined ? obj.architectureDecisions : obj.architecture_decisions;
    let architectureDecisions: ArchitectureDecisionItem[] | undefined;
    if (rawArchitectureDecisions !== undefined) {
      if (!Array.isArray(rawArchitectureDecisions)) {
        issues.push({ field: 'architectureDecisions', message: 'Must be an array.' });
      } else {
        architectureDecisions = rawArchitectureDecisions.filter(
          (item): item is ArchitectureDecisionItem =>
            item !== null && typeof item === 'object' && !Array.isArray(item)
        );
      }
    }

    const rawServiceRegistry =
      obj.serviceRegistry !== undefined ? obj.serviceRegistry : obj.service_registry;
    let serviceRegistry: ServiceRegistryEntry[] | undefined;
    if (rawServiceRegistry !== undefined) {
      if (!Array.isArray(rawServiceRegistry)) {
        issues.push({ field: 'serviceRegistry', message: 'Must be an array.' });
      } else {
        serviceRegistry = rawServiceRegistry.filter(
          (item): item is ServiceRegistryEntry =>
            item !== null && typeof item === 'object' && !Array.isArray(item)
        );
      }
    }

    const rawHandoverPack =
      obj.handoverPack !== undefined ? obj.handoverPack : obj.handover_pack;
    let handoverPack: HandoverPack | undefined;
    if (rawHandoverPack !== undefined) {
      if (
        !rawHandoverPack ||
        typeof rawHandoverPack !== 'object' ||
        Array.isArray(rawHandoverPack)
      ) {
        issues.push({ field: 'handoverPack', message: 'Must be an object.' });
      } else {
        handoverPack = rawHandoverPack as HandoverPack;
      }
    }

    const rawValidUntil = obj.validUntil !== undefined ? obj.validUntil : obj.valid_until;
    let validUntil: string | null | undefined;
    if (rawValidUntil === null) {
      validUntil = null;
    } else if (rawValidUntil !== undefined) {
      if (
        typeof rawValidUntil !== 'string' ||
        !rawValidUntil.trim() ||
        Number.isNaN(new Date(rawValidUntil).getTime())
      ) {
        issues.push({ field: 'validUntil', message: 'Must be a valid date string or null.' });
      } else {
        validUntil = rawValidUntil.trim();
      }
    }

    const rawBlockerStatus =
      obj.blockerStatus !== undefined ? obj.blockerStatus : obj.blocker_status;
    let blockerStatus: BlockerStatus | undefined;
    if (rawBlockerStatus !== undefined) {
      if (
        !rawBlockerStatus ||
        typeof rawBlockerStatus !== 'object' ||
        Array.isArray(rawBlockerStatus)
      ) {
        issues.push({ field: 'blockerStatus', message: 'Must be an object.' });
      } else {
        const blockerObj = rawBlockerStatus as Record<string, unknown>;
        const state = typeof blockerObj.state === 'string' ? blockerObj.state : '';
        if (
          state !== 'clear' &&
          state !== 'waiting_on_client' &&
          state !== 'waiting_on_third_party'
        ) {
          issues.push({
            field: 'blockerStatus.state',
            message: "Must be 'clear', 'waiting_on_client', or 'waiting_on_third_party'.",
          });
        } else {
          const reason = typeof blockerObj.reason === 'string' ? blockerObj.reason : undefined;
          if (reason && reason.length > 500) {
            issues.push({ field: 'blockerStatus.reason', message: 'Must be 500 characters or fewer.' });
          }
          const since = typeof blockerObj.since === 'string' ? blockerObj.since : undefined;
          blockerStatus = {
            state,
            ...(reason ? { reason } : {}),
            ...(since ? { since } : {}),
          };
        }
      }
    }

    const rawTargetClientEmail =
      typeof obj.targetClientEmail === 'string'
        ? obj.targetClientEmail
        : typeof obj.target_client_email === 'string'
          ? obj.target_client_email
          : undefined;
    const trimmedTargetClientEmail =
      rawTargetClientEmail !== undefined ? rawTargetClientEmail.trim().toLowerCase() : undefined;
    if (
      trimmedTargetClientEmail &&
      (!trimmedTargetClientEmail.includes('@') || /\s/.test(trimmedTargetClientEmail))
    ) {
      issues.push({ field: 'targetClientEmail', message: 'Must be a valid email address.' });
    }
    const targetClientEmail = trimmedTargetClientEmail || undefined;

    if (issues.length > 0) {
      return { success: false, error: { message: issues.map((i) => `${i.field}: ${i.message}`).join(', '), issues } };
    }

    return {
      success: true,
      data: {
        scopeCode,
        companyName: typeof obj.companyName === 'string' ? obj.companyName.trim() : undefined,
        contactPhone: typeof obj.contactPhone === 'string' ? obj.contactPhone.trim() : undefined,
        baseEngineTitle: typeof obj.baseEngineTitle === 'string' ? obj.baseEngineTitle : undefined,
        selectedFeatures,
        brandAssetOption: typeof obj.brandAssetOption === 'string' ? obj.brandAssetOption : undefined,
        maintenancePlan: typeof obj.maintenancePlan === 'string' ? obj.maintenancePlan : undefined,
        totalCostINR,
        totalCostUSD,
        currency,
        timeline: typeof obj.timeline === 'string' ? obj.timeline : undefined,
        businessKPI: typeof obj.businessKPI === 'string' ? obj.businessKPI : typeof obj.business_kpi === 'string' ? obj.business_kpi : undefined,
        paymentStructure: typeof obj.paymentStructure === 'string' ? obj.paymentStructure : typeof obj.payment_structure === 'string' ? obj.payment_structure : '50/50',
        signedAt: typeof obj.signedAt === 'string' ? obj.signedAt : typeof obj.signed_at === 'string' ? obj.signed_at : undefined,
        signedByEmail: typeof obj.signedByEmail === 'string' ? obj.signedByEmail : typeof obj.signed_by_email === 'string' ? obj.signed_by_email : undefined,
        resetSignature: Boolean(obj.resetSignature),
        onboardingChecklist: typeof obj.onboardingChecklist === 'object' && obj.onboardingChecklist !== null ? (obj.onboardingChecklist as Record<string, unknown>) : typeof obj.onboarding_checklist === 'object' && obj.onboarding_checklist !== null ? (obj.onboarding_checklist as Record<string, unknown>) : {},
        sowHash: typeof obj.sowHash === 'string' ? obj.sowHash : typeof obj.sow_hash === 'string' ? obj.sow_hash : undefined,
        retrieverTenantId: typeof obj.retrieverTenantId === 'string' ? obj.retrieverTenantId : typeof obj.retriever_tenant_id === 'string' ? obj.retriever_tenant_id : undefined,
        metadata: typeof obj.metadata === 'object' && obj.metadata !== null ? (obj.metadata as Record<string, unknown>) : {},
        designReadiness: typeof obj.designReadiness === 'string' ? obj.designReadiness : undefined,
        hostingOwnership: typeof obj.hostingOwnership === 'string' ? obj.hostingOwnership : undefined,
        taxInvoicingPreference: typeof obj.taxInvoicingPreference === 'string' ? obj.taxInvoicingPreference : undefined,
        inspirationLinks: typeof obj.inspirationLinks === 'string' ? obj.inspirationLinks : undefined,
        architectureDecisions,
        serviceRegistry,
        handoverPack,
        validUntil,
        blockerStatus,
        targetClientEmail,
        chatSessionId: typeof obj.chatSessionId === 'string' ? obj.chatSessionId.trim() : undefined,
        chatTranscript,
      },
    };
  },
};

export interface IntakeDraftPayload {
  engineId?: string;
  selectedFeatures?: string[];
  companyName?: string;
  contactEmail?: string;
  contactPhone?: string;
  currency?: 'INR' | 'USD';
  totalCostINR?: number;
  totalCostUSD?: number;
  stepIndex?: number;
  brandAssetOption?: string;
  maintenancePlan?: string;
  scopeCode?: string;
  projectGoal?: string;
  targetAudience?: string;
  baseEngineId?: string;
  baseEngineTitle?: string;
  timeline?: string;
  inspirationLinks?: string;
  additionalNotes?: string;
  chatSessionId?: string;
  chatTranscript?: Array<{ role: string; content: string; timestamp?: string }>;
  promoCode?: string;
}

export const intakeDraftSchema = {
  safeParse(input: unknown): SafeParseResult<IntakeDraftPayload> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return {
        success: false,
        error: { message: 'Invalid payload: body must be a JSON object.', issues: [{ field: 'body', message: 'Expected object' }] },
      };
    }

    const obj = input as Record<string, unknown>;
    const engineId = typeof obj.engineId === 'string' && obj.engineId ? obj.engineId : 'multipage';
    const selectedFeatures = Array.isArray(obj.selectedFeatures)
      ? obj.selectedFeatures.filter((f): f is string => typeof f === 'string')
      : [];
    const chatTranscript = Array.isArray(obj.chatTranscript)
      ? obj.chatTranscript.filter((item): item is { role: string; content: string; timestamp?: string } =>
          item !== null && typeof item === 'object' && typeof (item as Record<string, unknown>).role === 'string' && typeof (item as Record<string, unknown>).content === 'string'
        )
      : undefined;

    const metaObj = obj.metadata && typeof obj.metadata === 'object' ? (obj.metadata as Record<string, unknown>) : null;
    const rawMetaPromo = metaObj?.promoCode && typeof metaObj.promoCode === 'object'
      ? (metaObj.promoCode as Record<string, unknown>).code
      : undefined;
    const rawPromo = typeof obj.promoCode === 'string'
      ? obj.promoCode
      : typeof rawMetaPromo === 'string'
        ? rawMetaPromo
        : undefined;
    const promoCode = rawPromo && rawPromo.trim() ? rawPromo.trim().toUpperCase().slice(0, 50) : undefined;

    return {
      success: true,
      data: {
        engineId,
        selectedFeatures,
        companyName: typeof obj.companyName === 'string' ? obj.companyName.trim() : undefined,
        contactEmail: typeof obj.contactEmail === 'string' ? obj.contactEmail.trim().toLowerCase() : undefined,
        contactPhone: typeof obj.contactPhone === 'string' ? obj.contactPhone.trim() : undefined,
        currency: obj.currency === 'USD' ? 'USD' : 'INR',
        totalCostINR: typeof obj.totalCostINR === 'number' ? obj.totalCostINR : Number(obj.totalCostINR) || 0,
        totalCostUSD: typeof obj.totalCostUSD === 'number' ? obj.totalCostUSD : Number(obj.totalCostUSD) || 0,
        stepIndex: typeof obj.stepIndex === 'number' ? obj.stepIndex : Number(obj.stepIndex) || 0,
        brandAssetOption: typeof obj.brandAssetOption === 'string' ? obj.brandAssetOption : undefined,
        maintenancePlan: typeof obj.maintenancePlan === 'string' ? obj.maintenancePlan : undefined,
        scopeCode: typeof obj.scopeCode === 'string' ? obj.scopeCode.trim() : undefined,
        projectGoal: typeof obj.projectGoal === 'string' ? obj.projectGoal.trim() : undefined,
        targetAudience: typeof obj.targetAudience === 'string' ? obj.targetAudience.trim() : undefined,
        baseEngineId: typeof obj.baseEngineId === 'string' ? obj.baseEngineId.trim() : undefined,
        baseEngineTitle: typeof obj.baseEngineTitle === 'string' ? obj.baseEngineTitle.trim() : undefined,
        timeline: typeof obj.timeline === 'string' ? obj.timeline.trim() : undefined,
        inspirationLinks: typeof obj.inspirationLinks === 'string' ? obj.inspirationLinks.trim() : undefined,
        additionalNotes: typeof obj.additionalNotes === 'string' ? obj.additionalNotes.trim() : undefined,
        chatSessionId: typeof obj.chatSessionId === 'string' ? obj.chatSessionId.trim() : undefined,
        chatTranscript,
        promoCode,
      },
    };
  },
};


export interface CreateRazorpayOrderPayload {
  scopeCode?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  paymentStructure?: '50/50' | '40/30/30' | string;
  milestoneType?: 'deposit' | 'beta' | 'balance';
  isBalancePayment?: boolean;
  amount?: number;
  currency?: 'INR' | 'USD';
  milestoneStage?: string;
  forceInr?: boolean;
}

export const createRazorpayOrderSchema = {
  safeParse(input: unknown): SafeParseResult<CreateRazorpayOrderPayload> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return {
        success: false,
        error: { message: 'Invalid payload: body must be a JSON object.', issues: [{ field: 'body', message: 'Expected object' }] },
      };
    }

    const obj = input as Record<string, unknown>;
    const issues: Array<{ field: string; message: string }> = [];

    const scopeCode = typeof obj.scopeCode === 'string' ? obj.scopeCode.trim() : '';
    const invoiceId = typeof obj.invoiceId === 'string' ? obj.invoiceId.trim() : undefined;
    const invoiceNumber = typeof obj.invoiceNumber === 'string' ? obj.invoiceNumber.trim() : undefined;
    const paymentStructure = typeof obj.paymentStructure === 'string' ? obj.paymentStructure.trim() : undefined;
    const rawMilestoneType = typeof obj.milestoneType === 'string' ? obj.milestoneType.trim().toLowerCase() : undefined;
    const milestoneType: 'deposit' | 'beta' | 'balance' | undefined =
      rawMilestoneType === 'beta'
        ? 'beta'
        : rawMilestoneType === 'balance'
          ? 'balance'
          : rawMilestoneType === 'deposit'
            ? 'deposit'
            : undefined;
    const isBalancePayment = Boolean(obj.isBalancePayment);

    if (!scopeCode && !invoiceId && !invoiceNumber) {
      issues.push({ field: 'scopeCode', message: 'Either scopeCode or invoiceId must be provided.' });
    }

    let amount: number | undefined;
    if (obj.amount !== undefined) {
      amount = typeof obj.amount === 'number' ? obj.amount : Number(obj.amount);
      if (isNaN(amount) || amount <= 0) {
        issues.push({ field: 'amount', message: 'amount must be a positive number greater than 0.' });
      }
    }

    if (issues.length > 0) {
      return { success: false, error: { message: issues.map((i) => `${i.field}: ${i.message}`).join(', '), issues } };
    }

    return {
      success: true,
      data: {
        scopeCode: scopeCode || undefined,
        invoiceId,
        invoiceNumber,
        paymentStructure,
        milestoneType,
        isBalancePayment,
        amount,
        currency: obj.currency === 'USD' ? 'USD' : 'INR',
        milestoneStage: typeof obj.milestoneStage === 'string' ? obj.milestoneStage : undefined,
        forceInr: Boolean(obj.forceInr),
      },
    };
  },
};

export interface CopilotQueryPayload {
  query: string;
  scopeCode?: string;
}

export const copilotQuerySchema = {
  safeParse(input: unknown): SafeParseResult<CopilotQueryPayload> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return {
        success: false,
        error: { message: 'Invalid payload: body must be a JSON object.', issues: [{ field: 'body', message: 'Expected object' }] },
      };
    }

    const obj = input as Record<string, unknown>;
    const query = typeof obj.query === 'string' ? obj.query.trim() : '';

    if (!query) {
      return {
        success: false,
        error: { message: 'query parameter is required and cannot be empty.', issues: [{ field: 'query', message: 'Query cannot be empty' }] },
      };
    }

    return {
      success: true,
      data: {
        query,
        scopeCode: typeof obj.scopeCode === 'string' ? obj.scopeCode.trim() : undefined,
      },
    };
  },
};

export function resolveMaintenancePlanKey(planNameOrId: string, currency: 'INR' | 'USD'): string {
  const lower = (planNameOrId || '').toLowerCase().trim();
  const isUsd = currency === 'USD';
  if (lower.includes('premium') || lower.includes('sla')) {
    return isUsd ? 'care_premium_usd' : 'care_premium_inr';
  }
  if (lower.includes('standard')) {
    return isUsd ? 'care_standard_usd' : 'care_standard_inr';
  }
  return isUsd ? 'care_basic_usd' : 'care_basic_inr';
}
