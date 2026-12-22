import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  CalendarX2,
  CheckCircle2,
  CreditCard,
  FileText,
  FolderUp,
  Globe2,
  LayoutDashboard,
  MessageSquare,
  ShieldCheck,
  Video,
} from 'lucide-react';
import styles from './async.module.css';

export const metadata: Metadata = {
  title: 'Async-First Product Engineering — No Calls Required | Prateeq Sharma',
  description:
    'For productized fixed-scope builds and quick services: ship through a written process with instant quote, async kickoff brief, private client dashboard, messages, files, and milestone payments. No discovery calls required.',
  keywords: [
    'Async software development',
    'No-call product engineering',
    'Remote Next.js developer',
    'Fixed-scope SaaS MVP',
    'Async client portal',
    'Prateeq Sharma',
  ],
  alternates: {
    canonical: '/async',
  },
  openGraph: {
    title: 'Async-First Product Engineering — No Calls Required | Prateeq Sharma',
    description:
      'A written, dashboard-driven way to ship software: scope online, pay milestones, exchange files and messages, and track delivery without standing meetings.',
    url: 'https://prateeq.in/async',
    siteName: 'Prateeq Sharma Portfolio',
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Async-First Product Engineering — No Calls Required | Prateeq Sharma',
    description:
      'Scope online, kick off with a Loom or written brief, and track delivery in a private dashboard. No discovery calls required.',
  },
};

const STEPS = [
  {
    title: 'Scope it in writing',
    text: 'Configure engines, features, brand assets, and timeline in the Scoping Lab. You get an itemized INR/USD quote and a downloadable PDF brief immediately.',
    icon: FileText,
  },
  {
    title: 'Confirm the SOW and deposit',
    text: 'The scope freezes into a signed statement of work. A Razorpay deposit unlocks the build. Payment state is confirmed by the signed webhook, not by a browser animation.',
    icon: CreditCard,
  },
  {
    title: 'Kick off asynchronously',
    text: 'Instead of a kickoff call, you record a short Loom or write a brief. Goals, constraints, brand assets, and access details all land in one place.',
    icon: Video,
  },
  {
    title: 'Build with a visible paper trail',
    text: 'Project messages, file uploads, change orders, invoices, and milestone stages stay attached to the project. You always know what is happening and what is needed from you.',
    icon: MessageSquare,
  },
  {
    title: 'Review staging, then settle',
    text: 'Review the staging build, raise changes in writing, and approve. The final balance is settled before production cutover, and the code, schemas, and design tokens transfer to you.',
    icon: ShieldCheck,
  },
];

const REPLACEMENTS = [
  {
    old: 'Discovery calls and recurring status meetings',
    next: 'A structured Scoping Lab, a written SOW, and a private dashboard.',
    icon: CalendarX2,
  },
  {
    old: '“Quick question” DMs scattered across apps',
    next: 'Project Messages threaded against the exact scope, with email alerts.',
    icon: MessageSquare,
  },
  {
    old: 'Brand kits and screenshots sent over email',
    next: 'Private file uploads with signed links inside the client workspace.',
    icon: FolderUp,
  },
  {
    old: 'Verbal approvals and unclear payment state',
    next: 'Milestone invoices and webhook-confirmed paid flags in the ledger.',
    icon: LayoutDashboard,
  },
];

