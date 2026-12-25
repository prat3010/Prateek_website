export interface RazorpaySubscriptionCallbackResponse {
  razorpay_subscription_id?: unknown;
  razorpay_payment_id?: unknown;
  razorpay_signature?: unknown;
}

export interface SubscriptionVerifyRequestPayload {
  razorpaySubscriptionId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  planId: string;
}

export type SubscriptionVerifyOutcome =
  | { ok: true; data: Record<string, unknown> }
  | {
      ok: false;
      reason: 'missing_callback_fields' | 'missing_auth' | 'verify_failed' | 'network_error';
      error: string;
    };

/**
 * Builds the verification payload strictly from real Razorpay checkout callback
 * fields. Never substitutes placeholder payment ids or signatures.
 */
export function buildSubscriptionVerifyPayload(
  response: RazorpaySubscriptionCallbackResponse,
  planId: string
): SubscriptionVerifyRequestPayload | null {
  const raw = response || {};
  const razorpaySubscriptionId =
    typeof raw.razorpay_subscription_id === 'string' ? raw.razorpay_subscription_id.trim() : '';
  const razorpayPaymentId =
    typeof raw.razorpay_payment_id === 'string' ? raw.razorpay_payment_id.trim() : '';
  const razorpaySignature =
    typeof raw.razorpay_signature === 'string' ? raw.razorpay_signature.trim() : '';

  if (!razorpaySubscriptionId || !razorpayPaymentId || !razorpaySignature) {
    return null;
  }

  return {
    razorpaySubscriptionId,
    razorpayPaymentId,
    razorpaySignature,
    planId,
  };
}

/**
 * Verifies a Razorpay subscription checkout callback with the server using the
 * user's fresh access token. Any missing callback field, missing token, or
 * non-success response fails closed so the UI cannot claim a false upgrade.
 */
export async function verifyRazorpaySubscriptionCallback(params: {
  response: RazorpaySubscriptionCallbackResponse;
  planId: string;
  getAccessToken: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
}): Promise<SubscriptionVerifyOutcome> {
  const payload = buildSubscriptionVerifyPayload(params.response, params.planId);
  if (!payload) {
    return {
      ok: false,
      reason: 'missing_callback_fields',
      error: 'Razorpay checkout did not return all required payment verification fields.',
    };
  }

  let token: string | null = null;
  try {
    token = await params.getAccessToken();
  } catch {
    token = null;
  }
  if (!token) {
    return {
      ok: false,
      reason: 'missing_auth',
      error: 'Your session has expired. Sign in again before verifying the subscription.',
    };
  }

  const fetchImpl = params.fetchImpl || fetch;
  try {
    const verifyRes = await fetchImpl('/api/client/verify-razorpay-subscription', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const verifyData = await verifyRes.json().catch(() => ({}));
    if (!verifyRes.ok || !verifyData?.success) {
      return {
        ok: false,
        reason: 'verify_failed',
        error:
          typeof verifyData?.error === 'string' && verifyData.error
            ? verifyData.error
            : 'Subscription verification failed. Please contact support.',
      };
    }
    return { ok: true, data: verifyData as Record<string, unknown> };
  } catch {
    return {
      ok: false,
      reason: 'network_error',
      error: 'Network error while verifying subscription.',
    };
  }
}
