'use client';

import React, { useState } from 'react';
import { UserCheck, Save, CheckCircle2, Lock, ShieldAlert, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import {
  generateOnboardingChecklist,
  calcOnboardingReadiness,
  isChecklistItemCompleted,
} from '@/lib/onboardingChecklist';
import type { ClientScope } from '@/lib/clientOrder';
import { INDIAN_STATES_AND_UTS } from '@/lib/indianStates';
import { ProjectFilesPanel } from '@/components/ProjectFiles/ProjectFilesPanel';
import styles from '@/app/dashboard/dashboard.module.css';

interface OnboardingChecklistWidgetProps {
  scopes: ClientScope[];
  activeScope: ClientScope | null;
  initialScopeCode?: string | null;
  selectedScopeCode?: string | null;
  onSelectScopeCode?: (scopeCode: string) => void;
  onUpdateScope: (updated: ClientScope) => Promise<boolean | void>;
  getAccessToken?: () => Promise<string | null>;
}

export function OnboardingChecklistWidget({
  scopes,
  activeScope,
  initialScopeCode,
  selectedScopeCode: controlledScopeCode,
  onSelectScopeCode,
  onUpdateScope,
  getAccessToken,
}: OnboardingChecklistWidgetProps) {
  const [internalScopeCode, setInternalScopeCode] = useState<string>(
    initialScopeCode || activeScope?.scope_code || scopes[0]?.scope_code || ''
  );
  const selectedScopeCode = controlledScopeCode ?? internalScopeCode;
  const setSelectedScopeCode = (code: string) => {
    setInternalScopeCode(code);
    onSelectScopeCode?.(code);
  };
  const [isEditingProfile, setIsEditingProfile] = useState<Record<string, boolean>>({});
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<
    'all' | 'financial' | 'technical' | 'design' | 'governance'
  >('all');
  const [companyInputs, setCompanyInputs] = useState<Record<string, string>>({});
  const [phoneInputs, setPhoneInputs] = useState<Record<string, string>>({});
  const [stateInputs, setStateInputs] = useState<Record<string, string>>({});
  const [noteInputs, setNoteInputs] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);

  const currentScope =
    scopes.find((s) => s.scope_code === selectedScopeCode) || activeScope || scopes[0];

  if (!currentScope) {
    return (
      <div className={styles.emptyScopeState}>
        <UserCheck size={36} className={styles.emptyIcon} />
        <h4>No Active Scope Selected</h4>
        <p>Please configure a project scope first to generate your onboarding checklist.</p>
      </div>
    );
  }

  const checklistItems = generateOnboardingChecklist(currentScope);

  const checklistState = (currentScope.onboarding_checklist || {}) as Record<string, boolean | string>;
  const readiness = calcOnboardingReadiness(currentScope);

  const filteredItems = checklistItems.filter((item) => {
    if (activeCategoryFilter === 'all') return true;
    return item.category === activeCategoryFilter;
  });

  const handleToggleItem = async (itemId: string, value: boolean | string) => {
    if (['deposit_upfront', 'milestone_beta', 'balance_final', 'diagnostic_fee'].includes(itemId)) {
      toast.info('Milestone payments cannot be manually checked. They are automatically verified via payment capture.');
      return;
    }
    const updatedChecklist = { ...checklistState, [itemId]: value };
    const updatedScope: ClientScope = {
      ...currentScope,
      onboarding_checklist: updatedChecklist,
    };
    await onUpdateScope(updatedScope);
  };

  const handleSaveItemNote = async (itemId: string) => {
    const noteKey = `${currentScope.scope_code}:${itemId}`;
    const savedNote =
      typeof checklistState[`${itemId}_note`] === 'string'
        ? (checklistState[`${itemId}_note`] as string)
        : '';
    const fallbackNote =
      savedNote || (itemId === 'taste_references' ? currentScope.inspiration_links || '' : '');
    const noteValue = (noteInputs[noteKey] ?? fallbackNote).trim();
    const updatedChecklist: Record<string, boolean | string> = {
      ...checklistState,
      [`${itemId}_note`]: noteValue,
      ...(noteValue
        ? { [itemId]: true }
        : itemId !== 'content_copy_source' || savedNote
          ? { [itemId]: false }
          : {}),
    };
    setIsSaving(true);
    try {
      const ok = await onUpdateScope({
        ...currentScope,
        ...(itemId === 'taste_references' ? { inspiration_links: noteValue } : {}),
        onboarding_checklist: updatedChecklist,
      });
      if (ok !== false) {
        toast.success('Onboarding asset link / note saved!');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const getNotePlaceholder = (itemId: string) => {
    if (itemId === 'brand_palette' || itemId === 'figma_access') {
      return 'Paste Figma file, Google Drive, or Notion brand kit URL...';
    }
    if (itemId === 'taste_references') {
      return 'e.g. linear.app, stripe.com — Minimal / Bold Dark...';
    }
    if (itemId === 'content_copy_source') {
      return 'https://docs.google.com/... or https://notion.so/...';
    }
    if (itemId === 'legal_kyc_details') {
      return 'Support email & Privacy / Terms / Refund Policy URLs...';
    }
    if (itemId === 'dns_access' || itemId === 'hosting_credentials') {
      return 'Enter target domain (e.g. app.acme.com) & DNS / hosting details...';
    }
    if (itemId === 'ai_credentials') {
      return 'Project Files upload or 1Password/Doppler invite link...';
    }
    if (itemId === 'payment_credentials') {
      return 'Collaborator invite email or 1Password/Doppler vault link...';
    }
    if (itemId === 'oauth_credentials') {
      return 'Staging URL or OAuth project invite email...';
    }
    if (itemId === 'legacy_migration_data') {
      return 'Drive/1Password link or Project Files note...';
    }
    if (itemId === 'async_kickoff_brief') {
      return 'Paste a Loom link or write your kickoff brief...';
    }
    if (itemId === 'stakeholder_contact') {
      return 'Name and email of the final approver...';
    }
    if (itemId.includes('credentials') || itemId.includes('access')) {
      return 'Enter the access reference or invite email...';
    }
    return 'Add reference note or link (optional)...';
  };

  const handleSaveCompanyPhone = async () => {
    const newCompany = companyInputs[currentScope.scope_code] ?? currentScope.company_name;
    const newPhone = phoneInputs[currentScope.scope_code] ?? currentScope.client_phone ?? '';
    const newBillingState =
      stateInputs[currentScope.scope_code] ?? currentScope.billing_state ?? '';

    setIsSaving(true);
    try {
      const updatedScope: ClientScope = {
        ...currentScope,
        company_name: newCompany,
        client_phone: newPhone,
        ...(newBillingState ? { billing_state: newBillingState } : {}),
      };
      const ok = await onUpdateScope(updatedScope);
      if (ok !== false) {
        toast.success('Client profile details saved successfully!');
        if (newCompany.trim() && newPhone.trim()) {
          setIsEditingProfile((prev) => ({ ...prev, [currentScope.scope_code]: false }));
        }
      }
    } finally {
      setIsSaving(false);
    }
  };

  const hasSavedProfileDetails = Boolean(
    (currentScope.company_name || '').trim() && (currentScope.client_phone || '').trim()
  );
  const showProfileForm = !hasSavedProfileDetails || Boolean(isEditingProfile[currentScope.scope_code]);

  return (
    <div className={styles.onboardingContainer}>
      <div className={styles.onboardingHeaderRow}>
        <div>
          <h3 className={styles.tabHeading}>Client Onboarding & Project Readiness</h3>
          <p className={styles.tabSubheading}>
            Complete key prerequisites, access credentials, and technical assets to start the async kickoff.
          </p>
        </div>

        {scopes.length > 1 && (
          <label className={styles.scopePicker}>
            <span>Project</span>
            <select
              value={currentScope.scope_code}
              onChange={(e) => setSelectedScopeCode(e.target.value)}
              aria-label="Select project scope"
            >
              {scopes.map((s) => (
                <option key={s.scope_code} value={s.scope_code}>
                  {s.company_name || s.scope_code} (#{s.scope_code})
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* Progress & Readiness Bar */}
      <div className={styles.readinessCard}>
        <div className={styles.readinessScoreRow}>
          <div>
            <span className={styles.readinessLabel}>Onboarding Readiness Score</span>
            <h4 className={styles.readinessScoreText}>{readiness.percent}% Completed</h4>
          </div>
          <div className={styles.readinessCounts}>
            <span>
              {readiness.completed} of {readiness.total} Items Completed
            </span>
          </div>
        </div>
        <div
          className={styles.readinessProgressBar}
          role="progressbar"
          aria-valuenow={readiness.percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Onboarding readiness"
        >
          <div
            className={styles.readinessProgressFill}
            style={{ width: `${readiness.percent}%` }}
          />
        </div>
      </div>

      {/* Profile & Business Input Box (auto-collapses once both fields are filled) */}
      <div className={styles.onboardingProfileBox}>
        {showProfileForm ? (
          <>
            <div className={styles.profileHeaderRow}>
              <h4 className={styles.sectionHeading}>Client &amp; Organization Details</h4>
              {hasSavedProfileDetails && (
                <button
                  type="button"
                  className={styles.careLogLinkBtn}
                  onClick={() => {
                    const code = currentScope.scope_code;
                    setCompanyInputs((prev) => {
                      const next = { ...prev };
                      delete next[code];
                      return next;
                    });
                    setPhoneInputs((prev) => {
                      const next = { ...prev };
                      delete next[code];
                      return next;
                    });
                    setStateInputs((prev) => {
                      const next = { ...prev };
                      delete next[code];
                      return next;
                    });
                    setIsEditingProfile((prev) => ({ ...prev, [code]: false }));
                  }}
                >
                  Done
                </button>
              )}
            </div>
            <div className={styles.profileInputsRow}>
              <div className={styles.profileInputGroup}>
                <label htmlFor={`onboarding-company-${currentScope.scope_code}`}>Company / Project Name</label>
                <input
                  id={`onboarding-company-${currentScope.scope_code}`}
                  type="text"
                  value={companyInputs[currentScope.scope_code] ?? currentScope.company_name ?? ''}
                  onChange={(e) =>
                    setCompanyInputs((prev) => ({
                      ...prev,
                      [currentScope.scope_code]: e.target.value,
                    }))
                  }
                  placeholder="e.g. Acme Corporation"
                />
              </div>
              <div className={styles.profileInputGroup}>
                <label htmlFor={`onboarding-phone-${currentScope.scope_code}`}>Contact Phone (optional — payment receipts)</label>
                <input
                  id={`onboarding-phone-${currentScope.scope_code}`}
                  type="tel"
                  value={phoneInputs[currentScope.scope_code] ?? currentScope.client_phone ?? ''}
                  onChange={(e) =>
                    setPhoneInputs((prev) => ({
                      ...prev,
                      [currentScope.scope_code]: e.target.value,
                    }))
                  }
                  placeholder="+91 98765 43210"
                />
              </div>
              <div className={styles.profileInputGroup}>
                <label htmlFor={`onboarding-state-${currentScope.scope_code}`}>
                  Billing State (GST place of supply)
                </label>
                <select
                  id={`onboarding-state-${currentScope.scope_code}`}
                  value={stateInputs[currentScope.scope_code] ?? currentScope.billing_state ?? ''}
                  onChange={(e) =>
                    setStateInputs((prev) => ({
                      ...prev,
                      [currentScope.scope_code]: e.target.value,
                    }))
                  }
                >
                  <option value="">Select state / UT</option>
                  {INDIAN_STATES_AND_UTS.map((state) => (
                    <option key={state} value={state}>
                      {state}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className={styles.saveProfileBtn}
                onClick={handleSaveCompanyPhone}
                disabled={isSaving}
              >
                <Save size={15} /> Save Details
              </button>
            </div>
          </>
        ) : (
          <div className={styles.profileCompactRow}>
            <span className={styles.profileCompactSummary}>
              <strong>{currentScope.company_name}</strong> · {currentScope.client_phone}
              {currentScope.billing_state ? ` · GST state: ${currentScope.billing_state}` : ''}
            </span>
            <button
              type="button"
              className={styles.careLogLinkBtn}
              onClick={() =>
                setIsEditingProfile((prev) => ({ ...prev, [currentScope.scope_code]: true }))
              }
            >
              <Pencil size={13} aria-hidden="true" /> Edit details
            </button>
          </div>
        )}
      </div>

      {/* Category Filter Pills */}
      <div className={styles.categoryPills}>
        {(['all', 'financial', 'technical', 'design', 'governance'] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            className={`${styles.categoryPill} ${activeCategoryFilter === cat ? styles.categoryPillActive : ''}`}
            onClick={() => setActiveCategoryFilter(cat)}
          >
            {cat === 'all'
              ? 'All Items'
              : cat === 'financial'
              ? 'Financial'
              : cat === 'technical'
              ? 'Technical & APIs'
              : cat === 'design'
              ? 'Design & Assets'
              : 'Governance'}
          </button>
        ))}
      </div>

      {/* Checklist Items */}
      <div className={styles.checklistList}>
        {filteredItems.length === 0 ? (
          <div className={styles.emptyFilterBox}>
            No checklist items in this category for this project scope.
          </div>
        ) : (
        filteredItems.map((item) => {
          const isFinancialPayment = ['deposit_upfront', 'milestone_beta', 'balance_final', 'diagnostic_fee'].includes(item.id);
          let isDone = isChecklistItemCompleted(item.id, checklistState);

          if (item.id === 'diagnostic_fee') {
            isDone = Boolean(currentScope.deposit_paid || currentScope.is_fully_paid || currentScope.balance_paid);
          } else if (item.id === 'deposit_upfront') {
            isDone = Boolean(currentScope.deposit_paid);
          } else if (item.id === 'balance_final') {
            isDone = Boolean(currentScope.balance_paid);
          } else if (item.id === 'milestone_beta') {
            isDone = Boolean(
              currentScope.beta_paid ||
              currentScope.delivery_stage === 'staging' ||
              currentScope.delivery_stage === 'live' ||
              currentScope.balance_paid
            );
          }

          const noteKey = `${currentScope.scope_code}:${item.id}`;
          const savedNote =
            typeof checklistState[`${item.id}_note`] === 'string'
              ? (checklistState[`${item.id}_note`] as string)
              : '';
          const currentNoteVal =
            noteInputs[noteKey] ??
            (savedNote || (item.id === 'taste_references' ? currentScope.inspiration_links || '' : ''));

          return (
            <div
              key={item.id}
              className={`${styles.checklistItemCard} ${isDone ? styles.checklistItemCardDone : ''}`}
            >
              <label
                className={`${styles.checklistItemLabel} ${
                  isFinancialPayment ? styles.checklistItemLabelLocked : styles.checklistItemLabelInteractive
                }`}
              >
                <input
                  type="checkbox"
                  checked={isDone}
                  disabled={isFinancialPayment}
                  onChange={(e) => {
                    if (!isFinancialPayment) {
                      handleToggleItem(item.id, e.target.checked);
                    }
                  }}
                  className={styles.checklistCheckbox}
                  title={
                    isFinancialPayment
                      ? isDone
                        ? 'Payment verified in commercial ledger'
                        : 'Awaiting payment settlement'
                      : undefined
                  }
                />
                <div className={styles.checklistItemInfo}>
                  <div className={styles.checklistItemHeader}>
                    <span className={styles.checklistItemTitle}>{item.title}</span>
                    {isFinancialPayment ? (
                      isDone ? (
                        <span className={styles.verifiedBadge}>
                          <CheckCircle2 size={12} /> Settled & Verified
                        </span>
                      ) : (
                        <span className={styles.lockedBadge}>
                          <Lock size={12} /> Milestone Payment Required
                        </span>
                      )
                    ) : (
                      item.isMandatory && (
                        <span className={styles.requiredBadge}>Required for Kickoff</span>
                      )
                    )}
                  </div>
                  <p className={styles.checklistItemDesc}>{item.description}</p>
                </div>
              </label>

              {isFinancialPayment && !isDone && (
                <div className={styles.financialPromptText}>
                  <Lock size={13} className={styles.inlineIconShrink} aria-hidden="true" />
                  <span>
                    Milestone secured via Razorpay. Pay this milestone from the Project Scopes tab to unlock.
                  </span>
                </div>
              )}

              {!isFinancialPayment && item.id !== 'sow_accepted' && (
                <div className={styles.checklistNoteSection}>
                  {item.category === 'technical' && (
                    <div className={styles.checklistSecurityNote}>
                      <ShieldAlert size={14} className={styles.inlineIconWarning} aria-hidden="true" />
                      <span>
                        Security rule: Never paste raw API keys or passwords here—use team/collaborator invites or a 1Password/Doppler link.
                      </span>
                    </div>
                  )}
                  <div className={styles.checklistNoteRow}>
                    <input
                      type="text"
                      value={currentNoteVal}
                      onChange={(e) =>
                        setNoteInputs((prev) => ({
                          ...prev,
                          [noteKey]: e.target.value,
                        }))
                      }
                      placeholder={getNotePlaceholder(item.id)}
                      aria-label={`${item.title} reference`}
                      className={styles.checklistNoteInput}
                    />
                    <button
                      type="button"
                      className={`${styles.saveProfileBtn} ${styles.saveLinkBtn}`}
                      onClick={() => handleSaveItemNote(item.id)}
                      disabled={isSaving}
                    >
                      <Save size={13} /> Save Link
                    </button>
                  </div>
                  {item.id === 'content_copy_source' && (
                    <div className={styles.checklistAltActionRow}>
                      <button
                        type="button"
                        className={`${styles.checklistWeekOneBtn} ${
                          checklistState['content_copy_source'] === true ? styles.checklistWeekOneBtnActive : ''
                        }`}
                        onClick={() => handleToggleItem('content_copy_source', true)}
                        disabled={isSaving}
                        aria-pressed={checklistState['content_copy_source'] === true}
                      >
                        <CheckCircle2 size={13} aria-hidden="true" />
                        <span>Will provide copy in Project Files during Week 1</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })
        )}
      </div>

      {getAccessToken && currentScope.id && (
        <ProjectFilesPanel
          scopeCode={currentScope.scope_code}
          getAccessToken={getAccessToken}
          heading="Project Files & Brand Assets"
        />
      )}
    </div>
  );
}