const FAQ_ITEMS = [
  {
    q: 'Do I ever need to get on a call?',
    a: 'No. The process is designed to run entirely in writing: scoping, kickoff, questions, reviews, change orders, and handover. If a decision genuinely needs a live conversation, you can request one, but it is never a required step.',
  },
  {
    q: 'How do questions and feedback work?',
    a: 'Every project has a Project Messages thread in the client dashboard. You can ask questions, share context, and attach files. Replies trigger an email alert, so you do not need to keep the dashboard open.',
  },
  {
    q: 'What replaces the kickoff call?',
    a: 'A mandatory async kickoff brief: either a short Loom walkthrough or a written brief covering goals, constraints, references, and access. It is part of onboarding and keeps the project moving across time zones.',
  },
  {
    q: 'How do I know the work is progressing?',
    a: 'Milestone stage changes update the dashboard and send an email. Deliverable links, invoices, change orders, messages, and uploaded files all live against the same scope, so the project history is auditable rather than buried in chat.',
  },
  {
    q: 'Is this only for small projects?',
    a: 'No. Fixed-scope SaaS MVPs, RAG platforms, and multi-milestone builds all use the same written process. Larger scopes simply have more milestones and more written checkpoints.',
  },
  {
    q: 'What if I am in a different time zone?',
    a: 'That is the point. Written updates, dashboard state, and email alerts do not require overlapping hours. You can review and respond when it suits you, and the next update will be waiting.',
  },
];

const faqJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ_ITEMS.map((item) => ({
    '@type': 'Question',
    name: item.q,
    acceptedAnswer: {
      '@type': 'Answer',
      text: item.a,
    },
  })),
};

const serviceJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'ProfessionalService',
  '@id': 'https://prateeq.in/async#service',
  name: 'Prateeq Studio — Async-First Product Engineering',
  url: 'https://prateeq.in/async',
  description:
    'Fixed-scope Next.js SaaS and RAG product engineering delivered through a written, dashboard-driven process with no required calls.',
  provider: {
    '@type': 'Person',
    name: 'Prateeq Sharma',
    url: 'https://prateeq.in',
  },
  areaServed: 'Worldwide',
  priceRange: '$$',
};

