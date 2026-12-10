import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/lib/auth', () => ({
  isAdminEmail: vi.fn().mockReturnValue(false),
}));

describe('POST /api/terminal/query', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('returns 400 when query is empty', async () => {
    const { POST } = await import('@/app/api/terminal/query/route');
    const req = new NextRequest('http://localhost/api/terminal/query', {
      method: 'POST',
      body: JSON.stringify({ query: '   ' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('uses Postgres websearch full-text search fallback without 500-row JS scanning', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    delete process.env.RETRIEVER_API_URL;

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify([{ chunk_id: 'c1', content: 'pgvector HNSW', meta_data: {} }]), {
        status: 200,
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const { POST } = await import('@/app/api/terminal/query/route');
    const req = new NextRequest('http://localhost/api/terminal/query', {
      method: 'POST',
      body: JSON.stringify({ query: 'pgvector' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.source).toBe('postgres_fts');
    expect(data.results).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('wfts');
  });

  it('returns a degraded 200 when document_chunks is missing', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    delete process.env.RETRIEVER_API_URL;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({ message: 'relation "document_chunks" does not exist' }),
          { status: 404 }
        )
      )
    );

    const { POST } = await import('@/app/api/terminal/query/route');
    const res = await POST(
      new NextRequest('http://localhost/api/terminal/query', {
        method: 'POST',
        body: JSON.stringify({ query: 'pgvector' }),
      })
    );
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.degraded).toBe(true);
    expect(data.results).toEqual([]);
    expect(data.error).toBe('document_chunks_unavailable');
  });

  it('returns a degraded 200 when search is not configured', async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.RETRIEVER_API_URL;

    const { POST } = await import('@/app/api/terminal/query/route');
    const res = await POST(
      new NextRequest('http://localhost/api/terminal/query', {
        method: 'POST',
        body: JSON.stringify({ query: 'pgvector' }),
      })
    );
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.degraded).toBe(true);
    expect(data.error).toBe('search_unavailable');
  });
});
