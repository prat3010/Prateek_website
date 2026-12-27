import { NextRequest, NextResponse } from 'next/server';
import { estimateScopeTimeline } from '@/lib/pricing';
import { getActivePricingCatalog } from '@/lib/pricingCatalog';
import type { FeatureItem } from '@/data/resume';
import { checkRateLimit, rateLimitResponse, applyRateLimitHeaders } from '@/lib/rateLimit';

export async function POST(req: NextRequest) {
  const rl = await checkRateLimit(req, {
    scope: 'estimate-timeline',
    limit: 60,
    windowSeconds: 60,
    requireSharedStore: true,
  });
  if (!rl.success) {
    return rateLimitResponse(rl);
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return NextResponse.json({ error: 'Request body must be a JSON object.' }, { status: 400 });
  }

  const body = rawBody as Record<string, unknown>;
  if (body.engineId !== undefined && typeof body.engineId !== 'string') {
    return NextResponse.json({ error: 'engineId must be a string.' }, { status: 400 });
  }
  if (body.brandAssetId !== undefined && typeof body.brandAssetId !== 'string') {
    return NextResponse.json({ error: 'brandAssetId must be a string.' }, { status: 400 });
  }
  if (body.maintenancePlanId !== undefined && typeof body.maintenancePlanId !== 'string') {
    return NextResponse.json({ error: 'maintenancePlanId must be a string.' }, { status: 400 });
  }
  if (
    body.featureIds !== undefined &&
    (!Array.isArray(body.featureIds) || body.featureIds.some((id) => typeof id !== 'string'))
  ) {
    return NextResponse.json({ error: 'featureIds must be an array of strings.' }, { status: 400 });
  }

  const catalog = await getActivePricingCatalog();
  const selection = {
    engineId: (body.engineId as string | undefined) || 'saas',
    featureIds: Array.isArray(body.featureIds) ? (body.featureIds as string[]) : [],
    brandAssetId: (body.brandAssetId as string | undefined) || '',
    maintenancePlanId: (body.maintenancePlanId as string | undefined) || '',
  };

  const result = estimateScopeTimeline(selection, catalog.features as FeatureItem[]);
  const response = NextResponse.json({
    ...result,
    isFallback: true,
    engine: 'deterministic_pricing_v1',
  });
  applyRateLimitHeaders(response, rl);
  return response;
}
