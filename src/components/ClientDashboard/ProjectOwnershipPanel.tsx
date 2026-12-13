'use client';

import React from 'react';
import { Cpu, Download, Network, ShieldCheck, Wrench } from 'lucide-react';
import type { ClientScope, ServiceRegistryEntry } from '@/lib/clientOrder';
import styles from './ProjectOwnershipPanel.module.css';

const ACCESS_STATUS_LABELS: Record<ServiceRegistryEntry['access_status'], string> = {
  client_owned: 'Client Owned',
  shared_collaborator: 'Shared Collaborator',
  pending_transfer: 'Pending Transfer',
};

const ACCESS_STATUS_CLASS: Record<ServiceRegistryEntry['access_status'], string> = {
  client_owned: styles.accessClientOwned,
  shared_collaborator: styles.accessShared,
  pending_transfer: styles.accessPending,
};

const GO_LIVE_LABELS: Record<string, string> = {
  ssl_active: 'SSL certificate active',
  mx_preserved: 'Email MX records preserved',
  webhooks_live: 'Payment webhooks live',
  analytics_verified: 'Analytics verified',
  ownership_confirmed: 'Service ownership confirmed',
};

/**
 * Client-side Markdown export of the handover pack. Env vars are rendered as
 * names only; secret values are never stored or printed.
 */
export function buildHandoverRunbook(scope: ClientScope): string {
  const decisions = scope.architecture_decisions ?? [];
  const registry = scope.service_registry ?? [];
  const pack = scope.handover_pack ?? {};
  const goLive = pack.go_live_checklist ?? {};

  const lines: string[] = [
    `# Handover Runbook — ${scope.company_name || 'Client Project'} (#${scope.scope_code})`,
    '',
    `Generated ${new Date().toISOString().slice(0, 10)}. Environment variables are listed by name only; no secret values are included.`,
    '',
    '## Architecture Decisions',
  ];

  if (decisions.length === 0) {
    lines.push('_Architecture blueprint will be published here once the sprint starts._');
  } else {
    decisions.forEach((decision) => {
      lines.push(`- **${decision.layer} — ${decision.choice}**: ${decision.rationale} (${decision.est_monthly_cost})`);
    });
  }

  lines.push('', '## Service & Ownership Registry');
  if (registry.length === 0) {
    lines.push('_Service ownership registry will be published here._');
  } else {
    registry.forEach((entry) => {
      lines.push(
        `- **${entry.service}** — ${entry.provider} · owner ${entry.owner_email} · ${entry.plan_tier} · ${
          ACCESS_STATUS_LABELS[entry.access_status] ?? entry.access_status
        }`
      );
    });
  }

  lines.push('', '## Environment Variables (names only)');
  const envNames = (pack.env_var_names ?? []).filter((name) => typeof name === 'string' && name.trim());
  if (envNames.length === 0) {
    lines.push('_No environment variables were recorded for this project._');
  } else {
    envNames.forEach((name) => lines.push(`- \`${name}\``));
  }

  lines.push('', '## Rotation Notes');
  lines.push(pack.rotation_notes?.trim() || '_No rotation notes recorded._');

  lines.push('', '## Warranty');
  lines.push(pack.warranty_ends_at ? `Warranty ends ${pack.warranty_ends_at}.` : '_No warranty end date recorded._');

  lines.push('', '## Go-Live Checklist');
  const goLiveKeys = Object.keys(GO_LIVE_LABELS);
  if (goLiveKeys.every((key) => !goLive[key])) {
    lines.push('_Go-live checklist has not been recorded yet._');
  } else {
    goLiveKeys.forEach((key) => lines.push(`- [${goLive[key] ? 'x' : ' '}] ${GO_LIVE_LABELS[key]}`));
  }

  lines.push('', '## Exit Path', 'Every account above is owned by the client email listed. The developer holds collaborator access only.');
  return lines.join('\n');
}

interface ProjectOwnershipPanelProps {
  scope: ClientScope;
}

export function ProjectOwnershipPanel({ scope }: ProjectOwnershipPanelProps) {
  const decisions = scope.architecture_decisions ?? [];
  const registry = scope.service_registry ?? [];
  const pack = scope.handover_pack ?? {};
  const envNames = (pack.env_var_names ?? []).filter((name) => typeof name === 'string' && name.trim());
  const hasHandoverContent = envNames.length > 0 || Boolean(pack.rotation_notes || pack.warranty_ends_at);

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

  return (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <span className={styles.panelHeading}>
          <Cpu size={15} aria-hidden="true" /> Architecture &amp; Ownership
        </span>
        <button
          type="button"
          className={styles.runbookBtn}
          onClick={handleDownloadRunbook}
          disabled={!hasHandoverContent && decisions.length === 0 && registry.length === 0}
        >
          <Download size={13} aria-hidden="true" /> Download Handover Runbook (.md)
        </button>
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
          </div>
        )}
      </section>
    </div>
  );
}
