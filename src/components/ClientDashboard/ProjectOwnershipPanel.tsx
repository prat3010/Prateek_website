'use client';

import React from 'react';
import { Cpu, Download, FolderArchive, Network, ShieldCheck, Wrench } from 'lucide-react';
import type { ClientScope, InvoiceEntity, ServiceRegistryEntry } from '@/lib/clientOrder';
import {
  ACCESS_STATUS_LABELS,
  GO_LIVE_LABELS,
  buildHandoverBundleFiles,
  buildHandoverRunbook,
} from '@/lib/handoverRunbook';
import { buildZipArchive } from '@/lib/zipBuilder';
import styles from './ProjectOwnershipPanel.module.css';

const ACCESS_STATUS_CLASS: Record<ServiceRegistryEntry['access_status'], string> = {
  client_owned: styles.accessClientOwned,
  shared_collaborator: styles.accessShared,
  pending_transfer: styles.accessPending,
};

interface ProjectOwnershipPanelProps {
  scope: ClientScope;
  invoices?: InvoiceEntity[];
}

export function ProjectOwnershipPanel({ scope, invoices = [] }: ProjectOwnershipPanelProps) {
  const decisions = scope.architecture_decisions ?? [];
  const registry = scope.service_registry ?? [];
  const pack = scope.handover_pack ?? {};
  const envNames = (pack.env_var_names ?? []).filter((name) => typeof name === 'string' && name.trim());
  const goLiveEntries = Object.keys(GO_LIVE_LABELS).map((key) => ({
    key,
    label: GO_LIVE_LABELS[key],
    done: Boolean(pack.go_live_checklist?.[key]),
  }));
  const hasGoLiveProgress = goLiveEntries.some((entry) => entry.done);
  const hasHandoverContent =
    envNames.length > 0 ||
    Boolean(pack.rotation_notes || pack.warranty_ends_at) ||
    hasGoLiveProgress;

  const handleDownloadRunbook = () => {
    const blob = new Blob([buildHandoverRunbook(scope)], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `handover-runbook-${scope.scope_code}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadBundleZip = () => {
    const entries = buildHandoverBundleFiles(scope, invoices);
    const zipBytes = buildZipArchive(entries);
    const copy = new Uint8Array(zipBytes.byteLength);
    copy.set(zipBytes);
    const blob = new Blob([copy.buffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `handover-bundle-${scope.scope_code}.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const canExportRunbook =
    hasHandoverContent ||
    decisions.length > 0 ||
    registry.length > 0 ||
    scope.delivery_stage === 'live' ||
    Boolean(scope.is_fully_paid);

  return (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <span className={styles.panelHeading}>
          <Cpu size={15} aria-hidden="true" /> Architecture &amp; Ownership
        </span>
        <div className={styles.exportBtnGroup}>
          <button
            type="button"
            className={styles.runbookBtn}
            onClick={handleDownloadRunbook}
            disabled={!canExportRunbook}
          >
            <Download size={13} aria-hidden="true" /> Download Handover Runbook (.md)
          </button>
          <button
            type="button"
            className={styles.bundleZipBtn}
            onClick={handleDownloadBundleZip}
            disabled={!canExportRunbook}
          >
            <FolderArchive size={13} aria-hidden="true" /> Handover Bundle (.zip)
          </button>
        </div>
      </div>

      <section className={styles.section} aria-label="Developer architecture decisions">
        <h4 className={styles.sectionHeading}>
          <Network size={14} aria-hidden="true" /> Developer Architecture Decisions
        </h4>
        {decisions.length === 0 ? (
          <p className={styles.emptyNote}>Architecture blueprint will be published here once sprint starts.</p>
        ) : (
          <ul className={styles.decisionList}>
            {decisions.map((decision, index) => (
              <li key={`${decision.layer}-${index}`} className={styles.decisionCard}>
                <div className={styles.decisionTopRow}>
                  <span className={styles.decisionLayer}>{decision.layer}</span>
                  <span className={styles.decisionCost}>{decision.est_monthly_cost}</span>
                </div>
                <span className={styles.decisionChoice}>{decision.choice}</span>
                <p className={styles.decisionRationale}>{decision.rationale}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.section} aria-label="Service and ownership registry">
        <h4 className={styles.sectionHeading}>
          <ShieldCheck size={14} aria-hidden="true" /> Service &amp; Ownership Registry
        </h4>
        {registry.length === 0 ? (
          <p className={styles.emptyNote}>Service ownership registry will appear here once accounts are provisioned.</p>
        ) : (
          <ul className={styles.registryList}>
            {registry.map((entry, index) => (
              <li key={`${entry.service}-${index}`} className={styles.registryRow}>
                <div className={styles.registryIdentity}>
                  <span className={styles.registryService}>{entry.service}</span>
                  <span className={styles.registryProvider}>{entry.provider}</span>
                </div>
                <div className={styles.registryMeta}>
                  <span className={styles.registryOwner}>{entry.owner_email}</span>
                  <span className={styles.registryPlan}>{entry.plan_tier}</span>
                </div>
                <span className={`${styles.accessBadge} ${ACCESS_STATUS_CLASS[entry.access_status] ?? styles.accessPending}`}>
                  {ACCESS_STATUS_LABELS[entry.access_status] ?? entry.access_status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.section} aria-label="Clean exit handover pack">
        <h4 className={styles.sectionHeading}>
          <Wrench size={14} aria-hidden="true" /> Clean Exit &amp; Handover Pack
        </h4>
        {!hasHandoverContent ? (
          <p className={styles.emptyNote}>Handover pack is published when the project moves to staging.</p>
        ) : (
          <div className={styles.handoverBody}>
            {envNames.length > 0 && (
              <div className={styles.handoverRow}>
                <span className={styles.handoverLabel}>Environment variables (names only)</span>
                <ul className={styles.envNameList}>
                  {envNames.map((name) => (
                    <li key={name} className={styles.envNameChip}>
                      <code>{name}</code>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {pack.rotation_notes && (
              <div className={styles.handoverRow}>
                <span className={styles.handoverLabel}>Rotation notes</span>
                <p className={styles.handoverNote}>{pack.rotation_notes}</p>
              </div>
            )}
            {pack.warranty_ends_at && (
              <div className={styles.handoverRow}>
                <span className={styles.handoverLabel}>Warranty ends</span>
                <p className={styles.handoverNote}>{pack.warranty_ends_at}</p>
              </div>
            )}
            {hasGoLiveProgress && (
              <div className={styles.handoverRow}>
                <span className={styles.handoverLabel}>Go-live checklist</span>
                <ul className={styles.goLiveList}>
                  {goLiveEntries.map((entry) => (
                    <li
                      key={entry.key}
                      className={`${styles.goLiveItem} ${entry.done ? styles.goLiveDone : styles.goLivePending}`}
                    >
                      <span aria-hidden="true">{entry.done ? '✓' : '—'}</span>
                      {entry.label}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
