import React from 'react';
import { Building2, FileText, Link2, Sparkles, Workflow } from 'lucide-react';
import styles from './intakeStyles';

export interface DiagnosticDraftData {
  problemStatement: string;
  currentWorkflow: string;
  desiredOutcome: string;
  evidenceLinksText: string;
  diagnosticTermsAccepted?: boolean;
}

interface StepDiagnosticIntakeProps {
  formData: {
    companyName: string;
    contactPhone: string;
  };
  diagnosticData: DiagnosticDraftData;
  onChangeField: (field: string, value: string) => void;
  onChangeDiagnostic: (field: keyof DiagnosticDraftData, value: string) => void;
  onResetServiceType: () => void;
  onOpenCopilot?: () => void;
  stepHeadingRef?: React.RefObject<HTMLDivElement | null>;
  errorMsg?: string;
}

export function StepDiagnosticIntake({
  formData,
  diagnosticData,
  onChangeField,
  onChangeDiagnostic,
  onResetServiceType,
  onOpenCopilot,
  stepHeadingRef,
  errorMsg,
}: StepDiagnosticIntakeProps) {
  const problemTooShort = Boolean(
    errorMsg && diagnosticData.problemStatement.trim().length < 20
  );
  const workflowTooShort = Boolean(
    errorMsg && diagnosticData.currentWorkflow.trim().length < 20
  );

  return (
    <div className={`${styles.formStep} ${styles.formStepCompact}`}>
      <div className={styles.groupTitle} ref={stepHeadingRef} tabIndex={-1}>
        <FileText size={18} />
        <span>STEP 1: TELL US ABOUT THE PROBLEM</span>
        <button
          type="button"
          className={styles.backToStep0}
          onClick={onResetServiceType}
        >
          ← Change starting path
        </button>
      </div>

      <p className={styles.fieldHint}>
        No technical spec needed. Describe the symptom — we&apos;ll map the systems, stakeholders,
        and metrics during diagnosis.
        {onOpenCopilot && (
          <>
            {' '}
            <button
              type="button"
              onClick={onOpenCopilot}
              aria-label="Open Scope Copilot chat drawer"
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                color: 'var(--pop-blue)',
                textDecoration: 'underline',
                cursor: 'pointer',
                fontSize: 'inherit',
                fontFamily: 'inherit',
              }}
            >
              Need help framing it? Ask Scope Copilot
            </button>
          </>
        )}
      </p>

      <div className={styles.fieldGrid}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="diag-company-name">
            <Building2 size={14} className={styles.inlineIcon} />
            Company / Team Name (Optional)
          </label>
          <input
            id="diag-company-name"
            type="text"
            className={styles.input}
            placeholder="e.g., Acme Ops Team"
            value={formData.companyName}
            onChange={(e) => onChangeField('companyName', e.target.value)}
          />
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor="diag-contact-phone">
            Phone / WhatsApp (Optional)
          </label>
          <input
            id="diag-contact-phone"
            type="tel"
            className={styles.input}
            placeholder="+91 98xxx xxxxx"
            value={formData.contactPhone}
            onChange={(e) => onChangeField('contactPhone', e.target.value)}
          />
        </div>
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="diag-problem-statement">
          <Sparkles size={14} className={styles.inlineIcon} />
          What&apos;s slow, manual, or broken right now?{' '}
          <span className={styles.requiredIndicator} aria-hidden="true">*</span>
        </label>
        <textarea
          id="diag-problem-statement"
          rows={4}
          maxLength={2000}
          required
          aria-required="true"
          aria-invalid={problemTooShort}
          className={`${styles.textarea || styles.input} ${problemTooShort ? styles.inputError : ''}`}
          placeholder="e.g. Invoices/PDFs are entered manually, WhatsApp or phone leads get missed, work runs across 5 spreadsheets, or an existing AI app hallucinates / costs too much."
          value={diagnosticData.problemStatement}
          onChange={(e) => onChangeDiagnostic('problemStatement', e.target.value)}
        />
        <span className={styles.fieldHint}>
          Minimum 20 characters ({diagnosticData.problemStatement.trim().length}/2000)
        </span>
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="diag-current-workflow">
          <Workflow size={14} className={styles.inlineIcon} />
          How does this work happen today?{' '}
          <span className={styles.requiredIndicator} aria-hidden="true">*</span>
        </label>
        <textarea
          id="diag-current-workflow"
          rows={4}
          maxLength={4000}
          required
          aria-required="true"
          aria-invalid={workflowTooShort}
          className={`${styles.textarea || styles.input} ${workflowTooShort ? styles.inputError : ''}`}
          placeholder="Tools, people, handoffs, and where things stall or break in plain English."
          value={diagnosticData.currentWorkflow}
          onChange={(e) => onChangeDiagnostic('currentWorkflow', e.target.value)}
        />
        <span className={styles.fieldHint}>
          Minimum 20 characters ({diagnosticData.currentWorkflow.trim().length}/4000)
        </span>
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="diag-desired-outcome">
          What would &ldquo;better&rdquo; look like? (Optional)
        </label>
        <textarea
          id="diag-desired-outcome"
          rows={2}
          maxLength={1000}
          className={styles.textarea || styles.input}
          placeholder="e.g. Cut turnaround from 2 days to under an hour, or stop losing after-hours leads."
          value={diagnosticData.desiredOutcome}
          onChange={(e) => onChangeDiagnostic('desiredOutcome', e.target.value)}
        />
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="diag-evidence-links">
          <Link2 size={14} className={styles.inlineIcon} />
          Links to a 2-min Loom, screenshot, or doc (Optional)
        </label>
        <textarea
          id="diag-evidence-links"
          rows={2}
          className={styles.textarea || styles.input}
          placeholder="One https:// link per line (max 5). A 2-minute screen recording replaces a long form."
          value={diagnosticData.evidenceLinksText}
          onChange={(e) => onChangeDiagnostic('evidenceLinksText', e.target.value)}
        />
        <span className={styles.fieldHint}>
          https links only — do not paste passwords, API keys, or database connection strings.
        </span>
      </div>

      <p className={styles.fieldHint} style={{ marginTop: '0.5rem', fontStyle: 'italic' }}>
        You don&apos;t need a technical spec, stakeholder map, or system diagram. We map those during diagnosis.
      </p>
    </div>
  );
}
