import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PlaygroundItem, PlaygroundPricingTier } from '@/data/playgroundItems';
import { PROMO_CODE_PATTERN, recordPromoRedemptionServer } from '@/lib/promoRedemption';

/**
 * Timing-safe HMAC SHA-256 signature verification for Razorpay payment webhooks and browser callbacks.
 */
export function verifyRazorpayPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string,
  secret: string
): boolean {
  if (!orderId || !paymentId || !signature || !secret) {
    return false;
  }

  const generatedSignature = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const genBuf = Buffer.from(generatedSignature, 'utf-8');
  const sigBuf = Buffer.from(signature, 'utf-8');

  if (genBuf.byteLength !== sigBuf.byteLength) {
    return false;
  }

  return crypto.timingSafeEqual(genBuf, sigBuf);
}

/**
 * Generates an immutable, cryptographically secure perpetual license key.
 * Format: PRTK-PLAY-XXXX-XXXX-XXXX-XXXX
 */
export function generatePlaygroundLicenseKey(): string {
  const segments: string[] = [];
  for (let i = 0; i < 4; i++) {
    segments.push(crypto.randomBytes(2).toString('hex').toUpperCase());
  }
  return `PRTK-PLAY-${segments.join('-')}`;
}

/**
 * Generates an order number in format: ORD-PLAY-YYYYMMDD-XXXX
 */
export function generateOrderNumber(): string {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomSuffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `ORD-PLAY-${dateStr}-${randomSuffix}`;
}

export interface PlaygroundOrderRow {
  id: string;
  order_number: string;
  product_id?: string;
  product_slug: string;
  product_title: string;
  customer_name?: string;
  customer_email: string;
  tier_id?: string;
  amount: number;
  currency: string;
  status: string;
  razorpay_order_id?: string;
  razorpay_payment_id?: string;
  razorpay_signature?: string;
  download_count: number;
  max_downloads: number;
  download_token: string;
  github_username?: string | null;
  referral_code?: string | null;
  referral_partner_id?: string | null;
  paid_at?: string | null;
  created_at?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Atomic order settlement guardrail.
 * Uses conditional transition `WHERE id = $orderId AND status = 'pending'`.
 * If this query updates 1 row, wonSettlementRace = true.
 * If 0 rows updated (e.g. webhook already settled order), reads settled row and returns wonSettlementRace = false.
 */
export async function claimAndSettlePlaygroundOrder(
  supabaseAdmin: SupabaseClient,
  orderId: string,
  razorpayOrderId: string,
  paymentId: string,
  signature: string
): Promise<{ wonSettlementRace: boolean; order: PlaygroundOrderRow | null }> {
  if (!orderId || !razorpayOrderId) {
    return { wonSettlementRace: false, order: null };
  }

  const { data, error } = await supabaseAdmin
    .from('playground_orders')
    .update({
      status: 'paid',
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
      paid_at: new Date().toISOString(),
    })
    .eq('id', orderId)
    .eq('razorpay_order_id', razorpayOrderId)
    .eq('status', 'pending')
    .select('*')
    .single();

  if (error || !data) {
    // Status was already 'paid' or order not found; read the same verified Razorpay order only.
    const { data: existing } = await supabaseAdmin
      .from('playground_orders')
      .select('*')
      .eq('id', orderId)
      .eq('razorpay_order_id', razorpayOrderId)
      .single();
    return { wonSettlementRace: false, order: existing };
  }

  return { wonSettlementRace: true, order: data };
}

/**
 * Resolves price and tier details for a product in INR or USD.
 */
export function calculatePlaygroundPrice(
  product: PlaygroundItem,
  tierId: string = 'standard',
  currency: 'INR' | 'USD' = 'INR'
): { amount: number; tier?: PlaygroundPricingTier } {
  // Check if product has explicit tiers
  const tiers = product.pricingTiers || [];
  const selectedTier = tiers.find((t) => t.id === tierId) || tiers[0];

  if (selectedTier) {
    const amount = currency === 'INR' ? selectedTier.priceINR : selectedTier.priceUSD;
    return {
      amount: Math.max(0, amount),
      tier: {
        ...selectedTier,
        name: selectedTier.name || selectedTier.title,
      },
    };
  }

  // Fallback to base product prices
  const basePrice = currency === 'INR' ? product.priceINR : product.priceUSD;
  const defaultAmount = currency === 'INR' ? 2499 : 29;
  return { amount: basePrice ?? defaultAmount, tier: undefined };
}

/**
 * Automated GitHub repository invitation via GitHub REST API.
 * Uses GITHUB_TOKEN or GITHUB_PAT with scoped permissions.
 * Non-blocking: failures do not block ZIP delivery.
 */
export async function inviteCustomerToGitHubRepo(
  repoSource: string,
  githubUsername: string
): Promise<{ success: boolean; error?: string }> {
  const token = process.env.GITHUB_TOKEN || process.env.GITHUB_PAT || process.env.GH_TOKEN;
  if (!token) {
    return { success: false, error: 'GITHUB_TOKEN not configured in server environment' };
  }

  const cleanUser = githubUsername.replace(/^@/, '').trim();
  if (!cleanUser || !repoSource.includes('/')) {
    return { success: false, error: 'Invalid username or repository path' };
  }

  const [owner, repo] = repoSource.split('/');
  try {
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/collaborators/${cleanUser}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'Prateeq-Playground-Commerce',
      },
      body: JSON.stringify({ permission: 'pull' }),
    });

    if (res.ok || res.status === 201 || res.status === 204) {
      return { success: true };
    }

    const errText = await res.text();
    return { success: false, error: `GitHub API ${res.status}: ${errText}` };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Network error triggering GitHub collaborator invite' };
  }
}

