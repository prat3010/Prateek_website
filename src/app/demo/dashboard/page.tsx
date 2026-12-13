import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock3,
  Cpu,
  Eye,
  FileText,
  FolderUp,
  Layers,
  Lock,
  MessageSquare,
  Monitor,
  Network,
  Receipt,
  ShieldCheck,
  Smartphone,
  Wrench,
} from 'lucide-react';
import { formatMoney } from '@/lib/pricing';
import styles from './demo.module.css';

export const metadata: Metadata = {
  title: 'Client Dashboard Demo — Sample Async Project Workspace | Prateeq Sharma',
  description:
    'Explore a read-only sample of the client dashboard: project scope, milestone stages, invoices, project messages, and files. Synthetic data only. No login required.',
  alternates: {
    canonical: '/demo/dashboard',
  },
  openGraph: {
    title: 'Client Dashboard Demo — Sample Async Project Workspace',
    description:
      'A read-only sample workspace showing scopes, milestones, invoices, messages, and files. Synthetic data only.',
    url: 'https://prateeq.in/demo/dashboard',
    siteName: 'Prateeq Sharma Portfolio',
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Client Dashboard Demo — Sample Async Project Workspace',
    description:
      'See how a real client project is tracked: scope, milestones, invoices, messages, and files. Synthetic data only.',
  },
};

const MILESTONES = [
  {
    label: 'Scope signed',
    detail: 'SOW frozen · DEMO-4821',
    state: 'done' as const,
    date: 'May 12',
  },
  {
    label: 'Deposit settled',
    detail: '50% · webhook-confirmed',
    state: 'done' as const,
    date: 'May 13',
  },
  {
    label: 'Architecture approved',
    detail: 'Async kickoff brief + data model',
    state: 'done' as const,
    date: 'May 20',
  },
  {
    label: 'Staging build',
    detail: 'Beta milestone settled · review live',
    state: 'active' as const,
    date: 'Jun 03',
  },
  {
    label: 'Final QA & handover',
    detail: 'Balance settles before production cutover',
    state: 'upcoming' as const,
    date: 'Jun 18',
  },
];

const MESSAGES = [
  {
    from: 'operator' as const,
    name: 'Prateeq',
    date: 'Jun 03, 09:12',
    body: 'Staging is live. The analytics dashboard, CSV import, and role guard are all deployed. Please review the two flows in the checklist and reply here with any blockers.',
  },
  {
    from: 'client' as const,
    name: 'Lena',
    date: 'Jun 03, 17:40',
    body: 'Looks good. One question: can we add a CSV export on the reports table before final? If it is a change order, send the estimate here.',
  },
  {
    from: 'operator' as const,
    name: 'Prateeq',
    date: 'Jun 04, 08:05',
    body: 'Yes. Logged as CO-014 with a 2-day estimate. The change order is attached to this scope and will appear in your ledger for approval. Nothing else is blocked.',
  },
];

const FILES = [
  { name: 'brand-guidelines.pdf', meta: '4.2 MB · PDF · uploaded by client', date: 'May 14' },
  { name: 'staging-screenshot.png', meta: '1.8 MB · PNG · uploaded by operator', date: 'Jun 03' },
  { name: 'sow_demo-4821.pdf', meta: '320 KB · signed statement of work', date: 'May 12' },
];

const INVOICES = [
  {
    number: 'INV-DEMO-001',
    milestone: 'Deposit (50%)',
    amount: formatMoney(225000, 'INR'),
    status: 'Paid',
    paid: true,
    date: 'May 13',
  },
  {
    number: 'INV-DEMO-002',
    milestone: 'Final balance (50%)',
    amount: formatMoney(225000, 'INR'),
    status: 'Pending',
    paid: false,
    date: 'Due after QA',
  },
];

