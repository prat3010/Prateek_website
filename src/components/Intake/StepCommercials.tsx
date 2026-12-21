import React, { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  Info,
  X,
  Wrench,
  Clock,
  FileText,
  Cloud,
  Receipt,
  FileCode,
  Globe,
  Building2,
  Sparkles,
  Lock,
  Code2,
  Scale,
  Mail,
  Phone,
  AlertCircle,
  Wallet,
} from 'lucide-react';
import NumberFlow from '@number-flow/react';
import Portal from '@/components/ui/Portal';
import type { BaseEngineItem, FeatureItem, MaintenancePlanOption } from '@/data/resume';
import {
  calculateMilestoneBreakdown,
  checkTimelineFit,
  estimateMonthlyThirdPartyCosts,
  formatMoney,
  formatPricePair,
  normalizePaymentStructure,
  type Currency,
  type PaymentStructure,
  type PromoDiscountInfo,
  type TimelineEstimateResult,
} from '@/lib/pricing';
import { PromoCodeInlineBox, type ApplyPromoResult } from './PromoCodeInlineBox';
import { isAdminEmail } from '@/lib/auth';
import type { User } from '@supabase/supabase-js';
import styles from './intakeStyles';

interface StepCommercialsProps {
  selectedEngine: BaseEngineItem;
  features?: FeatureItem[];
  timelineEstimate?: TimelineEstimateResult;
  totalCost: {
    totalINR: number;
    totalUSD: number;
    featuresINR: number;
    featuresUSD: number;
    brandOpt: { label: string; priceINR: number; priceUSD: number };
    bundleDiscountPercent?: number;
    bundleDiscountAmountINR?: number;
    bundleDiscountAmountUSD?: number;
    promoDiscount?: PromoDiscountInfo | null;
    promoDiscountAmountINR?: number;
    promoDiscountAmountUSD?: number;
    paymentStructure?: PaymentStructure;
    depositINR?: number;
    depositUSD?: number;
    betaINR?: number;
    betaUSD?: number;
    balanceINR?: number;
    balanceUSD?: number;
  };
  maintenancePlans: MaintenancePlanOption[];
  formData: {
    selectedFeatures: string[];
    selectedMaintenanceId: string;
    paymentStructure?: PaymentStructure;
    timeline: string;
    targetBudget?: string;
    phase2Notes?: string;
    additionalNotes: string;
    hostingOwnership: 'client_owned' | 'needs_setup';
    taxInvoicingPreference: 'standard' | 'corporate_gst';
    agreedToTerms: boolean;
    contactEmail?: string;
    contactPhone?: string;
    targetClientEmail?: string;
  };
  autoMaintenancePlanId: string;
  activePopoverId: string | null;
  setActivePopoverId: (id: string | null) => void;
  popoverAnchor: { x: number; y: number } | null;
  setPopoverAnchor: (anchor: { x: number; y: number } | null) => void;
  currency: Currency;
  priceInCurrency: (inr: number, usd: number) => string;
  timelineOptions: string[];
  termsList: string[];
  togglePopover: (e: React.MouseEvent, id: string) => void;
  onChangeField: (field: string, value: string | boolean) => void;
  contactEmailError?: boolean;
  agreedToTermsError?: boolean;
  stepHeadingRef?: React.RefObject<HTMLDivElement | null>;
  user?: User | null;
  promoCode?: PromoDiscountInfo | null;
  onApplyPromo?: (code: string) => Promise<ApplyPromoResult>;
  onRemovePromo?: () => void;
}

