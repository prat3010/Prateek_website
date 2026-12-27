import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { isAdminEmail } from '@/lib/auth';
import { sendProjectMessageNotification } from '@/lib/emailNotification';
import { shouldSendClientEmail } from '@/lib/notificationPreferences';
import { getCollaboratorSeatMap, resolveClientScopeRole } from '@/lib/scopeAccess';
import { canPerformScopeAction } from '@/lib/scopePermissions';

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
    const wantsUnread = url.searchParams.get('unread') === 'true';
    const scopeCode = url.searchParams.get('scopeCode')?.trim();

    // Client unread summary across all scopes owned by the verified session email.
    if (wantsUnread) {
      const { data: scopes, error: scopeErr } = await supabase
        .from('client_scopes')
        .select('id, scope_code')
        .eq('client_email', email);

      if (scopeErr) {
        return NextResponse.json({ error: scopeErr.message }, { status: 500 });
      }

      const scopeList = Array.isArray(scopes)
        ? (scopes as Array<{ id: string; scope_code: string }>)
        : [];
      const seatMap = await getCollaboratorSeatMap(email);
      const scopeIdToCode = new Map(scopeList.map((s) => [String(s.id), String(s.scope_code)]));
      if (seatMap.size > 0) {
        const missingIds = Array.from(seatMap.keys()).filter((id) => !scopeIdToCode.has(id));
        if (missingIds.length > 0) {
          try {
            const q = supabase.from('client_scopes').select('id, scope_code');
            if (typeof (q as unknown as { in?: unknown }).in === 'function') {
              const { data: sharedScopes } = await (
                q as unknown as {
                  in: (col: string, vals: string[]) => Promise<{ data: Array<{ id: string; scope_code: string }> | null }>;
                }
              ).in('id', missingIds);
              for (const ss of sharedScopes || []) {
                const role = seatMap.get(String(ss.id));
                if (role && canPerformScopeAction(role, 'view_messages')) {
                  scopeIdToCode.set(String(ss.id), String(ss.scope_code));
                }
              }
            }
          } catch {
            // Non-blocking
          }
        }
      }
      if (scopeIdToCode.size === 0) {
        return NextResponse.json({ unreadCount: 0, byScope: {} });
      }
      const scopedIds = Array.from(scopeIdToCode.keys());
      const { data: unreadRows, error: msgErr } = await supabase
        .from('project_messages')
        .select('id, scope_id')
        .eq('sender_role', 'admin')
        .is('read_at', null)
        .in('scope_id', scopedIds)
        .limit(500);

      if (msgErr) {
        return NextResponse.json({ error: msgErr.message }, { status: 500 });
      }

      const byScope: Record<string, number> = {};
      let unreadCount = 0;
      for (const row of (unreadRows || []) as Array<{ scope_id?: string }>) {
        const code = scopeIdToCode.get(String(row.scope_id || ''));
        if (code) {
          unreadCount += 1;
          byScope[code] = (byScope[code] || 0) + 1;
        }
      }

      return NextResponse.json({ unreadCount, byScope });
    }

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

      const fileStatsByScope = new Map<
        string,
        { fileCount: number; clientFileCount: number; lastFileAt: string | null }
      >();
      try {
        const filesQuery = supabase
          .from('project_files')
          .select('scope_id, uploaded_by_role, created_at')
          .order('created_at', { ascending: false })
          .limit(1000);
        const { data: fileRows, error: filesErr } = await filesQuery;
        if (!filesErr && Array.isArray(fileRows)) {
          for (const row of fileRows as Array<Record<string, unknown>>) {
            const key = String(row.scope_id || '');
            if (!key) continue;
            const prev = fileStatsByScope.get(key) || {
              fileCount: 0,
              clientFileCount: 0,
              lastFileAt: null,
            };
            const createdAt = typeof row.created_at === 'string' ? row.created_at : null;
            prev.fileCount += 1;
            if (row.uploaded_by_role === 'client') {
              prev.clientFileCount += 1;
            }
            if (
              createdAt &&
              (!prev.lastFileAt || Date.parse(createdAt) > Date.parse(prev.lastFileAt))
            ) {
              prev.lastFileAt = createdAt;
            }
            fileStatsByScope.set(key, prev);
          }
        }
      } catch {
        // Non-blocking: mock/degraded DB setups without project_files still serve threads cleanly.
      }

      const threads = ((scopes || []) as ScopeRow[]).map((scope) => {
        const rows = byScope.get(scope.id) || [];
        const last = rows[0];
        const unreadCount = rows.filter(
          (row) => row.sender_role === 'client' && !row.read_at
        ).length;
        const fileStats = fileStatsByScope.get(scope.id);
        return {
          scopeCode: scope.scope_code,
          companyName: scope.company_name,
          clientEmail: scope.client_email,
          lastMessage: typeof last?.body === 'string' ? last.body : '',
          lastMessageAt: typeof last?.created_at === 'string' ? last.created_at : null,
          unreadCount,
          fileCount: fileStats?.fileCount ?? 0,
          clientFileCount: fileStats?.clientFileCount ?? 0,
          lastFileAt: fileStats?.lastFileAt ?? null,
        };
      });

      threads.sort((a, b) => {
        const aMsg = a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0;
        const aFile = a.lastFileAt ? Date.parse(a.lastFileAt) : 0;
        const bMsg = b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0;
        const bFile = b.lastFileAt ? Date.parse(b.lastFileAt) : 0;
        return Math.max(bMsg, bFile) - Math.max(aMsg, aFile);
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
    const role = await resolveClientScopeRole(scope, email, admin);
    if (!role || !canPerformScopeAction(role, 'view_messages')) {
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
    const role = await resolveClientScopeRole(scope, email, admin);
    if (!role || !canPerformScopeAction(role, 'send_message')) {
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
    const role = await resolveClientScopeRole(scope, email, admin);
    if (!role || !canPerformScopeAction(role, 'view_messages')) {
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
