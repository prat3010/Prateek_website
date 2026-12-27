import { calcOnboardingReadiness } from '@/lib/onboardingChecklist';
import { isQuoteExpired, type ClientScope, type InvoiceEntity } from '@/lib/clientOrder';
import { canPerformScopeAction } from '@/lib/scopePermissions';
import { getWarrantyStatus } from '@/lib/warranty';

export type DashboardTabId =
  | 'scopes'
  | 'onboarding'
  | 'updates'
  | 'messages'
  | 'invoices'
  | 'settings';

export interface DashboardActionItem {
  id: string;
  priority: number;
  severity: 'urgent' | 'action' | 'info';
  title: string;
  description: string;
  ctaLabel: string;
  actionType: 'tab' | 'refresh_quote' | 'pay_invoice' | 'activate_retainer';
  targetTab?: DashboardTabId;
  scopeCode?: string;
  invoice?: InvoiceEntity;
  scope?: ClientScope;
}

interface ComputeNextStepsInput {
  scopes: ClientScope[];
  invoices: InvoiceEntity[];
  unreadByScope: Record<string, number>;
  now?: Date;
}

export function computeDashboardNextSteps({
  scopes,
  invoices,
  unreadByScope,
  now = new Date(),
}: ComputeNextStepsInput): DashboardActionItem[] {
  const items: DashboardActionItem[] = [];

  // 1. Open unpaid invoices (highest priority)
  const openInvoices = invoices.filter(
    (inv) =>
      inv.payment_status === 'pending' ||
      inv.payment_status === 'issued' ||
      inv.payment_status === 'draft'
  );
  if (openInvoices.length > 0) {
    const firstInv = openInvoices[0];
    items.push({
      id: `invoice-${firstInv.id}`,
      priority: 100,
      severity: 'urgent',
      title:
        openInvoices.length === 1
          ? `Invoice #${firstInv.invoice_number} is awaiting settlement`
          : `${openInvoices.length} commercial invoices are awaiting settlement`,
      description: firstInv.milestone_name
        ? `Milestone: ${firstInv.milestone_name}. Settle directly via Razorpay or view your ledger.`
        : 'Review and settle your open milestone invoice in the Invoice Ledger.',
      ctaLabel: 'Review & Pay Invoice',
      actionType: 'tab',
      targetTab: 'invoices',
      invoice: firstInv,
    });
  }

  // 2. External sprint blockers
  const blockedScope = scopes.find(
    (s) => s.blocker_status && s.blocker_status.state !== 'clear'
  );
  if (blockedScope && blockedScope.blocker_status) {
    items.push({
      id: `blocker-${blockedScope.scope_code}`,
      priority: 95,
      severity: 'urgent',
      title: `Action needed on #${blockedScope.scope_code}: Sprint paused`,
      description:
        blockedScope.blocker_status.reason ||
        'Waiting on client input or external verification before engineering continues.',
      ctaLabel: canPerformScopeAction(blockedScope.viewer_role ?? 'owner', 'send_message')
        ? 'Reply in Messages'
        : 'View Scope Status',
      actionType: 'tab',
      targetTab: canPerformScopeAction(blockedScope.viewer_role ?? 'owner', 'view_messages')
        ? 'messages'
        : 'scopes',
      scopeCode: blockedScope.scope_code,
    });
  }

  // 3. Expired unpaid quotes (1-click renewal)
  const expiredOwnerScope = scopes.find(
    (s) =>
      !s.deposit_paid &&
      isQuoteExpired(s) &&
      canPerformScopeAction(s.viewer_role ?? 'owner', 'sign_or_delete')
  );
  if (expiredOwnerScope) {
    const requestedAt =
      typeof expiredOwnerScope.metadata?.quoteRefreshRequestedAt === 'string'
        ? expiredOwnerScope.metadata.quoteRefreshRequestedAt
        : null;
    const recentlyRequested =
      requestedAt !== null &&
      !Number.isNaN(Date.parse(requestedAt)) &&
      now.getTime() - Date.parse(requestedAt) < 24 * 60 * 60 * 1000;

    if (!recentlyRequested) {
      items.push({
        id: `expired-${expiredOwnerScope.scope_code}`,
        priority: 90,
        severity: 'action',
        title: `Quote validity expired for #${expiredOwnerScope.scope_code}`,
        description:
          'Request a 1-click quote validity refresh from Prateek without re-configuring your stack.',
        ctaLabel: 'Request Quote Refresh',
        actionType: 'refresh_quote',
        scopeCode: expiredOwnerScope.scope_code,
        scope: expiredOwnerScope,
      });
    }
  }

  // 3b. FDE Problem-First next steps (review diagnosis, blocked access, review pilot)
  for (const s of scopes) {
    if (s.discovery?.mode !== 'fde') continue;
    const d = s.discovery;
    if (d.status === 'ready_for_review') {
      items.push({
        id: `fde-review-${s.scope_code}`,
        priority: 88,
        severity: 'action',
        title: `Review & confirm 48-hour diagnosis (#${s.scope_code})`,
        description:
          'Your root-cause findings, systems map, and pilot recommendation are ready for co-sign.',
        ctaLabel: 'Review Diagnosis',
        actionType: 'tab',
        targetTab: 'scopes',
        scopeCode: s.scope_code,
      });
    } else if (d.status === 'confirmed') {
      const blockedSystem = d.systems.find((sys) => sys.access_status === 'blocked');
      if (blockedSystem) {
        items.push({
          id: `fde-access-${s.scope_code}`,
          priority: 84,
          severity: 'action',
          title: `Provide access to ${blockedSystem.name} (#${s.scope_code})`,
          description:
            blockedSystem.notes ||
            `Access to ${blockedSystem.name} is currently blocked and needed to proceed.`,
          ctaLabel: 'Open Onboarding',
          actionType: 'tab',
          targetTab: 'onboarding',
          scopeCode: s.scope_code,
        });
      }
      if (d.phase === 'pilot') {
        const firstMetric = d.success_metrics[0]?.metric || 'the target success metric';
        items.push({
          id: `fde-pilot-${s.scope_code}`,
          priority: 78,
          severity: 'info',
          title: `Review pilot against ${firstMetric} (#${s.scope_code})`,
          description:
            d.pilot_recommendation?.summary ||
            'Track pilot progress against the confirmed baseline and target metric.',
          ctaLabel: 'View Pilot Brief',
          actionType: 'tab',
          targetTab: 'scopes',
          scopeCode: s.scope_code,
        });
      }
    }
  }

  // 4. Staging review or final balance ready
  const stagingScope = scopes.find(
    (s) =>
      s.deposit_paid &&
      (s.delivery_stage === 'staging' || (s.delivery_stage === 'live' && !s.balance_paid && !s.is_fully_paid))
  );
  if (stagingScope) {
    const isBalanceStage =
      stagingScope.delivery_stage === 'live' ||
      stagingScope.payment_structure !== '40/30/30' ||
      Boolean(stagingScope.beta_paid);
    items.push({
      id: `staging-${stagingScope.scope_code}`,
      priority: 80,
      severity: 'action',
      title:
        stagingScope.delivery_stage === 'staging'
          ? `Staging build ready for review (#${stagingScope.scope_code})`
          : `Final milestone balance ready (#${stagingScope.scope_code})`,
      description: isBalanceStage
        ? 'Inspect the build, approve staging QA, and settle the remaining milestone when ready.'
        : 'Review your staging preview and log any QA feedback or approve the beta milestone.',
      ctaLabel: 'Open Project Scope',
      actionType: 'tab',
      targetTab: 'scopes',
      scopeCode: stagingScope.scope_code,
    });
  }

  // 5. Unread replies from Prateek
  const totalUnread = Object.values(unreadByScope).reduce((sum, n) => sum + Number(n || 0), 0);
  if (totalUnread > 0) {
    const firstScopeWithUnread = Object.entries(unreadByScope).find(([, count]) => count > 0)?.[0];
    items.push({
      id: 'unread-messages',
      priority: 75,
      severity: 'action',
      title: `${totalUnread} unread ${totalUnread === 1 ? 'message' : 'messages'} from Prateek`,
      description: 'Async project replies and clarifications are waiting in your inbox.',
      ctaLabel: 'Open Messages',
      actionType: 'tab',
      targetTab: 'messages',
      scopeCode: firstScopeWithUnread,
    });
  }

  // 6. Incomplete onboarding on active/signed scopes
  const onboardingScope = scopes.find((s) => {
    if (!s.deposit_paid && !s.signed_at) return false;
    if (!canPerformScopeAction(s.viewer_role ?? 'owner', 'edit_onboarding')) return false;
    return calcOnboardingReadiness(s).percent < 100;
  });
  if (onboardingScope) {
    const readiness = calcOnboardingReadiness(onboardingScope);
    items.push({
      id: `onboarding-${onboardingScope.scope_code}`,
      priority: 60,
      severity: 'info',
      title: `Kickoff onboarding is ${readiness.percent}% complete (#${onboardingScope.scope_code})`,
      description: `${readiness.total - readiness.completed} prerequisite item(s) remaining for smooth async delivery.`,
      ctaLabel: 'Complete Onboarding',
      actionType: 'tab',
      targetTab: 'onboarding',
      scopeCode: onboardingScope.scope_code,
    });
  }

  // 7. Warranty expiring soon or expired without active retainer
  const warrantyScope = scopes.find((s) => {
    if (!canPerformScopeAction(s.viewer_role ?? 'owner', 'pay_invoice')) return false;
    const w = getWarrantyStatus(s, now);
    return w.state === 'expiring_soon' || w.state === 'expired';
  });
  if (warrantyScope) {
    const w = getWarrantyStatus(warrantyScope, now);
    items.push({
      id: `warranty-${warrantyScope.scope_code}`,
      priority: 50,
      severity: 'info',
      title:
        w.state === 'expiring_soon'
          ? `Warranty expires in ${w.daysRemaining}d (#${warrantyScope.scope_code})`
          : `Complimentary warranty ended (#${warrantyScope.scope_code})`,
      description:
        'Activate an automated monthly Care Retainer for ongoing security updates, backups, and SLA support.',
      ctaLabel: 'Activate Care Plan',
      actionType: 'activate_retainer',
      scopeCode: warrantyScope.scope_code,
      scope: warrantyScope,
    });
  }

  return items.sort((a, b) => b.priority - a.priority);
}
