import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getPlaygroundItemBySlug } from '@/data/playgroundItems';
import { 
  verifyRazorpayPaymentSignature, 
  claimAndSettlePlaygroundOrder, 
  generatePlaygroundLicenseKey, 
  inviteCustomerToGitHubRepo,
  normalizePlaygroundProduct,
  recordPlaygroundAffiliateCommission,
  resolvePlaygroundTierPackage
} from '@/lib/playgroundCommerce';
import { sendPlaygroundFulfillmentEmail } from '@/lib/emailNotification';

interface VerifyOrderInput {
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}

function parseVerifyBody(raw: unknown): { ok: true; data: VerifyOrderInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Validation error' };
  }
  const obj = raw as Record<string, unknown>;
  const orderId = typeof obj.orderId === 'string' ? obj.orderId : '';
  if (orderId.length < 1) {
    return { ok: false, error: 'Internal order ID is required' };
  }
  const razorpayOrderId = typeof obj.razorpayOrderId === 'string' ? obj.razorpayOrderId : '';
  if (razorpayOrderId.length < 1) {
    return { ok: false, error: 'Razorpay order ID is required' };
  }
  const razorpayPaymentId = typeof obj.razorpayPaymentId === 'string' ? obj.razorpayPaymentId : '';
  if (razorpayPaymentId.length < 1) {
    return { ok: false, error: 'Razorpay payment ID is required' };
  }
  const razorpaySignature = typeof obj.razorpaySignature === 'string' ? obj.razorpaySignature : '';
  if (razorpaySignature.length < 1) {
    return { ok: false, error: 'Razorpay signature is required' };
  }
  return {
    ok: true,
    data: { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature },
  };
}

