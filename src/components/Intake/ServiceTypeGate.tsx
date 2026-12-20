import React from 'react';
import { Layers, Rocket, Sparkles, Clock, Zap, Compass, ArrowRight } from 'lucide-react';
import TiltCard from '@/components/ui/TiltCard';
import styles from './intakeStyles';

interface ServiceTypeGateProps {
  onSelectType: (type: 'full' | 'quick') => void;
  onStartProblemBrief?: () => void;
  onSelectDiagnostic?: () => void;
}

export function ServiceTypeGate({
  onSelectType,
  onStartProblemBrief,
  onSelectDiagnostic,
}: ServiceTypeGateProps) {
  const [focusedIndex, setFocusedIndex] = React.useState(0);
  const cardRefs = React.useRef<(HTMLButtonElement | null)[]>([]);

  const focusCard = (index: number) => {
    const clamped = Math.max(0, Math.min(index, 2));
    setFocusedIndex(clamped);
    cardRefs.current[clamped]?.focus();
  };

  const handleDiagnosticClick = () => {
    if (onSelectDiagnostic) {
      onSelectDiagnostic();
    } else if (onStartProblemBrief) {
      onStartProblemBrief();
    } else {
      onSelectType('full');
    }
  };

  return (
    <div className={styles.formStep}>
      <div className={styles.groupTitle}>
        <Layers size={18} />
        <span>HOW DO YOU WANT TO START?</span>
      </div>
      <p className={styles.fieldHint}>
        Pick the path that matches how clear your scope is today.
      </p>

      {/* Path A — I know what I need (Fixed-scope, async-first) */}
      <div style={{ marginTop: '0.5rem', marginBottom: '1.25rem' }}>
        <div
          style={{
            fontSize: '0.78rem',
            fontWeight: 700,
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
            marginBottom: '0.6rem',
            color: 'var(--color-text)',
            opacity: 0.85,
          }}
        >
          I know what I need <span style={{ fontWeight: 400, opacity: 0.8 }}>(Fixed-scope &amp; async — no calls required)</span>
        </div>

        <div className={styles.checkboxGrid} role="radiogroup" aria-label="Service Type">
          <TiltCard maxAngle={2} glare={false} className={styles.step0TiltCard}>
            <button
              type="button"
              ref={(el) => { cardRefs.current[0] = el; }}
              role="radio"
              aria-checked={false}
              tabIndex={focusedIndex === 0 ? 0 : -1}
              className={`${styles.checkboxCard} ${styles.step0Card} ${styles.cardSelectable}`}
              onClick={() => onSelectType('full')}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); focusCard(1); }
                if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); focusCard(2); }
              }}
            >
              <span className={styles.crosshairTL} aria-hidden="true">⌜</span>
              <span className={styles.crosshairBR} aria-hidden="true">⌟</span>
              <div className={styles.step0CardHeader}>
                <div className={styles.step0CardContent}>
                  <Rocket size={22} />
                  <span className={styles.step0CardTitle}>Full Project Build</span>
                </div>
                <span className={styles.turnaroundBadge}>
                  <Clock size={12} aria-hidden="true" />
                  <span>2–4 Week Turnaround</span>
                </span>
              </div>
              <p className={styles.step0CardDesc}>
                New website, web app, or SaaS MVP from scratch with full scoping wizard.
              </p>
            </button>
          </TiltCard>
          <TiltCard maxAngle={2} glare={false} className={styles.step0TiltCard}>
            <button
              type="button"
              ref={(el) => { cardRefs.current[1] = el; }}
              role="radio"
              aria-checked={false}
              tabIndex={focusedIndex === 1 ? 0 : -1}
              className={`${styles.checkboxCard} ${styles.step0Card} ${styles.cardSelectable}`}
              onClick={() => onSelectType('quick')}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); focusCard(2); }
                if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); focusCard(0); }
              }}
            >
              <span className={styles.crosshairTL} aria-hidden="true">⌜</span>
              <span className={styles.crosshairBR} aria-hidden="true">⌟</span>
              <div className={styles.step0CardHeader}>
                <div className={styles.step0CardContent}>
                  <Sparkles size={22} />
                  <span className={styles.step0CardTitle}>Quick Service</span>
                </div>
                <span className={styles.turnaroundBadge}>
                  <Zap size={12} aria-hidden="true" />
                  <span>2–7 Day Turnaround</span>
                </span>
              </div>
              <p className={styles.step0CardDesc}>
                Add a feature or fix your existing site — chatbot, SEO, speed fix, payments, and more.
              </p>
            </button>
          </TiltCard>
        </div>
      </div>

      {/* Path B — I have a problem, not a spec (Diagnose → Pilot → Expand) */}
      <div>
        <div
          style={{
            fontSize: '0.78rem',
            fontWeight: 700,
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
            marginBottom: '0.6rem',
            color: 'var(--color-text)',
            opacity: 0.85,
          }}
        >
          I have a problem, not a spec
        </div>

        <TiltCard maxAngle={1.5} glare={false} className={styles.step0TiltCard}>
          <button
            type="button"
            ref={(el) => { cardRefs.current[2] = el; }}
            role="radio"
            aria-checked={false}
            tabIndex={focusedIndex === 2 ? 0 : -1}
            className={`${styles.checkboxCard} ${styles.step0Card} ${styles.cardSelectable}`}
            style={{ width: '100%' }}
            onClick={handleDiagnosticClick}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); focusCard(0); }
              if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); focusCard(1); }
            }}
          >
            <span className={styles.crosshairTL} aria-hidden="true">⌜</span>
            <span className={styles.crosshairBR} aria-hidden="true">⌟</span>
            <div className={styles.step0CardHeader}>
              <div className={styles.step0CardContent}>
                <Compass size={22} />
                <span className={styles.step0CardTitle}>Start with a 48-Hour Problem Diagnosis</span>
              </div>
              <span className={styles.turnaroundBadge}>
                <ArrowRight size={12} aria-hidden="true" />
                <span>Diagnose → Pilot → Expand</span>
              </span>
            </div>
            <p className={styles.step0CardDesc}>
              Tell us what&apos;s slow, manual, or broken in 2–3 minutes. We&apos;ll review fit for free,
              uncover the root cause, and tell you honestly whether a small pilot is worth building.
            </p>
          </button>
        </TiltCard>
      </div>
    </div>
  );
}
