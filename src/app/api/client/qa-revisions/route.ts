import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { isAdminEmail } from '@/lib/auth';
import {
  sendAdminQaRevisionNotification,
  sendClientQaRevisionUpdatedNotification,
} from '@/lib/emailNotification';
import { shouldSendClientEmail } from '@/lib/notificationPreferences';
import { resolveClientScopeRole } from '@/lib/scopeAccess';
import { canPerformScopeAction, type ScopeAction } from '@/lib/scopePermissions';

const MAX_AREA_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 2000;
const MAX_REFERENCE_URL_LENGTH = 500;
const MAX_NOTE_LENGTH = 1000;
const ADMIN_ALLOWED_STATUSES = new Set(['open', 'in_progress', 'fixed']);

interface ScopeRow {
  id: string;
  scope_code: string;
  company_name: string;
  client_email: string;
}

interface QaRevisionRow {
  id: string;
  scope_id: string;
  reported_by_email: string;
  area: string;
  description: string;
  reference_url: string;
  status: 'open' | 'in_progress' | 'fixed' | 'verified';
  round_number: number;
  admin_note: string;
  client_note: string;
  created_at: string;
  updated_at: string;
}

function isValidHttpUrl(value: string): boolean {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

async function loadScopeByCode(scopeCode: string): Promise<ScopeRow | null> {
  if (!supabase) return null;
  const { data } = await supabase
    .from('client_scopes')
    .select('id, scope_code, company_name, client_email')
    .eq('scope_code', scopeCode)
    .maybeSingle();
  return (data as ScopeRow | null) ?? null;
}

async function loadScopeById(scopeId: string): Promise<ScopeRow | null> {
  if (!supabase) return null;
  const { data } = await supabase
    .from('client_scopes')
    .select('id, scope_code, company_name, client_email')
    .eq('id', scopeId)
    .maybeSingle();
  return (data as ScopeRow | null) ?? null;
}

async function callerCanAccessScope(
  scope: ScopeRow,
  callerEmail: string,
  admin: boolean,
  action: ScopeAction
): Promise<boolean> {
  const role = await resolveClientScopeRole(scope, callerEmail, admin);
  return Boolean(role && canPerformScopeAction(role, action));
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

    const email = verifiedEmail.trim().toLowerCase();
    const admin = isAdminEmail(email);
    const scopeCode = new URL(req.url).searchParams.get('scopeCode')?.trim();
    if (!scopeCode) {
      return NextResponse.json({ error: 'scopeCode is required.' }, { status: 400 });
    }

    const scope = await loadScopeByCode(scopeCode);
    if (!scope) {
      return NextResponse.json({ error: 'Scope not found.' }, { status: 404 });
    }
    if (!(await callerCanAccessScope(scope, email, admin, 'view_scope'))) {
      return NextResponse.json({ error: 'Forbidden: scope access denied.' }, { status: 403 });
    }

    const { data, error } = await supabase
      .from('qa_revisions')
      .select(
        'id, scope_id, reported_by_email, area, description, reference_url, status, round_number, admin_note, client_note, created_at, updated_at'
      )
      .eq('scope_id', scope.id)
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ scopeCode: scope.scope_code, revisions: data || [] });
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
    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const email = verifiedEmail.trim().toLowerCase();
    const admin = isAdminEmail(email);
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }

    const payload = body as Record<string, unknown>;
    const scopeCode = typeof payload.scopeCode === 'string' ? payload.scopeCode.trim() : '';
    const area = typeof payload.area === 'string' ? payload.area.trim() : '';
    const description = typeof payload.description === 'string' ? payload.description.trim() : '';
    const rawRefUrl =
      typeof payload.referenceUrl === 'string'
        ? payload.referenceUrl
        : typeof payload.reference_url === 'string'
          ? payload.reference_url
          : '';
    const referenceUrl = rawRefUrl.trim();

    if (!scopeCode) {
      return NextResponse.json({ error: 'scopeCode is required.' }, { status: 400 });
    }
    if (!area || area.length > MAX_AREA_LENGTH) {
      return NextResponse.json(
        { error: `Area must be between 1 and ${MAX_AREA_LENGTH} characters.` },
        { status: 400 }
      );
    }
    if (!description || description.length > MAX_DESCRIPTION_LENGTH) {
      return NextResponse.json(
        { error: `Description must be between 1 and ${MAX_DESCRIPTION_LENGTH} characters.` },
        { status: 400 }
      );
    }
    if (referenceUrl.length > MAX_REFERENCE_URL_LENGTH) {
      return NextResponse.json(
        { error: `Reference URL must be ${MAX_REFERENCE_URL_LENGTH} characters or fewer.` },
        { status: 400 }
      );
    }
    if (referenceUrl && !isValidHttpUrl(referenceUrl)) {
      return NextResponse.json(
        { error: 'Reference URL must start with https:// or http://.' },
        { status: 400 }
      );
    }

    const scope = await loadScopeByCode(scopeCode);
    if (!scope) {
      return NextResponse.json({ error: 'Scope not found.' }, { status: 404 });
    }
    if (!(await callerCanAccessScope(scope, email, admin, 'qa_revision'))) {
      return NextResponse.json({ error: 'Forbidden: scope access denied.' }, { status: 403 });
    }

    const { data: existingRounds, error: roundErr } = await supabase
      .from('qa_revisions')
      .select('round_number')
      .eq('scope_id', scope.id)
      .order('round_number', { ascending: false })
      .limit(1);

    if (roundErr) {
      return NextResponse.json({ error: roundErr.message }, { status: 500 });
    }

    const maxRound = Array.isArray(existingRounds)
      ? existingRounds.reduce((max, r) => Math.max(max, Number((r as { round_number?: number }).round_number) || 0), 0)
      : 0;
    const nextRound = maxRound + 1;

    const { data, error } = await supabase
      .from('qa_revisions')
      .insert({
        scope_id: scope.id,
        reported_by_email: email,
        area,
        description,
        reference_url: referenceUrl,
        status: 'open',
        round_number: nextRound,
      })
      .select(
        'id, scope_id, reported_by_email, area, description, reference_url, status, round_number, admin_note, client_note, created_at, updated_at'
      )
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    try {
      await sendAdminQaRevisionNotification({
        scopeCode: scope.scope_code,
        companyName: scope.company_name,
        clientEmail: email,
        area,
        description,
        referenceUrl,
        roundNumber: nextRound,
      });
    } catch (notifyErr) {
      console.warn('QA revision admin notification failed:', notifyErr);
    }

    return NextResponse.json({ revision: data }, { status: 201 });
  } catch {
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

    const email = verifiedEmail.trim().toLowerCase();
    const admin = isAdminEmail(email);
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }

    const payload = body as Record<string, unknown>;
    const id = typeof payload.id === 'string' ? payload.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'Revision id is required.' }, { status: 400 });
    }

    const { data: existingRaw, error: rowErr } = await supabase
      .from('qa_revisions')
      .select(
        'id, scope_id, reported_by_email, area, description, reference_url, status, round_number, admin_note, client_note, created_at, updated_at'
      )
      .eq('id', id)
      .maybeSingle();

    if (rowErr) {
      return NextResponse.json({ error: rowErr.message }, { status: 500 });
    }
    const existingRow = existingRaw as QaRevisionRow | null;
    if (!existingRow) {
      return NextResponse.json({ error: 'QA revision not found.' }, { status: 404 });
    }

    const scope = await loadScopeById(existingRow.scope_id);
    if (!scope) {
      return NextResponse.json({ error: 'Parent scope not found.' }, { status: 404 });
    }
    if (!(await callerCanAccessScope(scope, email, admin, 'qa_revision'))) {
      return NextResponse.json({ error: 'Forbidden: scope access denied.' }, { status: 403 });
    }

    const previousStatus = existingRow.status;
    const previousAdminNote = existingRow.admin_note;

    const patchData: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (admin) {
      const nextStatus = payload.status;
      const rawAdminNote =
        payload.adminNote !== undefined ? payload.adminNote : payload.admin_note;

      if (nextStatus !== undefined) {
        if (typeof nextStatus !== 'string' || !ADMIN_ALLOWED_STATUSES.has(nextStatus)) {
          return NextResponse.json(
            { error: "Admin status must be 'open', 'in_progress', or 'fixed'." },
            { status: 400 }
          );
        }
        patchData.status = nextStatus;
      }

      if (rawAdminNote !== undefined) {
        if (typeof rawAdminNote !== 'string' || rawAdminNote.trim().length > MAX_NOTE_LENGTH) {
          return NextResponse.json(
            { error: `adminNote must be a string of ${MAX_NOTE_LENGTH} characters or fewer.` },
            { status: 400 }
          );
        }
        patchData.admin_note = rawAdminNote.trim();
      }

      if (nextStatus === undefined && rawAdminNote === undefined) {
        return NextResponse.json(
          { error: 'Provide status or adminNote to update.' },
          { status: 400 }
        );
      }
    } else {
      if (
        payload.adminNote !== undefined ||
        payload.admin_note !== undefined ||
        payload.scopeId !== undefined ||
        payload.scope_id !== undefined ||
        payload.reportedByEmail !== undefined ||
        payload.reported_by_email !== undefined ||
        payload.roundNumber !== undefined ||
        payload.round_number !== undefined
      ) {
        return NextResponse.json(
          { error: 'Forbidden: clients cannot modify admin or server-owned fields.' },
          { status: 403 }
        );
      }

      const nextStatus = payload.status;
      if (nextStatus !== 'verified' && nextStatus !== 'open') {
        return NextResponse.json(
          { error: "Forbidden: clients can only set status to 'verified' or reopen to 'open'." },
          { status: 403 }
        );
      }

      if (existingRow.status !== 'fixed') {
        return NextResponse.json(
          { error: 'Only fixed revisions can be verified or reopened by the client.' },
          { status: 409 }
        );
      }

      const rawClientNote =
        payload.clientNote !== undefined ? payload.clientNote : payload.client_note;

      if (nextStatus === 'open') {
        const reason = typeof rawClientNote === 'string' ? rawClientNote.trim() : '';
        if (!reason || reason.length > MAX_NOTE_LENGTH) {
          return NextResponse.json(
            { error: `A reopen reason (1-${MAX_NOTE_LENGTH} characters) is required in clientNote.` },
            { status: 400 }
          );
        }
        patchData.status = 'open';
        patchData.client_note = reason;
      } else {
        if (rawClientNote !== undefined) {
          if (typeof rawClientNote !== 'string' || rawClientNote.trim().length > MAX_NOTE_LENGTH) {
            return NextResponse.json(
              { error: `clientNote must be ${MAX_NOTE_LENGTH} characters or fewer.` },
              { status: 400 }
            );
          }
          patchData.client_note = rawClientNote.trim();
        }
        patchData.status = 'verified';
      }
    }

    const { data: updatedRow, error: updateErr } = await supabase
      .from('qa_revisions')
      .update(patchData)
      .eq('id', existingRow.id)
      .select(
        'id, scope_id, reported_by_email, area, description, reference_url, status, round_number, admin_note, client_note, created_at, updated_at'
      )
      .single();

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    if (!admin && patchData.status === 'open') {
      try {
        await sendAdminQaRevisionNotification({
          scopeCode: scope.scope_code,
          companyName: scope.company_name,
          clientEmail: email,
          area: existingRow.area,
          description: existingRow.description,
          referenceUrl: existingRow.reference_url,
          roundNumber: existingRow.round_number,
          isReopen: true,
          clientNote: String(patchData.client_note || ''),
        });
      } catch (notifyErr) {
        console.warn('QA reopen admin notification failed:', notifyErr);
      }
    } else if (
      admin &&
      typeof patchData.status === 'string' &&
      patchData.status !== previousStatus &&
      scope.client_email
    ) {
      try {
        if (await shouldSendClientEmail(scope.client_email, 'message_email')) {
          await sendClientQaRevisionUpdatedNotification({
            clientEmail: scope.client_email,
            companyName: scope.company_name,
            scopeCode: scope.scope_code,
            area: existingRow.area,
            status: patchData.status,
            adminNote:
              typeof patchData.admin_note === 'string'
                ? patchData.admin_note
                : previousAdminNote,
          });
        }
      } catch (notifyErr) {
        console.warn('QA status update client notification failed:', notifyErr);
      }
    }

    return NextResponse.json({ revision: updatedRow });
  } catch {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
