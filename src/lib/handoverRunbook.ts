import type { ClientScope, ServiceRegistryEntry } from '@/lib/clientOrder';

export const ACCESS_STATUS_LABELS: Record<ServiceRegistryEntry['access_status'], string> = {
  client_owned: 'Client Owned',
  shared_collaborator: 'Shared Collaborator',
  pending_transfer: 'Pending Transfer',
};

export const GO_LIVE_LABELS: Record<string, string> = {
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