const ARCHITECTURE_DECISIONS = [
  {
    layer: 'Frontend & Hosting',
    choice: 'Next.js 16 on Vercel',
    rationale: 'Server Components and edge caching keep analytics views sub-second with zero server ops.',
    est_monthly_cost: `${formatMoney(0, 'USD')}–${formatMoney(20, 'USD')}/mo direct to Vercel`,
  },
  {
    layer: 'Database & Auth',
    choice: 'Supabase PostgreSQL + Row-Level Security',
    rationale: 'Enforces tenant isolation in Postgres and gives you standard SQL portability.',
    est_monthly_cost: `${formatMoney(0, 'USD')}–${formatMoney(25, 'USD')}/mo direct to Supabase`,
  },
  {
    layer: 'Transactional Email',
    choice: 'Resend (DKIM/SPF verified)',
    rationale: 'Delivers scheduled CSV digests and alerts from your own domain without inbox spam.',
    est_monthly_cost: `${formatMoney(0, 'USD')}/mo on free tier`,
  },
  {
    layer: 'Payments & Escrow',
    choice: 'Razorpay / Wise Settlement',
    rationale: 'Webhook-verified milestone invoices with automated GST/export receipt generation.',
    est_monthly_cost: 'Standard gateway fee per transaction',
  },
];

const SERVICE_REGISTRY = [
  {
    service: 'Domain & DNS',
    provider: 'Cloudflare',
    owner_email: 'lena@lumenlabs.example',
    plan_tier: 'Free DNS',
    access_status: 'Client Owned' as const,
  },
  {
    service: 'GitHub Repository',
    provider: 'GitHub',
    owner_email: 'lena@lumenlabs.example',
    plan_tier: 'Team Free',
    access_status: 'Client Owned' as const,
  },
  {
    service: 'Hosting',
    provider: 'Vercel',
    owner_email: 'lena@lumenlabs.example',
    plan_tier: 'Pro',
    access_status: 'Shared Collaborator' as const,
  },
  {
    service: 'Database & Auth',
    provider: 'Supabase',
    owner_email: 'lena@lumenlabs.example',
    plan_tier: 'Pro',
    access_status: 'Shared Collaborator' as const,
  },
];

const HANDOVER_PACK = {
  env_var_names: [
    'NEXT_PUBLIC_SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'RESEND_API_KEY',
    'RAZORPAY_KEY_SECRET',
  ],
  rotation_notes:
    'Rotate keys inside Vercel Project Settings -> Environment Variables and revoke previous collaborator tokens in Supabase/Resend.',
  warranty_ends_at: '2026-07-18 (30-day post-launch warranty)',
  go_live_checklist: [
    { key: 'ssl_active', label: 'SSL / TLS certificate active', done: true },
    { key: 'mx_preserved', label: 'MX & SPF mail records preserved', done: true },
    { key: 'webhooks_live', label: 'Payment & digest webhooks live', done: true },
    { key: 'analytics_verified', label: 'Telemetry & error checks verified', done: false },
    { key: 'ownership_confirmed', label: 'Client Day-1 ownership confirmed', done: true },
  ],
  care_log_summary: {
    last_backup_check: 'Jun 02 · Daily snapshot verified',
    last_dependency_audit: 'Jun 01 · 0 high/critical CVEs',
    uptime_note: '99.98% 30-day staging & preview availability',
  },
};

const BUILD_LOGS = [
  {
    date: 'Jun 03',
    type: 'Staging Drop',
    title: 'CSV import, RBAC guard, and scheduled digest deployed to staging',
    detail: 'All 42 Vitest specs green; staging preview ready for async QA review.',
  },
  {
    date: 'May 27',
    type: 'Milestone',
    title: 'PostgreSQL RLS policies & audit log tables migrated',
    detail: 'Verified cross-tenant isolation and zero-secret environment variable hygiene.',
  },
  {
    date: 'May 20',
    type: 'Architecture',
    title: 'Architecture blueprint approved & GitHub repo transferred to Lumen Labs',
    detail: 'Day-1 ownership confirmed under lena@lumenlabs.example.',
  },
];

