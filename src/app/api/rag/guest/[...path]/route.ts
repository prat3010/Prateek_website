import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const PUBLIC_TENANT_ALIAS = 'guest';
const MAX_BODY_BYTES = 16 * 1024;
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const GUEST_SESSION_COOKIE = 'prateeq_guest_rag_sid';
const DEFAULT_GLOBAL_CHAT_DAILY_LIMIT = 200;
const DEFAULT_GLOBAL_SEARCH_DAILY_LIMIT = 1000;
const DEFAULT_SESSION_MESSAGE_LIMIT = 20;

function getGuestCookieSecret(fallbackKey: string): string {
  return (
    process.env.RAG_GUEST_SESSION_SECRET ||
    process.env.SYNC_API_KEY ||
    process.env.RAG_KEY_ENCRYPTION_KEY ||
    fallbackKey
  );
}

function signGuestSessionId(sessionId: string, secret: string): string {
  const sig = crypto.createHmac('sha256', secret).update(sessionId).digest('hex');
  return `${sessionId}.${sig}`;
}

function verifyGuestSessionCookie(
  cookieValue: string | undefined,
  expectedSessionId: string,
  secret: string
): boolean {
  if (!cookieValue || !expectedSessionId || !secret) return false;
  const dotIdx = cookieValue.lastIndexOf('.');
  if (dotIdx <= 0) return false;
  const cookieSid = cookieValue.slice(0, dotIdx);
  const providedSig = cookieValue.slice(dotIdx + 1);
  if (cookieSid !== expectedSessionId) return false;
  const expectedSig = crypto.createHmac('sha256', secret).update(cookieSid).digest('hex');
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.byteLength !== b.byteLength) return false;
  return crypto.timingSafeEqual(a, b);
}

type GuestOperation =
  | { kind: 'search'; path: string }
  | { kind: 'chat'; path: string }
  | { kind: 'session-create'; path: string }
  | { kind: 'session-message'; path: string; sessionId: string };

function resolveOperation(segments: string[], guestTenantId: string): GuestOperation | null {
  let path = [...segments];

  if (path[0] === 'v1' && path[1] === 'tenants' && path[2]) {
    const tenant = path[2];
    if (tenant !== guestTenantId && tenant !== PUBLIC_TENANT_ALIAS) {
      return null;
    }
    path = path.slice(3);
  } else if (path[0] === 'tenants' && path[1]) {
    const tenant = path[1];
    if (tenant !== guestTenantId && tenant !== PUBLIC_TENANT_ALIAS) {
      return null;
    }
    path = path.slice(2);
  }

  if (path.length === 1 && path[0] === 'search') {
    return { kind: 'search', path: 'search' };
  }

  if (path.length === 1 && path[0] === 'chat') {
    return { kind: 'chat', path: 'chat' };
  }

  if (path.length === 2 && path[0] === 'chat' && path[1] === 'sessions') {
    return { kind: 'session-create', path: 'chat/sessions' };
  }

  if (
    path.length === 4 &&
    path[0] === 'chat' &&
    path[1] === 'sessions' &&
    path[3] === 'messages' &&
    SESSION_ID_PATTERN.test(path[2])
  ) {
    return { kind: 'session-message', path: `chat/sessions/${path[2]}/messages`, sessionId: path[2] };
  }

  return null;
}

function readQuery(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const query = value.trim();
  if (!query || query.length > maxLength) return null;
  return query;
}

function buildUpstreamBody(
  operation: GuestOperation,
  payload: Record<string, unknown>,
  guestUserId: string
): Record<string, unknown> | null {
  if (operation.kind === 'session-create') {
    return { user_id: guestUserId };
  }

  if (operation.kind === 'search') {
    const query = readQuery(payload.query, 2000);
    if (!query) return null;

    const requestedLimit = typeof payload.limit === 'number' ? payload.limit : 5;
    return {
      query,
      limit: Math.min(5, Math.max(1, Math.round(requestedLimit))),
      enable_hybrid:
        typeof payload.enable_hybrid === 'boolean' ? payload.enable_hybrid : true,
      enable_graph_search: payload.enable_graph_search === true,
      enable_colbert_rerank: payload.enable_colbert_rerank === true,
    };
  }

  if (operation.kind === 'chat' || operation.kind === 'session-message') {
    const query = readQuery(payload.query, 4000);
    if (!query) return null;
    return { query, stream: true };
  }

  return null;
}

function upstreamHeaders(apiKey: string, accept: string | null, guestUserId: string): Headers {
  const headers = new Headers({
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'X-User-ID': guestUserId,
    Accept: accept && accept.includes('text/event-stream') ? 'text/event-stream' : 'application/json',
  });
  return headers;
}

