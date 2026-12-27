'use client';

import React from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Trash2,
  FileText,
  Sliders,
  Lock,
  Eye,
  Activity,
  Server,
  Clock,
  ExternalLink,
  CreditCard,
  ShieldCheck,
  Zap,
  Calendar,
  AlertTriangle,
  Share2,
  Users,
  RefreshCw,
  Paperclip,
} from 'lucide-react';

import {
  FDE_PHASE_LABELS,
  isFdeDiagnosticScope,
  isQuoteExpired,
  isQuoteRefreshRecentlyRequested,
  type ClientScope,
  type DiscoveryBrief,
  type ScopeChangeOrderEntity,
  type ClientDeliveryStage,
  type InvoiceEntity,
} from '@/lib/clientOrder';
import { canPerformScopeAction } from '@/lib/scopePermissions';
import { getWarrantyStatus } from '@/lib/warranty';
import type { MaintenancePlanOption } from '@/data/resume';
import questionnaireDefaults from '@/data/intakeQuestionnaireDefaults.json';
import sellerData from '@/data/seller.json';
import { formatMoney, formatPromoEffectLabel, matchMaintenancePlan, type Currency, type PromoDiscountInfo } from '@/lib/pricing';
import { ProjectOwnershipPanel } from '@/components/ClientDashboard/ProjectOwnershipPanel';
import { DiscoveryBriefPanel } from '@/components/ClientDashboard/DiscoveryBriefPanel';
import NumberFlow from '@number-flow/react';
import styles from '@/app/dashboard/dashboard.module.css';

interface ScopeCardProps {
  scope: ClientScope;
  changeOrders: ScopeChangeOrderEntity[];
  maintenancePlans?: MaintenancePlanOption[];
  onOpenCustomizer: (scope: ClientScope) => void;
  onOpenSignoff: (scope: ClientScope) => void;
  onOpenProposalSuite: (scope: ClientScope) => void;
  onOpenStagingPreview: (scope: ClientScope) => void;
  onDeleteScope: (scopeCode: string) => void;
  onPayBeta?: (scope: ClientScope) => void;
  onPayBalance?: (scope: ClientScope) => void;
  paymentPending?: 'deposit' | 'beta' | 'balance' | null;
  onActivateMaintenance?: (scope: ClientScope) => void;
  invoices?: InvoiceEntity[];
  onPayInvoice?: (invoice: InvoiceEntity) => void;
  payingInvoiceId?: string | null;
  onNavigateTab?: (tab: 'updates' | 'onboarding' | 'messages', scopeCode?: string) => void;
  onUpdateScope?: (scope: ClientScope) => Promise<boolean>;
  onOpenCollaborators?: (scope: ClientScope) => void;
  onRequestQuoteRefresh?: (scope: ClientScope) => void;
  refreshingScopeCode?: string | null;
}

export const getMaintenanceMeta = (
  planStr: string,
  currency: 'INR' | 'USD',
  maintenancePlans?: MaintenancePlanOption[]
) => {
  const isUsd = currency === 'USD';
  const plans = (
    maintenancePlans?.length
      ? maintenancePlans
      : questionnaireDefaults.maintenancePlans
  ) as MaintenancePlanOption[];
  const matched =
    matchMaintenancePlan(planStr, plans) ||
    plans.find((p) => p.id === 'self') ||
    plans[0];

  const tierKey =
    matched?.id === 'premium' ||
    matched?.id === 'standard' ||
    matched?.id === 'basic' ||
    matched?.id === 'self'
      ? matched.id
      : 'self';
  const priceAmount = isUsd ? (matched?.priceUSD ?? 0) : (matched?.priceINR ?? 0);
  const priceDisplay =
    priceAmount > 0 ? `${formatMoney(priceAmount, currency)} / month` : formatMoney(0, currency);

  return {
    id: tierKey,
    name: matched?.name || 'Self-Managed (Complimentary 30-Day Warranty)',
    price: priceDisplay,
    hasPrice: priceAmount > 0,
    sla: matched?.responseTime || '30-Day Post-Launch Warranty',
    allocation: matched?.includedHours || 'Full handover documentation',
    highlights:
      matched?.laymanDescription ||
      'Complimentary bug fixes for 30 days post-launch. Upgrade anytime to an active retainer.',
    planId: tierKey === 'self' ? '' : `care_${tierKey}_${isUsd ? 'usd' : 'inr'}`,
  };
};

