import { supabase } from '@/data/supabase';
import { isAdminEmail } from '@/lib/auth';
import type { CollaboratorRole, ScopeSeatRole } from '@/lib/scopePermissions';

export interface ResolvedScopeRow {
  id: string;
  scope_code: string;
  company_name: string;
  client_email: string;
  delivery_stage?: string | null;
  deposit_paid?: boolean | null;
  beta_paid?: boolean | null;
  balance_paid?: boolean | null;
  is_fully_paid?: boolean | null;
}

export interface ScopeAccessResult {
  scope: ResolvedScopeRow;
  role: ScopeSeatRole;
}

/**
 * Queries scope_collaborators for a single (scope_id, email) seat.
 */
export async function resolveCollaboratorRole(
  scopeId: string,
  callerEmail: string
): Promise<CollaboratorRole | null> {
  if (!supabase || !scopeId || !callerEmail) return null;
  const normalizedEmail = callerEmail.trim().toLowerCase();
  try {
    const { data, error } = await supabase
      .from('scope_collaborators')
      .select('role')
      .eq('scope_id', scopeId)
      .eq('email', normalizedEmail)
      .maybeSingle();
    if (error || !data) return null;
    const role = (data as { role?: string }).role;
    if (role === 'viewer' || role === 'finance' || role === 'approver') {
      return role;
    }
  } catch {
    // Non-blocking fallback when scope_collaborators is absent in mocks
  }
  return null;
}

/**
 * Resolves the caller's role for an already-loaded scope without issuing extra
 * queries on the owner/admin fast path.
 */
export async function resolveClientScopeRole(
  scope: { id: string; client_email?: string | null },
  callerEmail: string,
  isAdmin: boolean
): Promise<ScopeSeatRole | null> {
  if (isAdmin) return 'admin';
  const normalizedEmail = callerEmail.trim().toLowerCase();
  if ((scope.client_email || '').trim().toLowerCase() === normalizedEmail) {
    return 'owner';
  }
  return resolveCollaboratorRole(scope.id, normalizedEmail);
}

/**
 * Resolves the caller's role for a given scope_code:
 * - 'admin' if caller is an administrator
 * - 'owner' if caller's verified email matches client_scopes.client_email
 * - 'approver' | 'finance' | 'viewer' if invited in scope_collaborators
 * - null if scope doesn't exist or caller has no access
 */
export async function resolveScopeAccess(
  scopeCode: string,
  callerEmail: string
): Promise<{ access: ScopeAccessResult | null; error: string | null }> {
  if (!supabase) {
    return { access: null, error: 'Database service unavailable.' };
  }

  const normalizedEmail = callerEmail.trim().toLowerCase();
  const { data: scope, error: scopeErr } = await supabase
    .from('client_scopes')
    .select(
      'id, scope_code, company_name, client_email, delivery_stage, deposit_paid, beta_paid, balance_paid, is_fully_paid'
    )
    .eq('scope_code', scopeCode)
    .maybeSingle();

  if (scopeErr) {
    return { access: null, error: scopeErr.message };
  }
  if (!scope) {
    return { access: null, error: null };
  }

  const typedScope = scope as ResolvedScopeRow;
  if (isAdminEmail(normalizedEmail)) {
    return { access: { scope: typedScope, role: 'admin' }, error: null };
  }
  if ((typedScope.client_email || '').trim().toLowerCase() === normalizedEmail) {
    return { access: { scope: typedScope, role: 'owner' }, error: null };
  }

  try {
    const { data: collab, error: collabErr } = await supabase
      .from('scope_collaborators')
      .select('role')
      .eq('scope_id', typedScope.id)
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (collabErr || !collab) {
      return { access: null, error: null };
    }
    const role = (collab as { role?: string }).role;
    if (role === 'viewer' || role === 'finance' || role === 'approver') {
      return { access: { scope: typedScope, role }, error: null };
    }
  } catch {
    // Non-blocking fallback when test mocks omit scope_collaborators
  }

  return { access: null, error: null };
}

/**
 * Returns a map of scope_id -> CollaboratorRole for all collaborator seats
 * belonging to the caller email.
 */
export async function getCollaboratorSeatMap(
  callerEmail: string
): Promise<Map<string, CollaboratorRole>> {
  const result = new Map<string, CollaboratorRole>();
  if (!supabase) return result;
  const normalizedEmail = callerEmail.trim().toLowerCase();
  if (!normalizedEmail) return result;

  try {
    const { data, error } = await supabase
      .from('scope_collaborators')
      .select('scope_id, role')
      .eq('email', normalizedEmail);
    if (error || !Array.isArray(data)) return result;
    for (const row of data as Array<{ scope_id?: string; role?: string }>) {
      if (
        row.scope_id &&
        (row.role === 'viewer' || row.role === 'finance' || row.role === 'approver')
      ) {
        result.set(String(row.scope_id), row.role);
      }
    }
  } catch {
    // Non-blocking fallback for environments without scope_collaborators
  }
  return result;
}