export function normalizePlaygroundProduct(
  dbProduct: Record<string, unknown>,
  fallback?: PlaygroundItem | null
): PlaygroundItem {
  const base = (fallback || {}) as Partial<PlaygroundItem>;
  const rawTiers = dbProduct.pricing_tiers ?? dbProduct.pricingTiers ?? base.pricingTiers;
  return {
    ...base,
    ...dbProduct,
    slug: String(dbProduct.slug || base.slug || ''),
    pricingTiers: Array.isArray(rawTiers) ? (rawTiers as PlaygroundPricingTier[]) : base.pricingTiers,
    downloadPackageKey:
      (typeof dbProduct.download_package_key === 'string' && dbProduct.download_package_key) ||
      (typeof dbProduct.downloadPackageKey === 'string' && dbProduct.downloadPackageKey) ||
      base.downloadPackageKey,
    githubRepoSource:
      (typeof dbProduct.github_repo_source === 'string' && dbProduct.github_repo_source) ||
      (typeof dbProduct.githubRepoSource === 'string' && dbProduct.githubRepoSource) ||
      base.githubRepoSource,
    licenseType:
      (typeof dbProduct.license_type === 'string' && dbProduct.license_type) ||
      (typeof dbProduct.licenseType === 'string' && dbProduct.licenseType) ||
      base.licenseType,
    priceINR:
      typeof dbProduct.price_inr === 'number'
        ? dbProduct.price_inr
        : typeof dbProduct.priceINR === 'number'
          ? dbProduct.priceINR
          : base.priceINR,
    priceUSD:
      typeof dbProduct.price_usd === 'number'
        ? dbProduct.price_usd
        : typeof dbProduct.priceUSD === 'number'
          ? dbProduct.priceUSD
          : base.priceUSD,
  } as PlaygroundItem;
}

/**
 * Records partner referral attribution and atomic promo redemption for digital goods.
 * Digital products earn a 20% referral commission only for active registered partners.
 */
export async function recordPlaygroundAffiliateCommission(
  supabaseAdmin: SupabaseClient,
  order: PlaygroundOrderRow
): Promise<{ partnerId?: string; commissionAmount: number } | null> {
  const rawReferral = (order.referral_code || '').trim().toUpperCase();
  if (!rawReferral || !PROMO_CODE_PATTERN.test(rawReferral)) return null;

  try {
    // Exact uppercase match (prevents SQL ILIKE wildcard matching) + active/expiry enforcement
    const { data: promo } = await supabaseAdmin
      .from('promo_codes')
      .select('code, partner_id, is_active, expires_at, max_uses, used_count')
      .eq('code', rawReferral)
      .maybeSingle();

    const isPromoValid = Boolean(
      promo &&
      promo.is_active &&
      (!promo.expires_at || new Date(promo.expires_at) >= new Date())
    );

    if (!promo || !isPromoValid) {
      return null;
    }

    const partnerId = typeof promo.partner_id === 'string' ? promo.partner_id.trim() : '';
    if (!partnerId) {
      return null;
    }
    const rate = 0.20; // 20% digital product commission
    const commissionAmount = Math.round(Number(order.amount) * rate);

    const existingMeta =
      order.metadata && typeof order.metadata === 'object' ? order.metadata : {};
    if (promo?.code) {
      const promoMeta = existingMeta.promoCode as
        | { discountAmountINR?: number; discountAmountUSD?: number }
        | undefined;
      const redemption = await recordPromoRedemptionServer({
        supabaseClient: supabaseAdmin,
        code: promo.code,
        playgroundOrderId: order.id,
        clientEmail: order.customer_email,
        currency: order.currency,
        discountAmountINR: Number(promoMeta?.discountAmountINR) || 0,
        discountAmountUSD: Number(promoMeta?.discountAmountUSD) || 0,
        commissionAmount,
        source: 'playground',
      });
      if (!redemption.redeemed) {
        console.warn('[Playground Affiliate Warning] Promo redemption was not recorded:', {
          code: promo.code,
          orderId: order.id,
          reason: redemption.reason,
        });
        return null;
      }
    }

    await supabaseAdmin
      .from('playground_orders')
      .update({
        referral_partner_id: partnerId,
        metadata: {
          ...existingMeta,
          commissionAmount,
          commissionRate: rate,
        },
      })
      .eq('id', order.id);

    return { partnerId, commissionAmount };
  } catch (err) {
    console.warn('[Playground Affiliate Warning] Failed to log affiliate attribution:', err);
    return null;
  }
}

/**
 * Evaluates whether a download request is permitted under the order's max download quota.
 */
export function checkDownloadQuota(
  downloadCount: number,
  maxDownloads: number = 10
): { allowed: boolean; remaining: number } {
  const count = Math.max(0, downloadCount);
  const max = Math.max(1, maxDownloads);
  const allowed = count < max;
  const remaining = Math.max(0, max - count);
  return { allowed, remaining };
}

/**
 * Resolves the download package key and license type for a product and tier.
 * Prioritizes tier-specific download keys and license types over base product defaults.
 */
export function resolvePlaygroundTierPackage(
  product: PlaygroundItem,
  tierId?: string
): { packageKey: string; licenseType: string; tierName?: string } {
  const tiers = product.pricingTiers || [];
  const selectedTier = (tierId ? tiers.find((t) => t.id === tierId) : undefined) || tiers[0];

  const packageKey =
    selectedTier?.downloadKey ||
    product.downloadPackageKey ||
    `${product.slug}/package.zip`;

  const licenseType =
    selectedTier?.licenseType ||
    product.licenseType ||
    'commercial_single';

  return {
    packageKey,
    licenseType,
    tierName: selectedTier?.name || selectedTier?.title,
  };
}