const QA_REVISIONS = [
  {
    id: 'QA-01',
    round: 1,
    area: 'Reports Table',
    description: 'Freeze the date column horizontally when scrolling wide CSV exports on mobile.',
    status: 'verified' as const,
    note: 'Client verified on iPhone Safari & Desktop.',
  },
  {
    id: 'QA-02',
    round: 2,
    area: 'Role Guard',
    description: 'Show a clear read-only badge for Analyst accounts on the export settings panel.',
    status: 'fixed' as const,
    note: 'Deployed to staging build #48 — awaiting final client verify.',
  },
  {
    id: 'QA-03',
    round: 3,
    area: 'Weekly Digest',
    description: 'Include total row count summary in Friday digest subject line.',
    status: 'open' as const,
    note: 'Queued in current staging QA pass.',
  },
];

export default function DemoDashboardPage() {
  return (
    <div className={styles.shell}>
      <div className={styles.container}>
        <div className={styles.topNav}>
          <Link href="/" className={styles.backLink}>
            <ArrowLeft size={15} /> Back to portfolio
          </Link>
          <span className={styles.demoPill}>
            <Lock size={13} /> Sample Client Workspace (Read-Only Demo)
          </span>
        </div>

        <div className={styles.sampleBanner} role="note">
          <strong>Sample Client Workspace (Read-Only Demo).</strong> Every name, project, invoice, and message on this page is
          synthetic. No real client data is shown, and no action here writes to the database.
        </div>

        <header className={styles.header}>
          <div className={styles.userInfo}>
            <div className={styles.avatar} aria-hidden="true">
              LO
            </div>
            <div>
              <h1 className={styles.userName}>Lena Ortiz</h1>
              <span className={styles.userEmail}>lena@lumenlabs.example · Lumen Labs</span>
            </div>
          </div>
          <div className={styles.headerActions}>
            <Link href="/login?redirect_to=/dashboard" className="comic-btn comic-btn-blue">
              Open My Real Dashboard <ArrowRight size={15} />
            </Link>
          </div>
        </header>

        <div className={styles.metricGrid}>
          <div className={styles.metricCard}>
            <Layers size={18} className={styles.metricIcon} />
            <span className={styles.metricLabel}>Active scopes</span>
            <strong className={styles.metricValue}>1</strong>
          </div>
          <div className={styles.metricCard}>
            <CheckCircle2 size={18} className={styles.metricIcon} />
            <span className={styles.metricLabel}>Milestones settled</span>
            <strong className={styles.metricValue}>3 of 5</strong>
          </div>
          <div className={styles.metricCard}>
            <Receipt size={18} className={styles.metricIcon} />
            <span className={styles.metricLabel}>Deposit paid</span>
            <strong className={styles.metricValue}>{formatMoney(225000, 'INR')}</strong>
          </div>
          <div className={styles.metricCard}>
            <Clock3 size={18} className={styles.metricIcon} />
            <span className={styles.metricLabel}>Balance due</span>
            <strong className={styles.metricValue}>{formatMoney(225000, 'INR')}</strong>
          </div>
        </div>

        <div className={styles.mainGrid}>
          <section className={styles.projectCard} aria-labelledby="project-heading">
            <div className={styles.cardHeader}>
              <div>
                <span className={styles.scopeCode}>DEMO-4821</span>
                <h2 id="project-heading" className={styles.projectTitle}>
                  Lumen Labs Analytics MVP
                </h2>
              </div>
              <span className={styles.statusBadge}>Staging Review — Beta Paid</span>
            </div>

            <p className={styles.projectSummary}>
              A private analytics workspace with CSV import, role-based access, and a scheduled
              reporting digest. Fixed-scope build with a 50/50 milestone split.
            </p>

            <dl className={styles.detailGrid}>
              <div>
                <dt>Total</dt>
                <dd>{formatMoney(450000, 'INR')}</dd>
              </div>
              <div>
                <dt>Payment structure</dt>
                <dd>50 / 50</dd>
              </div>
              <div>
                <dt>Delivery stage</dt>
                <dd>Staging</dd>
              </div>
              <div>
                <dt>Target launch</dt>
                <dd>Jun 18</dd>
              </div>
            </dl>

            <div className={styles.featureRow}>
              {['CSV import', 'Role guard', 'Reporting digest', 'Audit log'].map((feature) => (
                <span key={feature} className={styles.featureChip}>
                  {feature}
                </span>
              ))}
            </div>

            <div className={styles.deliverables}>
              <div className={styles.deliverableItem}>
                <span>Staging preview</span>
                <span className={styles.sampleTag}>sample link</span>
              </div>
              <div className={styles.deliverableItem}>
                <span>GitHub repository</span>
                <span className={styles.sampleTag}>sample link</span>
              </div>
              <div className={styles.deliverableItem}>
                <span>Signed SOW PDF</span>
                <span className={styles.sampleTag}>sample file</span>
              </div>
            </div>
          </section>

          <aside className={styles.sideCard} aria-labelledby="milestones-heading">
            <h2 id="milestones-heading" className={styles.sideTitle}>
              Milestones
            </h2>
            <ol className={styles.timeline}>
              {MILESTONES.map((milestone) => (
                <li
                  key={milestone.label}
                  className={`${styles.timelineItem} ${
                    milestone.state === 'active'
                      ? styles.timelineActive
                      : milestone.state === 'done'
                        ? styles.timelineDone
                        : ''
                  }`}
                >
                  <span className={styles.timelineMarker} aria-hidden="true">
                    {milestone.state === 'done' ? <CheckCircle2 size={14} /> : <Circle size={14} />}
                  </span>
                  <div>
                    <div className={styles.timelineLabel}>{milestone.label}</div>
                    <div className={styles.timelineDetail}>{milestone.detail}</div>
                    <div className={styles.timelineDate}>{milestone.date}</div>
                  </div>
                </li>
              ))}
            </ol>
          </aside>
        </div>

        <div className={styles.lowerGrid}>
          <section className={styles.panel} aria-labelledby="invoices-heading">
            <div className={styles.panelHeader}>
              <h2 id="invoices-heading" className={styles.panelTitle}>
                <Receipt size={17} /> Invoices
              </h2>
              <span className={styles.sampleTag}>SAMPLE</span>
            </div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Invoice</th>
                    <th scope="col">Milestone</th>
                    <th scope="col">Amount</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {INVOICES.map((invoice) => (
                    <tr key={invoice.number}>
                      <td>
                        <span className={styles.invoiceNumber}>{invoice.number}</span>
                        <span className={styles.invoiceDate}>{invoice.date}</span>
                      </td>
                      <td>{invoice.milestone}</td>
                      <td className={styles.amount}>{invoice.amount}</td>
                      <td>
                        <span
                          className={`${styles.invoiceStatus} ${
                            invoice.paid ? styles.invoicePaid : styles.invoicePending
                          }`}
                        >
                          {invoice.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={styles.panelNote}>
              In a live workspace, paid flags only change after the signed Razorpay webhook settles
              the invoice. The browser never marks an invoice paid on its own.
            </p>
          </section>

          <section className={styles.panel} aria-labelledby="files-heading">
            <div className={styles.panelHeader}>
              <h2 id="files-heading" className={styles.panelTitle}>
                <FolderUp size={17} /> Project files
              </h2>
              <span className={styles.sampleTag}>SAMPLE</span>
            </div>
            <ul className={styles.fileList}>
              {FILES.map((file) => (
                <li key={file.name} className={styles.fileItem}>
                  <FileText size={16} className={styles.fileIcon} />
                  <div>
                    <div className={styles.fileName}>{file.name}</div>
                    <div className={styles.fileMeta}>
                      {file.meta} · {file.date}
                    </div>
                  </div>
                  <span className={styles.fileAction}>Preview</span>
                </li>
              ))}
            </ul>
            <p className={styles.panelNote}>
              Real files use private storage and short-lived signed links; the browser never receives
              a bucket key.
            </p>
          </section>
        </div>

        <section className={styles.panel} aria-labelledby="messages-heading">
          <div className={styles.panelHeader}>
            <h2 id="messages-heading" className={styles.panelTitle}>
              <MessageSquare size={17} /> Project messages
            </h2>
            <span className={styles.sampleTag}>SAMPLE</span>
          </div>
          <div className={styles.messageList}>
            {MESSAGES.map((message) => (
              <article
                key={`${message.name}-${message.date}`}
                className={`${styles.message} ${
                  message.from === 'client' ? styles.messageClient : styles.messageOperator
                }`}
              >
                <div className={styles.messageMeta}>
                  <strong>{message.name}</strong>
                  <span>{message.date}</span>
                </div>
                <p className={styles.messageBody}>{message.body}</p>
              </article>
            ))}
          </div>
          <div className={styles.composerPlaceholder}>
            <Lock size={14} /> Messaging is disabled in the sample. Sign in to use your own project
            thread.
          </div>
        </section>

        <section className={styles.panel} aria-labelledby="ownership-heading">
          <div className={styles.panelHeader}>
            <h2 id="ownership-heading" className={styles.panelTitle}>
              <Cpu size={17} /> Architecture Decisions, Ownership &amp; Clean-Exit Pack
            </h2>
            <span className={styles.sampleTag}>SAMPLE</span>
          </div>

          <div className={styles.ownershipSubgrid}>
            <div>
              <h3 className={styles.subPanelTitle}>
                <Network size={14} /> Developer Architecture Decisions
              </h3>
              <ul className={styles.decisionGrid}>
                {ARCHITECTURE_DECISIONS.map((item) => (
                  <li key={item.layer} className={styles.decisionCard}>
                    <div className={styles.decisionTop}>
                      <span className={styles.decisionLayer}>{item.layer}</span>
                      <span className={styles.decisionCost}>{item.est_monthly_cost}</span>
                    </div>
                    <strong className={styles.decisionChoice}>{item.choice}</strong>
                    <p className={styles.decisionRationale}>{item.rationale}</p>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className={styles.subPanelTitle}>
                <ShieldCheck size={14} /> Service &amp; Ownership Registry (Day 1 Client-Owned)
              </h3>
              <ul className={styles.registryList}>
                {SERVICE_REGISTRY.map((entry) => (
                  <li key={entry.service} className={styles.registryRow}>
                    <div>
                      <strong className={styles.registryService}>{entry.service}</strong>{' '}
                      <span className={styles.registryProvider}>({entry.provider} · {entry.plan_tier})</span>
                      <div className={styles.registryOwner}>{entry.owner_email}</div>
                    </div>
                    <span
                      className={`${styles.accessBadge} ${
                        entry.access_status === 'Client Owned'
                          ? styles.accessClientOwned
                          : styles.accessShared
                      }`}
                    >
                      {entry.access_status}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className={styles.handoverBox}>
            <h3 className={styles.subPanelTitle}>
              <Wrench size={14} /> Clean Exit &amp; Handover Pack (Names Only — Zero Raw Secrets)
            </h3>
            <div className={styles.envNameRow}>
              {HANDOVER_PACK.env_var_names.map((envName) => (
                <code key={envName} className={styles.envChip}>
                  {envName}
                </code>
              ))}
            </div>
            <p className={styles.panelNote}>
              <strong>Key rotation:</strong> {HANDOVER_PACK.rotation_notes} ·{' '}
              <strong>Warranty:</strong> {HANDOVER_PACK.warranty_ends_at}
            </p>
            <div className={styles.careLogBar}>
              <span>{HANDOVER_PACK.care_log_summary.last_backup_check}</span>
              <span>{HANDOVER_PACK.care_log_summary.last_dependency_audit}</span>
              <span>{HANDOVER_PACK.care_log_summary.uptime_note}</span>
            </div>
            <ul className={styles.goLiveList}>
              {HANDOVER_PACK.go_live_checklist.map((item) => (
                <li
                  key={item.key}
                  className={item.done ? styles.goLiveDone : styles.goLivePending}
                >
                  {item.done ? '✓' : '—'} {item.label}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <div className={styles.lowerGrid}>
          <section className={styles.panel} aria-labelledby="buildlogs-heading">
            <div className={styles.panelHeader}>
              <h2 id="buildlogs-heading" className={styles.panelTitle}>
                <Activity size={17} /> Sample Build Logs
              </h2>
              <span className={styles.sampleTag}>SAMPLE</span>
            </div>
            <ul className={styles.buildLogList}>
              {BUILD_LOGS.map((entry) => (
                <li key={entry.title} className={styles.buildLogItem}>
                  <div className={styles.buildLogMeta}>
                    <span className={styles.buildLogType}>{entry.type}</span>
                    <span>{entry.date}</span>
                  </div>
                  <strong className={styles.buildLogTitle}>{entry.title}</strong>
                  <p className={styles.buildLogDetail}>{entry.detail}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className={styles.panel} aria-labelledby="staging-heading">
            <div className={styles.panelHeader}>
              <h2 id="staging-heading" className={styles.panelTitle}>
                <Eye size={17} /> Staging Preview &amp; QA Queue
              </h2>
              <span className={styles.sampleTag}>SAMPLE</span>
            </div>
            <div className={styles.stagingMockBox}>
              <div className={styles.stagingMockBar}>
                <span className={styles.stagingMockUrl}>https://staging.lumenlabs.example</span>
                <span className={styles.stagingViewportPills}>
                  <Monitor size={12} aria-hidden="true" /> Desktop ·{' '}
                  <Smartphone size={12} aria-hidden="true" /> Mobile
                </span>
              </div>
              <p className={styles.panelNote}>
                Static preview snapshot. Live workspaces include an interactive desktop/mobile frame and one-click QA revision logging.
              </p>
            </div>
            <ul className={styles.qaList}>
              {QA_REVISIONS.map((qa) => (
                <li key={qa.id} className={styles.qaItem}>
                  <div className={styles.qaTop}>
                    <span className={styles.qaCode}>
                      {qa.id} · Round {qa.round} · {qa.area}
                    </span>
                    <span
                      className={`${styles.qaBadge} ${
                        qa.status === 'verified'
                          ? styles.qaVerified
                          : qa.status === 'fixed'
                            ? styles.qaFixed
                            : styles.qaOpen
                      }`}
                    >
                      {qa.status}
                    </span>
                  </div>
                  <p className={styles.qaDesc}>{qa.description}</p>
                  <span className={styles.qaNote}>{qa.note}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section className={styles.ctaBanner} aria-label="Create your own workspace">
          <div>
            <h2 className={styles.ctaTitle}>This is the workspace your project runs in.</h2>
            <p className={styles.ctaText}>
              Start with a written scope and an instant quote. You will see the same ledger, message
              thread, and file panel for your own build.
            </p>
          </div>
          <div className={styles.ctaActions}>
            <Link href="/scoping" className="comic-btn comic-btn-blue">
              Build My Instant Quote <ArrowRight size={16} />
            </Link>
            <Link href="/async" className="comic-btn comic-btn-outline">
              See the Async Process
            </Link>
          </div>
        </section>

        <p className={styles.footnote}>
          <ShieldCheck size={14} /> Synthetic demo data. No real client names, invoices, or files are
          used on this page.
        </p>
      </div>
    </div>
  );
}
