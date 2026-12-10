import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const SUPABASE_URL = 'https://test.supabase.co';
const SERVICE_KEY = 'service-role-key';

async function loadRoute() {
  vi.resetModules();
  return import('../terminal/snake-leaderboard/route');
}

function postRequest(body: unknown): Request {
  return new Request('http://localhost/api/terminal/snake-leaderboard', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

describe('Snake Leaderboard API (/api/terminal/snake-leaderboard)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('returns an empty, degraded leaderboard when Supabase is unconfigured', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
    const { GET } = await loadRoute();

    const res = await GET();
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.degraded).toBe(true);
    expect(data.leaderboard).toEqual([]);
    expect(data.globalRecord).toBeNull();
  });

  it('GET returns only real database entries', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', SUPABASE_URL);
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', SERVICE_KEY);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify([
            { player_name: 'REAL_PLAYER', score: 90, created_at: '2026-01-01T00:00:00Z' },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      )
    );
    const { GET } = await loadRoute();

    const res = await GET();
    const data = await res.json();

    expect(data.degraded).toBe(false);
    expect(data.leaderboard).toHaveLength(1);
    expect(data.globalRecord).toEqual({ player_name: 'REAL_PLAYER', score: 90 });
  });

  it('POST rejects invalid or missing score', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', SUPABASE_URL);
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', SERVICE_KEY);
    const { POST } = await loadRoute();

    const res = await POST(postRequest({ player_name: 'TEST', score: -5 }));

    expect(res.status).toBe(400);
    expect((await res.json()).error).toBeDefined();
  });

  it('POST rejects score exceeding realistic boundary', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', SUPABASE_URL);
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', SERVICE_KEY);
    const { POST } = await loadRoute();

    const res = await POST(postRequest({ player_name: 'EXPLOITER', score: 99999 }));
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toContain('Score exceeds maximum realistic boundary');
  });

  it('POST refuses to record scores when storage is unavailable', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
    const { POST } = await loadRoute();

    const res = await POST(postRequest({ player_name: 'NO_STORE', score: 250 }));
    const data = await res.json();

    expect(res.status).toBe(503);
    expect(data.success).toBe(false);
    expect(data.degraded).toBe(true);
    expect(data.leaderboard).toBeUndefined();
  });

  it('POST records a valid score and returns the refreshed board', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', SUPABASE_URL);
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', SERVICE_KEY);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(new Response('', { status: 201 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              player_name: 'NEO_TESTER',
              score: 250,
              created_at: '2026-01-01T00:00:00Z',
            },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      );
    vi.stubGlobal('fetch', fetchMock);
    const { POST } = await loadRoute();

    const res = await POST(postRequest({ player_name: 'NEO_TESTER', score: 250 }));
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.degraded).toBe(false);
    expect(data.player_name).toBe('NEO_TESTER');
    expect(data.score).toBe(250);
    expect(data.isNewGlobalRecord).toBe(true);
    expect(data.globalRecord.score).toBe(250);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('POST reports degraded when the insert fails', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', SUPABASE_URL);
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', SERVICE_KEY);
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        )
        .mockResolvedValueOnce(new Response('nope', { status: 500 }))
    );
    const { POST } = await loadRoute();

    const res = await POST(postRequest({ player_name: 'NEO_TESTER', score: 250 }));
    const data = await res.json();

    expect(res.status).toBe(503);
    expect(data.degraded).toBe(true);
    expect(data.leaderboard).toBeUndefined();
  });
});
