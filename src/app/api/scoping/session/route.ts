import { NextRequest, NextResponse } from 'next/server';
import { RetrieverClient } from '@/lib/rag-client';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

export async function POST(req: NextRequest) {
  try {
    const rateLimit = await checkRateLimit(req, {
      scope: 'scoping-session-create',
      limit: 15,
      windowSeconds: 60,
      requireSharedStore: true,
    });
    if (!rateLimit.success) {
      return rateLimitResponse(rateLimit);
    }

    const cookieSessionId = req.cookies.get('prateeq_chat_session_id')?.value;
    if (
      cookieSessionId &&
      !cookieSessionId.startsWith('scoping_fallback_') &&
      SESSION_ID_PATTERN.test(cookieSessionId)
    ) {
      return NextResponse.json({ sessionId: cookieSessionId, isExisting: true });
    }

    const tenantId = process.env.RETRIEVER_SCOPING_TENANT_ID || '';
    const apiKey = process.env.RETRIEVER_SCOPING_API_KEY || '';
    const apiUrl = (
      process.env.RETRIEVER_API_URL || 'https://rag.prateeq.in'
    ).replace(/\/$/, '');
    const userId = process.env.RETRIEVER_SCOPING_USER_ID || '';

    if (!tenantId || !apiKey || !userId) {
      return NextResponse.json(
        { sessionId: null, error: 'Scoping session service is not configured.' },
        { status: 503 }
      );
    }

    const client = new RetrieverClient({
      apiUrl,
      tenantId,
      apiKey,
      userId,
    });

    const sessionRes = await Promise.race([
      client.createSession(),
      new Promise<null>((_, reject) =>
        setTimeout(() => reject(new Error('Session creation timeout')), 10000)
      ),
    ]);

    if (!sessionRes?.sessionId) {
      return NextResponse.json(
        { sessionId: null, error: 'Failed to initialize scoping session.' },
        { status: 502 }
      );
    }

    const res = NextResponse.json({ sessionId: sessionRes.sessionId, isExisting: false });
    res.cookies.set('prateeq_chat_session_id', sessionRes.sessionId, {
      path: '/',
      maxAge: 2592000,
      sameSite: 'lax',
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
    });
    return res;
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.warn('Scoping session pre-warm warning:', errorMsg);
    return NextResponse.json(
      { sessionId: null, error: 'Unable to initialize scoping session.' },
      { status: 502 }
    );
  }
}
