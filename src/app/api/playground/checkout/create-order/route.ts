import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { supabase } from '@/data/supabase';
import { getPlaygroundItemBySlug, type PlaygroundItem } from '@/data/playgroundItems';
import {
  calculatePlaygroundPrice,
  generateOrderNumber,
  generatePlaygroundLicenseKey,
  inviteCustomerToGitHubRepo,
  resolvePlaygroundTierPackage,
} from '@/lib/playgroundCommerce';
import { sendPlaygroundFulfillmentEmail } from '@/lib/emailNotification';
import { PROMO_CODE_PATTERN, recordPromoRedemptionServer, validatePromoCodeServer } from '@/lib/promo';
import type { PromoDiscountInfo } from '@/lib/pricing';

interface CreateOrderInput {
  productSlug: string;
  tierId: string;
  customerName: string;
  customerEmail: string;
  currency: 'INR' | 'USD';
  githubUsername?: string;
  referralCode?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseCreateOrderBody(raw: unknown): { ok: true; data: CreateOrderInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Validation error' };
  }
  const obj = raw as Record<string, unknown>;
  const productSlug = typeof obj.productSlug === 'string' ? obj.productSlug.trim() : '';
  if (productSlug.length < 1) {
    return { ok: false, error: 'Product slug is required' };
  }
  const tierId = obj.tierId === undefined ? 'standard' : typeof obj.tierId === 'string' ? obj.tierId.trim() : '';
  if (obj.tierId !== undefined && typeof obj.tierId !== 'string') {
    return { ok: false, error: 'Validation error' };
  }
  const customerName = typeof obj.customerName === 'string' ? obj.customerName.trim() : '';
  if (customerName.length < 1) {
    return { ok: false, error: 'Full name is required' };
  }
  const customerEmail = typeof obj.customerEmail === 'string' ? obj.customerEmail.toLowerCase().trim() : '';
  if (!EMAIL_RE.test(customerEmail)) {
    return { ok: false, error: 'Valid delivery email is required' };
  }
  const rawCurrency = obj.currency ?? 'INR';
  if (rawCurrency !== 'INR' && rawCurrency !== 'USD') {
    return { ok: false, error: 'Validation error' };
  }
  if (obj.githubUsername !== undefined && typeof obj.githubUsername !== 'string') {
    return { ok: false, error: 'Validation error' };
  }
  if (obj.referralCode !== undefined && typeof obj.referralCode !== 'string') {
    return { ok: false, error: 'Validation error' };
  }
  return {
    ok: true,
    data: {
      productSlug,
      tierId,
      customerName,
      customerEmail,
      currency: rawCurrency,
      githubUsername: typeof obj.githubUsername === 'string' ? obj.githubUsername.trim() : undefined,
      referralCode: typeof obj.referralCode === 'string' ? obj.referralCode.trim() : undefined,
    },
  };
}

