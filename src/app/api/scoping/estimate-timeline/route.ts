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

  let body: {
    engineId?: string;
    featureIds?: string[];
    brandAssetId?: string;
    maintenancePlanId?: string;
  };

  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const catalog = await getActivePricingCatalog();
  const selection = {
    engineId: body.engineId || 'saas',
    featureIds: Array.isArray(body.featureIds) ? body.featureIds : [],
    brandAssetId: body.brandAssetId || '',
    maintenancePlanId: body.maintenancePlanId || '',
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