export function ScopeCard({
  scope,
  changeOrders,
  maintenancePlans,
  onOpenCustomizer,
  onOpenSignoff,
  onOpenProposalSuite,
  onOpenStagingPreview,
  onDeleteScope,
  onPayBeta,
  onPayBalance,
  onActivateMaintenance,
  paymentPending = null,
  invoices = [],
  onPayInvoice,
  payingInvoiceId = null,
  onNavigateTab,
  onUpdateScope,
  onOpenCollaborators,
  onRequestQuoteRefresh,
  refreshingScopeCode = null,
}: ScopeCardProps) {
  const viewerRole = scope.viewer_role || 'owner';
  const canManageTeam = canPerformScopeAction(viewerRole, 'manage_collaborators');
  const canSignOrDelete = canPerformScopeAction(viewerRole, 'sign_or_delete');
  const canSubmitChangeOrder = canPerformScopeAction(viewerRole, 'submit_change_order');
  const canPay = canPerformScopeAction(viewerRole, 'pay_invoice');
  const warranty = getWarrantyStatus(scope);
  const refreshRecentlyRequested = isQuoteRefreshRecentlyRequested(scope.metadata);
  const isRefreshingQuote = refreshingScopeCode === scope.scope_code;
  const isDepositPaid = Boolean(scope.deposit_paid);
  const isSignedUnpaid = Boolean((scope.signed_at || scope.signedAt || scope.sow_hash) && !isDepositPaid);
  const isBetaPaid = Boolean(scope.beta_paid);
  const isBalancePaid = Boolean(scope.balance_paid || scope.is_fully_paid);
  const quoteExpired = isQuoteExpired(scope);
  const validUntilDate = (() => {
    if (!scope.valid_until) return null;
    const trimmed = scope.valid_until.trim();
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return null;
    const isDateOnly = /^(\d{4}-\d{2}-\d{2})(?:T00:00:00(?:\.0+)?(?:Z|\+00:00))?$/i.test(trimmed);
    return parsed.toLocaleDateString(undefined, isDateOnly ? { timeZone: 'UTC' } : undefined);
  })();
  const isFdeScope = scope.discovery?.mode === 'fde';
  const isDiagnosticScope = isFdeDiagnosticScope(scope);
  const isOwnerForDiscovery = viewerRole === 'owner' || viewerRole === 'admin';
  const deliveryStage = scope.delivery_stage || (isDepositPaid ? 'engineering' : 'architecture');
  const blocker = scope.blocker_status;
  const isBlocked = Boolean(blocker && blocker.state !== 'clear');
  const blockerSinceFormatted =
    blocker?.since && !Number.isNaN(new Date(blocker.since).getTime())
      ? new Date(blocker.since).toLocaleDateString()
      : null;

  const maintMeta = getMaintenanceMeta(
    scope.maintenance_plan,
    scope.currency === 'USD' ? 'USD' : 'INR',
    maintenancePlans
  );
  const isMaintActive = scope.maintenance_status === 'active';

  const isThreePart = scope.payment_structure === '40/30/30';
  const curr = (scope.currency === 'USD' ? 'USD' : 'INR') as 'USD' | 'INR';
  const totalCost = curr === 'USD' ? Number(scope.total_cost_usd || 0) : Number(scope.total_cost_inr || 0);
  const depositAmount = isDiagnosticScope
    ? totalCost
    : Math.round(totalCost * (isThreePart ? 0.4 : 0.5));
  const betaAmount = !isDiagnosticScope && isThreePart ? Math.round(totalCost * 0.3) : 0;
  const balanceAmount = isDiagnosticScope ? 0 : Math.max(0, totalCost - depositAmount - betaAmount);
  const betaDisplay = curr === 'USD' ? `$${betaAmount.toLocaleString('en-US')}` : `₹${betaAmount.toLocaleString('en-IN')}`;
  const balanceDisplay = curr === 'USD' ? `$${balanceAmount.toLocaleString('en-US')}` : `₹${balanceAmount.toLocaleString('en-IN')}`;

  const getStageBadgeClass = (stage: ClientDeliveryStage) => {
    switch (stage) {
      case 'live':
        return styles.statusBadgeLive;
      case 'staging':
        return styles.statusBadgeStaging;
      case 'engineering':
        return styles.statusBadgeEng;
      case 'architecture':
      default:
        return styles.statusBadgeArch;
    }
  };

  const getStageLabel = (stage: ClientDeliveryStage) => {
    switch (stage) {
      case 'live':
        return 'Phase 4: Live in Production';
      case 'staging':
        return 'Phase 3: Staging & QA';
      case 'engineering':
        return 'Phase 2: Core Engineering';
      case 'architecture':
      default:
        return 'Phase 1: Architecture Blueprint';
    }
  };

  const deliverableLinks = [
    { label: 'Live Production URL', url: scope.deliverables?.production_url },
    { label: 'Staging Environment', url: scope.deliverables?.staging_url },
    { label: 'GitHub Repository', url: scope.deliverables?.github_repo },
    { label: 'Figma Design System', url: scope.deliverables?.figma_url },
    { label: 'Signed SOW Document', url: scope.deliverables?.signoff_pdf_url },
  ].filter((d): d is { label: string; url: string } => Boolean(d.url && d.url.trim()));

  const deliveryStages: { key: ClientDeliveryStage; label: string; step: number }[] = [
    { key: 'architecture', label: 'Architecture', step: 1 },
    { key: 'engineering', label: 'Engineering', step: 2 },
    { key: 'staging', label: 'Staging & QA', step: 3 },
    { key: 'live', label: 'Live Launch', step: 4 },
  ];
  const currentStageIdx = Math.max(
    0,
    deliveryStages.findIndex((st) => st.key === deliveryStage)
  );
  const trackProgressWidth = `${currentStageIdx * 25}%`;

  return (
    <div className={styles.scopeCard}>
      {/* Scope Card Header */}
      <div className={styles.scopeCardHeader}>
        <div className={styles.scopeCodeGroup}>
          <div className={styles.scopeCodeRow}>
            <span className={styles.scopeCodeBadge}>#{scope.scope_code}</span>
            {viewerRole !== 'owner' && viewerRole !== 'admin' && (
              <span className={`${styles.statusBadge} ${styles.statusBadgeEng}`}>
                <Users size={12} aria-hidden="true" /> Shared Seat ({viewerRole})
              </span>
            )}
            {isFdeScope && scope.discovery ? (
              <span className={`${styles.statusBadge} ${styles.statusBadgeEng}`}>
                FDE · {FDE_PHASE_LABELS[scope.discovery.phase]}
              </span>
            ) : (
              <span className={`${styles.statusBadge} ${getStageBadgeClass(deliveryStage)}`}>
                {getStageLabel(deliveryStage)}
              </span>
            )}
            {isDiagnosticScope ? (
              <span className={`${styles.statusBadge} ${isDepositPaid || isBalancePaid ? styles.statusBadgeLive : styles.statusBadgeArch}`}>
                {isDepositPaid || isBalancePaid ? (
                  <>
                    <CheckCircle2 size={12} /> Diagnosis Fee Paid
                  </>
                ) : (
                  <>
                    <Clock size={12} /> Diagnosis Fee Pending
                  </>
                )}
              </span>
            ) : isDepositPaid ? (
              <span className={`${styles.statusBadge} ${styles.statusBadgeLive}`}>
                <CheckCircle2 size={12} />{' '}
                {isThreePart ? '40% Escrow Confirmed' : '50% Escrow Confirmed'}
              </span>
            ) : isSignedUnpaid ? (
              <span className={`${styles.statusBadge} ${styles.statusBadgeArch}`}>
                <Lock size={12} /> SOW Signed — Pending Deposit
              </span>
            ) : (
              <span className={`${styles.statusBadge} ${styles.statusBadgeArch}`}>
                <Clock size={12} /> Pending Deposit
              </span>
            )}
            {isThreePart && isBetaPaid && (
              <span className={`${styles.statusBadge} ${styles.statusBadgeLive}`}>
                <CheckCircle2 size={12} /> 30% Beta Confirmed
              </span>
            )}
            {!isDepositPaid && !isSignedUnpaid && (quoteExpired ? (
              <span className={`${styles.statusBadge} ${styles.statusBadgeDanger}`}>
                <AlertTriangle size={12} /> Quote Expired — Request Refresh
              </span>
            ) : validUntilDate ? (
              <span className={`${styles.statusBadge} ${styles.statusBadgeArch}`}>
                <Calendar size={12} /> Valid until {validUntilDate}
              </span>
            ) : null)}
          </div>
          <h3 className={styles.scopeCompanyTitle}>
            {scope.company_name || 'My Custom Project'}
          </h3>
        </div>

        <div className={styles.scopeHeaderPriceBox}>
          <span className={styles.priceCurrencyLabel}>Total Project Scope</span>
          <h4 className={styles.scopePriceAmount}>
            {scope.currency === 'USD' ? '$' : '₹'}
            <NumberFlow
              value={Number((scope.currency === 'USD' ? scope.total_cost_usd : scope.total_cost_inr) || 0)}
              locales={scope.currency === 'USD' ? 'en-US' : 'en-IN'}
            />
          </h4>
          <span className={styles.paymentStructureText}>
            {isDiagnosticScope
              ? '100% upfront (after fit review)'
              : scope.payment_structure || '50/50 Deposit'}
          </span>
          {(() => {
            const promoObj = (scope.metadata?.promoCode || scope.metadata?.appliedPromoCode) as
              | PromoDiscountInfo
              | undefined;
            if (!promoObj?.code) return null;
            const scopeCurr: Currency = scope.currency === 'USD' ? 'USD' : 'INR';
            return (
              <span className={styles.promoAppliedBadge}>
                Promo: {promoObj.code} ({formatPromoEffectLabel(promoObj, scopeCurr)})
              </span>
            );
          })()}
        </div>
      </div>

      {/* External Blocker / SLA Pause Banner */}
      {isBlocked && blocker && (
        <div className={styles.blockerBanner} role="status">
          <AlertTriangle size={17} className={styles.blockerBannerIcon} aria-hidden="true" />
          <div className={styles.blockerBannerBody}>
            <div className={styles.blockerBannerHeader}>
              <strong className={styles.blockerBannerTitle}>
                {blocker.state === 'waiting_on_third_party'
                  ? 'Sprint Paused — Waiting on 3rd-Party KYC / Review'
                  : 'Sprint Paused — Waiting on Client Action'}
              </strong>
              {blockerSinceFormatted && (
                <span className={styles.blockerBannerSince}>Since {blockerSinceFormatted}</span>
              )}
            </div>
            {blocker.reason && <p className={styles.blockerBannerReason}>{blocker.reason}</p>}
          </div>
        </div>
      )}

      {/* Scope Details Grid */}
      <div className={styles.scopeDetailsGrid}>
        <div className={styles.scopeDetailItem}>
          <span className={styles.detailLabel}>Architecture Engine</span>
          <span className={styles.detailValue}>{scope.base_engine}</span>
        </div>
        <div className={styles.scopeDetailItem}>
          <span className={styles.detailLabel}>Estimated Turnaround</span>
          <span className={styles.detailValue}>{scope.timeline}</span>
        </div>
        <div className={styles.scopeDetailItem}>
          <span className={styles.detailLabel}>Brand Asset Tier</span>
          <span className={styles.detailValue}>{scope.brand_asset}</span>
        </div>
        <div className={styles.scopeDetailItem}>
          <span className={styles.detailLabel}>Warranty & Maintenance</span>
          <span className={styles.detailValue}>{scope.maintenance_plan}</span>
        </div>
      </div>

      {/* Primary Lifecycle: FDE 5-step panel OR Productized 4-stage Delivery Pipeline */}
      {isFdeScope ? (
        <DiscoveryBriefPanel
          scope={scope}
          readOnly={!isOwnerForDiscovery || !onUpdateScope}
          onSaveDiscovery={
            onUpdateScope
              ? (updatedDiscovery: DiscoveryBrief) =>
                  onUpdateScope({ ...scope, discovery: updatedDiscovery })
              : undefined
          }
          onNavigateOnboarding={
            onNavigateTab ? () => onNavigateTab('onboarding', scope.scope_code) : undefined
          }
        />
      ) : (
        <div className={styles.milestoneSection}>
          <div className={styles.milestoneHeader}>
            <span className={styles.milestoneHeaderLeft}>
              <Activity size={15} /> Delivery Pipeline
            </span>
          </div>
          <div className={styles.milestonePipeline}>
            <div className={styles.pipelineTrackBackdrop} aria-hidden="true" />
            <div
              className={styles.pipelineTrackProgress}
              style={{ width: trackProgressWidth }}
              aria-hidden="true"
            />
            <div className={styles.milestoneSteps}>
              {deliveryStages.map((st, idx) => {
                const isCompleted = idx < currentStageIdx || (deliveryStage === 'live' && idx === 3);
                const isCurrent = idx === currentStageIdx && !isCompleted;
                return (
                  <div
                    key={st.key}
                    className={`${styles.milestoneStep} ${isCurrent ? styles.stepActive : ''} ${
                      isCompleted ? styles.stepCompleted : ''
                    }`}
                  >
                    <span className={styles.stepDot}>{isCompleted ? '✓' : st.step}</span>
                    <span>{st.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Features Pill Box */}
      <div className={styles.featuresPillsContainer}>
        <span className={styles.featuresPillsHeading}>
          Included Architecture Modules ({scope.features.length})
        </span>
        {scope.features.length > 0 ? (
          <div className={styles.featuresPillsList}>
            {scope.features.map((feat, idx) => (
              <span key={idx} className={styles.featurePill}>
                {feat}
              </span>
            ))}
          </div>
        ) : (
          <p className={styles.emptyFeaturesNote}>
            Core engine baseline only — add modules anytime via {isDepositPaid ? 'Submit Change Order' : 'Customize Stack'}.
          </p>
        )}
      </div>

      {/* Deliverables Vault */}
      {deliverableLinks.length > 0 && (
        <div className={styles.featuresPillsContainer}>
          <span className={styles.featuresPillsHeading}>
            Project Deliverables Vault ({deliverableLinks.length})
          </span>
          <div className={styles.featuresPillsList}>
            {deliverableLinks.map((item, idx) => (
              <a
                key={idx}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.deliverableLinkPill}
              >
                <ExternalLink size={12} /> {item.label}
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Project Ownership, Architecture & Clean-Exit Handover (post-signing only) */}
      {(isDepositPaid || isSignedUnpaid) && (
        <ProjectOwnershipPanel scope={scope} invoices={invoices} />
      )}

      {/* Project files shortcut — full uploader lives in Messages & Onboarding */}
      {scope.id && onNavigateTab && (
        <div className={styles.scopeFilesLinkRow}>
          <button
            type="button"
            className={styles.careLogLinkBtn}
            onClick={() => onNavigateTab('messages', scope.scope_code)}
          >
            <Paperclip size={13} aria-hidden="true" /> Open project files &amp; attachments
          </button>
        </div>
      )}

      {/* Cryptographic Hash & Retriever Tenant Info */}
      <div className={styles.securityMetaBar}>
        {scope.sow_hash && (
          <div className={styles.sowHashBadge} title={scope.sow_hash}>
            <Lock size={12} /> SOW Hash: <code>{scope.sow_hash.slice(0, 16)}...</code>
          </div>
        )}
        {scope.retriever_tenant_id && (
          <div className={styles.tenantIdBadge}>
            <Server size={12} /> Vault Tenant: <code>{scope.retriever_tenant_id}</code>
          </div>
        )}
      </div>

      {/* Change Orders Section */}
      {changeOrders.length > 0 && (
        <div className={styles.changeOrdersContainer}>
          <span className={styles.changeOrdersHeading}>
            Phase 2 Change Orders ({changeOrders.length})
          </span>
          <div className={styles.changeOrdersList}>
            {changeOrders.map((co) => {
              const escapedCoNum = co.change_order_number
                ? co.change_order_number.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
                : '';
              const coBoundaryRegex = escapedCoNum
                ? new RegExp(`${escapedCoNum}(?![A-Za-z0-9_-])`)
                : null;
              const linkedInvoice =
                (co.invoice_id
                  ? invoices.find((inv) => inv.id === co.invoice_id)
                  : undefined) ||
                invoices.find(
                  (inv) =>
                    Boolean(scope.id) &&
                    inv.scope_id === scope.id &&
                    Boolean(coBoundaryRegex) &&
                    coBoundaryRegex!.test(inv.milestone_name || '')
                );
              const isPayable =
                co.status !== 'paid' &&
                co.status !== 'rejected' &&
                Boolean(linkedInvoice) &&
                (linkedInvoice?.payment_status === 'pending' ||
                  linkedInvoice?.payment_status === 'issued' ||
                  linkedInvoice?.payment_status === 'draft') &&
                Boolean(onPayInvoice);

              return (
                <div key={co.id} className={styles.changeOrderRow}>
                  <div className={styles.changeOrderHeader}>
                    <span className={styles.changeOrderCode}>#{co.change_order_number}</span>
                    <span
                      className={`${styles.statusBadge} ${
                        co.status === 'paid' || co.status === 'approved'
                          ? styles.statusBadgeLive
                          : co.status === 'rejected'
                          ? styles.statusBadgeDanger
                          : styles.statusBadgeEng
                      }`}
                    >
                      {co.status.toUpperCase()}
                    </span>
                  </div>
                  <div className={styles.changeOrderBody}>
                    <div className={styles.changeOrderFeaturesSummary}>
                      {(co.added_features || []).map((feat, fIdx) => (
                        <span key={`add-${fIdx}`} className={styles.coDiffAddPill}>
                          +{feat}
                        </span>
                      ))}
                      {(co.removed_features || []).map((feat, fIdx) => (
                        <span key={`rem-${fIdx}`} className={styles.coDiffRemovePill}>
                          -{feat}
                        </span>
                      ))}
                      {co.timeline_impact && (
                        <span className={styles.coTimelineChip}>{co.timeline_impact}</span>
                      )}
                    </div>
                    <div className={styles.changeOrderMetaRight}>
                      <span className={styles.changeOrderPriceDelta}>
                        {scope.currency === 'USD'
                          ? `${co.price_delta_usd >= 0 ? '+' : '-'}$${Math.abs(co.price_delta_usd).toLocaleString('en-US')}`
                          : `${co.price_delta_inr >= 0 ? '+' : '-'}₹${Math.abs(co.price_delta_inr).toLocaleString('en-IN')}`}
                      </span>
                      {isPayable && linkedInvoice && onPayInvoice && canPay && (
                        <button
                          type="button"
                          className={styles.changeOrderPayBtn}
                          disabled={payingInvoiceId === linkedInvoice.id}
                          onClick={() => onPayInvoice(linkedInvoice)}
                        >
                          <CreditCard size={13} aria-hidden="true" />
                          <span>
                            {payingInvoiceId === linkedInvoice.id ? 'Processing...' : 'Pay Change Order'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Maintenance Care Retainer Widget (compact row on unpaid drafts) */}
      {!isDepositPaid && !isSignedUnpaid && !isMaintActive && warranty.state === 'not_started' ? (
        <div className={`${styles.retainerContainer} ${styles.retainerCompact}`}>
          <div className={styles.retainerCompactLeft}>
            <ShieldCheck size={16} className={styles.retainerIcon} aria-hidden="true" />
            <span className={styles.retainerCompactText}>
              <strong>Care Retainer:</strong> {maintMeta.name}
              {maintMeta.hasPrice ? ` (${maintMeta.price})` : ''}
            </span>
            <span className={styles.retainerBadgeInactive}>
              {scope.maintenance_status === 'cancelled'
                ? 'Retainer Cancelled'
                : !maintMeta.hasPrice || scope.maintenance_plan?.includes('Warranty')
                ? 'Warranty Only'
                : 'Starts Post-Launch'}
            </span>
          </div>
          {canPay && onActivateMaintenance && (
            <button
              type="button"
              className={styles.careLogLinkBtn}
              onClick={() => onActivateMaintenance(scope)}
            >
              <Zap size={13} aria-hidden="true" />
              {maintMeta.hasPrice ? `Pre-activate ${maintMeta.name}` : 'Explore Care Retainers'}
            </button>
          )}
        </div>
      ) : (
        <div
          className={`${styles.retainerContainer} ${
            isMaintActive ? styles.retainerContainerActive : ''
          }`}
        >
          <div className={styles.retainerHeader}>
            <div className={styles.retainerTitleGroup}>
              <ShieldCheck size={18} className={styles.retainerIcon} />
              <h4 className={styles.retainerHeading}>Monthly Maintenance &amp; SLA Retainer</h4>
            </div>
            <div className={styles.retainerHeaderRight}>
              {warranty.state === 'active' && warranty.daysRemaining !== null && (
                <span className={styles.warrantyActivePill}>
                  Warranty · {warranty.daysRemaining}d left
                </span>
              )}
              {warranty.state === 'expiring_soon' && warranty.daysRemaining !== null && (
                <span className={styles.warrantyExpiringPill}>
                  <AlertTriangle size={12} aria-hidden="true" /> Warranty Expiring in {warranty.daysRemaining}d
                </span>
              )}
              {warranty.state === 'expired' && (
                <span className={styles.warrantyExpiredPill}>
                  <AlertTriangle size={12} aria-hidden="true" /> Warranty Expired
                </span>
              )}
              {isMaintActive ? (
                <span className={styles.retainerBadgeActive}>
                  <Zap size={12} className={styles.pulsingIcon} /> Retainer Active
                </span>
              ) : (
                <span className={styles.retainerBadgeInactive}>
                  <Clock size={12} />{' '}
                  {scope.maintenance_status === 'cancelled'
                    ? 'Retainer Cancelled'
                    : !maintMeta.hasPrice || scope.maintenance_plan?.includes('Warranty')
                    ? 'Warranty Only'
                    : 'Inactive Retainer'}
                </span>
              )}
            </div>
          </div>

          <div className={styles.retainerMetaGrid}>
            <div className={styles.retainerMetaItem}>
              <span className={styles.retainerMetaLabel}>Tier &amp; Price</span>
              <span className={styles.retainerMetaValue}>
                {maintMeta.name} {maintMeta.hasPrice ? `(${maintMeta.price})` : ''}
              </span>
            </div>
            <div className={styles.retainerMetaItem}>
              <span className={styles.retainerMetaLabel}>Response Guarantee</span>
              <span className={styles.retainerMetaValue}>{maintMeta.sla}</span>
            </div>
            <div className={styles.retainerMetaItem}>
              <span className={styles.retainerMetaLabel}>Monthly Allocation</span>
              <span className={styles.retainerMetaValue}>{maintMeta.allocation}</span>
            </div>
          </div>

          <p className={styles.retainerHighlights}>{maintMeta.highlights}</p>

          <div className={styles.retainerActionBar}>
            {isMaintActive ? (
              <span className={styles.retainerRenewalInfo}>
                <Calendar size={13} aria-hidden="true" />
                <span>
                  {scope.maintenance_current_period_end
                    ? `Active cycle renews on ${new Date(scope.maintenance_current_period_end).toLocaleDateString()}`
                    : 'Subscription active with automated monthly billing'}
                  {scope.maintenance_subscription_id ? ` • #${scope.maintenance_subscription_id}` : ''}
                </span>
              </span>
            ) : (
              <>
                <span className={styles.retainerRenewalInfo}>
                  {warranty.state === 'expiring_soon'
                    ? `Your complimentary warranty ends ${warranty.endsAtFormatted || 'soon'} — lock in automated SLA coverage (${maintMeta.price || 'monthly retainer'}) before expiry.`
                    : warranty.state === 'expired'
                    ? 'Complimentary warranty window has closed. Activate a monthly Care Retainer to restore SLA updates and monitoring.'
                    : maintMeta.hasPrice
                    ? `Automated recurring monthly retainer (${maintMeta.price})`
                    : 'Upgrade to a dedicated monthly retainer for guaranteed SLA support.'}
                </span>
                {canPay && (
                  <button
                    type="button"
                    className={styles.retainerCtaBtn}
                    onClick={() => onActivateMaintenance?.(scope)}
                  >
                    <Zap size={14} />
                    {maintMeta.hasPrice
                      ? `Activate ${maintMeta.name}`
                      : 'Subscribe to Care Retainer'}
                  </button>
                )}
              </>
            )}
          </div>

          {(scope.handover_pack?.care_log_summary || onNavigateTab) && (
            <div className={styles.careLogSection}>
              {scope.handover_pack?.care_log_summary && (
                <div className={styles.careLogGrid}>
                  {scope.handover_pack.care_log_summary.last_backup_check && (
                    <div className={styles.careLogItem}>
                      <span className={styles.careLogLabel}>Last backup check</span>
                      <span className={styles.careLogValue}>
                        {scope.handover_pack.care_log_summary.last_backup_check}
                      </span>
                    </div>
                  )}
                  {scope.handover_pack.care_log_summary.last_dependency_audit && (
                    <div className={styles.careLogItem}>
                      <span className={styles.careLogLabel}>Last dependency audit</span>
                      <span className={styles.careLogValue}>
                        {scope.handover_pack.care_log_summary.last_dependency_audit}
                      </span>
                    </div>
                  )}
                  {scope.handover_pack.care_log_summary.uptime_note && (
                    <div className={styles.careLogItem}>
                      <span className={styles.careLogLabel}>Uptime note</span>
                      <span className={styles.careLogValue}>
                        {scope.handover_pack.care_log_summary.uptime_note}
                      </span>
                    </div>
                  )}
                </div>
              )}
              {onNavigateTab && (
                <button
                  type="button"
                  className={styles.careLogLinkBtn}
                  onClick={() => onNavigateTab('updates', scope.scope_code)}
                >
                  <Activity size={13} aria-hidden="true" /> View build log &amp; weekly updates
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Scope Action Bar */}
      <div className={styles.scopeActionsBar}>
        <div className={styles.scopeActionGroupLeft}>
          {canSubmitChangeOrder && (
            <button
              type="button"
              className={styles.customizeBtn}
              onClick={() => onOpenCustomizer(scope)}
            >
              <Sliders size={15} />
              {isDepositPaid ? 'Submit Change Order' : isSignedUnpaid ? 'Revise Signed Draft' : 'Customize Stack'}
            </button>
          )}

          <button
            type="button"
            className={styles.proposalSuiteBtn}
            onClick={() => onOpenProposalSuite(scope)}
          >
            <FileText size={15} /> Export Proposal (PDF)
          </button>

          {isDepositPaid && (
            <button
              type="button"
              className={styles.stagingPreviewBtn}
              onClick={() => onOpenStagingPreview(scope)}
            >
              <Eye size={15} /> Staging Preview
            </button>
          )}

          {canManageTeam && onOpenCollaborators && (
            <button
              type="button"
              className={styles.proposalSuiteBtn}
              onClick={() => onOpenCollaborators(scope)}
            >
              <Users size={15} aria-hidden="true" /> Team Access
            </button>
          )}
        </div>

        <div className={styles.scopeActionGroupRight}>
          {paymentPending === 'deposit' ? (
            <div className={styles.settledNotice} role="status">
              <Clock size={14} /> Confirming deposit…
            </div>
          ) : !isDepositPaid ? (
            <>
              {quoteExpired ? (
                onRequestQuoteRefresh && canSignOrDelete ? (
                  <button
                    type="button"
                    className={styles.expiredQuoteCta}
                    disabled={refreshRecentlyRequested || isRefreshingQuote}
                    onClick={() => onRequestQuoteRefresh(scope)}
                  >
                    {isRefreshingQuote ? (
                      <>
                        <RefreshCw size={15} className={styles.spinning} aria-hidden="true" /> Requesting Refresh...
                      </>
                    ) : refreshRecentlyRequested ? (
                      <>
                        <CheckCircle2 size={15} aria-hidden="true" /> Refresh Requested
                      </>
                    ) : (
                      <>
                        <AlertTriangle size={15} aria-hidden="true" /> Request Quote Refresh
                      </>
                    )}
                  </button>
                ) : (
                  <Link href="/scoping" className={styles.expiredQuoteCta}>
                    <AlertTriangle size={15} /> Quote Expired — Request Refresh
                  </Link>
                )
              ) : canSignOrDelete ? (
                <button
                  type="button"
                  className={styles.depositCtaBtn}
                  onClick={() => onOpenSignoff(scope)}
                >
                  <Lock size={15} /> {isDiagnosticScope ? 'Sign & Pay Diagnosis Fee' : 'Sign SOW & Pay Deposit'}
                </button>
              ) : null}
              {canSignOrDelete && (
                <button
                  type="button"
                  className={styles.deleteScopeBtn}
                  onClick={() => onDeleteScope(scope.scope_code)}
                  title="Delete Draft"
                  aria-label="Delete Draft"
                >
                  <Trash2 size={15} />
                </button>
              )}
            </>
          ) : isBalancePaid ? (
            <div className={styles.settledNotice}>
              <CheckCircle2 size={14} /> Project Settled & Live
            </div>
          ) : isThreePart && !isBetaPaid && deliveryStage === 'staging' ? (
            paymentPending === 'beta' ? (
              <div className={styles.settledNotice} role="status">
                <Clock size={14} /> Confirming beta payment…
              </div>
            ) : canPay ? (
              <button
                type="button"
                className={styles.balanceCtaBtn}
                onClick={() => onPayBeta?.(scope)}
              >
                <CreditCard size={15} /> Pay Staging Beta ({betaDisplay})
              </button>
            ) : null
          ) : deliveryStage === 'staging' || deliveryStage === 'live' ? (
            paymentPending === 'balance' ? (
              <div className={styles.settledNotice} role="status">
                <Clock size={14} /> Confirming final balance…
              </div>
            ) : canPay ? (
              <button
                type="button"
                className={styles.balanceCtaBtn}
                onClick={() => onPayBalance?.(scope)}
              >
                <CreditCard size={15} /> Pay Final Balance ({balanceDisplay})
              </button>
            ) : null
          ) : (
            <div className={styles.sprintActiveNotice}>
              <Activity size={14} className={styles.pulsingIcon} /> Sprint In Progress
            </div>
          )}
        </div>
      </div>

      {deliveryStage === 'live' && Boolean(scope.is_fully_paid) && (
        <div className={styles.referralCard}>
          <div className={styles.referralCardBody}>
            <div className={styles.referralCardHeading}>
              <Share2 size={15} aria-hidden="true" />
              <strong>Refer a Founder / Partner Commission</strong>
            </div>
            <p className={styles.referralCardText}>
              Know a founder who needs a production build with 100% day-one ownership? Share the Scoping Lab under our existing Sales Partner program.
            </p>
          </div>
          <div className={styles.referralCardActions}>
            <Link href="/scoping" className={styles.referralPrimaryLink}>
              Open Scoping Lab
            </Link>
            <a
              href="/Middleman_Partnership_Agreement.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className={styles.referralSecondaryLink}
            >
              <ExternalLink size={12} aria-hidden="true" /> Partner Agreement (PDF)
            </a>
          </div>
        </div>
      )}

      {scope.currency === 'USD' && (
        <p className={styles.internationalPaymentNote}>
          Paying from outside India? Razorpay may convert USD charges to INR. For a native USD
          invoice or Wise/bank transfer, email{' '}
          <a
            href={`mailto:${sellerData.email}?subject=${encodeURIComponent(
              `USD payment for scope ${scope.scope_code}`
            )}`}
          >
            {sellerData.email}
          </a>{' '}
          with scope <strong>#{scope.scope_code}</strong>. No payment is marked settled until the
          transfer is verified.
        </p>
      )}
    </div>
  );
}
