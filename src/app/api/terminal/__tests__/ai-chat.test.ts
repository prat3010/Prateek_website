import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/lib/pricingCatalog', () => ({
  getActivePricingCatalog: vi.fn().mockResolvedValue({ engines: [], features: [] }),
}));

const TOKEN_SECRET = 'test-tui-token-secret-0123456789';

function request(body: unknown, token?: string): NextRequest {
  return new NextRequest('http://localhost/api/terminal/ai-chat', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

async function mint(sub: string, ttlSeconds?: number): Promise<string> {
  const { signTuiToken } = await import('@/lib/tuiToken');
  return signTuiToken(sub, ttlSeconds === undefined ? {} : { ttlSeconds }).token;
}

describe('POST /api/terminal/ai-chat authentication', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
    vi.unstubAllGlobals();
    process.env.TUI_TOKEN_SECRET = TOKEN_SECRET;
    process.env.RETRIEVER_PORTFOLIO_TENANT_ID = 'tenant-1';
    process.env.RETRIEVER_PORTFOLIO_API_KEY = 'ret-key';
    process.env.RETRIEVER_API_URL = 'https://rag.example.test';
  });

  it('rejects anonymous callers with 401', async () => {
    const { POST } = await import('@/app/api/terminal/ai-chat/route');
    const res = await POST(request({ query: 'hello' }));
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.error).toBe('unauthorized');
  });

  it('rejects expired tokens', async () => {
    const token = await mint('expired-user', -10);
    const { POST } = await import('@/app/api/terminal/ai-chat/route');
    const res = await POST(request({ query: 'hello' }, token));
    expect(res.status).toBe(401);
  });

  it('rejects replayed tokens', async () => {
    const token = await mint('replay-user');
    const { POST } = await import('@/app/api/terminal/ai-chat/route');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      )
    );

    const first = await POST(request({ query: 'hello' }, token));
    expect(first.status).toBe(200);

    const second = await POST(request({ query: 'hello' }, token));
    expect(second.status).toBe(401);
  });

  it('accepts a valid token and returns rate-limit backend headers', async () => {
    const token = await mint('valid-user');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Sovereign answer' } }],
          citations: [{ chunk_id: 'c1' }],
        }),
        {
          status: 200,
          headers: { 'content-type': 'application/json', 'x-cache-lookup': 'MISS' },
        }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const { POST } = await import('@/app/api/terminal/ai-chat/route');
    const res = await POST(request({ query: 'hello' }, token));

    expect(res.status).toBe(200);
    expect(res.headers.get('x-ratelimit-backend')).toBe('memory');
    const data = await res.json();
    expect(data.reply).toBe('Sovereign answer');
    const upstream = fetchMock.mock.calls[0][1] as RequestInit;
    expect((upstream.headers as Record<string, string>).Authorization).toContain(
      'ret-key'
    );
  });

  it('rate limits a token after 20 requests per minute', async () => {
    const subject = 'rate-limited-user';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(
        async () =>
          new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
      )
    );
    const { POST } = await import('@/app/api/terminal/ai-chat/route');

    for (let i = 0; i < 20; i += 1) {
      const token = await mint(subject);
      const res = await POST(request({ query: 'hello' }, token));
      expect(res.status).toBe(200);
    }

    const token = await mint(subject);
    const limited = await POST(request({ query: 'hello' }, token));
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBeTruthy();
    expect(limited.headers.get('x-ratelimit-backend')).toBe('memory');
  });

  it('rejects oversized bodies', async () => {
    const token = await mint('oversize-user');
    const { POST } = await import('@/app/api/terminal/ai-chat/route');
    const req = new NextRequest('http://localhost/api/terminal/ai-chat', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': String(1024 * 1024),
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ query: 'hello' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(413);
  });
});