export default function AsyncPage() {
  return (
    <div className={styles.wrapper}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify([faqJsonLd, serviceJsonLd]) }}
      />
      <div className={styles.container}>
        <header className={styles.header}>
          <div className={styles.topNav}>
            <Link href="/" className={styles.backLink}>
              <ArrowLeft size={15} /> Back to portfolio
            </Link>
            <span className={styles.statusPill}>
              <Globe2 size={13} /> Async-first by design
            </span>
          </div>

          <h1 className={styles.title}>Build your product without a single meeting.</h1>
          <p className={styles.subtitle}>
            A written, dashboard-driven engineering process for founders who would rather ship than
            schedule. Scope online, kick off with a Loom or brief, ask questions in the project
            thread, and track every milestone in one place. No discovery calls required.
          </p>

          <div
            role="note"
            style={{
              marginTop: '1rem',
              padding: '0.85rem 1rem',
              borderRadius: '10px',
              border: '1px solid var(--border-muted)',
              background: 'var(--surface-card)',
              fontSize: '0.9rem',
              lineHeight: 1.5,
              color: 'var(--color-text)',
            }}
          >
            This no-call written process applies to our <strong>Fixed-Scope Builds &amp; Quick Services</strong>.
            Have an ambiguous operational problem? Start with a{' '}
            <Link href="/scoping?mode=diagnostic" style={{ color: 'var(--pop-blue)', fontWeight: 700, textDecoration: 'underline' }}>
              48-Hour Problem Diagnosis
            </Link>{' '}
            (async-first intake, optional 15–20 min unpacking session).
          </div>

          <div className={styles.heroActions}>
            <Link href="/scoping" className="comic-btn comic-btn-blue">
              Start a Written Scope <ArrowRight size={16} />
            </Link>
            <Link href="/services" className="comic-btn comic-btn-outline">
              See Services &amp; Pricing
            </Link>
            <Link href="/demo/dashboard" className="comic-btn comic-btn-outline">
              Tour the Dashboard Demo
            </Link>
            <Link href="/dashboard" className="comic-btn comic-btn-outline">
              Open Client Dashboard
            </Link>
          </div>
        </header>

        <section className={styles.section} aria-labelledby="steps-heading">
          <div className={styles.sectionHeader}>
            <div className={styles.sectionEyebrow}>01 // The Process</div>
            <h2 id="steps-heading" className={styles.sectionTitle}>
              Five written steps from idea to production
            </h2>
            <p className={styles.sectionLead}>
              Each step produces an artifact you can keep: a quote, a signed SOW, a kickoff brief, a
              message history, and a paid invoice ledger.
            </p>
          </div>

          <div className={styles.stepGrid}>
            {STEPS.map((step, index) => {
              const Icon = step.icon;
              return (
                <article key={step.title} className={styles.stepCard}>
                  <div className={styles.stepTop}>
                    <span className={styles.stepNumber}>{String(index + 1).padStart(2, '0')}</span>
                    <Icon size={20} className={styles.stepIcon} aria-hidden="true" />
                  </div>
                  <h3 className={styles.stepTitle}>{step.title}</h3>
                  <p className={styles.stepText}>{step.text}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section className={styles.section} aria-labelledby="replace-heading">
          <div className={styles.sectionHeader}>
            <div className={styles.sectionEyebrow}>02 // What Changes</div>
            <h2 id="replace-heading" className={styles.sectionTitle}>
              The meeting layer, replaced with a paper trail
            </h2>
          </div>

          <div className={styles.replaceGrid}>
            {REPLACEMENTS.map((item) => {
              const Icon = item.icon;
              return (
                <article key={item.old} className={styles.replaceCard}>
                  <Icon size={20} className={styles.replaceIcon} aria-hidden="true" />
                  <div>
                    <p className={styles.replaceOld}>{item.old}</p>
                    <p className={styles.replaceNew}>{item.next}</p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section className={styles.section} aria-labelledby="fit-heading">
          <div className={styles.sectionHeader}>
            <div className={styles.sectionEyebrow}>03 // Fit</div>
            <h2 id="fit-heading" className={styles.sectionTitle}>
              Who this works for — and who it does not
            </h2>
          </div>

          <div className={styles.fitGrid}>
            <div className={styles.fitCard}>
              <h3 className={styles.fitTitle}>
                <CheckCircle2 size={18} /> A good fit
              </h3>
              <ul className={styles.fitList}>
                <li>You can describe goals, constraints, and references in writing.</li>
                <li>You prefer reviewing a staging build over sitting in a status meeting.</li>
                <li>You want fixed scope, visible milestones, and no agency retainer fog.</li>
                <li>You are comfortable replying asynchronously, usually within a day.</li>
              </ul>
            </div>
            <div className={`${styles.fitCard} ${styles.fitCardMuted}`}>
              <h3 className={styles.fitTitle}>
                <CalendarX2 size={18} /> Probably not a fit
              </h3>
              <ul className={styles.fitList}>
                <li>You need a team on a daily stand-up cadence.</li>
                <li>The scope cannot be written down before work starts.</li>
                <li>You want open-ended staff augmentation rather than a fixed outcome.</li>
                <li>Decisions require a live room every week.</li>
              </ul>
            </div>
          </div>
        </section>

        <section className={styles.section} aria-labelledby="faq-heading">
          <div className={styles.sectionHeader}>
            <div className={styles.sectionEyebrow}>04 // Questions</div>
            <h2 id="faq-heading" className={styles.sectionTitle}>
              Async engagement FAQ
            </h2>
          </div>

          <div className={styles.faqList}>
            {FAQ_ITEMS.map((item) => (
              <div key={item.q} className={styles.faqItem}>
                <h3 className={styles.faqQuestion}>{item.q}</h3>
                <p className={styles.faqAnswer}>{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        <section className={styles.ctaBanner} aria-label="Start a written scope">
          <h2 className={styles.ctaBannerTitle}>Scope it now. Decide when you are ready.</h2>
          <p className={styles.ctaBannerDesc}>
            The Scoping Lab produces an itemized quote and PDF brief in under two minutes. No form
            gate, no calendar link, no discovery call.
          </p>
          <div className={styles.heroActions}>
            <Link href="/scoping" className="comic-btn comic-btn-blue">
              <CheckCircle2 size={16} />
              <span>Build My Instant Quote</span>
            </Link>
            <Link href="/rag" className="comic-btn comic-btn-outline">
              Test the Retriever AI Engine
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
