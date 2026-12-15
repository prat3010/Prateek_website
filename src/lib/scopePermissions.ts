export type ScopeSeatRole = 'owner' | 'approver' | 'finance' | 'viewer' | 'admin';

export type CollaboratorRole = 'viewer' | 'finance' | 'approver';

export type ScopeAction =
  | 'view_scope'
  | 'view_invoices'
  | 'pay_invoice'
  | 'view_messages'
  | 'send_message'
  | 'view_files'
  | 'upload_file'
  | 'edit_onboarding'
  | 'qa_revision'
  | 'approve_milestone'
  | 'manage_collaborators'
  | 'sign_or_delete'
  | 'submit_change_order';

export const SCOPE_SEAT_LABELS: Record<CollaboratorRole, string> = {
  viewer: 'Viewer (Read-Only)',
  finance: 'Finance (Invoices & Pay)',
  approver: 'Approver (QA, Files & Sign-Off)',
};

const ROLE_PERMISSIONS: Record<ScopeSeatRole, Set<ScopeAction>> = {
  admin: new Set([
    'view_scope',
    'view_invoices',
    'pay_invoice',
    'view_messages',
    'send_message',
    'view_files',
    'upload_file',
    'edit_onboarding',
    'qa_revision',
    'approve_milestone',
    'manage_collaborators',
    'sign_or_delete',
    'submit_change_order',
  ]),
  owner: new Set([
    'view_scope',
    'view_invoices',
    'pay_invoice',
    'view_messages',
    'send_message',
    'view_files',
    'upload_file',
    'edit_onboarding',
    'qa_revision',
    'approve_milestone',
    'manage_collaborators',
    'sign_or_delete',
    'submit_change_order',
  ]),
  approver: new Set([
    'view_scope',
    'view_invoices',
    'view_messages',
    'send_message',
    'view_files',
    'upload_file',
    'edit_onboarding',
    'qa_revision',
    'approve_milestone',
  ]),
  finance: new Set([
    'view_scope',
    'view_invoices',
    'pay_invoice',
    'view_files',
  ]),
  viewer: new Set([
    'view_scope',
    'view_invoices',
    'view_messages',
    'view_files',
  ]),
};

export function canPerformScopeAction(
  role: ScopeSeatRole | undefined | null,
  action: ScopeAction
): boolean {
  const effective: ScopeSeatRole = role || 'owner';
  return ROLE_PERMISSIONS[effective]?.has(action) ?? false;
}
