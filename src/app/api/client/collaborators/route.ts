import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { resolveScopeAccess } from '@/lib/scopeAccess';
import { canPerformScopeAction, type CollaboratorRole } from '@/lib/scopePermissions';
import { sendCollaboratorInviteNotification } from '@/lib/emailNotification';

const MAX_COLLABORATORS_PER_SCOPE = 10;
const VALID_ROLES = new Set<CollaboratorRole>(['viewer', 'finance', 'approver']);

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 320;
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

    const scopeCode = new URL(req.url).searchParams.get('scopeCode')?.trim();
    if (!scopeCode) {
      return NextResponse.json({ error: 'scopeCode is required.' }, { status: 400 });
    }

    const { access, error } = await resolveScopeAccess(scopeCode, verifiedEmail);
    if (error) {
      return NextResponse.json({ error }, { status: 500 });
    }
    if (!access) {
      return NextResponse.json({ error: 'Scope not found or access denied.' }, { status: 404 });
    }

    const isManager =
      access.role === 'owner' || access.role === 'admin' || canPerformScopeAction(access.role, 'manage_collaborators');

    if (!isManager) {
      return NextResponse.json({
        scopeCode: access.scope.scope_code,
        viewerRole: access.role,
        collaborators: [
          {
            email: verifiedEmail.toLowerCase(),
            role: access.role,
          },
        ],
      });
    }

    const { data, error: listErr } = await supabase
      .from('scope_collaborators')
      .select('id, scope_id, email, role, invited_by_email, created_at')
      .eq('scope_id', access.scope.id)
      .order('created_at', { ascending: true });

    if (listErr) {
      return NextResponse.json({ error: listErr.message }, { status: 500 });
    }

    return NextResponse.json({
      scopeCode: access.scope.scope_code,
      ownerEmail: access.scope.client_email,
      viewerRole: access.role,
      collaborators: data || [],
    });
  } catch (err) {
    console.error('GET /api/client/collaborators error:', err);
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

    const body = await req.json().catch(() => null);
    const scopeCode = typeof body?.scopeCode === 'string' ? body.scopeCode.trim() : '';
    const targetEmail =
      typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const role = (typeof body?.role === 'string' ? body.role.trim() : 'viewer') as CollaboratorRole;

    if (!scopeCode) {
      return NextResponse.json({ error: 'scopeCode is required.' }, { status: 400 });
    }
    if (!isValidEmail(targetEmail)) {
      return NextResponse.json({ error: 'Enter a valid collaborator email address.' }, { status: 400 });
    }
    if (!VALID_ROLES.has(role)) {
      return NextResponse.json(
        { error: 'Invalid role. Choose viewer, finance, or approver.' },
        { status: 400 }
      );
    }

    const { access, error } = await resolveScopeAccess(scopeCode, verifiedEmail);
    if (error) {
      return NextResponse.json({ error }, { status: 500 });
    }
    if (!access) {
      return NextResponse.json({ error: 'Scope not found or access denied.' }, { status: 404 });
    }
    if (!canPerformScopeAction(access.role, 'manage_collaborators')) {
      return NextResponse.json(
        { error: 'Forbidden: only the primary scope owner can manage collaborator seats.' },
        { status: 403 }
      );
    }

    if (targetEmail === (access.scope.client_email || '').trim().toLowerCase()) {
      return NextResponse.json(
        { error: 'The primary scope owner already has full access.' },
        { status: 400 }
      );
    }

    const { data: existingRows } = await supabase
      .from('scope_collaborators')
      .select('id, email')
      .eq('scope_id', access.scope.id);

    const existingList = Array.isArray(existingRows)
      ? (existingRows as Array<{ id: string; email: string }>)
      : [];
    const alreadySeat = existingList.some((r) => r.email === targetEmail);
    if (!alreadySeat && existingList.length >= MAX_COLLABORATORS_PER_SCOPE) {
      return NextResponse.json(
        { error: `Maximum of ${MAX_COLLABORATORS_PER_SCOPE} collaborator seats per scope reached.` },
        { status: 400 }
      );
    }

    const { data: saved, error: upsertErr } = await supabase
      .from('scope_collaborators')
      .upsert(
        {
          scope_id: access.scope.id,
          email: targetEmail,
          role,
          invited_by_email: verifiedEmail.toLowerCase(),
        },
        { onConflict: 'scope_id,email' }
      )
      .select('id, scope_id, email, role, invited_by_email, created_at')
      .single();

    if (upsertErr) {
      return NextResponse.json({ error: upsertErr.message }, { status: 500 });
    }

    await sendCollaboratorInviteNotification({
      collaboratorEmail: targetEmail,
      invitedByEmail: verifiedEmail.toLowerCase(),
      companyName: access.scope.company_name,
      scopeCode: access.scope.scope_code,
      role,
    }).catch((err) => console.warn('Collaborator invite email warning:', err));

    return NextResponse.json({ collaborator: saved }, { status: 201 });
  } catch (err) {
    console.error('POST /api/client/collaborators error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const verifiedEmail = await getVerifiedSessionEmail(req);
    if (!verifiedEmail) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }
    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const url = new URL(req.url);
    const scopeCode = url.searchParams.get('scopeCode')?.trim() || '';
    const collaboratorId = url.searchParams.get('collaboratorId')?.trim() || '';

    if (!scopeCode || !collaboratorId) {
      return NextResponse.json(
        { error: 'scopeCode and collaboratorId are required.' },
        { status: 400 }
      );
    }

    const { access, error } = await resolveScopeAccess(scopeCode, verifiedEmail);
    if (error) {
      return NextResponse.json({ error }, { status: 500 });
    }
    if (!access) {
      return NextResponse.json({ error: 'Scope not found or access denied.' }, { status: 404 });
    }
    if (!canPerformScopeAction(access.role, 'manage_collaborators')) {
      return NextResponse.json(
        { error: 'Forbidden: only the primary scope owner can revoke collaborator seats.' },
        { status: 403 }
      );
    }

    const { error: delErr } = await supabase
      .from('scope_collaborators')
      .delete()
      .eq('id', collaboratorId)
      .eq('scope_id', access.scope.id);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 500 });
    }

    return NextResponse.json({ deleted: true, id: collaboratorId });
  } catch (err) {
    console.error('DELETE /api/client/collaborators error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
