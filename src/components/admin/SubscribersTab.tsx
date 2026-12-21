'use client';

import React, { useMemo, useState } from 'react';
import { RefreshCw, Search, Zap } from 'lucide-react';
import type { SubscriberRecord } from '@/app/admin/page';
import styles from '@/app/admin/admin.module.css';

interface SubscribersTabProps {
  subscribers: SubscriberRecord[];
  loadingSubscribers: boolean;
  fetchSubscribers: () => Promise<void> | void;
}

type SubscriberFilter = 'all' | 'paid' | 'trial' | 'expired';

export function SubscribersTab({
  subscribers,
  loadingSubscribers,
  fetchSubscribers,
}: SubscribersTabProps) {
  const [subscriberSearch, setSubscriberSearch] = useState('');
  const [subscriberFilter, setSubscriberFilter] = useState<SubscriberFilter>('all');

  const filteredSubscribers = useMemo(() => {
    const q = subscriberSearch.trim().toLowerCase();
    return subscribers.filter((sub) => {
      if (subscriberFilter === 'paid' && (!sub.isPaidSubscription || sub.isExpired)) return false;
      if (subscriberFilter === 'trial' && (sub.isPaidSubscription || sub.isExpired)) return false;
      if (subscriberFilter === 'expired' && !sub.isExpired) return false;
      if (!q) return true;
      return [sub.workspaceName, sub.ownerEmail, sub.tenantId, sub.planTier]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [subscribers, subscriberSearch, subscriberFilter]);

  return (
    <div>
      <div className={styles.actionsBar}>
        <div className={styles.actionsLeft}>
          <button
            type="button"
            onClick={() => void fetchSubscribers()}
            disabled={loadingSubscribers}
            className={styles.secondaryBtn}
          >
            <RefreshCw size={16} aria-hidden="true" />
            <span>{loadingSubscribers ? 'Refreshing...' : 'Refresh Subscribers'}</span>
          </button>
        </div>

        <div className={styles.filterBar}>
          <label className={styles.searchWrap}>
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              className={styles.searchInput}
              value={subscriberSearch}
              onChange={(e) => setSubscriberSearch(e.target.value)}
              placeholder="Search workspace, email, or tenant ID..."
              aria-label="Search Retriever subscribers"
            />
          </label>
          <div className={styles.filterChips} role="group" aria-label="Filter subscribers by status">
            {(['all', 'paid', 'trial', 'expired'] as const).map((statusKey) => (
              <button
                key={statusKey}
                type="button"
                aria-pressed={subscriberFilter === statusKey}
                onClick={() => setSubscriberFilter(statusKey)}
                className={`${styles.filterChip} ${subscriberFilter === statusKey ? styles.filterChipActive : ''}`}
              >
                {statusKey === 'all'
                  ? 'All'
                  : statusKey === 'paid'
                  ? 'Paid'
                  : statusKey === 'trial'
                  ? 'Trial'
                  : 'Expired'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filteredSubscribers.length === 0 ? (
        <div className={styles.emptyState}>
          <Zap size={48} className={styles.emptyIcon} aria-hidden="true" />
          <h3 className={styles.emptyTitle}>
            {subscribers.length === 0 ? 'No Retriever Subscribers Yet' : 'No Matching Subscribers'}
          </h3>
          <p className={styles.emptySubtitle}>
            {subscribers.length === 0
              ? 'Workspaces and paying subscribers from /rag and /rag/app will automatically appear here.'
              : 'Try clearing your search or switching the status filter.'}
          </p>
        </div>
      ) : (
        <div className={styles.cardListStack}>
          {filteredSubscribers.map((sub) => {
            const isPaid = sub.isPaidSubscription;
            const isExp = sub.isExpired;
            const tierLower = (sub.planTier || '').toLowerCase();
            const tierBorderClass =
              tierLower === 'business'
                ? styles.tierBorderBusiness
                : tierLower === 'pro'
                ? styles.tierBorderPro
                : styles.tierBorderStarter;
            const tierPillClass =
              tierLower === 'business'
                ? styles.pillInfo
                : tierLower === 'pro'
                ? styles.pillSuccess
                : styles.pillDraft;
            const rawLimit = Number(sub.monthlyTokenLimit);
            const hasValidLimit = Number.isFinite(rawLimit) && rawLimit > 0;
            const limit = hasValidLimit ? rawLimit : 1;
            const used = Math.max(Number(sub.tokensUsedThisMonth) || 0, 0);
            const pct = hasValidLimit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
            const trialDays = Math.max(0, Number(sub.trialDaysRemaining) || 0);
            const joinedDate = sub.createdAt ? new Date(sub.createdAt) : null;
            const joinedLabel =
              joinedDate && !Number.isNaN(joinedDate.getTime())
                ? joinedDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
                : 'Unknown';

            return (
              <div
                key={sub.id || sub.tenantId}
                className={`${styles.clientCard} ${tierBorderClass}`}
              >
                <div className={styles.cardHeader}>
                  <div>
                    <div className={styles.cardTitleRow}>
                      <span className={styles.cardTitleText}>{sub.workspaceName}</span>
                      <span className={tierPillClass} style={{ textTransform: 'uppercase' }}>
                        {sub.planTier}
                      </span>
                      <span className={isExp ? styles.pillDanger : isPaid ? styles.pillSuccess : styles.pillDraft}>
                        {isExp
                          ? 'Expired / Cancelled'
                          : isPaid
                          ? 'Paid Active'
                          : `${trialDays}d Trial Remaining`}
                      </span>
                    </div>
                    <div className={styles.cardSubMeta}>
                      Owner: <strong>{sub.ownerEmail}</strong> • Tenant:{' '}
                      <code style={{ overflowWrap: 'anywhere' }}>{sub.tenantId}</code>
                    </div>
                  </div>

                  <a
                    href="https://admin.rag.prateeq.in"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${styles.secondaryBtn} ${styles.compactActionBtn}`}
                  >
                    <Zap size={13} aria-hidden="true" />
                    <span>Open Retriever Admin</span>
                  </a>
                </div>

                <div className={styles.metricsGrid}>
                  <div className={styles.metricBox}>
                    <span className={styles.metricLabel}>MONTHLY TOKENS ({pct}%)</span>
                    <strong>{used.toLocaleString()}</strong> / {hasValidLimit ? limit.toLocaleString() : '—'}
                    <div className={styles.tokenProgressWrap} aria-hidden="true">
                      <div
                        className={`${styles.tokenProgressFill} ${pct >= 85 ? styles.tokenProgressFillWarn : ''}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <div className={styles.metricBox}>
                    <span className={styles.metricLabel}>RAZORPAY SUB ID</span>
                    <span className={styles.monoValue}>{sub.razorpaySubscriptionId || 'None (Free Trial)'}</span>
                  </div>
                  <div className={styles.metricBox}>
                    <span className={styles.metricLabel}>API KEY PROVISIONED</span>
                    <span className={sub.hasApiKey ? styles.statusTextSuccess : styles.statusTextDraft}>
                      {sub.hasApiKey ? '✓ Stored (ret_live_...)' : 'Pending Minting'}
                    </span>
                  </div>
                  <div className={styles.metricBox}>
                    <span className={styles.metricLabel}>JOINED</span>
                    <span>{joinedLabel}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
