import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { isAdminEmail } from '@/lib/auth';
import { sendAdminMilestoneApprovalNotification } from '@/lib/emailNotification';
import { resolveClientScopeRole } from '@/lib/scopeAccess';
import { canPerformScopeAction } from '@/lib/scopePermissions';

const MILESTONE_KEYS = new Set(['architecture', 'staging', 'final']);
const MAX_NOTES_LENGTH = 2000;
const MAX_CHECKLIST_KEYS = 20;

interface ScopeRow {
  id: string;
  scope_code: string;
  company_name: string;
  client_email: string;
  delivery_stage: string | null;
  deposit_paid: boolean | null;
  beta_paid: boolean | null;
  balance_paid: boolean | null;
  is_fully_paid: boolean | null;
}

async function loadScope(scopeCode: string): Promise<ScopeRow | null> {
  if (!supabase) return null;
  const { data } = await supabase
    .from('client_scopes')
    .select(
      'id, scope_code, company_name, client_email, delivery_stage, deposit_paid, beta_paid, balance_paid, is_fully_paid'
    )
    .eq('scope_code', scopeCode)
    .maybeSingle();
  return (data as ScopeRow | null) ?? null;
}

function allowedMilestones(scope: ScopeRow): Set<string> {
  const allowed = new Set<string>(['architecture']);
  if (scope.beta_paid || scope.delivery_stage === 'staging' || scope.delivery_stage === 'live') {
    allowed.add('staging');
  }
  if (scope.balance_paid || scope.is_fully_paid || scope.delivery_stage === 'live') {
    allowed.add('final');
  }
  return allowed;
}

function sanitizeChecklist(value: unknown): Record<string, boolean> | null {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) return null;
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > MAX_CHECKLIST_KEYS) return null;
  const cleaned: Record<string, boolean> = {};
  for (const [key, item] of entries) {
    if (!key.trim() || key.length > 80 || typeof item !== 'boolean') return null;
    cleaned[key.trim()] = item;
  }
  return cleaned;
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

    const { data, error } = await supabase
      .from('milestone_approvals')
      .select(
        'id, scope_id, milestone_key, delivery_stage, checklist, approved_by_email, notes, approved_at'
      )
      .eq('scope_id', scope.id)
      .order('approved_at', { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      scopeCode: scope.scope_code,
      deliveryStage: scope.delivery_stage,
      approvals: data || [],
    });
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

    const email = verifiedEmail.toLowerCase();
    const body = await req.json().catch(() => null);
    const scopeCode = typeof body?.scopeCode === 'string' ? body.scopeCode.trim() : '';
    const milestoneKey = typeof body?.milestoneKey === 'string' ? body.milestoneKey.trim() : '';
    const notes = typeof body?.notes === 'string' ? body.notes.trim() : '';
    const checklist = sanitizeChecklist(body?.checklist);

    if (!scopeCode) {
      return NextResponse.json({ error: 'scopeCode is required.' }, { status: 400 });
    }
    if (!MILESTONE_KEYS.has(milestoneKey)) {
      return NextResponse.json({ error: 'Invalid milestone key.' }, { status: 400 });
    }
    if (checklist === null) {
      return NextResponse.json(
        { error: `Checklist must be an object of up to ${MAX_CHECKLIST_KEYS} boolean items.` },
        { status: 400 }
      );
    }
    if (notes.length > MAX_NOTES_LENGTH) {
      return NextResponse.json(
        { error: `Notes must be ${MAX_NOTES_LENGTH} characters or fewer.` },
        { status: 400 }
      );
    }

    const scope = await loadScope(scopeCode);
    if (!scope) {
      return NextResponse.json({ error: 'Scope not found.' }, { status: 404 });
    }
    const role = await resolveClientScopeRole(scope, email, false);
    if (!role || !canPerformScopeAction(role, 'approve_milestone')) {
      return NextResponse.json({ error: 'Forbidden: only the scope owner or approver can approve.' }, { status: 403 });
    }
    if (!allowedMilestones(scope).has(milestoneKey)) {
      return NextResponse.json(
        { error: 'This milestone is not ready for approval yet.' },
        { status: 409 }
      );
    }

    const { data, error } = await supabase
      .from('milestone_approvals')
      .insert({
        scope_id: scope.id,
        milestone_key: milestoneKey,
        delivery_stage: scope.delivery_stage || '',
        checklist,
        approved_by_email: email,
        notes,
      })
      .select(
        'id, scope_id, milestone_key, delivery_stage, checklist, approved_by_email, notes, approved_at'
      )
      .maybeSingle();

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json({ error: 'This milestone is already approved.' }, { status: 409 });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    try {
      await sendAdminMilestoneApprovalNotification({
        scopeCode: scope.scope_code,
        companyName: scope.company_name,
        clientEmail: email,
        milestoneKey,
        deliveryStage: scope.delivery_stage || '',
        checklist: Object.entries(checklist).map(([label, checked]) => ({
          label,
          checked: Boolean(checked),
        })),
        notes,
      });
    } catch (notifyErr) {
      console.warn('Milestone approval admin notification failed:', notifyErr);
    }

    return NextResponse.json({ approval: data }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
