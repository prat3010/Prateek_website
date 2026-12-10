import { NextResponse } from 'next/server';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

interface LeaderboardEntry {
  player_name: string;
  score: number;
  created_at: string;
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

/** Returns entries, or null when Supabase is unconfigured or unreachable. */
async function fetchSupabaseLeaderboard(): Promise<LeaderboardEntry[] | null> {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL.replace(/\/$/, '')}/rest/v1/snake_leaderboard?select=player_name,score,created_at&order=score.desc&limit=10`,
      {
        headers: {
          apikey: SUPABASE_SERVICE_KEY,
          Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
          'Content-Type': 'application/json',
        },
        next: { revalidate: 10 },
      }
    );

    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

async function insertSupabaseScore(playerName: string, score: number): Promise<boolean> {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) return false;
  try {
    const res = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/rest/v1/snake_leaderboard`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_SERVICE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        player_name: playerName,
        score,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function GET() {
  const entries = await fetchSupabaseLeaderboard();

  if (entries === null) {
    return NextResponse.json({
      success: true,
      degraded: true,
      reason: 'leaderboard_unavailable',
      leaderboard: [],
      globalRecord: null,
    });
  }

  const top = entries[0] ?? null;
  return NextResponse.json({
    success: true,
    degraded: false,
    leaderboard: entries.slice(0, 5),
    globalRecord: top ? { player_name: top.player_name, score: top.score } : null,
  });
}

export async function POST(req: Request) {
  try {
    const rateLimit = await checkRateLimit(req, {
      scope: 'snake_leaderboard',
      limit: 10,
      windowSeconds: 60,
    });
    if (!rateLimit.success) {
      return rateLimitResponse(rateLimit);
    }

    const body = await req.json().catch(() => ({}));
    const rawName = body.player_name || body.playerName || '';
    const score = Number(body.score);

    const playerName =
      String(rawName).trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'ANONYMOUS';

    if (isNaN(score) || score <= 0 || !isFinite(score)) {
      return NextResponse.json({ error: 'Valid positive score is required.' }, { status: 400 });
    }

    if (score > 3000) {
      return NextResponse.json(
        { error: 'Score exceeds maximum realistic boundary (3000).' },
        { status: 400 }
      );
    }

    const previousEntries = await fetchSupabaseLeaderboard();
    if (previousEntries === null) {
      return NextResponse.json(
        {
          success: false,
          degraded: true,
          error: 'leaderboard_unavailable',
          message: 'Leaderboard storage is unavailable; the score was not recorded.',
        },
        { status: 503 }
      );
    }

    const saved = await insertSupabaseScore(playerName, score);
    if (!saved) {
      return NextResponse.json(
        {
          success: false,
          degraded: true,
          error: 'leaderboard_unavailable',
          message: 'Leaderboard storage rejected the score; nothing was recorded.',
        },
        { status: 503 }
      );
    }

    const previousTopScore = previousEntries[0]?.score ?? 0;
    const isNewGlobalRecord = score > previousTopScore;
    const refreshed = await fetchSupabaseLeaderboard();
    const createdEntry: LeaderboardEntry = {
      player_name: playerName,
      score,
      created_at: new Date().toISOString(),
    };

    if (refreshed === null) {
      return NextResponse.json({
        success: true,
        degraded: true,
        reason: 'leaderboard_refresh_failed',
        isNewGlobalRecord,
        player_name: playerName,
        score,
        globalRecord: { player_name: playerName, score },
        leaderboard: [createdEntry],
      });
    }

    const top = refreshed[0] ?? createdEntry;
    return NextResponse.json({
      success: true,
      degraded: false,
      isNewGlobalRecord,
      player_name: playerName,
      score,
      globalRecord: { player_name: top.player_name, score: top.score },
      leaderboard: refreshed.slice(0, 5),
    });
  } catch {
    return NextResponse.json(
      { success: false, degraded: true, error: 'Failed to record high score.' },
      { status: 500 }
    );
  }
}
