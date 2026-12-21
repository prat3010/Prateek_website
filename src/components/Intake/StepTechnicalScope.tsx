import React, { useRef, useEffect, useCallback, useState } from 'react';
import Link from 'next/link';
import { SlidersHorizontal, Layers, Info, X, Boxes, Settings, Zap, Sparkles, Rocket, Bot, Lock, Link as LinkIcon, Wrench, Network } from 'lucide-react';
import Portal from '@/components/ui/Portal';
import type { GoalArchetype, BaseEngineItem, FeatureItem, QuickServiceItem } from '@/data/resume';
import type { Audience } from '@/context/ThemeContext';
import { formatPricePair, resolveFeatureDependencies, type Currency } from '@/lib/pricing';
import { FEATURE_CATEGORIES } from './useIntakeFormState';
import TiltCard from '@/components/ui/TiltCard';
import { ArchitectureTopologyMap } from './ArchitectureTopologyMap';
import styles from './intakeStyles';

interface StepTechnicalScopeProps {
  engines: BaseEngineItem[];
  features: FeatureItem[];
  currentArchetype: GoalArchetype;
  selectedEngine: BaseEngineItem;
  formData: {
    selectedBaseEngineId: string;
    selectedFeatures: string[];
    projectStartType: 'greenfield' | 'legacy_rebuild';
  };
  showEngineOverride: boolean;
  setShowEngineOverride: (show: boolean) => void;
  activePopoverId: string | null;
  setActivePopoverId: (id: string | null) => void;
  popoverAnchor: { x: number; y: number } | null;
  setPopoverAnchor: (anchor: { x: number; y: number } | null) => void;
  lockedHintId: string | null;
  currency: Currency;
  priceInCurrency: (inr: number, usd: number) => string;
  onEngineSelect: (engineId: string) => void;
  onFeatureToggle: (featureId: string) => void;
  onApplySmartPreset: (presetType: 'essential' | 'growth' | 'ai') => void;
  togglePopover: (e: React.MouseEvent, id: string) => void;
  dependsOnMap: Record<string, { id: string; label: string }[]>;
  stepHeadingRef?: React.RefObject<HTMLDivElement | null>;
  onOpenCopilot?: () => void;
  activeAudience?: Audience;
  quickServices?: QuickServiceItem[];
}

