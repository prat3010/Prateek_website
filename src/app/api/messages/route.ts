import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { isAdminEmail } from '@/lib/auth';
import { sendProjectMessageNotification } from '@/lib/emailNotification';
import { shouldSendClientEmail } from '@/lib/notificationPreferences';

const MAX_MESSAGE_LENGTH = 4000;

interface ScopeRow {
  id: string;
  scope_code: string;
  company_name: string;
  client_email: string;
}

async function loadScope(scopeCode: string): Promise<{ scope: ScopeRow | null; error: string | null }> {
  if (!supabase) {
    return { scope: null, error: 'Database service unavailable.' };
  }
  const { data, error } = await supabase
    .from('client_scopes')
    .select('id, scope_code, company_name, client_email')
    .eq('scope_code', scopeCode)
    .maybeSingle();

  if (error) return { scope: null, error: error.message };
  return { scope: (data as ScopeRow | null) ?? null, error: null };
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
    const url = new URL(req.url);
    const wantsAll = url.searchParams.get('all') === 'true';
    const scopeCode = url.searchParams.get('scopeCode')?.trim();

    // Admin inbox: thread summaries with last message + unread client messages.
    if (wantsAll) {
      if (!admin) {
        return NextResponse.json({ error: 'Forbidden: admin access required.' }, { status: 403 });
      }

      const { data: scopes, error: scopeErr } = await supabase
        .from('client_scopes')
        .select('id, scope_code, company_name, client_email')
        .order('created_at', { ascending: false });

      if (scopeErr) {
        return NextResponse.json({ error: scopeErr.message }, { status: 500 });
      }

      const { data: messages, error: messageErr } = await supabase
        .from('project_messages')
        .select('id, scope_id, sender_role, sender_email, body, read_at, created_at')
        .order('created_at', { ascending: false })
        .limit(1000);

      if (messageErr) {
        return NextResponse.json({ error: messageErr.message }, { status: 500 });
      }

      const byScope = new Map<string, Array<Record<string, unknown>>>();
      (messages || []).forEach((message) => {
        const key = String((message as Record<string, unknown>).scope_id);
        if (!byScope.has(key)) byScope.set(key, []);
        byScope.get(key)!.push(message as Record<string, unknown>);
      });

      const threads = ((scopes || []) as ScopeRow[]).map((scope) => {
        const rows = byScope.get(scope.id) || [];
        const last = rows[0];
        const unreadCount = rows.filter(
          (row) => row.sender_role === 'client' && !row.read_at
        ).length;
        return {
          scopeCode: scope.scope_code,
          companyName: scope.company_name,
          clientEmail: scope.client_email,
          lastMessage: typeof last?.body === 'string' ? last.body : '',
          lastMessageAt: typeof last?.created_at === 'string' ? last.created_at : null,
          unreadCount,
        };
      });

      threads.sort((a, b) => {
        const aTime = a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0;
        const bTime = b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0;
        return bTime - aTime;
      });

      return NextResponse.json({ threads });
    }

    if (!scopeCode) {
      return NextResponse.json({ error: 'scopeCode is required.' }, { status: 400 });
    }

    const { scope, error: scopeErr } = await loadScope(scopeCode);
    if (scopeErr) {
      return NextResponse.json({ error: scopeErr }, { status: 500 });
    }
    if (!scope) {
      return NextResponse.json({ error: 'Scope not found.' }, { status: 404 });
    }
    if (!admin && scope.client_email.toLowerCase() !== email) {
      return NextResponse.json({ error: 'Forbidden: scope belongs to another account.' }, { status: 403 });
    }

    const { data: messages, error: messageErr } = await supabase
      .from('project_messages')
      .select('id, scope_id, sender_role, sender_email, body, read_at, created_at')
      .eq('scope_id', scope.id)
      .order('created_at', { ascending: true });

    if (messageErr) {
      return NextResponse.json({ error: messageErr.message }, { status: 500 });
    }

    return NextResponse.json({
      messages: messages || [],
      scope: { scopeCode: scope.scope_code, companyName: scope.company_name },
      role: admin ? 'admin' : 'client',
    });
  } catch (err) {
    console.error('Messages GET error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const verifiedEmail = await getVerifiedSessionEmail(req);
    if (!verifiedEmail) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }
    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const payload = await req.json().catch(() => null);
    const scopeCode = typeof payload?.scopeCode === 'string' ? payload.scopeCode.trim() : '';
    const messageBody = typeof payload?.body === 'string' ? payload.body.trim() : '';

    if (!scopeCode) {
      return NextResponse.json({ error: 'scopeCode is required.' }, { status: 400 });
    }
    if (!messageBody) {
      return NextResponse.json({ error: 'Message cannot be empty.' }, { status: 400 });
    }
    if (messageBody.length > MAX_MESSAGE_LENGTH) {
      return NextResponse.json(
        { error: `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.` },
        { status: 400 }
      );
    }

    const email = verifiedEmail.toLowerCase();
    const admin = isAdminEmail(email);
    const { scope, error: scopeErr } = await loadScope(scopeCode);

    if (scopeErr) {
      return NextResponse.json({ error: scopeErr }, { status: 500 });
    }
    if (!scope) {
      return NextResponse.json({ error: 'Scope not found.' }, { status: 404 });
    }
    if (!admin && scope.client_email.toLowerCase() !== email) {
      return NextResponse.json({ error: 'Forbidden: scope belongs to another account.' }, { status: 403 });
    }

    const senderRole = admin ? 'admin' : 'client';

    const { data: message, error: insertErr } = await supabase
      .from('project_messages')
      .insert({
        scope_id: scope.id,
        sender_role: senderRole,
        sender_email: email,
        body: messageBody,
      })
      .select('id, scope_id, sender_role, sender_email, body, read_at, created_at')
      .single();

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    if (
      senderRole !== 'admin' ||
      (await shouldSendClientEmail(scope.client_email, 'message_email'))
    ) {
      sendProjectMessageNotification({
        recipientRole: admin ? 'client' : 'admin',
        clientEmail: scope.client_email,
        companyName: scope.company_name,
        scopeCode: scope.scope_code,
        senderEmail: email,
        body: messageBody,
      }).catch((err) => console.warn('Project message email warning:', err));
    }

    return NextResponse.json({ message }, { status: 201 });
  } catch (err) {
    console.error('Messages POST error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const verifiedEmail = await getVerifiedSessionEmail(req);
    if (!verifiedEmail) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }
    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const payload = await req.json().catch(() => null);
    const scopeCode = typeof payload?.scopeCode === 'string' ? payload.scopeCode.trim() : '';
    if (!scopeCode) {
      return NextResponse.json({ error: 'scopeCode is required.' }, { status: 400 });
    }

    const email = verifiedEmail.toLowerCase();
    const admin = isAdminEmail(email);
    const { scope, error: scopeErr } = await loadScope(scopeCode);

    if (scopeErr) {
      return NextResponse.json({ error: scopeErr }, { status: 500 });
    }
    if (!scope) {
      return NextResponse.json({ error: 'Scope not found.' }, { status: 404 });
    }
    if (!admin && scope.client_email.toLowerCase() !== email) {
      return NextResponse.json({ error: 'Forbidden: scope belongs to another account.' }, { status: 403 });
    }

    const readerRole = admin ? 'admin' : 'client';
    const { data: updated, error: updateErr } = await supabase
      .from('project_messages')
      .update({ read_at: new Date().toISOString() })
      .eq('scope_id', scope.id)
      .neq('sender_role', readerRole)
      .is('read_at', null)
      .select('id');

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    return NextResponse.json({ updated: Array.isArray(updated) ? updated.length : 0 });
  } catch (err) {
    console.error('Messages PATCH error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
