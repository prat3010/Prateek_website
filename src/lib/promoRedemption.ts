import type { SupabaseClient } from '@supabase/supabase-js';

export const PROMO_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{2,49}$/;

export interface RedeemPromoInput {
  supabaseClient: Pick<SupabaseClient, 'rpc'> | Record<string, unknown>;
  code: string;
  scopeId?: string | null;
  scopeCode?: string | null;
  clientEmail?: string | null;
  playgroundOrderId?: string | null;
  currency?: string | null;
  discountAmountINR?: number;
  discountAmountUSD?: number;
  commissionAmount?: number;
  source: 'webhook' | 'admin' | 'playground' | 'zero_cost';
}

/**
 * Atomically records promo redemption (`used_count` increment + `promo_redemptions` row)
 * via Postgres RPC with idempotent scope/order protection and legacy fallback logging.
 */
export async function recordPromoRedemptionServer(
  input: RedeemPromoInput
): Promise<{ redeemed: boolean; alreadyRecorded: boolean; reason: string }> {
  const cleanCode = (input.code || '').trim().toUpperCase();
  if (!cleanCode) {
    return { redeemed: false, alreadyRecorded: false, reason: 'missing_code' };
  }

  const rpcFn = (input.supabaseClient as unknown as {
    rpc?: (
      fn: string,
      args: Record<string, unknown>
    ) => Promise<{ data?: unknown; error?: { message?: string; code?: string } | null }>;
  }).rpc;

  if (typeof rpcFn !== 'function') {
    return { redeemed: false, alreadyRecorded: false, reason: 'rpc_unavailable' };
  }

  try {
    const res = await rpcFn('redeem_promo_code', {
      p_code: cleanCode,
      p_scope_id: input.scopeId ?? null,
      p_scope_code: input.scopeCode ?? null,
      p_client_email: input.clientEmail ?? null,
      p_playground_order_id: input.playgroundOrderId ?? null,
      p_currency: input.currency === 'USD' ? 'USD' : 'INR',
      p_discount_inr: Math.max(0, Number(input.discountAmountINR) || 0),
      p_discount_usd: Math.max(0, Number(input.discountAmountUSD) || 0),
      p_commission: Math.max(0, Number(input.commissionAmount) || 0),
      p_source: input.source,
    });

    if (!res?.error && res?.data) {
      const rawData = res.data;
      const dataCandidate = Array.isArray(rawData) ? rawData[0] : rawData;
      if (dataCandidate && typeof dataCandidate === 'object') {
        const dataObj = dataCandidate as Record<string, unknown>;
        const redeemed = Boolean(dataObj.redeemed);
        const alreadyRecorded = Boolean(dataObj.already_recorded);
        const reason = typeof dataObj.reason === 'string' ? dataObj.reason : 'ok';
        if (!redeemed) {
          console.warn('[Promo Redemption] Did not increment (exhausted/inactive/expired):', {
            code: cleanCode,
            scopeCode: input.scopeCode,
            reason,
          });
        }
        return { redeemed, alreadyRecorded, reason };
      }
    }

    const legacyRes = await rpcFn('increment_promo_code_usage', { p_code: cleanCode });
    const legacyOk = Boolean(legacyRes?.data);
    if (!legacyOk) {
      console.warn('[Promo Redemption] Legacy increment returned false:', {
        code: cleanCode,
        scopeCode: input.scopeCode,
      });
    }
    return {
      redeemed: legacyOk,
      alreadyRecorded: false,
      reason: legacyOk ? 'ok_legacy' : 'unavailable_or_exhausted',
    };
  } catch (err) {
    console.warn('Promo usage redemption RPC warning:', err);
    return { redeemed: false, alreadyRecorded: false, reason: 'rpc_exception' };
  }
}
