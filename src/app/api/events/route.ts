import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { isAdminEmail } from '@/lib/auth';
import { sendClientBuildLogEventNotification } from '@/lib/emailNotification';
import { shouldSendClientEmail } from '@/lib/notificationPreferences';
import { resolveClientScopeRole } from '@/lib/scopeAccess';
import { canPerformScopeAction } from '@/lib/scopePermissions';

const EVENT_TYPES = new Set(['shipped', 'milestone', 'decision', 'blocker', 'note']);
const MAX_TITLE_LENGTH = 140;
const MAX_BODY_LENGTH = 4000;

interface ScopeRow {
  id: string;
  scope_code: string;
  company_name: string;
  client_email: string;
}

async function loadScope(scopeCode: string): Promise<ScopeRow | null> {
  if (!supabase) return null;
  const { data } = await supabase
    .from('client_scopes')
    .select('id, scope_code, company_name, client_email')
    .eq('scope_code', scopeCode)
    .maybeSingle();
  return (data as ScopeRow | null) ?? null;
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
    const admin = isAdminEmail(email);
    const scopeCode = new URL(req.url).searchParams.get('scopeCode')?.trim();
    if (!scopeCode) {
      return NextResponse.json({ error: 'scopeCode is required.' }, { status: 400 });
    }

    const scope = await loadScope(scopeCode);
    if (!scope) {
      return NextResponse.json({ error: 'Scope not found.' }, { status: 404 });
    }
    const role = await resolveClientScopeRole(scope, email, admin);
    if (!role || !canPerformScopeAction(role, 'view_scope')) {
      return NextResponse.json({ error: 'Forbidden: scope access denied.' }, { status: 403 });
    }

    let query = supabase
      .from('project_events')
      .select('id, scope_id, event_type, title, body, author_email, visible_to_client, created_at')
      .eq('scope_id', scope.id)
      .order('created_at', { ascending: false })
      .limit(50);

    if (!admin) {
      query = query.eq('visible_to_client', true);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ scopeCode: scope.scope_code, events: data || [] });
  } catch {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const verifiedEmail = await getVerifiedSessionEmail(req);
    if (!verifiedEmail) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }
    if (!isAdminEmail(verifiedEmail)) {
      return NextResponse.json({ error: 'Forbidden: admin access required.' }, { status: 403 });
    }
    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const body = await req.json().catch(() => null);
    const scopeCode = typeof body?.scopeCode === 'string' ? body.scopeCode.trim() : '';
    const eventType = typeof body?.eventType === 'string' ? body.eventType.trim() : 'note';
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const entryBody = typeof body?.body === 'string' ? body.body.trim() : '';
    const visibleToClient = body?.visibleToClient !== false;

    if (!scopeCode) {
      return NextResponse.json({ error: 'scopeCode is required.' }, { status: 400 });
    }
    if (!EVENT_TYPES.has(eventType)) {
      return NextResponse.json({ error: 'Invalid event type.' }, { status: 400 });
    }
    if (!title || title.length > MAX_TITLE_LENGTH) {
      return NextResponse.json(
        { error: `Title must be between 1 and ${MAX_TITLE_LENGTH} characters.` },
        { status: 400 }
      );
    }
    if (entryBody.length > MAX_BODY_LENGTH) {
      return NextResponse.json(
        { error: `Body must be ${MAX_BODY_LENGTH} characters or fewer.` },
        { status: 400 }
      );
    }

    const scope = await loadScope(scopeCode);
    if (!scope) {
      return NextResponse.json({ error: 'Scope not found.' }, { status: 404 });
    }

    const { data, error } = await supabase
      .from('project_events')
      .insert({
        scope_id: scope.id,
        event_type: eventType,
        title,
        body: entryBody,
        author_email: verifiedEmail.toLowerCase(),
        visible_to_client: visibleToClient,
      })
      .select('id, scope_id, event_type, title, body, author_email, visible_to_client, created_at')
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (visibleToClient && scope.client_email) {
      try {
        if (await shouldSendClientEmail(scope.client_email, 'milestone_email')) {
          await sendClientBuildLogEventNotification({
            clientEmail: scope.client_email,
            scopeCode: scope.scope_code,
            companyName: scope.company_name,
            eventType,
            title,
            body: entryBody,
          });
        }
      } catch (notifyErr) {
        console.warn('Client build log event notification failed:', notifyErr);
      }
    }

    return NextResponse.json({ event: data }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