export async function POST(req: Request) {
  try {
    const KEY_ID = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || '';
    const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parseResult = parseCreateOrderBody(body);
    if (!parseResult.ok) {
      return NextResponse.json(
        { error: parseResult.error },
        { status: 400 }
      );
    }

    const {
      productSlug,
      tierId,
      customerName,
      customerEmail,
      currency,
      githubUsername,
      referralCode,
    } = parseResult.data;

    // 1. Look up product from local catalog or Supabase
    let product = getPlaygroundItemBySlug(productSlug);
    let productId: string | null = null;

    if (supabase) {
      try {
        const { data: dbProduct } = await supabase
          .from('playground_products')
          .select('*')
          .eq('slug', productSlug)
          .maybeSingle();

        if (dbProduct) {
          productId = dbProduct.id;
          product = {
            ...product,
            ...dbProduct,
            id: dbProduct.id,
            isCommercial: dbProduct.is_commercial,
            priceINR: dbProduct.price_inr,
            priceUSD: dbProduct.price_usd,
            pricingTiers: dbProduct.pricing_tiers || product?.pricingTiers,
          } as unknown as PlaygroundItem;
        }
      } catch (err) {
        console.warn('Supabase product lookup warning:', err);
      }
    }

    if (!product) {
      return NextResponse.json({ error: 'Product not found in catalog' }, { status: 404 });
    }

    // 2. Compute canonical amount in requested currency & apply unified promo validation
    const { amount: baseAmount, tier } = calculatePlaygroundPrice(product, tierId, currency);
    if (baseAmount <= 0) {
      return NextResponse.json({ error: 'Invalid product pricing' }, { status: 400 });
    }

    const cleanReferral = referralCode ? referralCode.trim().toUpperCase() : '';
    let validatedPromo: PromoDiscountInfo | null = null;
    if (cleanReferral) {
      if (!PROMO_CODE_PATTERN.test(cleanReferral)) {
        return NextResponse.json(
          { error: 'Referral/promo code format is invalid.' },
          { status: 400 }
        );
      }
      const promoCheck = await validatePromoCodeServer({
        code: cleanReferral,
        currency,
        subtotal: baseAmount,
      });
      if (promoCheck.valid) {
        validatedPromo = promoCheck.promo;
      } else if (promoCheck.status === 400 || promoCheck.status === 503) {
        // Reject explicitly deactivated, expired, maxed, or currency-mismatched codes
        return NextResponse.json({ error: promoCheck.error }, { status: promoCheck.status });
      }
      // Note: 404 keeps pure partner-slug attribution functional without applying buyer discount.
    }

    const discountAmount = validatedPromo
      ? currency === 'USD'
        ? validatedPromo.discountAmountUSD
        : validatedPromo.discountAmountINR
      : 0;
    const amount = Math.max(0, baseAmount - discountAmount);

    const canonicalTierId = tier?.id || tierId;
    const orderNumber = generateOrderNumber();
    const downloadToken = crypto.randomBytes(32).toString('hex');

    if (amount === 0 && validatedPromo) {
      if (!supabase) {
        return NextResponse.json(
          { error: 'Database service unavailable. Checkout order could not be recorded.' },
          { status: 503 }
        );
      }
      const nowIso = new Date().toISOString();
      const cleanEmail = customerEmail.toLowerCase().trim();
      const { data: orderData, error: zeroDbErr } = await supabase
        .from('playground_orders')
        .insert({
          order_number: orderNumber,
          product_id: productId,
          product_slug: product.slug,
          product_title: product.title,
          customer_name: customerName.trim(),
          customer_email: cleanEmail,
          tier_id: canonicalTierId,
          amount: 0,
          currency,
          status: 'pending',
          download_token: downloadToken,
          github_username: githubUsername?.trim() || null,
          referral_code: cleanReferral || null,
          metadata: { promoCode: validatedPromo },
        })
        .select('id')
        .single();

      if (zeroDbErr || !orderData?.id) {
        return NextResponse.json({ error: 'Could not record zero-cost playground order' }, { status: 500 });
      }

      // H10: claim the atomic promo redemption slot before marking the order
      // paid or issuing any license/fulfillment side effects.
      const redemption = await recordPromoRedemptionServer({
        supabaseClient: supabase,
        code: validatedPromo.code,
        playgroundOrderId: orderData.id,
        clientEmail: cleanEmail,
        currency,
        discountAmountINR: validatedPromo.discountAmountINR,
        discountAmountUSD: validatedPromo.discountAmountUSD,
        source: 'playground',
      });
      if (!redemption.redeemed) {
        await supabase
          .from('playground_orders')
          .update({ status: 'failed', updated_at: new Date().toISOString() })
          .eq('id', orderData.id);
        return NextResponse.json(
          {
            error: 'Promo code is no longer available for redemption.',
            code: 'PROMO_NO_LONGER_VALID',
          },
          { status: 409 }
        );
      }

      const { error: paidUpdateErr } = await supabase
        .from('playground_orders')
        .update({
          status: 'paid',
          razorpay_payment_id: 'PROMO_ZERO_COST',
          paid_at: nowIso,
          updated_at: new Date().toISOString(),
        })
        .eq('id', orderData.id);
      if (paidUpdateErr) {
        console.error('Failed to confirm zero-cost playground order settlement:', paidUpdateErr);
        return NextResponse.json(
          { error: 'Could not confirm zero-cost playground order' },
          { status: 500 }
        );
      }

      const tierResolution = resolvePlaygroundTierPackage(product, canonicalTierId);
      const licenseKey = generatePlaygroundLicenseKey();
      await supabase.from('playground_licenses').insert({
        license_key: licenseKey,
        order_id: orderData.id,
        customer_email: cleanEmail,
        product_slug: product.slug,
        license_type: tierResolution.licenseType,
        is_active: true,
      });

      const downloadGatewayUrl = `/api/playground/download?token=${encodeURIComponent(downloadToken)}&order=${encodeURIComponent(orderNumber)}`;
      sendPlaygroundFulfillmentEmail({
        customerName: customerName.trim() || 'Valued Customer',
        customerEmail: cleanEmail,
        orderNumber,
        productTitle: product.title,
        productSlug: product.slug,
        amount: 0,
        currency,
        licenseKey,
        downloadSignedUrl: downloadGatewayUrl,
        downloadToken,
        githubUsername: githubUsername?.trim() || undefined,
        githubRepoSource: product?.githubRepoSource,
      }).catch((emailErr) => console.warn('Failed to send zero-cost fulfillment email:', emailErr));

      if (githubUsername?.trim() && product?.githubRepoSource) {
        inviteCustomerToGitHubRepo(product.githubRepoSource, githubUsername.trim()).catch(() => {});
      }

      return NextResponse.json({
        zeroCostSettled: true,
        orderId: orderData.id,
        orderNumber,
        licenseKey,
        downloadUrl: downloadGatewayUrl,
        amount: 0,
        currency,
      });
    }

    const amountInSubunits = Math.max(100, Math.round(amount * 100));

    // 3. Fail closed if Razorpay credentials or database are absent
    if (!KEY_ID || !KEY_SECRET) {
      return NextResponse.json(
        { error: 'Payment gateway credentials not configured on server' },
        { status: 500 }
      );
    }

    // 4. Create pending order in database
    let orderRowId = crypto.randomUUID();
    if (!supabase) {
      return NextResponse.json(
        { error: 'Database service unavailable. Checkout order could not be recorded.' },
        { status: 503 }
      );
    } else {
      const { data: orderData, error: dbErr } = await supabase
        .from('playground_orders')
        .insert({
          order_number: orderNumber,
          product_id: productId,
          product_slug: product.slug,
          product_title: product.title,
          customer_name: customerName.trim(),
          customer_email: customerEmail.toLowerCase().trim(),
          tier_id: canonicalTierId,
          amount: amount,
          currency: currency,
          status: 'pending',
          download_token: downloadToken,
          github_username: githubUsername?.trim() || null,
          referral_code: cleanReferral || null,
          ...(validatedPromo ? { metadata: { promoCode: validatedPromo } } : {}),
        })
        .select('id')
        .single();

      if (dbErr) {
        console.error('Failed to insert playground order ledger:', dbErr);
        return NextResponse.json({ error: 'Could not record order transaction' }, { status: 500 });
      }

      if (orderData?.id) {
        orderRowId = orderData.id;
      }

      // H10: reserve the promo redemption slot before creating a discounted
      // Razorpay order. Exhausted/last-use races abort before gateway checkout.
      if (validatedPromo?.code) {
        const redemption = await recordPromoRedemptionServer({
          supabaseClient: supabase,
          code: validatedPromo.code,
          playgroundOrderId: orderRowId,
          clientEmail: customerEmail.toLowerCase().trim(),
          currency,
          discountAmountINR: validatedPromo.discountAmountINR,
          discountAmountUSD: validatedPromo.discountAmountUSD,
          source: 'playground',
        });
        if (!redemption.redeemed) {
          await supabase
            .from('playground_orders')
            .update({ status: 'failed', updated_at: new Date().toISOString() })
            .eq('id', orderRowId);
          return NextResponse.json(
            {
              error: 'Promo code is no longer available for redemption.',
              code: 'PROMO_NO_LONGER_VALID',
            },
            { status: 409 }
          );
        }
      }
    }

    // 5. Call Razorpay Orders API
    const authHeader = 'Basic ' + Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64');
    let razorpayRes: Response | null = null;

    try {
      razorpayRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
        },
        body: JSON.stringify({
          amount: amountInSubunits,
          currency,
          receipt: orderNumber,
          payment_capture: 1,
          notes: {
            order_type: 'playground',
            product_slug: product.slug,
            tier_id: canonicalTierId,
            customer_email: customerEmail,
            order_number: orderNumber,
            order_id: orderRowId,
          },
        }),
      });
    } catch (fetchErr) {
      console.error('Razorpay API request error:', fetchErr);
      return NextResponse.json({ error: 'Unable to connect to payment gateway' }, { status: 502 });
    }

    if (!razorpayRes || !razorpayRes.ok) {
      const errText = razorpayRes ? await razorpayRes.text() : 'No response';
      console.error('Razorpay order creation failed:', errText);
      return NextResponse.json({ error: 'Failed to initialize payment gateway order' }, { status: 500 });
    }

    const orderData = await razorpayRes.json();

    // 6. Update database record with Razorpay order ID
    if (supabase) {
      await supabase
        .from('playground_orders')
        .update({ razorpay_order_id: orderData.id })
        .eq('id', orderRowId);
    }

    return NextResponse.json({
      orderId: orderRowId,
      orderNumber,
      razorpayOrderId: orderData.id,
      amount: orderData.amount,
      currency: orderData.currency || currency,
      keyId: KEY_ID,
    });
  } catch (err: unknown) {
    console.error('Playground checkout create-order error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
