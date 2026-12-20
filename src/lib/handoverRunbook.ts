import type { ClientScope, InvoiceEntity, ServiceRegistryEntry } from '@/lib/clientOrder';
import type { ZipEntryInput } from '@/lib/zipBuilder';
import { escapeHtml } from '@/utils/sanitize';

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

  if (scope.discovery?.mode === 'fde') {
    const d = scope.discovery;
    lines.push('', '## Diagnosis & Confirmed Brief');
    lines.push(`- **Phase:** ${d.phase}`);
    lines.push(`- **Status:** ${d.status}`);
    if (scope.parent_scope_id) lines.push(`- **Parent Diagnosis Scope ID:** ${scope.parent_scope_id}`);
    if (d.pilot_scope_code) lines.push(`- **Linked Pilot Scope:** ${d.pilot_scope_code}`);
    if (d.problem_statement) lines.push('', `**Problem:** ${d.problem_statement}`);
    if (d.current_workflow) lines.push('', `**Current Workflow:** ${d.current_workflow}`);
    if (d.diagnosis_summary) lines.push('', `**Diagnosis Summary:** ${d.diagnosis_summary}`);
    if (d.root_cause) lines.push('', `**Root Cause:** ${d.root_cause}`);
    if (d.pilot_recommendation?.summary) {
      lines.push('', `**Pilot Recommendation (${d.pilot_recommendation.decision}):** ${d.pilot_recommendation.summary}`);
    }
    if (d.success_metrics.length > 0) {
      lines.push('', '**Success Metrics:**');
      d.success_metrics.forEach((m) => lines.push(`- ${m.metric}: ${m.baseline} → ${m.target}`));
    }

    lines.push('', '## Systems & Access (no secrets)');
    if (d.systems.length === 0) {
      lines.push('_No external systems recorded._');
    } else {
      d.systems.forEach((sys) => {
        lines.push(
          `- **${sys.name}** (${sys.kind}) — owner: ${sys.owner || 'TBD'} · status: ${sys.access_status} · integration: ${sys.integration}${sys.notes ? ` · ${sys.notes}` : ''}`
        );
      });
    }
  }

  return lines.join('\n');
}

function csvCell(value: unknown): string {
  const str = String(value ?? '').replace(/"/g, '""');
  return `"${str}"`;
}

/**
 * Generates the 4 self-contained files for the client's Handover & Closeout Bundle (.zip).
 * Strictly omits secret values (only env_var_names are included).
 */
export function buildHandoverBundleFiles(
  scope: ClientScope,
  invoices: InvoiceEntity[] = []
): ZipEntryInput[] {
  const code = scope.scope_code || 'PROJECT';
  const scopeInvoices = invoices.filter((inv) => !scope.id || !inv.scope_id || inv.scope_id === scope.id);

  // 1. Markdown runbook
  const runbookMd = buildHandoverRunbook(scope);

  // 2. Structured architecture & ownership JSON (env var names only)
  const pack = scope.handover_pack ?? {};
  const architectureJson = JSON.stringify(
    {
      scopeCode: scope.scope_code,
      companyName: scope.company_name,
      baseEngine: scope.base_engine,
      features: scope.features,
      deliveryStage: scope.delivery_stage || 'architecture',
      sowHash: scope.sow_hash || null,
      signedAt: scope.signed_at || null,
      deliverables: scope.deliverables || {},
      architectureDecisions: scope.architecture_decisions ?? [],
      serviceRegistry: scope.service_registry ?? [],
      discovery: scope.discovery ?? null,
      parent_scope_id: scope.parent_scope_id ?? null,
      handoverPack: {
        envVarNames: (pack.env_var_names ?? []).filter((n) => typeof n === 'string' && n.trim()),
        rotationNotes: pack.rotation_notes || '',
        warrantyEndsAt: pack.warranty_ends_at || null,
        goLiveChecklist: pack.go_live_checklist ?? {},
      },
      generatedAt: new Date().toISOString(),
    },
    null,
    2
  );

  // 3. Invoices CSV
  const csvRows = [
    ['Invoice #', 'Milestone', 'Currency', 'Amount', 'Status', 'Issue Date'].map(csvCell).join(','),
    ...scopeInvoices.map((inv) =>
      [
        inv.invoice_number,
        inv.milestone_name,
        inv.currency,
        inv.amount,
        inv.payment_status,
        inv.issue_date || inv.created_at,
      ]
        .map(csvCell)
        .join(',')
    ),
  ];

  // 4. Printable HTML Closeout Certificate
  const companyEscaped = escapeHtml(scope.company_name || 'Client Project');
  const codeEscaped = escapeHtml(code);
  const engineEscaped = escapeHtml(scope.base_engine || 'Custom Architecture');
  const sowHashEscaped = escapeHtml(scope.sow_hash || 'Pending signature');
  const warrantyEscaped = escapeHtml(pack.warranty_ends_at || '30-Day Post-Launch Warranty');
  const delivLinks = [
    { label: 'Production URL', url: scope.deliverables?.production_url },
    { label: 'Staging URL', url: scope.deliverables?.staging_url },
    { label: 'GitHub Repository', url: scope.deliverables?.github_repo },
    { label: 'Figma Design System', url: scope.deliverables?.figma_url },
  ].filter((d): d is { label: string; url: string } => Boolean(d.url && d.url.trim()));

  const closeoutHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Closeout Certificate — ${companyEscaped} (#${codeEscaped})</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #1e293b; max-width: 780px; margin: 40px auto; padding: 0 24px; line-height: 1.6; }
    h1 { font-size: 24px; margin-bottom: 4px; }
    .meta { color: #475569; font-size: 13px; margin-bottom: 24px; }
    .card { border: 1px solid #cbd5e1; border-radius: 10px; padding: 16px 20px; margin-bottom: 16px; }
    h2 { font-size: 15px; margin-top: 0; text-transform: uppercase; letter-spacing: 0.04em; color: #334155; }
    code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; font-size: 12px; }
    ul { margin: 8px 0 0; padding-left: 20px; }
  </style>
</head>
<body>
  <h1>Project Handover &amp; Ownership Certificate</h1>
  <div class="meta">${companyEscaped} &bull; Scope <code>#${codeEscaped}</code> &bull; Generated ${new Date().toISOString().slice(0, 10)}</div>
  <div class="card">
    <h2>Baseline &amp; Verification</h2>
    <p><strong>Architecture Engine:</strong> ${engineEscaped}<br/>
    <strong>SOW Hash:</strong> <code>${sowHashEscaped}</code><br/>
    <strong>Warranty Coverage:</strong> ${warrantyEscaped}</p>
  </div>
  <div class="card">
    <h2>Deliverables</h2>
    ${delivLinks.length ? `<ul>${delivLinks.map((d) => `<li><strong>${escapeHtml(d.label)}:</strong> <a href="${escapeHtml(d.url)}">${escapeHtml(d.url)}</a></li>`).join('')}</ul>` : '<p>No external deliverable URLs recorded.</p>'}
  </div>
  <div class="card">
    <h2>100% Ownership Statement</h2>
    <p>All infrastructure accounts, domains, repositories, and environment secrets referenced in the accompanying runbook are client-owned. No vendor lock-in applies.</p>
  </div>
</body>
</html>`;

  return [
    { name: `handover-runbook-${code}.md`, content: runbookMd },
    { name: `architecture-and-registry-${code}.json`, content: architectureJson },
    { name: `invoices-ledger-${code}.csv`, content: csvRows.join('\n') },
    { name: `closeout-certificate-${code}.html`, content: closeoutHtml },
  ];
}
