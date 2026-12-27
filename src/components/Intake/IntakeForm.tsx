'use client';

import React, { useRef, useEffect, useSyncExternalStore } from 'react';
import Link from 'next/link';
import {
  Building2,
  SlidersHorizontal,
  Palette,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Download,
  Rocket,
  Send,
} from 'lucide-react';
import { useTheme, type Audience } from '@/context/ThemeContext';
import { useAuth } from '@/context/AuthContext';
import type {
  FeatureItem,
  ResumeData,
} from '@/data/resume';
import {
  formatPricePair,
  resolveFeatureDependencies,
} from '@/lib/pricing';
import { useLenis } from 'lenis/react';

import { useIntakeFormState, type IntakePreset } from './useIntakeFormState';
import { ServiceTypeGate } from './ServiceTypeGate';
import { StepGoalArchetype } from './StepGoalArchetype';
import { StepTechnicalScope } from './StepTechnicalScope';
import { StepBrandKit } from './StepBrandKit';
import { StepCommercials } from './StepCommercials';
import { StepDiagnosticIntake } from './StepDiagnosticIntake';
import { StepDiagnosticRequest } from './StepDiagnosticRequest';
import { QuickServiceFlow } from './QuickServiceFlow';
import { StickyPriceBar } from './StickyPriceBar';
import { ArchitectureCartDrawer } from './ArchitectureCartDrawer';
import { ScopeCopilotDrawer } from './ScopeCopilotDrawer';
import { DependencyCascadeModal } from './DependencyCascadeModal';
import type { CurrentScopeContext } from './InlineScopingChatCard';

import styles from './intakeStyles';



export interface IntakeFormProps {
  resumeData: ResumeData | null;
  initialPreset?: IntakePreset | null;
  defaultAudience?: Audience;
  defaultRegion?: string | null;
}

const emptySubscribe = () => () => {};

