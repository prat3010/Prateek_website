import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';

interface PreferenceRow {
  client_email: string;
  message_email: boolean;
  milestone_email: boolean;
  digest_email: boolean;
  updated_at: string;
}

const DEFAULTS = {
  message_email: true,
  milestone_email: true,
  digest_email: true,
};

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export async function GET(req: Request) {
  try {
    const verifiedEmail = await getVerifiedSessionEmail(req);
    if (!verifiedEmail) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }
    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const email = verifiedEmail.toLowerCase();
    const { data, error } = await supabase
      .from('notification_preferences')
      .select('client_email, message_email, milestone_email, digest_email, updated_at')
      .eq('client_email', email)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const row = (data as PreferenceRow | null) ?? null;
    return NextResponse.json({
      preferences: row ?? {
        client_email: email,
        ...DEFAULTS,
        updated_at: null,
      },
    });
  } catch {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const verifiedEmail = await getVerifiedSessionEmail(req);
    if (!verifiedEmail) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }
    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const email = verifiedEmail.toLowerCase();
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid preference payload.' }, { status: 400 });
    }

    const toggles = ['message_email', 'milestone_email', 'digest_email'] as const;
    for (const key of toggles) {
      if (body[key] !== undefined && typeof body[key] !== 'boolean') {
        return NextResponse.json({ error: `${key} must be a boolean.` }, { status: 400 });
      }
    }

    const { data: existing } = await supabase
      .from('notification_preferences')
      .select('message_email, milestone_email, digest_email')
      .eq('client_email', email)
      .maybeSingle();

    const current = (existing as PreferenceRow | null) ?? null;
    const values = {
      client_email: email,
      message_email: readBoolean(body.message_email, current?.message_email ?? DEFAULTS.message_email),
      milestone_email: readBoolean(
        body.milestone_email,
        current?.milestone_email ?? DEFAULTS.milestone_email
      ),
      digest_email: readBoolean(body.digest_email, current?.digest_email ?? DEFAULTS.digest_email),
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('notification_preferences')
      .upsert(values, { onConflict: 'client_email' })
      .select('client_email, message_email, milestone_email, digest_email, updated_at')
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ preferences: data });
  } catch {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
