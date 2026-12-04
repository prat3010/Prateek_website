import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { timingSafeCompare } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const secret = request.nextUrl.searchParams.get('secret') || request.headers.get('x-api-key');

  if (!timingSafeCompare(secret, process.env.SYNC_API_KEY)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  revalidateTag('portfolio-data', 'max');
  revalidateTag('projects', 'max');
  revalidateTag('pricing-catalog', 'max');
  revalidateTag('retriever-pricing', 'max');
  console.log('Revalidated cache tags: portfolio-data, projects, pricing-catalog, retriever-pricing');
  return NextResponse.json({ revalidated: true, method: 'POST', now: Date.now() });
}

export async function GET(request: NextRequest) {
  const secret = request.nextUrl.searchParams.get('secret') || request.headers.get('x-api-key');

  if (!timingSafeCompare(secret, process.env.SYNC_API_KEY)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  revalidateTag('portfolio-data', 'max');
  revalidateTag('projects', 'max');
  revalidateTag('pricing-catalog', 'max');
  revalidateTag('retriever-pricing', 'max');
  console.log('Revalidated cache tags: portfolio-data, projects, pricing-catalog, retriever-pricing (via GET)');
  return NextResponse.json({ revalidated: true, method: 'GET', now: Date.now() });
}