export default function IntakeForm({
  resumeData,
  initialPreset = null,
  defaultAudience = 'business',
  defaultRegion = null,
}: IntakeFormProps) {
  const isHydrated = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const { theme, audience } = useTheme();
  const { user, loading: authLoading } = useAuth();
  const activeAudience: Audience = audience ?? defaultAudience;
  const isNoir = theme === 'noir';
  const lenis = useLenis();
  const containerRef = useRef<HTMLDivElement>(null);
  const stepHeadingRef = useRef<HTMLDivElement>(null);
  const formTitleId = 'scoping-form-title';

  const state = useIntakeFormState(resumeData, initialPreset, user, isNoir, defaultRegion);

  const {
    goals,
    engines,
    features,
    brandAssets,
    maintenancePlans,
    quickServices,
    currentStep,
    setCurrentStep,
    engagementMode,
    setEngagementMode,
    diagnosticData,
    setDiagnosticData,
    validateDiagnosticStep1,
    enterDiagnosticMode,
    auditEngine,
    serviceType,
    setServiceType,
    currency,
    setCurrency,
    selectedQuickServices,
    setSelectedQuickServices,
    quickStep,
    setQuickStep,
    quickFormData,
    setQuickFormData,
    selectedGoalCategory,
    setSelectedGoalCategory,
    selectedQuickCategory,
    setSelectedQuickCategory,
    showEngineOverride,
    setShowEngineOverride,
    showMobileFormula,
    setShowMobileFormula,
    submitted,
    submittedEmail,
    submitAttempted,
    emailSubmitAttempted,
    setEmailSubmitAttempted,
    submitting,
    generatingPdf,
    errorMsg,
    setErrorMsg,
    validateStep1,
    activePopoverId,
    setActivePopoverId,
    popoverAnchor,
    setPopoverAnchor,
    lockedHintId,
    triggerLockedHint,
    recaptchaUnavailable,
    setRecaptchaUnavailable,
    loadRecaptchaScript,
    formData,
    setFormData,
    currentArchetype,
    selectedEngine,
    shouldSkipBrandStep,
    autoMaintenancePlanId,
    totalCost,
    quickQuote,
    quickPaymentStructure,
    quickMaintenancePlan,
    generatedScopeCode,
    isCartOpen,
    setIsCartOpen,
    appliedPromo,
    promoWarning,
    applyPromoCode,
    removePromoCode,
    addFeature,

    cascadeState,
    requestRemoveFeature,
    confirmCascadeRemoval,
    cancelCascadeRemoval,
    handleDownloadPDF,
    handleDownloadQuickPDF,
    handleCopyShareableUrl,
    togglePopover,
    handleGoalChange,
    applyBlueprint,
    handleSubmitOnline,
    handleQuickSubmit,
    handleFastPass,
    handleQuickFastPass,
    handleProceedToDashboard,
    isAdminTargetAllotment,
    chatSessionId,
    setChatSessionId,
    chatTranscript,
    setChatTranscript,
    timelineEstimate,
    diagnosticTermsError,
    setDiagnosticTermsError,
    hasRestoredDraft,
    clearDraft,
  } = state;

  const [isCopilotDrawerOpen, setIsCopilotDrawerOpen] = React.useState(false);
  const [focusScopingPrompt, setFocusScopingPrompt] = React.useState(false);
  const prevStepRef = React.useRef(currentStep);

  const currentScopeContext: CurrentScopeContext = React.useMemo(() => ({
    currentStep,
    baseEngineId: selectedEngine.id,
    selectedFeatures: formData.selectedFeatures,
    selectedBrandAssetId: formData.selectedBrandAssetId,
    selectedMaintenanceId: formData.selectedMaintenanceId,
    totalINR: totalCost.totalINR,
    totalUSD: totalCost.totalUSD,
    scopeCode: generatedScopeCode,
  }), [
    currentStep,
    selectedEngine.id,
    formData.selectedFeatures,
    formData.selectedBrandAssetId,
    formData.selectedMaintenanceId,
    totalCost.totalINR,
    totalCost.totalUSD,
    generatedScopeCode,
  ]);

  const handleValidateAndNavigate = React.useCallback((targetStep: number, options?: { skipStep1Validation?: boolean }) => {
    setFocusScopingPrompt(false);
    // Defer targetAudience validation to final submission so prospects can browse Step 2–4 pricing freely
    if (engagementMode === 'fde' && currentStep === 1 && targetStep > 1 && !options?.skipStep1Validation) {
      if (!validateStep1()) {
        setIsCartOpen(false);
        setIsCopilotDrawerOpen(false);
        return;
      }
    }
    setErrorMsg('');
    const finalStep = targetStep === 3 && shouldSkipBrandStep ? 4 : targetStep;
    setCurrentStep(finalStep);
  }, [engagementMode, currentStep, shouldSkipBrandStep, validateStep1, setErrorMsg, setCurrentStep, setIsCartOpen, setIsCopilotDrawerOpen]);

  const handleAiNavigateStep = React.useCallback((targetStep: number) => {
    handleValidateAndNavigate(targetStep, { skipStep1Validation: targetStep === 2 });
  }, [handleValidateAndNavigate]);

  const handleNextStep = React.useCallback(() => {
    setFocusScopingPrompt(false);
    if (engagementMode === 'fde' && currentStep === 1 && !validateStep1()) {
      return;
    }
    setErrorMsg('');
    if (currentStep === 2 && shouldSkipBrandStep) {
      setCurrentStep(4);
    } else if (currentStep < 4) {
      setCurrentStep((prev) => prev + 1);
    }
  }, [engagementMode, currentStep, shouldSkipBrandStep, validateStep1, setErrorMsg, setCurrentStep]);

  useEffect(() => {
    if (prevStepRef.current === currentStep) {
      return;
    }
    prevStepRef.current = currentStep;
    if (containerRef.current) {
      if (lenis) {
        lenis.scrollTo(containerRef.current, { offset: -90, duration: 0.8 });
      } else {
        const top = containerRef.current.getBoundingClientRect().top + window.scrollY - 90;
        window.scrollTo({ top, behavior: 'smooth' });
      }
      setTimeout(() => {
        stepHeadingRef.current?.focus({ preventScroll: true });
      }, 100);
    }
  }, [currentStep, lenis]);

  const dependsOnMap = React.useMemo(() => {
    const map: Record<string, { id: string; label: string }[]> = {};
    features.forEach((f: FeatureItem) => {
      if (f.dependsOn && f.dependsOn.length > 0) {
        f.dependsOn.forEach((prereqId: string) => {
          if (!map[prereqId]) map[prereqId] = [];
          if (!map[prereqId].some((item) => item.id === f.id)) {
            map[prereqId].push({ id: f.id, label: f.label });
          }
        });
      }
    });
    return map;
  }, [features]);

  const lockedFeatureIds = React.useMemo(() => {
    return features
      .filter(
        (f: FeatureItem) =>
          currentArchetype?.compulsoryFeatureLabels?.includes(f.label) ||
          (formData.projectStartType === 'legacy_rebuild' && f.autoIncludeOnLegacy)
      )
      .map((f: FeatureItem) => f.id);
  }, [currentArchetype, formData.projectStartType, features]);

  const priceInCurrency = (inr: number, usd: number) =>
    formatPricePair(inr, usd, currency);

  const handleFeatureToggle = React.useCallback((featureId: string) => {
    const targetFeature = features.find((f: FeatureItem) => f.id === featureId);
    if (!targetFeature) return;

    const isCompulsory = currentArchetype.compulsoryFeatureLabels.includes(targetFeature.label);
    const isLegacyRequired =
      formData.projectStartType === 'legacy_rebuild' && targetFeature.autoIncludeOnLegacy;

    if (isCompulsory || isLegacyRequired) {
      triggerLockedHint(featureId);
      return;
    }

    const exists = formData.selectedFeatures.includes(featureId);
    if (exists) {
      requestRemoveFeature(featureId);
    } else {
      addFeature(featureId);
    }
  }, [currentArchetype, formData.projectStartType, formData.selectedFeatures, features, triggerLockedHint, requestRemoveFeature, addFeature]);

  const handleScopeStartTypeChange = (type: 'greenfield' | 'legacy_rebuild') => {
    setFormData((prev) => {
      let updatedFeatures = [...prev.selectedFeatures];
      if (type === 'legacy_rebuild') {
        const legacyIds = features
          .filter((f: FeatureItem) => f.autoIncludeOnLegacy)
          .map((f: FeatureItem) => f.id);
        const merged = new Set([...updatedFeatures, ...legacyIds]);
        updatedFeatures = Array.from(merged);
      }
      return {
        ...prev,
        projectStartType: type,
        selectedFeatures: updatedFeatures,
      };
    });
  };

  const applySmartPreset = (presetType: 'essential' | 'growth' | 'ai') => {
    let presetIds: string[] = [];
    if (presetType === 'essential') {
      presetIds = ['auth', 'admin'];
    } else if (presetType === 'growth') {
      presetIds = ['auth', 'admin', 'payments', 'email', 'cms', 'integrations'];
    } else if (presetType === 'ai') {
      presetIds = ['auth', 'admin', 'ai_rag', 'ai_agents', 'ai_voice_agent', 'integrations'];
    }

    const compulsoryIds = currentArchetype.compulsoryFeatureLabels
      .map((label: string) => features.find((f: FeatureItem) => f.label === label)?.id)
      .filter(Boolean) as string[];

    const mergedIds = new Set([
      ...presetIds,
      ...compulsoryIds,
    ]);

    if (formData.projectStartType === 'legacy_rebuild') {
      features
        .filter((f: FeatureItem) => f.autoIncludeOnLegacy)
        .forEach((f: FeatureItem) => mergedIds.add(f.id));
    }

    const extraIds = resolveFeatureDependencies(Array.from(mergedIds), features);
    extraIds.forEach((id: string) => mergedIds.add(id));

    setFormData((prev) => ({
      ...prev,
      selectedFeatures: Array.from(mergedIds),
    }));
  };

  const steps = [
    { num: 1, title: 'Identity', icon: Building2 },
    { num: 2, title: 'Technical Scope', icon: SlidersHorizontal },
    { num: 3, title: 'Brand Kit', icon: Palette },
    { num: 4, title: 'Commercials & SLA', icon: ShieldCheck },
  ];

  const timelineOptions = resumeData?.intake?.timelineOptions || [
    'Fast-Track MVP (2–3 weeks)',
    'Standard (3–4 weeks)',
    'Enterprise Scale (6–8 weeks)',
  ];

  const termsList = resumeData?.intake?.termsAndConditions || [
    '1. Payment Milestone Structure: 50% Upfront Deposit required to initiate sprint architecture & development. 50% Final Balance due upon completion and prior to production domain cutover and IP handoff.',
    '2. Scope Creep & Change Orders: Features, pages, or integrations not specified in this baseline architecture brief are handled as formal Change Orders quoted at standard milestone rates.',
    '3. Intellectual Property (IP) Transfer: 100% of custom codebase, design tokens, and database schemas transfer irrevocably to the client upon receipt of 100% cleared contract funds.',
    '4. Third-Party Billing & Upstream Infrastructure: Client maintains direct ownership of hosting (Vercel), database (Supabase), and model APIs (OpenAI, Anthropic, Gemini, Groq). Developer is not liable for upstream cloud/LLM provider outages, rate limits, or platform pricing changes.',
    '5. AI Quality & Hallucination Disclaimer: Generative AI and vector search outputs are probabilistic by nature. While best-practice hybrid retrieval, prompt guardrails, and validation tests are implemented, Developer does not guarantee zero AI hallucinations or model errors.',
    '6. Project Dormancy & Abandonment: If client feedback, required assets, or approvals stall for more than 30 consecutive calendar days without written extension, the project is deemed dormant; the upfront deposit is forfeited to compensate allocated engineering bandwidth, and resuming requires a restaging fee.',
    '7. Limitation of Liability: To the maximum extent permitted by applicable law, Developer\'s total cumulative liability arising out of or related to this engagement is strictly capped at the total fees actually paid by Client under this specific SOW. Developer is not liable for indirect, incidental, or lost-profit damages.',
    '8. Governing Law & Jurisdiction: This agreement is governed by the laws of India. Any unresolved dispute is subject to amicable mediation, followed if necessary by binding arbitration or the exclusive territorial jurisdiction of the competent courts in New Delhi, India.',
  ];

  const displaySubmittedEmail =
    submittedEmail ||
    (isAdminTargetAllotment ? formData.targetClientEmail?.trim().toLowerCase() : '') ||
    user?.email ||
    (serviceType === 'quick' ? quickFormData.contactEmail.trim() : formData.contactEmail.trim());

  const isGuestEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((formData.contactEmail || '').trim());
  const contactEmailError =
    !user &&
    !isGuestEmailValid &&
    (Boolean(errorMsg && errorMsg.toLowerCase().includes('valid contact email')) ||
      submitted ||
      emailSubmitAttempted);

  const isDiagnosticMode = serviceType === 'full' && engagementMode === 'fde';

  const resetServiceType = () => {
    const leavingDiagnostic = engagementMode === 'fde' || formData.selectedBaseEngineId === 'ai_strategy_audit';
    setSelectedQuickServices([]);
    setQuickStep(1);
    setErrorMsg('');
    setActivePopoverId(null);
    setPopoverAnchor(null);
    setFocusScopingPrompt(false);
    setEngagementMode('productized');
    if (leavingDiagnostic) {
      const defaultEngineId = engines.find((e) => e.id !== 'ai_strategy_audit')?.id || engines[0]?.id || 'saas';
      setFormData((prev) => ({
        ...prev,
        projectGoal: '',
        selectedBaseEngineId: defaultEngineId,
        selectedMaintenanceId: '',
      }));
    }
    setCurrentStep(1);
    setServiceType(null);
  };

  const handleStartProblemBrief = React.useCallback(() => {
    setFocusScopingPrompt(true);
    setCurrentStep(1);
    setServiceType('full');
  }, [setCurrentStep, setServiceType]);

  const handleScopingPromptFocused = React.useCallback(() => {
    setFocusScopingPrompt(false);
  }, []);

  return (
    <section
      className={styles.intakeSection}
      id="scoping-form"
      ref={containerRef}
      onClick={() => {
        setActivePopoverId(null);
        setPopoverAnchor(null);
      }}
    >
      <div className={styles.container}>
        <div className={styles.card}>
          <div className={styles.trustBar} role="note">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>
              One-person engineering &amp; AI studio vs. bloated boutique agencies — 1–3 week sprints, zero account-manager overhead, and 100% ownership from Day 1.
            </span>
          </div>
          <div className={styles.header}>
            <h3 id={formTitleId} className={styles.title}>
              {activeAudience === 'business'
                ? 'Project Scope & Instant Estimate'
                : 'Interactive Scoping & Estimate Engine'}
            </h3>
            <p className={styles.subtitle}>
              {activeAudience === 'business'
                ? 'Pick what you need below for an itemized instant estimate (fixed price after review) and downloadable PDF brief — no sales calls.'
                : 'Configure your web architecture, itemized modules, brand assets, and maintenance care plan for an instant estimate (fixed price after review).'}
            </p>
            <div className={styles.currencyToggle} role="group" aria-label="Currency Preference">
              <button
                type="button"
                aria-pressed={currency === 'INR'}
                className={`${styles.currencyBtn} ${currency === 'INR' ? styles.currencyActive : ''}`}
                onClick={() => setCurrency('INR')}
                title="Show all prices in Indian Rupees"
              >
                ₹ INR Rates
              </button>
              <button
                type="button"
                aria-pressed={currency === 'USD'}
                className={`${styles.currencyBtn} ${currency === 'USD' ? styles.currencyActive : ''}`}
                onClick={() => setCurrency('USD')}
                title="Show all prices in US Dollars"
              >
                $ USD Rates
              </button>
            </div>
            {isHydrated && hasRestoredDraft && !submitted && serviceType !== null && (
              <p
                style={{
                  margin: '0.5rem auto 0',
                  fontSize: '0.78rem',
                  color: 'var(--color-text-muted, var(--color-text))',
                  opacity: 0.9,
                }}
              >
                Resumed your saved draft from this browser.{' '}
                <button
                  type="button"
                  onClick={() => {
                    clearDraft({ resetFields: true });
                    resetServiceType();
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    color: 'var(--pop-blue)',
                    textDecoration: 'underline',
                    cursor: 'pointer',
                    font: 'inherit',
                  }}
                >
                  Start fresh
                </button>
              </p>
            )}
          </div>

          {submitted ? (
            <div className={styles.submittedCard}>
              <div className={styles.submittedIcon}>
                <CheckCircle2 size={44} />
              </div>
              <h3 className={styles.submittedTitle}>
                {isDiagnosticMode ? 'Your problem brief is in.' : 'Your brief is with me.'}
              </h3>
              <p className={styles.submittedText}>
                {isDiagnosticMode ? (
                  <>
                    I&apos;ll review fit within 24 hours and reply
                    {displaySubmittedEmail ? (
                      <>
                        {' '}at <strong>{displaySubmittedEmail}</strong>
                      </>
                    ) : null}
                    {' '}with next steps (async, or an optional 15–20 min unpacking session if helpful).
                  </>
                ) : (
                  <>
                    I&apos;ll review this scope personally and reply within 24 hours
                    {displaySubmittedEmail ? (
                      <>
                        {' '}at <strong>{displaySubmittedEmail}</strong>
                      </>
                    ) : null}
                    . Your PDF is ready now — keep it for your records.
                  </>
                )}
              </p>
              <p className={styles.submittedRef}>
                Scope reference: <strong>{generatedScopeCode}</strong>
              </p>
              <div className={styles.submittedActions}>
                <button
                  type="button"
                  onClick={serviceType === 'quick' ? handleDownloadQuickPDF : handleDownloadPDF}
                  disabled={generatingPdf}
                  className={`${styles.btn} ${styles.btnSecondary} ${generatingPdf ? styles.btnDisabled : ''}`}
                >
                  <Download size={16} />
                  <span>{generatingPdf ? 'GENERATING PDF...' : 'Download Proposal PDF'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleProceedToDashboard}
                  className={`${styles.btn} ${styles.btnPrimary}`}
                >
                  <span>{isAdminTargetAllotment ? 'Open Admin Control Center' : 'Continue to Dashboard'}</span>
                  <ArrowRight size={16} />
                </button>

                <Link href="/#contact" className={`${styles.btn} ${styles.btnSecondary}`}>
                  <Send size={16} />
                  <span>Send a message</span>
                </Link>
              </div>
            </div>
          ) : !isHydrated || serviceType === null ? (
            <ServiceTypeGate
              onSelectType={(type) => {
                setFocusScopingPrompt(false);
                setEngagementMode('productized');
                setServiceType(type);
              }}
              onSelectDiagnostic={enterDiagnosticMode}
              onStartProblemBrief={handleStartProblemBrief}
            />
          ) : isDiagnosticMode ? (
            <>
              <div className={styles.progressContainer}>
                <div className={styles.progressBarTrack} aria-hidden="true">
                  <div
                    className={styles.progressBarFill}
                    style={{ width: `${(Math.min(currentStep, 2) / 2) * 100}%` }}
                  />
                </div>
                <div className={styles.stepIndicator} role="tablist" aria-label="Problem Diagnosis Steps">
                  {[
                    { num: 1, title: 'Problem Brief', icon: Building2 },
                    { num: 2, title: 'Request Diagnosis', icon: ShieldCheck },
                  ].map((s) => {
                    const Icon = s.icon;
                    const isActive = currentStep === s.num;
                    const isDone = currentStep > s.num;
                    return (
                      <button
                        key={s.num}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        aria-label={`Step ${s.num}: ${s.title}`}
                        className={`${styles.stepItem} ${isActive ? styles.stepItemActive : ''} ${isDone ? styles.stepItemDone : ''}`}
                        onClick={() => {
                          if (s.num === 2 && !validateDiagnosticStep1()) return;
                          setErrorMsg('');
                          setCurrentStep(s.num);
                        }}
                      >
                        <div className={`${styles.stepBadge} ${isActive ? styles.stepBadgeActive : ''} ${isDone ? styles.stepBadgeDone : ''}`}>
                          {isDone ? <CheckCircle2 size={16} /> : <Icon size={16} />}
                        </div>
                        <span className={`${styles.stepLabel} ${isActive ? styles.stepLabelActive : ''}`}>
                          {s.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className={styles.mobileStepSubhead} aria-live="polite">
                  <span>STEP {Math.min(currentStep, 2)} OF 2</span>
                  <strong>{currentStep === 1 ? 'Problem Brief' : 'Request Diagnosis'}</strong>
                </div>
              </div>

              <form onSubmit={handleSubmitOnline} aria-labelledby={formTitleId} noValidate>
                {currentStep === 1 ? (
                  <StepDiagnosticIntake
                    formData={formData}
                    diagnosticData={diagnosticData}
                    onChangeField={(field, val) => {
                      setFormData((prev) => ({ ...prev, [field]: val }));
                    }}
                    onChangeDiagnostic={(field, val) => {
                      setDiagnosticData((prev) => ({ ...prev, [field]: val }));
                      if (errorMsg) setErrorMsg('');
                    }}
                    onResetServiceType={resetServiceType}
                    stepHeadingRef={stepHeadingRef}
                    errorMsg={errorMsg}
                  />
                ) : (
                  <StepDiagnosticRequest
                    currency={currency}
                    auditPriceINR={auditEngine?.priceINR ?? 20000}
                    auditPriceUSD={auditEngine?.priceUSD ?? 300}
                    companyName={formData.companyName}
                    contactEmail={formData.contactEmail}
                    isLoggedIn={Boolean(user)}
                    diagnosticData={diagnosticData}
                    onChangeField={(field, val) => {
                      setFormData((prev) => ({ ...prev, [field]: val }));
                      if (field === 'contactEmail') {
                        setEmailSubmitAttempted(false);
                        if (errorMsg.toLowerCase().includes('email')) setErrorMsg('');
                      }
                    }}
                    onToggleTermsAccepted={(accepted) => {
                      setDiagnosticData((prev) => ({ ...prev, diagnosticTermsAccepted: accepted }));
                      if (accepted) {
                        setDiagnosticTermsError(false);
                        if (errorMsg.toLowerCase().includes('diagnosis fee terms')) setErrorMsg('');
                      }
                    }}
                    emailError={contactEmailError}
                    termsError={diagnosticTermsError}
                    stepHeadingRef={stepHeadingRef}
                  />
                )}

                {errorMsg && (
                  <p id="form-error" role="alert" aria-live="assertive" className={styles.formError}>
                    {errorMsg}
                  </p>
                )}

                {promoWarning && (
                  <p id="promo-warning" role="alert" aria-live="polite" className={styles.formError}>
                    Promo notice: {promoWarning}
                  </p>
                )}

                <div className={styles.actions}>
                  <div className={styles.leftActions}>
                    {currentStep > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg('');
                          setCurrentStep(1);
                        }}
                        className={`${styles.btn} ${styles.btnSecondary}`}
                      >
                        <ArrowLeft size={16} />
                        <span>BACK TO PROBLEM BRIEF</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleDownloadPDF}
                      disabled={generatingPdf}
                      className={`${styles.btn} ${styles.btnSecondary} ${generatingPdf ? styles.btnDisabled : ''}`}
                    >
                      <Download size={16} />
                      <span>{generatingPdf ? 'GENERATING PDF...' : 'DOWNLOAD BRIEF PDF'}</span>
                    </button>
                  </div>

                  <div className={styles.submitWrapper}>
                    {currentStep === 1 ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (validateDiagnosticStep1()) {
                            setErrorMsg('');
                            setCurrentStep(2);
                          }
                        }}
                        className={`${styles.btn} ${styles.btnPrimary}`}
                      >
                        <span>NEXT: REQUEST DIAGNOSIS</span>
                        <ArrowRight size={16} />
                      </button>
                    ) : (
                      <>
                        <button
                          type="submit"
                          disabled={submitting}
                          className={`${styles.btn} ${styles.btnPrimary} ${submitting ? styles.btnDisabled : ''}`}
                        >
                          <span>{submitting ? 'SUBMITTING...' : 'Request 48-hour diagnosis'}</span>
                          <Send size={16} />
                        </button>
                        <p className={styles.checkoutReassurance}>
                          Free fit review within 24 hours — no card charged today.
                        </p>
                      </>
                    )}
                  </div>
                </div>
              </form>
            </>
          ) : serviceType === 'quick' ? (
            <QuickServiceFlow
              quickServices={quickServices}
              selectedQuickServices={selectedQuickServices}
              setSelectedQuickServices={setSelectedQuickServices}
              quickStep={quickStep}
              setQuickStep={setQuickStep}
              quickFormData={quickFormData}
              setQuickFormData={setQuickFormData}
              selectedQuickCategory={selectedQuickCategory}
              setSelectedQuickCategory={setSelectedQuickCategory}
              quickQuote={quickQuote}
              currency={currency}
              user={user}
              promoCode={appliedPromo}
              onApplyPromo={applyPromoCode}
              onRemovePromo={removePromoCode}
              paymentStructure={quickPaymentStructure}
              onChangePaymentStructure={(structure) =>
                setFormData((prev) => ({ ...prev, paymentStructure: structure }))
              }
              maintenancePlans={maintenancePlans}
              quickMaintenancePlanId={quickMaintenancePlan?.id}
              onSelectMaintenancePlan={(planId) =>
                setFormData((prev) => ({ ...prev, selectedMaintenanceId: planId }))
              }
              submitting={submitting}
              generatingPdf={generatingPdf}
              errorMsg={errorMsg}
              activePopoverId={activePopoverId}
              setActivePopoverId={setActivePopoverId}
              popoverAnchor={popoverAnchor}
              setPopoverAnchor={setPopoverAnchor}
              onResetServiceType={resetServiceType}
              onQuickSubmit={handleQuickSubmit}
              onQuickFastPass={handleQuickFastPass}
              onDownloadPDF={handleDownloadQuickPDF}
              onClearError={() => setErrorMsg('')}
              togglePopover={togglePopover}
            />
          ) : (
            <>
              {/* Stepper Navigation */}
              <div className={styles.progressContainer}>
                <div className={styles.progressBarTrack} aria-hidden="true">
                  <div
                    className={styles.progressBarFill}
                    style={{ width: `${(currentStep / 4) * 100}%` }}
                  />
                </div>
                <div className={styles.stepIndicator} role="tablist" aria-label="Scoping Wizard Steps">
                  {steps.map((s) => {
                    const Icon = s.icon;
                    const isActive = currentStep === s.num;
                    const isDone = currentStep > s.num || (currentStep === 4 && s.num === 3 && shouldSkipBrandStep);
                    const isSkipped = s.num === 3 && shouldSkipBrandStep;
                    return (
                      <button
                        key={s.num}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        aria-label={`Step ${s.num}: ${s.title}`}
                        className={`${styles.stepItem} ${isActive ? styles.stepItemActive : ''} ${isDone ? styles.stepItemDone : ''} ${isSkipped ? styles.stepItemSkipped : ''}`}
                        onClick={() => !isSkipped && handleValidateAndNavigate(s.num)}
                        disabled={isSkipped}
                        title={isSkipped ? 'Brand Kit skipped (Standalone / Widget scope)' : `Go to Step ${s.num}: ${s.title}`}
                      >
                        <div className={`${styles.stepBadge} ${isActive ? styles.stepBadgeActive : ''} ${isDone ? styles.stepBadgeDone : ''} ${isSkipped ? styles.stepBadgeSkipped : ''}`}>
                          {isDone ? <CheckCircle2 size={16} /> : <Icon size={16} />}
                        </div>
                        <span className={`${styles.stepLabel} ${isActive ? styles.stepLabelActive : ''}`}>
                          {isSkipped ? 'Brand (N/A)' : s.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className={styles.mobileStepSubhead} aria-live="polite">
                  <span>STEP {currentStep} OF 4</span>
                  <strong>{steps[currentStep - 1].title}{shouldSkipBrandStep && currentStep !== 3 ? ' (Brand N/A)' : ''}</strong>
                </div>
                <div className="sr-only" aria-live="polite" aria-atomic="true">
                  Step {currentStep} of 4: {steps[currentStep - 1].title}
                </div>
              </div>

              <form onSubmit={handleSubmitOnline} aria-labelledby={formTitleId} noValidate>
                {currentStep === 1 && (
                  <StepGoalArchetype
                    goals={goals}
                    engines={engines}
                    features={features}
                    formData={formData}
                    selectedGoalCategory={selectedGoalCategory}
                    setSelectedGoalCategory={setSelectedGoalCategory}
                    currency={currency}
                    user={user}
                    onGoalChange={handleGoalChange}
                    onSelectDiagnostic={enterDiagnosticMode}
                    onScopeStartTypeChange={handleScopeStartTypeChange}
                    onResetServiceType={resetServiceType}
                    onChangeField={(field, val) => {
                      setFormData((prev) => ({ ...prev, [field]: val }));
                      if (field === 'targetAudience' && typeof val === 'string' && val.trim().length >= 2 && errorMsg.includes('target audience')) {
                        setErrorMsg('');
                      }
                    }}
                    onApplyBlueprint={applyBlueprint}
                    onNavigateStep={handleAiNavigateStep}
                    isNoir={isNoir}
                    stepHeadingRef={stepHeadingRef}
                    chatSessionId={chatSessionId}
                    setChatSessionId={setChatSessionId}
                    chatTranscript={chatTranscript}
                    setChatTranscript={setChatTranscript}
                    currentScope={currentScopeContext}
                    resumeData={resumeData}
                    onOpenCopilot={() => setIsCopilotDrawerOpen(true)}
                    focusScopingPrompt={focusScopingPrompt}
                    onScopingPromptFocused={handleScopingPromptFocused}
                    errorMsg={errorMsg}
                  />
                )}

                {currentStep === 2 && (
                  <StepTechnicalScope
                    engines={engines}
                    features={features}
                    currentArchetype={currentArchetype}
                    selectedEngine={selectedEngine}
                    formData={formData}
                    showEngineOverride={showEngineOverride}
                    setShowEngineOverride={setShowEngineOverride}
                    activePopoverId={activePopoverId}
                    setActivePopoverId={setActivePopoverId}
                    popoverAnchor={popoverAnchor}
                    setPopoverAnchor={setPopoverAnchor}
                    lockedHintId={lockedHintId}
                    currency={currency}
                    priceInCurrency={priceInCurrency}
                    onEngineSelect={(engineId) => setFormData((prev) => ({ ...prev, selectedBaseEngineId: engineId }))}
                    onFeatureToggle={handleFeatureToggle}
                    onApplySmartPreset={applySmartPreset}
                    togglePopover={togglePopover}
                    dependsOnMap={dependsOnMap}
                    stepHeadingRef={stepHeadingRef}
                    onOpenCopilot={() => setIsCopilotDrawerOpen(true)}
                    activeAudience={activeAudience}
                    quickServices={quickServices}
                  />
                )}

                {currentStep === 3 && (
                  <StepBrandKit
                    brandAssets={brandAssets}
                    selectedBrandAssetId={formData.selectedBrandAssetId}
                    currency={currency}
                    onSelectBrandAsset={(b) =>
                      setFormData((prev) => ({
                        ...prev,
                        selectedBrandAssetId: b.id,
                        designReadiness: (b.designReadiness as 'figma_ready' | 'needs_design_system' | 'needs_copywriting') || 'figma_ready',
                      }))
                    }
                    stepHeadingRef={stepHeadingRef}
                  />
                )}

                {currentStep === 4 && (
                  <StepCommercials
                    selectedEngine={selectedEngine}
                    features={features}
                    totalCost={totalCost}
                    timelineEstimate={timelineEstimate}
                    maintenancePlans={maintenancePlans}
                    formData={formData}
                    autoMaintenancePlanId={autoMaintenancePlanId}
                    activePopoverId={activePopoverId}
                    setActivePopoverId={setActivePopoverId}
                    popoverAnchor={popoverAnchor}
                    setPopoverAnchor={setPopoverAnchor}
                    currency={currency}
                    priceInCurrency={priceInCurrency}
                    timelineOptions={timelineOptions}
                    termsList={termsList}
                    togglePopover={togglePopover}
                    onChangeField={(field, val) => {
                      setFormData((prev) => ({ ...prev, [field]: val }));
                      if (field === 'contactEmail') {
                        setEmailSubmitAttempted(false);
                        if (errorMsg.toLowerCase().includes('email')) {
                          setErrorMsg('');
                        }
                      }
                      if (field === 'agreedToTerms' && val === true && errorMsg.toLowerCase().includes('terms')) {
                        setErrorMsg('');
                      }
                    }}
                    contactEmailError={contactEmailError}
                    agreedToTermsError={(submitted || submitAttempted) && !formData.agreedToTerms}
                    stepHeadingRef={stepHeadingRef}
                    user={user}
                    promoCode={appliedPromo}
                    onApplyPromo={applyPromoCode}
                    onRemovePromo={removePromoCode}
                  />
                )}

                {errorMsg && (
                  <p id="form-error" role="alert" aria-live="assertive" className={styles.formError}>
                    {errorMsg}
                  </p>
                )}

                {promoWarning && (
                  <p id="promo-warning" role="alert" aria-live="polite" className={styles.formError}>
                    Promo notice: {promoWarning}
                  </p>
                )}

                <StickyPriceBar
                  selectedEngine={selectedEngine}
                  totalCost={totalCost}
                  currency={currency}
                  priceInCurrency={priceInCurrency}
                  showMobileFormula={showMobileFormula}
                  setShowMobileFormula={setShowMobileFormula}
                  onOpenCart={() => setIsCartOpen(true)}
                  onOpenCopilot={() => setIsCopilotDrawerOpen(true)}
                  activeAudience={activeAudience}
                  estimatedTimeline={timelineEstimate.recommendedSprintWeeks}
                  itemCount={
                    (selectedEngine ? 1 : 0) +
                    formData.selectedFeatures.length +
                    (totalCost.brandOpt && totalCost.brandOpt.priceINR > 0 ? 1 : 0)
                  }
                  currentStep={currentStep}
                  onNextStep={handleNextStep}
                  nextStepLabel={
                    currentStep === 1
                      ? 'NEXT: TECHNICAL SCOPE'
                      : currentStep === 2
                      ? (shouldSkipBrandStep ? 'NEXT: COMMERCIALS' : 'NEXT: BRAND KIT')
                      : currentStep === 3
                      ? 'NEXT: COMMERCIALS'
                      : undefined
                  }
                />

                {/* Actions Footer */}
                <div className={styles.actions}>
                  <div className={styles.leftActions}>
                    <button
                      type="button"
                      onClick={handleDownloadPDF}
                      disabled={generatingPdf}
                      className={`${styles.btn} ${styles.btnSecondary} ${generatingPdf ? styles.btnDisabled : ''}`}
                      title="Open Canva-grade PDF proposal preview"
                    >
                      <Download size={16} />
                      <span>{generatingPdf ? 'GENERATING PDF...' : 'OPEN PROPOSAL PDF'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleCopyShareableUrl}
                      className={`${styles.btn} ${styles.btnSecondary}`}
                      title="Copy shareable deep link to this custom estimate"
                    >
                      <Sparkles size={16} />
                      <span>COPY SHAREABLE LINK</span>
                    </button>

                    {currentStep > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          if (currentStep === 4 && shouldSkipBrandStep) {
                            setCurrentStep(2);
                          } else {
                            setCurrentStep((prev) => prev - 1);
                          }
                        }}
                        className={`${styles.btn} ${styles.btnSecondary}`}
                      >
                        <ArrowLeft size={16} />
                        <span>PREVIOUS</span>
                      </button>
                    )}
                  </div>

                  <div className={styles.submitWrapper}>
                    {currentStep === 4 && (
                      <>
                        {!user && !authLoading && (
                          <button
                            type="button"
                            onClick={handleFastPass}
                            disabled={submitting}
                            className={`${styles.btn} ${styles.googleFastPassBtn} ${submitting ? styles.btnDisabled : ''}`}
                            title="Fast-pass: Sign in with Google to automatically save your scope to your client dashboard"
                          >
                            <Rocket size={16} />
                            <span>{submitting ? 'CONNECTING...' : '1-CLICK GOOGLE FAST-PASS'}</span>
                          </button>
                        )}
                        <button
                          type="submit"
                          disabled={submitting}
                          className={`${styles.btn} ${styles.btnPrimary} ${submitting ? styles.btnDisabled : ''}`}
                          title="Send your brief to Prateeq Sharma for personal review"
                          aria-describedby={errorMsg ? 'form-error' : undefined}
                        >
                          <span>{submitting ? 'SENDING BRIEF...' : 'Send my brief for review'}</span>
                          <Send size={16} />
                        </button>
                        <p className={styles.ctaSubtext}>
                          <ShieldCheck size={12} className={styles.inlineIcon} />
                          Your active scope configuration stays preserved and is included as a PDF brief.
                        </p>
                        <p className={styles.checkoutReassurance}>
                          Every brief goes straight to my inbox — I review scope, timeline, and budget myself before we confirm anything.
                        </p>
                      </>
                    )}
                    {recaptchaUnavailable && (
                      <div className={styles.recaptchaNoticeBox}>
                        <p className={styles.recaptchaWarning}>
                          reCAPTCHA could not be initialized on this origin — this usually means a
                          browser extension is blocking it, or this origin is not registered in the
                          Google reCAPTCHA admin console.
                        </p>
                        <button
                          type="button"
                          className={styles.recaptchaRetryBtn}
                          onClick={() => {
                            setRecaptchaUnavailable(false);
                            loadRecaptchaScript(true);
                          }}
                        >
                          Retry initializing reCAPTCHA
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </form>
            </>
          )}
        </div>
      </div>

      {!isDiagnosticMode && (
        <>
          <ArchitectureCartDrawer
            isOpen={isCartOpen}
            onClose={() => setIsCartOpen(false)}
            quote={totalCost}
            currency={currency}
            allFeatures={features}
            onRemoveFeature={requestRemoveFeature}
            onAddFeature={addFeature}
            onSwitchEngine={() => handleAiNavigateStep(2)}
            promoCode={appliedPromo}
            onApplyPromo={applyPromoCode}
            onRemovePromo={removePromoCode}
            onProceed={() => handleValidateAndNavigate(4)}
            onExportPdf={handleDownloadPDF}
            isNoir={isNoir}
            lockedFeatureIds={lockedFeatureIds}
            generatingPdf={generatingPdf}
          />

          <ScopeCopilotDrawer
            isOpen={isCopilotDrawerOpen}
            onClose={() => setIsCopilotDrawerOpen(false)}
            currency={currency}
            isNoir={isNoir}
            onApplyBlueprint={applyBlueprint}
            onNavigateStep={handleAiNavigateStep}
            chatSessionId={chatSessionId}
            setChatSessionId={setChatSessionId}
            chatTranscript={chatTranscript}
            setChatTranscript={setChatTranscript}
            currentScope={currentScopeContext}
            resumeData={resumeData}
          />
        </>
      )}

      <DependencyCascadeModal
        isOpen={Boolean(cascadeState)}
        targetFeature={cascadeState?.targetFeature || null}
        dependentFeatures={cascadeState?.dependentFeatures || []}
        currency={currency}
        onConfirmRemoveAll={confirmCascadeRemoval}
        onCancel={cancelCascadeRemoval}
      />
    </section>
  );
}
