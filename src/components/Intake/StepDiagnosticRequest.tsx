import React from 'react';
import { CheckCircle2, ShieldCheck, Clock, ArrowRightLeft, Lock } from 'lucide-react';
import { formatMoney, type Currency } from '@/lib/pricing';
import type { DiagnosticDraftData } from './StepDiagnosticIntake';
import styles from './intakeStyles';

interface StepDiagnosticRequestProps {
  currency: Currency;
  auditPriceINR: number;
  auditPriceUSD: number;
  companyName: string;
  contactEmail: string;
  isLoggedIn: boolean;
  diagnosticData: DiagnosticDraftData;
  onChangeField: (field: string, value: string) => void;
  onToggleTermsAccepted?: (accepted: boolean) => void;
  emailError?: boolean;
  termsError?: boolean;
  stepHeadingRef?: React.RefObject<HTMLDivElement | null>;
}

export function StepDiagnosticRequest({
  currency,
  auditPriceINR,
  auditPriceUSD,
  companyName,
  contactEmail,
  isLoggedIn,
  diagnosticData,
  onChangeField,
  onToggleTermsAccepted,
  emailError = false,
  termsError = false,
  stepHeadingRef,
}: StepDiagnosticRequestProps) {
  const flatFeeFormatted = formatMoney(
    currency === 'INR' ? auditPriceINR : auditPriceUSD,
    currency
  );

  return (
    <div className={`${styles.formStep} ${styles.formStepCompact}`}>
      <div className={styles.groupTitle} ref={stepHeadingRef} tabIndex={-1}>
        <ShieldCheck size={18} />
        <span>STEP 2: 48-HOUR PROBLEM DIAGNOSIS</span>
      </div>

      <p className={styles.fieldHint}>
        No card charged today. This sends your problem brief for a free fit review before any fee applies.
      </p>

      <div
        style={{
          border: '1px solid var(--border-muted)',
          borderRadius: '12px',
          padding: '1.1rem 1.25rem',
          background: 'var(--surface-elevated)',
          marginBottom: '1rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            gap: '0.5rem',
            marginBottom: '0.85rem',
          }}
        >
          <div>
            <strong style={{ fontSize: '1.05rem', color: 'var(--color-text)' }}>
              48-Hour Problem Diagnosis
            </strong>
            <div style={{ fontSize: '0.82rem', color: 'var(--color-text-muted, var(--color-text))', opacity: 0.8 }}>
              Flat fee · 100% upfront <strong>only after free fit review</strong>
            </div>
          </div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--pop-blue)' }}>
            {flatFeeFormatted}
          </div>
        </div>

        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '0.65rem', fontSize: '0.9rem', lineHeight: 1.5 }}>
          <li style={{ display: 'flex', gap: '0.55rem', alignItems: 'flex-start' }}>
            <Clock size={16} style={{ flexShrink: 0, marginTop: '0.18rem', color: 'var(--pop-blue)' }} aria-hidden="true" />
            <span>
              <strong>Free fit check within 24 hours:</strong> async reply + optional 15–20 min
              unpacking call if needed. Zero charge if we don&apos;t proceed.
            </span>
          </li>
          <li style={{ display: 'flex', gap: '0.55rem', alignItems: 'flex-start' }}>
            <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: '0.18rem', color: 'var(--pop-green)' }} aria-hidden="true" />
            <span>
              <strong>Deliverable:</strong> root-cause analysis, workflow &amp; systems map, options
              with effort/risk, success metric, and a pilot recommendation (or an honest
              &ldquo;don&apos;t build&rdquo;).
            </span>
          </li>
          <li style={{ display: 'flex', gap: '0.55rem', alignItems: 'flex-start' }}>
            <ArrowRightLeft size={16} style={{ flexShrink: 0, marginTop: '0.18rem', color: 'var(--pop-yellow)' }} aria-hidden="true" />
            <span>
              <strong>Clean exit &amp; fee terms:</strong> free if declined after fit review. Once
              diagnosis starts, the flat fee is non-refundable (you keep all findings even if we
              recommend &ldquo;don&apos;t build&rdquo;) and <strong>100% credited</strong> toward
              any pilot scope approved within 30 calendar days.
            </span>
          </li>
          <li style={{ display: 'flex', gap: '0.55rem', alignItems: 'flex-start' }}>
            <Lock size={16} style={{ flexShrink: 0, marginTop: '0.18rem', color: 'var(--color-text)' }} aria-hidden="true" />
            <span>
              <strong>Data hygiene:</strong> no passwords, API keys, or DB connection strings
              requested here.
            </span>
          </li>
        </ul>
      </div>

      {!isLoggedIn && (
        <div className={styles.field}>
          <label className={styles.label} htmlFor="intake-contact-email">
            Contact Email for Fit Review Reply{' '}
            <span className={styles.requiredIndicator} aria-hidden="true">*</span>
          </label>
          <input
            id="intake-contact-email"
            type="email"
            required
            aria-required="true"
            aria-invalid={emailError}
            className={`${styles.input} ${emailError ? styles.inputError : ''}`}
            placeholder="founder@company.com"
            value={contactEmail}
            onChange={(e) => onChangeField('contactEmail', e.target.value)}
          />
        </div>
      )}

      <div
        style={{
          border: '1px solid var(--border-muted)',
          borderRadius: '10px',
          padding: '0.9rem 1rem',
          background: 'var(--surface-card)',
          fontSize: '0.86rem',
          lineHeight: 1.5,
        }}
      >
        <div style={{ fontWeight: 700, marginBottom: '0.35rem' }}>
          Brief Summary ({companyName || 'My Problem Brief'})
        </div>
        <p style={{ margin: '0 0 0.4rem', opacity: 0.9 }}>
          <strong>Problem:</strong> {diagnosticData.problemStatement.trim().slice(0, 240)}
          {diagnosticData.problemStatement.trim().length > 240 ? '…' : ''}
        </p>
        <p style={{ margin: 0, opacity: 0.85 }}>
          <strong>Current workflow:</strong> {diagnosticData.currentWorkflow.trim().slice(0, 240)}
          {diagnosticData.currentWorkflow.trim().length > 240 ? '…' : ''}
        </p>
      </div>

      <div className={styles.termsCheckboxBox} style={{ marginTop: '1rem' }}>
        <div className={styles.checkboxLabel}>
          <input
            id="diag-terms-accepted"
            type="checkbox"
            className={styles.checkboxInput}
            checked={Boolean(diagnosticData.diagnosticTermsAccepted)}
            aria-invalid={termsError}
            aria-describedby={termsError && !diagnosticData.diagnosticTermsAccepted ? 'diag-terms-error' : undefined}
            onChange={(e) => onToggleTermsAccepted?.(e.target.checked)}
          />
          <label htmlFor="diag-terms-accepted" className={styles.checkboxInlineLabel}>
            I understand that submitting this brief is free with no card charged today. If we proceed
            after the free fit review, the {flatFeeFormatted} flat diagnosis fee is 100% upfront,
            non-refundable once started (all findings remain mine), and 100% credited toward any
            pilot scope approved within 30 calendar days.
          </label>
        </div>
        {termsError && !diagnosticData.diagnosticTermsAccepted && (
          <p id="diag-terms-error" className={`${styles.fieldHint} ${styles.formError}`} role="alert">
            Please acknowledge the diagnosis fee terms before submitting your brief.
          </p>
        )}
      </div>
    </div>
  );
}