async function handleGuestRequest(
  req: NextRequest,
  context: { params: Promise<{ path?: string[] }> }
) {
  const retrieverApiUrl = (process.env.RETRIEVER_API_URL || 'https://rag.prateeq.in').replace(/\/$/, '');
  const guestTenantId = (
    process.env.RETRIEVER_GUEST_TENANT_ID ||
    process.env.RETRIEVER_SCOPING_TENANT_ID ||
    ''
  ).trim();
  const guestApiKey = (
    process.env.RETRIEVER_GUEST_API_KEY ||
    process.env.RETRIEVER_SCOPING_API_KEY ||
    ''
  ).trim();
  // Retriever requires a UUID in X-User-ID and enforces a users-table foreign
  // key for chat sessions/messages. Use a provisioned guest user in the same
  // tenant so public traffic is never attributed to a real account.
  const guestUserId = (
    process.env.RETRIEVER_GUEST_USER_ID ||
    process.env.RETRIEVER_SCOPING_USER_ID ||
    ''
  ).trim();

  if (!guestTenantId || !guestApiKey || !guestUserId) {
    console.error('[rag-guest] Guest Retriever credentials are not configured.');
    return NextResponse.json(
      { error: 'Guest RAG is not configured.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const { path: segments = [] } = await context.params;
  const operation = resolveOperation(segments, guestTenantId);
  if (!operation) {
    return NextResponse.json(
      { error: 'Guest RAG route not found.' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const isChat = operation.kind !== 'search';
  const cookieSecret = getGuestCookieSecret(guestApiKey);

  // Bind guest session message posts to the signed cookie issued at session creation.
  if (operation.kind === 'session-message') {
    const signedCookie = req.cookies.get(GUEST_SESSION_COOKIE)?.value;
    if (!verifyGuestSessionCookie(signedCookie, operation.sessionId, cookieSecret)) {
      return NextResponse.json(
        { error: 'Forbidden: guest session does not belong to this browser.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const sessionLimit = await checkRateLimit(req, {
      scope: 'rag-guest-session-msg',
      limit: DEFAULT_SESSION_MESSAGE_LIMIT,
      windowSeconds: 86400,
      identifier: operation.sessionId,
      requireSharedStore: true,
    });
    if (!sessionLimit.success) {
      return rateLimitResponse(sessionLimit);
    }
  }

  const rateLimit = await checkRateLimit(req, {
    scope: isChat ? 'rag-guest-chat' : 'rag-guest-search',
    limit: isChat ? 10 : 30,
    windowSeconds: 60,
    requireSharedStore: true,
  });
  if (!rateLimit.success) {
    return rateLimitResponse(rateLimit);
  }

  const globalDailyLimit = Number(
    isChat
      ? process.env.RAG_GUEST_DAILY_CHAT_LIMIT || DEFAULT_GLOBAL_CHAT_DAILY_LIMIT
      : process.env.RAG_GUEST_DAILY_SEARCH_LIMIT || DEFAULT_GLOBAL_SEARCH_DAILY_LIMIT
  );
  const globalLimit = await checkRateLimit(req, {
    scope: isChat ? 'rag-guest-global-chat' : 'rag-guest-global-search',
    limit: Number.isFinite(globalDailyLimit) && globalDailyLimit > 0
      ? Math.floor(globalDailyLimit)
      : isChat ? DEFAULT_GLOBAL_CHAT_DAILY_LIMIT : DEFAULT_GLOBAL_SEARCH_DAILY_LIMIT,
    windowSeconds: 86400,
    identifier: 'global',
    requireSharedStore: true,
  });
  if (!globalLimit.success) {
    return rateLimitResponse(globalLimit);
  }

  const rawBody = await req.text();
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: 'Request body is too large.' },
      { status: 413, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let payload: Record<string, unknown>;
  try {
    const parsed: unknown = rawBody ? JSON.parse(rawBody) : {};
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Body must be a JSON object');
    }
    payload = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const upstreamBody = buildUpstreamBody(operation, payload, guestUserId);
  if (!upstreamBody) {
    return NextResponse.json(
      { error: 'A valid query is required.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let upstream: Response;
  try {
    upstream = await fetch(
      `${retrieverApiUrl}/v1/tenants/${encodeURIComponent(guestTenantId)}/${operation.path}`,
      {
        method: 'POST',
        headers: upstreamHeaders(guestApiKey, req.headers.get('accept'), guestUserId),
        body: JSON.stringify(upstreamBody),
        cache: 'no-store',
        signal: AbortSignal.timeout(55_000),
      }
    );
  } catch (error) {
    console.error(
      '[rag-guest] Upstream request failed:',
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { error: 'Guest RAG upstream is unavailable.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (!upstream.ok) {
    console.warn(`[rag-guest] Upstream returned ${upstream.status} for ${operation.kind}.`);
    return NextResponse.json(
      { error: 'Guest RAG request failed.', upstreamStatus: upstream.status },
      { status: upstream.status, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (!upstream.body) {
    return NextResponse.json(
      { error: 'Guest RAG upstream returned an empty response.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const responseHeaders = new Headers();
  const contentType = upstream.headers.get('content-type') || 'application/json; charset=utf-8';
  const isEventStream = contentType.includes('text/event-stream');
  responseHeaders.set('Content-Type', contentType);
  responseHeaders.set(
    'Cache-Control',
    isEventStream ? 'no-store, no-transform' : 'no-store'
  );
  if (isEventStream) {
    // Prevent intermediary buffering so widget tokens arrive incrementally.
    responseHeaders.set('X-Accel-Buffering', 'no');
  }

  const cacheLookup = upstream.headers.get('x-cache-lookup');
  if (cacheLookup) responseHeaders.set('X-Cache-Lookup', cacheLookup);

  if (operation.kind === 'session-create') {
    const rawText = await upstream.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
    const createdId =
      (typeof parsed?.session_id === 'string' && parsed.session_id) ||
      (typeof parsed?.sessionId === 'string' && parsed.sessionId) ||
      (typeof parsed?.id === 'string' && parsed.id) ||
      '';
    const response = new NextResponse(rawText, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
    if (createdId && SESSION_ID_PATTERN.test(createdId)) {
      response.cookies.set(GUEST_SESSION_COOKIE, signGuestSessionId(createdId, cookieSecret), {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 86400,
      });
    }
    return response;
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ path?: string[] }> }
) {
  return handleGuestRequest(req, context);
}

export async function GET() {
  return NextResponse.json(
    { error: 'Method not allowed.' },
    { status: 405, headers: { Allow: 'POST', 'Cache-Control': 'no-store' } }
  );
}