export function StepCommercials({
  selectedEngine,
  features = [],
  timelineEstimate,
  totalCost,
  maintenancePlans,
  formData,
  autoMaintenancePlanId,
  activePopoverId,
  setActivePopoverId,
  popoverAnchor,
  setPopoverAnchor,
  currency,
  priceInCurrency,
  timelineOptions,
  termsList,
  togglePopover,
  onChangeField,
  contactEmailError,
  agreedToTermsError,
  stepHeadingRef,
  user,
  promoCode,
  onApplyPromo,
  onRemovePromo,
}: StepCommercialsProps) {
  const popoverCloseRef = useRef<HTMLButtonElement>(null);
  const popoverTriggerRef = useRef<HTMLButtonElement | null>(null);
  const careCardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const termsSectionRef = useRef<HTMLDivElement>(null);
  const termsContentRef = useRef<HTMLDivElement>(null);
  const pendingTermsScrollRef = useRef(false);
  const [termsExpanded, setTermsExpanded] = useState(false);

  const focusAndScrollTerms = useCallback(() => {
    termsSectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    termsContentRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (termsExpanded && pendingTermsScrollRef.current) {
      pendingTermsScrollRef.current = false;
      requestAnimationFrame(() => {
        focusAndScrollTerms();
      });
    }
  }, [termsExpanded, focusAndScrollTerms]);

  const handleOpenAndScrollToTerms = useCallback(() => {
    if (termsExpanded) {
      requestAnimationFrame(() => {
        focusAndScrollTerms();
      });
      return;
    }
    pendingTermsScrollRef.current = true;
    setTermsExpanded(true);
  }, [termsExpanded, focusAndScrollTerms]);

  const selectedCareId = formData.selectedMaintenanceId || autoMaintenancePlanId;
  const selectedCareIdx = maintenancePlans.findIndex((p) => p.id === selectedCareId);

  const focusCareCard = (index: number) => {
    if (maintenancePlans.length === 0) return;
    const clamped = Math.max(0, Math.min(index, maintenancePlans.length - 1));
    careCardRefs.current[clamped]?.focus();
  };

  const closePopover = useCallback(
    (restoreFocus = true) => {
      setActivePopoverId(null);
      setPopoverAnchor(null);
      if (restoreFocus) {
        const trigger = popoverTriggerRef.current;
        if (trigger && trigger.isConnected) {
          requestAnimationFrame(() => trigger.focus());
        }
      }
    },
    [setActivePopoverId, setPopoverAnchor]
  );

  useEffect(() => {
    if (activePopoverId && popoverAnchor) {
      popoverCloseRef.current?.focus();
      const handleEscape = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          closePopover(true);
        }
      };
      document.addEventListener('keydown', handleEscape);
      return () => document.removeEventListener('keydown', handleEscape);
    }
  }, [activePopoverId, popoverAnchor, closePopover]);

  const activeSplit = normalizePaymentStructure(formData.paymentStructure || totalCost.paymentStructure);
  const splitBreakdown = calculateMilestoneBreakdown(
    totalCost.totalINR,
    totalCost.totalUSD,
    currency,
    activeSplit
  );
  const depositINR =
    totalCost.depositINR !== undefined && totalCost.paymentStructure === activeSplit
      ? totalCost.depositINR
      : splitBreakdown.depositINR;
  const depositUSD =
    totalCost.depositUSD !== undefined && totalCost.paymentStructure === activeSplit
      ? totalCost.depositUSD
      : splitBreakdown.depositUSD;
  const betaINR =
    totalCost.betaINR !== undefined && totalCost.paymentStructure === activeSplit
      ? totalCost.betaINR
      : splitBreakdown.betaINR;
  const betaUSD =
    totalCost.betaUSD !== undefined && totalCost.paymentStructure === activeSplit
      ? totalCost.betaUSD
      : splitBreakdown.betaUSD;
  const balanceINR =
    totalCost.balanceINR !== undefined && totalCost.paymentStructure === activeSplit
      ? totalCost.balanceINR
      : splitBreakdown.balanceINR;
  const balanceUSD =
    totalCost.balanceUSD !== undefined && totalCost.paymentStructure === activeSplit
      ? totalCost.balanceUSD
      : splitBreakdown.balanceUSD;

  const selectedFeatureItems = useMemo(
    () => features.filter((f) => formData.selectedFeatures.includes(f.id)),
    [features, formData.selectedFeatures]
  );

  const runningCosts = useMemo(
    () => estimateMonthlyThirdPartyCosts(selectedEngine.id, formData.selectedFeatures),
    [selectedEngine.id, formData.selectedFeatures]
  );

  const timelineFit = useMemo(
    () => (timelineEstimate ? checkTimelineFit(formData.timeline, timelineEstimate) : null),
    [formData.timeline, timelineEstimate]
  );

  const hasAiModules = useMemo(
    () => formData.selectedFeatures.some((id) => ['ai_rag', 'ai_agents', 'ai_voice_agent', 'ai_vision_ocr'].includes(id)),
    [formData.selectedFeatures]
  );

  return (
    <div className={styles.formStep}>
      <div className={styles.groupTitle} ref={stepHeadingRef} tabIndex={-1}>
        <ShieldCheck size={18} />
        <span>STEP 4: COMMERCIAL PROPOSAL &amp; MAINTENANCE CARE PLAN</span>
      </div>

      {/* Summary Box with Itemized Volume & Promo Savings */}
      <div className={styles.summaryBox}>
        <div className={styles.summaryRow}>
          <span className={styles.summaryLabel}>SELECTED BASE ENGINE</span>
          <span className={styles.summaryAccent}>
            {`${selectedEngine.title} (${priceInCurrency(selectedEngine.priceINR, selectedEngine.priceUSD)})`}
          </span>
        </div>
        <div className={styles.summaryRow}>
          <span className={styles.summaryLabel}>SELECTED ADD-ON MODULES</span>
          <span className={styles.summaryValue}>
            {`+${priceInCurrency(totalCost.featuresINR, totalCost.featuresUSD)} (${formData.selectedFeatures.length} Module${formData.selectedFeatures.length === 1 ? '' : 's'})`}
          </span>
        </div>
        {selectedFeatureItems.length > 0 && (
          <ul aria-label="Itemized selected modules" className={styles.moduleBreakdownList}>
            {selectedFeatureItems.map((mod) => (
              <li key={mod.id} className={styles.moduleBreakdownItem}>
                <span>{mod.label}</span>
                <span className={styles.moduleBreakdownPrice}>
                  +{formatMoney(currency === 'INR' ? mod.priceINR : mod.priceUSD, currency)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className={styles.summaryRow}>
          <span className={styles.summaryLabel}>BRAND KIT ADD-ON</span>
          <span className={styles.summaryValue}>
            {totalCost.brandOpt.priceINR > 0
              ? `+${priceInCurrency(totalCost.brandOpt.priceINR, totalCost.brandOpt.priceUSD)}`
              : 'Included'}
          </span>
        </div>

        {/* Itemized Volume Bundle Savings Line */}
        {totalCost.bundleDiscountPercent && totalCost.bundleDiscountPercent > 0 ? (
          <div className={`${styles.summaryRow} ${styles.summarySavingsRow}`}>
            <span className={styles.summarySavingsLabel}>
              <Sparkles size={13} className={styles.inlineIcon} />
              VOLUME BUNDLE SAVINGS (-{totalCost.bundleDiscountPercent}%)
            </span>
            <span className={styles.summarySavingsValue}>
              -{currency === 'INR' ? (
                <NumberFlow
                  value={totalCost.bundleDiscountAmountINR || 0}
                  locales="en-IN"
                  format={{ style: 'currency', currency: 'INR', maximumFractionDigits: 0 }}
                />
              ) : (
                <NumberFlow
                  value={totalCost.bundleDiscountAmountUSD || 0}
                  locales="en-US"
                  format={{ style: 'currency', currency: 'USD', maximumFractionDigits: 0 }}
                />
              )}
            </span>
          </div>
        ) : null}

        {/* Itemized Promo Code Savings Line */}
        {totalCost.promoDiscount && (
          <div className={`${styles.summaryRow} ${styles.summarySavingsRow}`}>
            <span className={styles.summarySavingsLabel}>
              <Sparkles size={13} className={styles.inlineIcon} />
              PROMO CODE SAVINGS ({totalCost.promoDiscount.code || 'APPLIED'}
              {totalCost.promoDiscount.discountType === 'fixed_price' ? ' · Fixed Total' : ''})
            </span>
            <span className={styles.summarySavingsValue}>
              -{currency === 'INR' ? (
                <NumberFlow
                  value={totalCost.promoDiscountAmountINR || 0}
                  locales="en-IN"
                  format={{ style: 'currency', currency: 'INR', maximumFractionDigits: 0 }}
                />
              ) : (
                <NumberFlow
                  value={totalCost.promoDiscountAmountUSD || 0}
                  locales="en-US"
                  format={{ style: 'currency', currency: 'USD', maximumFractionDigits: 0 }}
                />
              )}
            </span>
          </div>
        )}

        {onApplyPromo && onRemovePromo && (
          <div className={styles.fieldMarginTop}>
            <PromoCodeInlineBox
              promoCode={promoCode ?? totalCost.promoDiscount ?? null}
              currency={currency}
              onApplyPromo={onApplyPromo}
              onRemovePromo={onRemovePromo}
              inputId="step4-promo-code"
            />
          </div>
        )}

        <div className={styles.summaryTotalRow} aria-live="polite" aria-atomic="true">
          <div className={styles.summaryTotalLabelGroup}>
            <span className={styles.summaryTotalLabel}>Estimated build investment</span>
            <span className={styles.summaryTotalSub}>Fixed price after review</span>
          </div>
          <div className={styles.summaryTotalValueGroup}>
            <span className={styles.summaryTotalValue}>
              <NumberFlow
                value={currency === 'INR' ? totalCost.totalINR : totalCost.totalUSD}
                locales={currency === 'INR' ? 'en-IN' : 'en-US'}
                format={{ style: 'currency', currency, maximumFractionDigits: 0 }}
              />
            </span>
            <span className={styles.taxCaveat}>excluding applicable taxes</span>
          </div>
        </div>
      </div>

      <p className={styles.summaryDisclaimer}>
        Instant estimate (excluding applicable taxes). Fixed price confirmed after personal review within 24 hours.
        {hasAiModules ? (
          <>
            {' '}
            Want to inspect a live production AI build first? See{' '}
            <Link href="/rag" className={styles.inlineLink}>
              Retriever (AI RAG platform)
            </Link>
            .
          </>
        ) : (
          <>
            {' '}
            Explore live shipped work in{' '}
            <Link href="/playground" className={styles.inlineLink}>
              The Playground
            </Link>
            .
          </>
        )}
      </p>

      {/* Ongoing Third-Party Running Costs & Scope Boundaries */}
      <div className={styles.runningCostsGrid}>
        <div className={styles.scopeInfoCard}>
          <div className={styles.scopeInfoCardTitle}>
            Est. Monthly Third-Party Costs (Paid Directly)
          </div>
          <p className={styles.scopeInfoCardText}>
            Typical range:{' '}
            <strong>
              {formatMoney(currency === 'INR' ? runningCosts.totalMinINR : runningCosts.totalMinUSD, currency)}–
              {formatMoney(currency === 'INR' ? runningCosts.totalMaxINR : runningCosts.totalMaxUSD, currency)}/mo
            </strong>{' '}
            depending on traffic &amp; usage. Billed directly to your accounts — zero markup.
          </p>
          <ul className={styles.scopeInfoCardList}>
            {runningCosts.items.map((item) => (
              <li key={item.label}>
                <strong>{item.label}:</strong> {item.providers}
              </li>
            ))}
          </ul>
        </div>

        <div className={styles.scopeInfoCard}>
          <div className={styles.scopeInfoCardTitle}>
            What&apos;s Not Included &amp; Revisions
          </div>
          <ul className={styles.scopeInfoCardList}>
            <li>Third-party hosting, domain, SaaS, SMS/voice, and LLM API fees.</li>
            <li>Native iOS/Android App Store or Play Store builds (web/PWA included).</li>
            <li>Custom 3D art, photography, or copywriting unless selected in Brand Kit.</li>
            <li>Includes 2 revision rounds on staging; extra rounds or new features are quoted as Change Orders.</li>
          </ul>
        </div>
      </div>

      {/* Maintenance Selector */}
      <div className={styles.field}>
        <label className={styles.label}>
          <Wrench size={14} className={styles.inlineIcon} />
          Select Monthly Maintenance &amp; SLA Care Plan
        </label>
        <div className={styles.careGrid} role="radiogroup" aria-label="Maintenance Care Plan">
          {maintenancePlans.map((p, pIdx) => {
            const isSelected = selectedCareId === p.id;
            const isAutoRecommended = autoMaintenancePlanId === p.id;
            const isPopoverOpen = activePopoverId === p.id;
            return (
              <div
                key={p.id}
                ref={(el) => { careCardRefs.current[pIdx] = el; }}
                role="radio"
                aria-checked={isSelected}
                tabIndex={isSelected || (selectedCareIdx === -1 && pIdx === 0) ? 0 : -1}
                className={`${styles.careCard} ${isSelected ? styles.careCardSelected : ''}`}
                onClick={(ev) => {
                  if ((ev.target as HTMLElement).closest('button')) return;
                  onChangeField('selectedMaintenanceId', p.id);
                }}
                onKeyDown={(ev) => {
                  if ((ev.target as HTMLElement).closest('button')) return;
                  if (ev.key === 'Enter' || ev.key === ' ') {
                    ev.preventDefault();
                    onChangeField('selectedMaintenanceId', p.id);
                  } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowRight') {
                    ev.preventDefault();
                    focusCareCard((pIdx + 1) % maintenancePlans.length);
                  } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') {
                    ev.preventDefault();
                    focusCareCard((pIdx - 1 + maintenancePlans.length) % maintenancePlans.length);
                  } else if (ev.key === 'Home') {
                    ev.preventDefault();
                    focusCareCard(0);
                  } else if (ev.key === 'End') {
                    ev.preventDefault();
                    focusCareCard(maintenancePlans.length - 1);
                  }
                }}
              >
                <div className={styles.careHeader}>
                  <div className={styles.careTitleArea}>
                    <span className={styles.careTitle}>{p.name}</span>
                    {isAutoRecommended && (
                      <span className={styles.recommendedBadge}>Auto-Recommended for Scope</span>
                    )}
                  </div>
                  <div className={styles.carePriceArea}>
                    <span className={styles.carePrice}>
                      {p.priceINR === 0 ? 'Free / Self-Hosted' : formatPricePair(p.priceINR, p.priceUSD, currency)}
                    </span>
                    {p.priceINR > 0 && <span className={styles.carePeriod}>{p.period}</span>}
                    <button
                      type="button"
                      onClick={(ev) => {
                        popoverTriggerRef.current = ev.currentTarget;
                        togglePopover(ev, p.id);
                      }}
                      className={`${styles.infoBtn} ${isPopoverOpen ? styles.infoBtnActive : ''}`}
                      title="Click to view SLA Coverage & Technical Deliverables"
                      aria-label={`View SLA Coverage & Technical Deliverables for ${p.name}`}
                      aria-haspopup="dialog"
                      aria-expanded={isPopoverOpen}
                    >
                      <Info size={12} />
                    </button>
                  </div>
                </div>

                <p className={styles.careDesc}>{p.laymanDescription}</p>

                {isPopoverOpen && popoverAnchor && (
                  <Portal>
                    <>
                      <div
                        className={styles.popoverOverlay}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          closePopover(true);
                        }}
                      />
                      <div
                        className={styles.popoverPortal}
                        style={{ left: popoverAnchor.x, top: popoverAnchor.y }}
                        onClick={(ev) => ev.stopPropagation()}
                      >
                        <div
                          role="dialog"
                          aria-label={`${p.name} SLA Coverage`}
                          className={`${styles.popoverBox} ${styles.popoverStatic}`}
                        >
                          <div className={styles.popoverHeader}>
                            <span>
                              <Wrench size={12} className={styles.inlineIcon} />
                              SLA TECHNICAL COVERAGE
                            </span>
                            <button
                              ref={popoverCloseRef}
                              type="button"
                              onClick={() => closePopover(true)}
                              className={styles.popoverCloseBtn}
                              aria-label="Close details"
                            >
                              <X size={14} />
                            </button>
                          </div>
                          <div className={styles.popoverContent}>
                            <p className={styles.popoverDesc}>{p.techSpecs}</p>
                            {p.includes && p.includes.length > 0 && (
                              <ul className={styles.popoverList}>
                                {p.includes.map((inc, i) => (
                                  <li key={i}>{inc}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>
                      </div>
                    </>
                  </Portal>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className={styles.fieldGrid}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="intake-timeline">
            <Clock size={14} className={styles.inlineIcon} />
            Target Delivery Timeline
          </label>
          <select
            id="intake-timeline"
            className={styles.select}
            value={formData.timeline}
            aria-label="Target Delivery Timeline"
            onChange={(e) => onChangeField('timeline', e.target.value)}
          >
            {timelineOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
          {timelineEstimate && (
            <p className={`${styles.fieldHint} ${styles.timelineEstimateHint}`}>
              <Clock size={12} className={styles.inlineIcon} aria-hidden="true" />
              Estimated for your current scope: <strong>{timelineEstimate.recommendedSprintWeeks}</strong> (
              {timelineEstimate.calendarDaysMin}–{timelineEstimate.calendarDaysMax} days).
            </p>
          )}
          {timelineFit?.isTight && timelineFit.warning && (
            <p role="status" className={styles.timelineWarning}>
              <AlertCircle size={14} className={styles.timelineWarningIcon} aria-hidden="true" />
              <span>{timelineFit.warning}</span>
            </p>
          )}
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor="intake-additional-notes">
            <FileText size={14} className={styles.inlineIcon} />
            Specific Project Context &amp; Integrations
          </label>
          <input
            id="intake-additional-notes"
            type="text"
            className={styles.input}
            maxLength={2000}
            aria-label="Specific Project Context & Integrations"
            placeholder="e.g., Stripe, Hubspot, existing Postgres DB..."
            value={formData.additionalNotes}
            onChange={(e) => onChangeField('additionalNotes', e.target.value)}
          />
        </div>
      </div>

      <div className={styles.fieldGrid}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="intake-target-budget">
            <Wallet size={14} className={styles.inlineIcon} />
            Target Budget Ceiling (Optional)
          </label>
          <input
            id="intake-target-budget"
            type="text"
            className={styles.input}
            maxLength={120}
            placeholder="e.g., Target cap for Phase 1 MVP"
            value={formData.targetBudget || ''}
            onChange={(e) => onChangeField('targetBudget', e.target.value)}
          />
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor="intake-phase2-notes">
            <Sparkles size={14} className={styles.inlineIcon} />
            Nice-to-Have / Phase 2 Ideas (Optional)
          </label>
          <input
            id="intake-phase2-notes"
            type="text"
            className={styles.input}
            maxLength={1000}
            placeholder="Features we can defer to keep Phase 1 lean..."
            value={formData.phase2Notes || ''}
            onChange={(e) => onChangeField('phase2Notes', e.target.value)}
          />
        </div>
      </div>

      <div className={styles.fieldGrid}>
        <div className={styles.field}>
          <label className={styles.label}>
            <Cloud size={14} className={styles.inlineIcon} />
            Cloud Infrastructure &amp; Domain Hosting
          </label>
          <div className={styles.chipGrid} role="radiogroup" aria-label="Cloud Hosting Setup">
            <button
              type="button"
              role="radio"
              aria-checked={formData.hostingOwnership === 'client_owned'}
              className={`${styles.chipCard} ${formData.hostingOwnership === 'client_owned' ? styles.chipCardActive : ''}`}
              onClick={() => onChangeField('hostingOwnership', 'client_owned')}
            >
              <Globe size={14} className={styles.inlineIcon} />
              I already have a domain / hosting setup
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={formData.hostingOwnership === 'needs_setup'}
              className={`${styles.chipCard} ${formData.hostingOwnership === 'needs_setup' ? styles.chipCardActive : ''}`}
              onClick={() => onChangeField('hostingOwnership', 'needs_setup')}
            >
              <Cloud size={14} className={styles.inlineIcon} />
              Set up domain &amp; hosting for me (100% owned by me)
            </button>
          </div>
        </div>

        <div className={styles.field}>
          <label className={styles.label}>
            <Receipt size={14} className={styles.inlineIcon} />
            Tax &amp; Procurement Invoicing
          </label>
          <div className={styles.chipGrid} role="radiogroup" aria-label="Tax Invoicing Preference">
            <button
              type="button"
              role="radio"
              aria-checked={formData.taxInvoicingPreference === 'standard'}
              className={`${styles.chipCard} ${formData.taxInvoicingPreference === 'standard' ? styles.chipCardActive : ''}`}
              onClick={() => onChangeField('taxInvoicingPreference', 'standard')}
            >
              <FileCode size={14} className={styles.inlineIcon} />
              Standard Digital Receipt
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={formData.taxInvoicingPreference === 'corporate_gst'}
              className={`${styles.chipCard} ${formData.taxInvoicingPreference === 'corporate_gst' ? styles.chipCardActive : ''}`}
              onClick={() => onChangeField('taxInvoicingPreference', 'corporate_gst')}
            >
              <Building2 size={14} className={styles.inlineIcon} />
              GST / Corporate Invoice Required
            </button>
          </div>
          {formData.taxInvoicingPreference === 'corporate_gst' && (
            <p className={styles.chipHelpText}>
              <Building2 size={12} className={styles.inlineIcon} />
              {currency === 'USD'
                ? 'Baseline estimates reflect developer fees. International B2B engagements billed in USD are typically treated as zero-rated exports of services from India (no Indian GST added; applicable local taxes or reverse-charge rules remain the buyer\u2019s responsibility). Formal corporate invoices include export details.'
                : 'Baseline estimates reflect developer fees. Applicable 18% GST (with GSTIN input tax credit) will be itemized on formal corporate tax invoices.'}
            </p>
          )}
        </div>
      </div>

      {/* Deferred Lead Capture: Contact Email & Phone */}
      <div className={styles.field}>
        <label className={styles.label}>
          <Mail size={14} className={styles.inlineIcon} />
          Proposal Delivery &amp; Contact Details
        </label>
        <p className={styles.fieldHint}>
          Specify where you want your formal scope brief, milestone schedule, and proposal saved.
        </p>
        <div className={styles.fieldGrid}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="intake-contact-email">
              <Mail size={14} className={styles.inlineIcon} />
              Contact Email {!user && (
                <>
                  (Required to send brief){' '}
                  <span className={styles.requiredIndicator} aria-hidden="true">*</span>
                </>
              )}
            </label>
            <input
              id="intake-contact-email"
              type="email"
              inputMode="email"
              required={!user}
              aria-required={!user ? 'true' : undefined}
              aria-invalid={Boolean(contactEmailError)}
              aria-describedby={contactEmailError ? 'intake-contact-email-error' : undefined}
              className={`${styles.input} ${contactEmailError ? styles.inputError : ''}`}
              aria-label="Contact Email"
              placeholder="e.g., founder@company.com"
              value={formData.contactEmail || ''}
              onChange={(e) => onChangeField('contactEmail', e.target.value)}
            />
            {contactEmailError && (
              <p id="intake-contact-email-error" className={`${styles.fieldHint} ${styles.formError}`} role="alert">
                Please enter a valid contact email address so I can reply with your fixed quote.
              </p>
            )}
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="intake-contact-phone">
              <Phone size={14} className={styles.inlineIcon} />
              Contact Phone / WhatsApp (Optional)
            </label>
            <input
              id="intake-contact-phone"
              type="tel"
              inputMode="tel"
              className={styles.input}
              aria-label="Contact Phone or WhatsApp"
              placeholder="e.g., +91 99107 93616 / +1 (555) 019-2831"
              value={formData.contactPhone || ''}
              onChange={(e) => onChangeField('contactPhone', e.target.value)}
            />
          </div>
        </div>

        {isAdminEmail(user?.email) && (
          <div className={styles.field} style={{ marginTop: '0.75rem' }}>
            <label className={styles.label} htmlFor="intake-target-client-email">
              <ShieldCheck size={14} className={styles.inlineIcon} />
              Allot to Client Email (optional)
            </label>
            <input
              id="intake-target-client-email"
              type="email"
              inputMode="email"
              className={styles.input}
              aria-label="Allot to Client Email (optional)"
              placeholder="client@company.com — saves directly to client account without overwriting your admin draft"
              value={formData.targetClientEmail || ''}
              onChange={(e) => onChangeField('targetClientEmail', e.target.value)}
            />
          </div>
        )}
      </div>

      {/* Structured Commercial Guarantees + Expandable Full Terms */}
      <div className={`${styles.field} ${styles.termsSectionAnchor}`} ref={termsSectionRef} id="intake-commercial-terms">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
          <label className={styles.label} style={{ margin: 0 }}>
            <FileCode size={14} className={styles.inlineIcon} />
            Standard Commercial Terms &amp; Guarantees
          </label>
          <button
            type="button"
            className={styles.termsAccordionToggle}
            onClick={() => setTermsExpanded((prev) => !prev)}
            aria-expanded={termsExpanded}
            aria-controls="intake-commercial-terms-list"
          >
            <span>{termsExpanded ? 'Hide Full Legal Terms (8 Clauses) ▲' : 'View Full Legal Terms (8 Clauses) ▼'}</span>
          </button>
        </div>

        <div className={styles.guaranteesGrid}>
          <div className={styles.guaranteeCard}>
            <div className={styles.guaranteeHeader}>
              <Lock size={15} className={styles.guaranteeIcon} />
              <span>{activeSplit === '40/30/30' ? '40/30/30 Milestone Split' : '50% Milestone Lock'}</span>
            </div>
            <p className={styles.guaranteeDesc}>
              {activeSplit === '40/30/30'
                ? '40% deposit locks your sprint reservation, 30% clears at staging preview QA, and final 30% is due on live handoff.'
                : 'Deposit locks your sprint reservation. Final 50% balance is due only upon staging signoff and live handoff.'}
            </p>
          </div>

          <div className={styles.guaranteeCard}>
            <div className={styles.guaranteeHeader}>
              <ShieldCheck size={15} className={styles.guaranteeIcon} />
              <span>30-Day Post-Launch Warranty</span>
            </div>
            <p className={styles.guaranteeDesc}>
              Comprehensive bug fixes, performance tuning, and cross-browser fixes included at zero extra charge.
            </p>
          </div>

          <div className={styles.guaranteeCard}>
            <div className={styles.guaranteeHeader}>
              <Code2 size={15} className={styles.guaranteeIcon} />
              <span>100% IP Transfer</span>
            </div>
            <p className={styles.guaranteeDesc}>
              Full intellectual property, Git codebase repository, and production deployment credentials transfer to you.
            </p>
          </div>

          <div className={styles.guaranteeCard}>
            <div className={styles.guaranteeHeader}>
              <Scale size={15} className={styles.guaranteeIcon} />
              <span>Capped Commercial Liability</span>
            </div>
            <p className={styles.guaranteeDesc}>
              Professional indemnity capped strictly at developer fees paid; governed under New Delhi jurisdiction.
            </p>
          </div>
        </div>

        {termsExpanded && (
          <div
            id="intake-commercial-terms-list"
            ref={termsContentRef}
            tabIndex={-1}
            className={styles.termsContentBox}
          >
            {termsList.map((t, idx) => (
              <p key={idx}>{t}</p>
            ))}
          </div>
        )}
      </div>

      {/* Milestone Payment Schedule Selector */}
      <div className={styles.paymentSplitSection}>
        <label className={styles.fieldLabel}>MILESTONE PAYMENT SCHEDULE</label>
        <div className={styles.paymentSplitGrid} role="radiogroup" aria-label="Milestone Payment Schedule">
          <button
            type="button"
            role="radio"
            aria-checked={activeSplit === '50/50'}
            onClick={() => onChangeField('paymentStructure', '50/50')}
            className={`${styles.paymentSplitCard} ${activeSplit === '50/50' ? styles.paymentSplitCardActive : ''}`}
          >
            <div className={styles.paymentSplitHeader}>
              <span className={styles.paymentSplitTitle}>50% / 50% Standard</span>
              <span className={styles.paymentSplitTag}>2 Tranches</span>
            </div>
            <span className={styles.paymentSplitDesc}>
              50% upfront sprint deposit and 50% upon staging sign-off &amp; live launch.
            </span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={activeSplit === '40/30/30'}
            onClick={() => onChangeField('paymentStructure', '40/30/30')}
            className={`${styles.paymentSplitCard} ${activeSplit === '40/30/30' ? styles.paymentSplitCardActive : ''}`}
          >
            <div className={styles.paymentSplitHeader}>
              <span className={styles.paymentSplitTitle}>40% / 30% / 30% Milestone</span>
              <span className={styles.paymentSplitRecTag}>Recommended for ₹1.5L+ / $2k+</span>
            </div>
            <span className={styles.paymentSplitDesc}>
              40% sprint kickoff, 30% mid-sprint staging beta QA, and 30% production live handoff.
            </span>
          </button>
        </div>
      </div>

      {/* Visual Payment Milestones with Real Computed Cash Figures */}
      <div className={styles.paymentMilestones}>
        <div className={styles.milestoneStep}>
          <span className={styles.milestoneBadge}>{activeSplit === '40/30/30' ? '40%' : '50%'}</span>
          <span className={styles.milestoneTitle}>Upfront Deposit</span>
          <span className={styles.milestoneAmount}>
            {formatPricePair(depositINR, depositUSD, currency)}
          </span>
        </div>
        <div className={styles.milestoneConnector} />
        {activeSplit === '40/30/30' ? (
          <div className={styles.milestoneStep}>
            <span className={styles.milestoneBadge}>30%</span>
            <span className={styles.milestoneTitle}>Staging Beta QA</span>
            <span className={styles.milestoneAmount}>
              {formatPricePair(betaINR, betaUSD, currency)}
            </span>
          </div>
        ) : (
          <div className={styles.milestoneStep}>
            <span className={styles.milestoneBadge}>Build</span>
            <span className={styles.milestoneTitle}>Development &amp; QA</span>
            <span className={styles.milestoneAmount}>Sprint Milestone</span>
          </div>
        )}
        <div className={styles.milestoneConnector} />
        <div className={styles.milestoneStep}>
          <span className={styles.milestoneBadge}>{activeSplit === '40/30/30' ? '30%' : '50%'}</span>
          <span className={styles.milestoneTitle}>Final Handoff</span>
          <span className={styles.milestoneAmount}>
            {formatPricePair(balanceINR, balanceUSD, currency)}
          </span>
        </div>
      </div>

      {/* Mandated Pre-submission Agreement Checkbox */}
      <div className={styles.termsCheckboxBox}>
        <div className={styles.checkboxLabel}>
          <input
            id="intake-agreed-to-terms"
            type="checkbox"
            className={styles.checkboxInput}
            checked={formData.agreedToTerms}
            aria-labelledby="intake-terms-prefix intake-terms-link intake-terms-suffix"
            onChange={(e) => onChangeField('agreedToTerms', e.target.checked)}
          />
          <span className={styles.checkboxTextGroup}>
            <label id="intake-terms-prefix" htmlFor="intake-agreed-to-terms" className={styles.checkboxInlineLabel}>
              I agree to the{' '}
            </label>
            <button
              type="button"
              id="intake-terms-link"
              className={styles.termsInlineBtn}
              onClick={handleOpenAndScrollToTerms}
              aria-expanded={termsExpanded}
              aria-controls="intake-commercial-terms-list"
            >
              Master Services Agreement &amp; Standard Commercial Terms
            </button>
            <label id="intake-terms-suffix" htmlFor="intake-agreed-to-terms" className={styles.checkboxInlineLabel}>
              {' '}
              ({activeSplit === '40/30/30'
                ? '40% upfront / 30% staging beta / 30% live launch split'
                : '50% upfront deposit lock'}
              , 30-day warranty, liability capped at fees paid, New Delhi jurisdiction, and 100% IP transfer upon final payment).
            </label>
          </span>
        </div>
        {agreedToTermsError && !formData.agreedToTerms && (
          <p className={`${styles.fieldHint} ${styles.formError}`} role="alert">
            You must accept the terms to submit your scope.
          </p>
        )}
      </div>
    </div>
  );
}