export async function POST(req: Request) {
  try {
    const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parseResult = parseVerifyBody(body);
    if (!parseResult.ok) {
      return NextResponse.json(
        { error: parseResult.error },
        { status: 400 }
      );
    }

    const {
      orderId,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    } = parseResult.data;

    // 1. Verify timing-safe HMAC signature
    if (!KEY_SECRET) {
      return NextResponse.json({ error: 'Server payment secret not configured' }, { status: 500 });
    }

    const isValidSignature = verifyRazorpayPaymentSignature(
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      KEY_SECRET
    );

    if (!isValidSignature) {
      return NextResponse.json({ error: 'Invalid payment signature verification failed' }, { status: 400 });
    }

    if (!supabase) {
      return NextResponse.json({ error: 'Database persistence unavailable.' }, { status: 503 });
    }

    // 2. Bind the verified Razorpay signature to the stored order before any settlement.
    const { data: storedOrder, error: orderLookupError } = await supabase
      .from('playground_orders')
      .select('*')
      .eq('id', orderId)
      .maybeSingle();

    if (orderLookupError) {
      console.error('Playground order lookup error:', orderLookupError);
      return NextResponse.json({ error: 'Could not load order for settlement' }, { status: 500 });
    }

    if (!storedOrder) {
      return NextResponse.json({ error: 'Order not found for settlement' }, { status: 404 });
    }

    if (
      typeof storedOrder.razorpay_order_id !== 'string' ||
      !storedOrder.razorpay_order_id ||
      storedOrder.razorpay_order_id !== razorpayOrderId
    ) {
      return NextResponse.json(
        { error: 'Payment signature does not belong to this order' },
        { status: 403 }
      );
    }

    if (storedOrder.status !== 'pending' && storedOrder.status !== 'paid') {
      return NextResponse.json(
        { error: 'Order cannot be settled in its current state' },
        { status: 409 }
      );
    }

    if (
      storedOrder.status === 'paid' &&
      storedOrder.razorpay_payment_id &&
      storedOrder.razorpay_payment_id !== razorpayPaymentId
    ) {
      return NextResponse.json(
        { error: 'Order has already been settled by a different payment' },
        { status: 409 }
      );
    }

    const orderAmount = Number(storedOrder.amount);
    const orderCurrency = String(storedOrder.currency || '').trim().toUpperCase();
    if (!Number.isFinite(orderAmount) || orderAmount <= 0 || !['INR', 'USD', 'EUR', 'GBP'].includes(orderCurrency)) {
      return NextResponse.json(
        { error: 'Order has invalid payment amount or currency' },
        { status: 409 }
      );
    }

    // Authoritatively confirm captured amount, currency, and order binding with Razorpay
    // when API credentials are configured. The HMAC alone does not cover payment amount.
    const KEY_ID = (
      process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ||
      process.env.RAZORPAY_KEY_ID ||
      ''
    ).trim();
    if (KEY_ID) {
      const authHeader = 'Basic ' + Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64');
      let paymentRes: Response;
      try {
        paymentRes = await fetch(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}`,
          {
            method: 'GET',
            headers: { Authorization: authHeader },
          }
        );
      } catch (fetchErr) {
        console.error('Razorpay payment lookup error:', fetchErr);
        return NextResponse.json(
          { error: 'Unable to verify payment with Razorpay' },
          { status: 502 }
        );
      }

      if (!paymentRes.ok) {
        return NextResponse.json(
          { error: 'Unable to verify payment with Razorpay' },
          { status: 400 }
        );
      }

      const paymentEntity = await paymentRes.json().catch(() => null);
      const paymentOrderId =
        typeof paymentEntity?.order_id === 'string' ? paymentEntity.order_id : '';
      const paymentCurrency =
        typeof paymentEntity?.currency === 'string'
          ? paymentEntity.currency.trim().toUpperCase()
          : '';
      const paymentAmount = Number(paymentEntity?.amount);
      const paymentStatus =
        typeof paymentEntity?.status === 'string' ? paymentEntity.status.toLowerCase() : '';
      const expectedAmountPaise = Math.round(orderAmount * 100);

      if (
        paymentOrderId !== razorpayOrderId ||
        paymentCurrency !== orderCurrency ||
        paymentAmount !== expectedAmountPaise ||
        (paymentStatus !== 'captured' && paymentStatus !== 'authorized')
      ) {
        return NextResponse.json(
          { error: 'Payment amount or currency does not match this order' },
          { status: 400 }
        );
      }
    }

    // 3. Concurrency-safe atomic order settlement lock, scoped to the verified Razorpay order
    const { wonSettlementRace, order } = await claimAndSettlePlaygroundOrder(
      supabase,
      orderId,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature
    );

    if (
      !order ||
      order.id !== orderId ||
      order.razorpay_order_id !== razorpayOrderId
    ) {
      return NextResponse.json({ error: 'Order not found for settlement' }, { status: 404 });
    }

    // 4. Resolve product details for package key and github repo source
    let product = getPlaygroundItemBySlug(order.product_slug);
    try {
      const { data: dbProduct } = await supabase
        .from('playground_products')
        .select('*')
        .eq('slug', order.product_slug)
        .maybeSingle();

      if (dbProduct) {
        product = normalizePlaygroundProduct(dbProduct as Record<string, unknown>, product);
      }
    } catch (lookupErr) {
      console.warn('Product lookup notice:', lookupErr);
    }

    const tierResolution = product
      ? resolvePlaygroundTierPackage(product, order.tier_id)
      : { packageKey: `${order.product_slug}/package.zip`, licenseType: 'commercial_single' };

    // 5. Resolve canonical download gateway URL to strictly enforce atomic quota incrementing and 300s TTL
    const downloadGatewayUrl = `/api/playground/download?token=${encodeURIComponent(order.download_token)}&order=${encodeURIComponent(order.order_number)}`;

    // 6. If this thread won the settlement race, issue license and dispatch fulfillment
    if (wonSettlementRace) {
      let licenseKey = generatePlaygroundLicenseKey();

      // Insert license record (strict 1-to-1 UNIQUE constraint on order_id)
      const { error: licErr } = await supabase
        .from('playground_licenses')
        .insert({
          license_key: licenseKey,
          order_id: order.id,
          customer_email: order.customer_email,
          product_slug: order.product_slug,
          license_type: tierResolution.licenseType,
          is_active: true,
        });

      if (licErr) {
        console.warn('License insert collision (checking concurrent record):', licErr);
        const { data: existingLic, error: licLookupErr } = await supabase
          .from('playground_licenses')
          .select('license_key')
          .eq('order_id', order.id)
          .maybeSingle();
        if (existingLic?.license_key) {
          licenseKey = existingLic.license_key;
        } else {
          console.error('License persistence failed:', { licErr, licLookupErr, orderId: order.id });
          return NextResponse.json(
            { error: 'Failed to persist license record. Please retry verification.' },
            { status: 500 }
          );
        }
      }

      // Send transactional fulfillment email via Resend
      sendPlaygroundFulfillmentEmail({
        customerName: order.customer_name || 'Valued Customer',
        customerEmail: order.customer_email,
        orderNumber: order.order_number,
        productTitle: order.product_title,
        productSlug: order.product_slug,
        amount: Number(order.amount),
        currency: order.currency,
        licenseKey,
        downloadSignedUrl: downloadGatewayUrl,
        downloadToken: order.download_token,
        githubUsername: order.github_username || undefined,
        githubRepoSource: product?.githubRepoSource,
      }).catch((emailErr) => {
        console.warn('Failed to send fulfillment email:', emailErr);
      });

      // Automated GitHub collaborator invitation (non-blocking)
      if (order.github_username && product?.githubRepoSource) {
        inviteCustomerToGitHubRepo(product.githubRepoSource, order.github_username)
          .catch((ghErr) => console.warn('GitHub collaborator invite warning:', ghErr));
      }

      // Record affiliate partner attribution if referral code exists
      if (order.referral_code) {
        recordPlaygroundAffiliateCommission(supabase, order)
          .catch((affErr) => console.warn('Affiliate commission logging warning:', affErr));
      }

      return NextResponse.json({
        success: true,
        downloadUrl: downloadGatewayUrl,
        licenseKey,
        orderNumber: order.order_number,
      });
    }

    // 7. If another process won the race (e.g. webhook settled first), poll for existing license
    let existingLicenseKey: string | null = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data: existingLicense } = await supabase
        .from('playground_licenses')
        .select('license_key')
        .eq('order_id', order.id)
        .maybeSingle();

      if (existingLicense?.license_key) {
        existingLicenseKey = existingLicense.license_key;
        break;
      }

      if (attempt < 4) {
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
    }

    if (!existingLicenseKey) {
      return NextResponse.json(
        { error: 'License is still being provisioned. Please retry in a moment.', orderNumber: order.order_number },
        { status: 503 }
      );
    }

    return NextResponse.json({
      success: true,
      downloadUrl: downloadGatewayUrl,
      licenseKey: existingLicenseKey,
      orderNumber: order.order_number,
    });
  } catch (err: unknown) {
    console.error('Playground checkout verify error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
