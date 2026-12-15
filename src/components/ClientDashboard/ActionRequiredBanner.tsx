'use client';

import React from 'react';
import { AlertTriangle, ArrowRight, BellRing, CheckCircle2, RefreshCw } from 'lucide-react';
import type { DashboardActionItem } from '@/lib/dashboardNextSteps';
import styles from '@/app/dashboard/dashboard.module.css';

interface ActionRequiredBannerProps {
  items: DashboardActionItem[];
  onTriggerAction: (item: DashboardActionItem) => void;
  refreshingScopeCode?: string | null;
}

export function ActionRequiredBanner({
  items,
  onTriggerAction,
  refreshingScopeCode = null,
}: ActionRequiredBannerProps) {
  if (!items || items.length === 0) return null;

  const primary = items[0];
  const secondary = items.slice(1, 3);
  const isRefreshing =
    primary.actionType === 'refresh_quote' &&
    Boolean(primary.scopeCode) &&
    refreshingScopeCode === primary.scopeCode;

  const severityClass =
    primary.severity === 'urgent'
      ? styles.actionBannerUrgent
      : primary.severity === 'action'
      ? styles.actionBannerActive
      : styles.actionBannerInfo;

  return (
    <section
      className={`${styles.actionBanner} ${severityClass}`}
      aria-label="Recommended next step"
    >
      <div className={styles.actionBannerMain}>
        <div className={styles.actionBannerIconWrap} aria-hidden="true">
          {primary.severity === 'urgent' ? (
            <AlertTriangle size={18} />
          ) : primary.severity === 'action' ? (
            <BellRing size={18} />
          ) : (
            <CheckCircle2 size={18} />
          )}
        </div>
        <div className={styles.actionBannerCopy}>
          <span className={styles.actionBannerKicker}>
            {primary.severity === 'urgent'
              ? 'Action Required'
              : primary.severity === 'action'
              ? 'Your Next Step'
              : 'Recommended'}
          </span>
          <strong className={styles.actionBannerTitle}>{primary.title}</strong>
          <p className={styles.actionBannerDesc}>{primary.description}</p>
        </div>
      </div>

      <div className={styles.actionBannerActions}>
        {secondary.map((item) => (
          <button
            key={item.id}
            type="button"
            className={styles.actionBannerSecondaryBtn}
            onClick={() => onTriggerAction(item)}
            disabled={
              item.actionType === 'refresh_quote' && refreshingScopeCode === item.scopeCode
            }
          >
            <span>{item.ctaLabel}</span>
          </button>
        ))}

        <button
          type="button"
          className={styles.actionBannerPrimaryBtn}
          onClick={() => onTriggerAction(primary)}
          disabled={isRefreshing}
        >
          {isRefreshing ? (
            <>
              <RefreshCw size={14} className={styles.spinning} aria-hidden="true" />
              <span>Requesting...</span>
            </>
          ) : (
            <>
              <span>{primary.ctaLabel}</span>
              <ArrowRight size={14} aria-hidden="true" />
            </>
          )}
        </button>
      </div>
    </section>
  );
}