export function StepTechnicalScope({
  engines,
  features,
  currentArchetype,
  selectedEngine,
  formData,
  showEngineOverride,
  setShowEngineOverride,
  activePopoverId,
  setActivePopoverId,
  popoverAnchor,
  setPopoverAnchor,
  lockedHintId,
  currency,
  priceInCurrency,
  onEngineSelect,
  onFeatureToggle,
  onApplySmartPreset,
  togglePopover,
  dependsOnMap,
  stepHeadingRef,
  onOpenCopilot,
  activeAudience = 'business',
  quickServices = [],
}: StepTechnicalScopeProps) {
  const popoverCloseRef = useRef<HTMLButtonElement>(null);
  const popoverTriggerRef = useRef<HTMLButtonElement | null>(null);
  const engineCardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [showTopology, setShowTopology] = useState(false);

  const visibleEngines = React.useMemo(
    () => engines.filter((e) => !e.hideFromFullProject || e.id === selectedEngine.id),
    [engines, selectedEngine.id]
  );

  const selectedEngineIdx = visibleEngines.findIndex((e) => e.id === formData.selectedBaseEngineId);

  const focusEngineCard = (index: number) => {
    if (visibleEngines.length === 0) return;
    const clamped = Math.max(0, Math.min(index, visibleEngines.length - 1));
    engineCardRefs.current[clamped]?.focus();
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

  const hasAiPresetFeatures = React.useMemo(() => {
    return ['ai_rag', 'ai_agents', 'ai_voice_agent'].some((id) =>
      formData.selectedFeatures.includes(id)
    );
  }, [formData.selectedFeatures]);

  const hasGrowthPresetFeatures = React.useMemo(() => {
    return ['payments', 'email', 'cms'].some((id) =>
      formData.selectedFeatures.includes(id)
    );
  }, [formData.selectedFeatures]);

  const isAiActive = React.useMemo(() => {
    return ['auth', 'admin', 'ai_rag', 'ai_agents', 'ai_voice_agent', 'integrations'].every((id) =>
      formData.selectedFeatures.includes(id)
    );
  }, [formData.selectedFeatures]);

  const isGrowthActive = React.useMemo(() => {
    if (hasAiPresetFeatures) return false;
    return ['auth', 'admin', 'payments', 'email', 'cms', 'integrations'].every((id) =>
      formData.selectedFeatures.includes(id)
    );
  }, [formData.selectedFeatures, hasAiPresetFeatures]);

  const isEssentialActive = React.useMemo(() => {
    if (hasAiPresetFeatures || hasGrowthPresetFeatures) return false;
    return ['auth', 'admin'].every((id) => formData.selectedFeatures.includes(id));
  }, [formData.selectedFeatures, hasAiPresetFeatures, hasGrowthPresetFeatures]);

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
  return (
    <div className={styles.formStep}>
      <div className={styles.groupTitle} ref={stepHeadingRef} tabIndex={-1}>
        <SlidersHorizontal size={18} />
        <span>
          {activeAudience === 'developer'
            ? 'STEP 2: TECHNICAL ARCHITECTURE & MODULE MATRIX'
            : 'STEP 2: CHOOSE YOUR FOUNDATION & ADD-ONS'}
        </span>
      </div>

      {/* Base Engine Selector */}
      <div className={`${styles.field} ${styles.fieldMarginMd}`}>
        <label className={styles.label}>
          <Layers size={14} className={styles.inlineIcon} />
          {activeAudience === 'developer' ? 'Base Platform Foundation' : 'Core Build Foundation'}
        </label>
        <p className={styles.fieldHelpText}>
          {activeAudience === 'developer'
            ? 'Auto-assigned based on your Step 1 archetype. Expand to override with a different foundation tier.'
            : 'Picked automatically from Step 1. Change it anytime if you want a simpler or larger starting setup.'}
        </p>

        {!showEngineOverride ? (
          <>
            <div className={styles.engineSummaryCard}>
              <div className={styles.engineSummaryLeft}>
                <div className={styles.engineSummaryHeader}>
                  <span className={styles.engineSummaryTitle}>{selectedEngine.title}</span>
                  <span className={styles.engineTierTag}>{selectedEngine.tier}</span>
                </div>
                <p className={styles.engineSummaryDesc}>{selectedEngine.laymanDescription}</p>
              </div>
              <div className={styles.engineSummaryRight}>
                <span className={styles.priceBadge}>
                  {formatPricePair(selectedEngine.priceINR, selectedEngine.priceUSD, currency)}
                </span>
                <button
                  type="button"
                  className={styles.engineOverrideBtn}
                  onClick={() => setShowEngineOverride(true)}
                  title="Click to select a different base platform engine"
                >
                  <span>
                    <Settings size={12} className={styles.inlineIcon} />
                    {activeAudience === 'developer' ? 'Change Base Engine' : 'Change Foundation'}
                  </span>
                </button>
              </div>
            </div>
            {currentArchetype && currentArchetype.recommendedEngineId && selectedEngine.id !== currentArchetype.recommendedEngineId && (
              <p className={styles.chipHelpText} style={{ marginTop: '8px' }}>
                <Info size={12} className={styles.inlineIcon} />
                Recommended engine for {currentArchetype.shortLabel} is &quot;{engines.find(e => e.id === currentArchetype.recommendedEngineId)?.title || currentArchetype.recommendedEngineId}&quot;.
              </p>
            )}
          </>
        ) : (
          <div className={styles.engineOverrideBox}>
            <div className={styles.engineOverrideHeader}>
              <span className={styles.engineOverrideNotice}>SELECT PLATFORM FOUNDATION OVERRIDE</span>
              <button
                type="button"
                className={styles.engineCollapseBtn}
                onClick={() => setShowEngineOverride(false)}
              >
                Done Editing
              </button>
            </div>
            <div className={styles.checkboxGrid} role="radiogroup" aria-label="Base Platform Engine">
              {visibleEngines.map((e, eIdx) => {
                const isSelected = formData.selectedBaseEngineId === e.id;
                const isPopoverOpen = activePopoverId === e.id;
                return (
                  <TiltCard key={e.id} maxAngle={2} glare={false} className={styles.engineTilt}>
                    <div
                      ref={(el) => { engineCardRefs.current[eIdx] = el; }}
                      role="radio"
                      aria-checked={isSelected}
                      tabIndex={isSelected || (selectedEngineIdx === -1 && eIdx === 0) ? 0 : -1}
                      className={`${styles.checkboxCard} ${isSelected ? styles.checkboxCardSelected : ''}`}
                      onClick={(ev) => {
                        if ((ev.target as HTMLElement).closest('button')) return;
                        onEngineSelect(e.id);
                      }}
                      onKeyDown={(ev) => {
                        if ((ev.target as HTMLElement).closest('button')) return;
                        if (ev.key === 'Enter' || ev.key === ' ') {
                          ev.preventDefault();
                          onEngineSelect(e.id);
                        } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowRight') {
                          ev.preventDefault();
                          focusEngineCard((eIdx + 1) % visibleEngines.length);
                        } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') {
                          ev.preventDefault();
                          focusEngineCard((eIdx - 1 + visibleEngines.length) % visibleEngines.length);
                        } else if (ev.key === 'Home') {
                          ev.preventDefault();
                          focusEngineCard(0);
                        } else if (ev.key === 'End') {
                          ev.preventDefault();
                          focusEngineCard(visibleEngines.length - 1);
                        }
                      }}
                      style={{ cursor: 'pointer' }}
                    >
                      <input
                        type="radio"
                        name="baseEngine"
                        checked={isSelected}
                        tabIndex={-1}
                        aria-hidden="true"
                        onChange={() => onEngineSelect(e.id)}
                      />
                      <div className={styles.engineCardInner}>
                        <div className={styles.engineCardHeader}>
                          <div className={styles.engineCardTitleRow}>
                            <span className={styles.engineCardTitle}>
                              {`${e.title} (${e.tier})`}
                              <button
                                type="button"
                                onClick={(ev) => {
                                  popoverTriggerRef.current = ev.currentTarget;
                                  togglePopover(ev, e.id);
                                }}
                                className={`${styles.infoBtn} ${isPopoverOpen ? styles.infoBtnActive : ''}`}
                                title="Click to view Technical Engineering Specs"
                                aria-label={`View Technical Engineering Specs for ${e.title}`}
                                aria-haspopup="dialog"
                                aria-expanded={isPopoverOpen}
                              >
                                <Info size={11} />
                              </button>
                            </span>
                          </div>
                          <span className={styles.priceBadge}>
                            {formatPricePair(e.priceINR, e.priceUSD, currency)}
                          </span>
                        </div>
                        <p className={styles.engineCardDesc}>
                          {e.laymanDescription}
                        </p>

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
                                  aria-label={`${e.title} Technical Specifications`}
                                  className={`${styles.popoverBox} ${styles.popoverStatic}`}
                                >
                                  <div className={styles.popoverHeader}>
                                    <span>
                                      <Wrench size={12} className={styles.inlineIcon} />
                                      TECHNICAL ARCHITECTURE SPECS
                                    </span>
                                    <button
                                      type="button"
                                      ref={popoverCloseRef}
                                      className={styles.popoverCloseBtn}
                                      aria-label="Close"
                                      onClick={() => closePopover(true)}
                                    >
                                      <X size={12} />
                                    </button>
                                  </div>
                                  <p className={styles.popoverTechText}>{e.techSpecs}</p>
                                </div>
                              </div>
                            </>
                          </Portal>
                        )}
                      </div>
                    </div>
                  </TiltCard>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Visual Architecture Map (collapsed by default to reduce Step 2 clutter) */}
      <div style={{ marginBottom: '1rem' }}>
        <button
          type="button"
          className={styles.termsAccordionToggle}
          onClick={() => setShowTopology((prev) => !prev)}
          aria-expanded={showTopology}
        >
          <Network size={14} className={styles.inlineIcon} aria-hidden="true" />
          <span>
            {showTopology
              ? 'Hide Visual System Map ▲'
              : 'Show Visual System Map (Optional) ▼'}
          </span>
        </button>
        {showTopology && (
          <div style={{ marginTop: '0.75rem' }}>
            <ArchitectureTopologyMap
              selectedEngineId={formData.selectedBaseEngineId}
              selectedFeatureIds={formData.selectedFeatures}
              allEngines={engines}
              allFeatures={features}
              currency={currency}
              onAddFeature={onFeatureToggle}
            />
          </div>
        )}
      </div>

      {/* Grouped Feature Checkboxes */}
      <div className={styles.field}>
        <label className={styles.label}>
          <Boxes size={14} className={styles.inlineIcon} />
          {activeAudience === 'developer'
            ? 'Select Architecture Modules (Itemized Pricing)'
            : 'Select Add-on Features (Itemized Pricing)'}
        </label>

        {/* 1-Click Smart Scope Presets */}
        <div className={styles.smartPresetBar}>
          <span className={styles.smartPresetLabel}>
            <Zap size={14} className={styles.inlineIcon} />
            1-Click Scope Presets:
          </span>
          <div className={styles.smartPresetButtons}>
            <button
              type="button"
              className={`${styles.smartPresetBtn} ${isEssentialActive ? styles.smartPresetBtnActive : ''}`}
              onClick={() => onApplySmartPreset('essential')}
            >
              {isEssentialActive && <span className={styles.activePresetDot} aria-hidden="true" />}
              <Sparkles size={12} className={styles.inlineIcon} />
              Essential MVP
            </button>
            <button
              type="button"
              className={`${styles.smartPresetBtn} ${isGrowthActive ? styles.smartPresetBtnActive : ''}`}
              onClick={() => onApplySmartPreset('growth')}
            >
              {isGrowthActive && <span className={styles.activePresetDot} aria-hidden="true" />}
              <Rocket size={12} className={styles.inlineIcon} />
              Growth Bundle
            </button>
            <button
              type="button"
              className={`${styles.smartPresetBtn} ${isAiActive ? styles.smartPresetBtnActive : ''}`}
              onClick={() => onApplySmartPreset('ai')}
            >
              {isAiActive && <span className={styles.activePresetDot} aria-hidden="true" />}
              <Bot size={12} className={styles.inlineIcon} />
              Full AI Powerhouse
            </button>
          </div>
        </div>

        {onOpenCopilot && (
          <div className={styles.copilotBanner}>
            <div className={styles.copilotBannerContent}>
              <Bot size={16} className={styles.copilotBannerIcon} />
              <span className={styles.copilotBannerText}>
                Need architecture advice, budget sculpting, or timeline validation for these modules?
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenCopilot}
              className={styles.copilotBannerBtn}
            >
              <span>Consult Scope Copilot</span>
              <span>→</span>
            </button>
          </div>
        )}

        {FEATURE_CATEGORIES.map((cat) => {
          const categoryFeatures = cat.featureIds
            .map((id) => features.find((f) => f.id === id))
            .filter((f): f is FeatureItem => Boolean(f));
          if (categoryFeatures.length === 0) return null;
          return (
            <div key={cat.id} className={styles.featureCategoryBlock}>
              <div className={styles.featureCategoryHeader}>
                <h4 className={styles.featureCategoryTitle}>{cat.title}</h4>
                <p className={styles.featureCategoryDesc}>{cat.description}</p>
                {cat.id === 'ai_automation' && (() => {
                  const chatbotSvc = quickServices.find((s) => s.id === 'chatbot');
                  const voiceSvc = quickServices.find((s) => s.id === 'voice_ai_setup');
                  const ragSvc = quickServices.find((s) => s.id === 'rag_knowledge_base');
                  const exampleParts = [
                    chatbotSvc ? `Chatbot Widget ${priceInCurrency(chatbotSvc.priceINR, chatbotSvc.priceUSD)}` : null,
                    voiceSvc ? `Voice AI Setup ${priceInCurrency(voiceSvc.priceINR, voiceSvc.priceUSD)}` : null,
                    ragSvc ? `RAG Knowledge Base ${priceInCurrency(ragSvc.priceINR, ragSvc.priceUSD)}` : null,
                  ].filter(Boolean);
                  return (
                    <p
                      className={styles.fieldHint}
                      style={{
                        marginTop: '0.4rem',
                        padding: '0.55rem 0.75rem',
                        borderRadius: '8px',
                        border: '1px solid var(--border-muted)',
                        background: 'var(--surface-elevated)',
                      }}
                    >
                      <strong>Already have a website?</strong> Quick Service embeds are lower-cost add-ons that plug
                      into an existing site
                      {exampleParts.length > 0 ? ` (e.g., ${exampleParts.join(', ')})` : ''}. Full-Project
                      modules here include deeper integration with accounts, admin controls, and custom workflows. See{' '}
                      <Link href="/rag" style={{ color: 'var(--badge-active-text)', textDecoration: 'underline' }}>
                        Retriever live demo
                      </Link>{' '}
                      for a production RAG example.
                    </p>
                  );
                })()}
              </div>
              <div className={styles.checkboxGrid}>
                {categoryFeatures.map((m) => {
                  const isCompulsory = currentArchetype.compulsoryFeatureLabels.includes(m.label);
                  const isLegacyRequired =
                    formData.projectStartType === 'legacy_rebuild' && m.autoIncludeOnLegacy;
                  const isChecked =
                    isCompulsory || isLegacyRequired || formData.selectedFeatures.includes(m.id);
                  const otherSelectedIds = formData.selectedFeatures.filter((id) => id !== m.id);
                  const isRequiredDependency = new Set(
                    resolveFeatureDependencies(otherSelectedIds, features)
                  ).has(m.id);
                  const dependencyTitle = isRequiredDependency
                    ? (() => {
                        const dependents = features
                          .filter((f) => f.id !== m.id && f.dependsOn?.includes(m.id))
                          .filter(
                            (f) =>
                              formData.selectedFeatures.includes(f.id) ||
                              currentArchetype.compulsoryFeatureLabels.includes(f.label)
                          )
                          .map((f) => f.label);
                        return dependents.length
                          ? `Required by selected module${dependents.length > 1 ? 's' : ''}: ${dependents.join(', ')}`
                          : 'This module is required by another selected module';
                      })()
                    : '';
                  const isLocked = isCompulsory || isRequiredDependency || isLegacyRequired;
                  const isPopoverOpen = activePopoverId === m.id;
                  return (
                    <div
                      key={m.id}
                      className={`${styles.checkboxCard} ${isLocked ? styles.lockedCard : ''} ${isChecked ? styles.checkboxCardSelected : ''}`}
                      style={{ cursor: isLocked ? 'not-allowed' : 'pointer' }}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest('button, input')) {
                          if (isLocked && (e.target as HTMLElement).closest('input')) {
                            e.preventDefault();
                            onFeatureToggle(m.id);
                          }
                          return;
                        }
                        onFeatureToggle(m.id);
                      }}
                    >
                      <input
                        type="checkbox"
                        aria-label={m.label}
                        checked={isChecked}
                        disabled={isLocked}
                        onChange={() => onFeatureToggle(m.id)}
                      />
                      <div className={styles.engineCardInner}>
                        <div className={styles.engineCardHeader}>
                          <div className={styles.engineCardTitleRow}>
                            <span className={styles.engineCardTitle}>
                              {m.label}
                              <button
                                type="button"
                                onClick={(ev) => {
                                  popoverTriggerRef.current = ev.currentTarget;
                                  togglePopover(ev, m.id);
                                }}
                                className={`${styles.infoBtn} ${isPopoverOpen ? styles.infoBtnActive : ''}`}
                                title="Click to view Technical Engineering Specs"
                                aria-label={`View Technical Engineering Specs for ${m.label}`}
                                aria-haspopup="dialog"
                                aria-expanded={isPopoverOpen}
                              >
                                <Info size={11} />
                              </button>
                            </span>
                            {isCompulsory ? (
                              <span
                                className={styles.lockedBadge}
                                title={`Required component for ${currentArchetype.shortLabel}`}
                              >
                                <Lock size={10} className={styles.inlineIcon} />
                                REQUIRED
                              </span>
                            ) : isLegacyRequired ? (
                              <span
                                className={styles.lockedBadge}
                                title="Required component for Legacy Refactor scope"
                              >
                                <Lock size={10} className={styles.inlineIcon} />
                                REQUIRED FOR LEGACY REBUILD
                              </span>
                            ) : isRequiredDependency ? (
                              <span className={styles.lockedBadge} title={dependencyTitle}>
                                <LinkIcon size={10} className={styles.inlineIcon} />
                                REQUIRED BY SELECTED MODULE
                              </span>
                            ) : null}
                          </div>
                          <span className={styles.priceBadge}>{`+${priceInCurrency(m.priceINR, m.priceUSD)}`}</span>
                        </div>
                        {dependsOnMap[m.id] &&
                          dependsOnMap[m.id].some((parent) =>
                            formData.selectedFeatures.includes(parent.id)
                          ) && (
                            <span
                              className={styles.transitiveBadge}
                              title={`Auto-included as prerequisite for ${dependsOnMap[m.id]
                                .filter((p) => formData.selectedFeatures.includes(p.id))
                                .map((p) => p.label)
                                .join(', ')}`}
                            >
                              <Zap size={10} className={styles.inlineIcon} />
                              Required by{' '}
                              {dependsOnMap[m.id].filter((p) => formData.selectedFeatures.includes(p.id))[0]?.label}
                            </span>
                          )}
                        <p className={styles.engineCardDesc}>
                          {m.laymanDescription}
                        </p>

                        {lockedHintId === m.id && (
                          <div className={styles.lockedNotice}>
                            {isCompulsory
                              ? `Required baseline module for ${currentArchetype.shortLabel}`
                              : isLegacyRequired
                              ? 'Required component for Legacy Refactor scope (switch to Greenfield in Step 1 to remove)'
                              : dependencyTitle || 'Required dependency for another active module'}
                          </div>
                        )}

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
                                  aria-label={`${m.label} Technical Specifications`}
                                  className={`${styles.popoverBox} ${styles.popoverStatic}`}
                                >
                                  <div className={styles.popoverHeader}>
                                    <span>
                                      <Wrench size={12} className={styles.inlineIcon} />
                                      TECHNICAL ARCHITECTURE SPECS
                                    </span>
                                    <button
                                      ref={popoverCloseRef}
                                      type="button"
                                      className={styles.popoverCloseBtn}
                                      aria-label="Close"
                                      onClick={() => closePopover(true)}
                                    >
                                      <X size={12} />
                                    </button>
                                  </div>
                                  <p className={styles.popoverTechText}>{m.techSpecs}</p>
                                </div>
                              </div>
                            </>
                          </Portal>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
