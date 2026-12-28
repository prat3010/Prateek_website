import { describe, it, expect, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import type { User } from '@supabase/supabase-js';
import questionnaireDefaults from '@/data/intakeQuestionnaireDefaults.json';
import { useIntakeFormState } from '../useIntakeFormState';
import type { ResumeData } from '@/data/resume';
import type { ParseIntentResponse } from '@/lib/rag-client';
import { signInWithGoogle } from '@/lib/auth';

vi.mock('@/utils/pdfGenerator', () => ({
  generateQuestionnairePDF: vi.fn().mockResolvedValue(undefined),
  generateQuestionnairePDFBase64: vi.fn().mockResolvedValue({ base64: 'mock-base64-pdf' }),
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    getAccessToken: vi.fn(),
    user: null,
    loading: false,
  }),
}));

vi.mock('@/lib/auth', () => ({
  signInWithGoogle: vi.fn(),
  isAdminEmail: (email?: string | null) =>
    Boolean(
      email &&
        ['3010prateeksharma@gmail.com', 'prateeqsharma@gmail.com'].includes(
          email.toLowerCase().trim()
        )
    ),
}));

vi.mock('canvas-confetti', () => ({
  default: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

describe('useIntakeFormState - applyBlueprint', () => {
  const mockResumeData = {
    intake: questionnaireDefaults,
  } as unknown as ResumeData;

  const mockTelemetry = {
    latencyMs: 120,
    semanticCacheHit: false,
    tenantId: 'prateeq_scoping',
    modelUsed: 'meta-llama/llama-3.3-70b-instruct',
    fallbackMode: false,
  };

  it('preserves all requested feature IDs from blueprint without wiping them out', () => {
    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    const ragBlueprint: ParseIntentResponse = {
      success: true,
      archetypeId: 'ai_rag_app',
      baseEngineId: 'saas',
      featureIds: ['ai_rag', 'auth', 'admin', 'email'],
      brandAssetId: 'basic',
      maintenancePlanId: 'premium',
      suggestedTimeline: '4 Weeks',
      confidenceScore: 0.98,
      summaryRationale: 'Matched knowledge base',
      retrieverEngineRecommended: true,
      telemetry: mockTelemetry,
      unrecognizedRequirements: [],
    };

    act(() => {
      result.current.applyBlueprint(ragBlueprint);
    });

    expect(result.current.formData.selectedBaseEngineId).toBe('saas');
    expect(result.current.formData.selectedFeatures).toContain('ai_rag');
    expect(result.current.formData.selectedFeatures).toContain('auth');
    expect(result.current.formData.selectedFeatures).toContain('admin');
    expect(result.current.formData.selectedFeatures).toContain('email');
    expect(result.current.formData.timeline).toBe('4 Weeks');
    expect(result.current.formData.selectedMaintenanceId).toBe('premium');
    expect(result.current.selectedGoalCategory).toBe('ai_widgets');
  });

  it('auto-resolves missing dependencies (e.g. auth and payments for booking or commerce)', () => {
    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    const bookingBlueprint: ParseIntentResponse = {
      success: true,
      archetypeId: 'booking_appointments',
      baseEngineId: 'multipage',
      featureIds: ['booking'], // Booking depends on payments and auth
      brandAssetId: 'basic',
      maintenancePlanId: 'standard',
      suggestedTimeline: '2 to 3 Weeks',
      confidenceScore: 0.95,
      summaryRationale: 'Matched booking platform',
      retrieverEngineRecommended: false,
      telemetry: mockTelemetry,
      unrecognizedRequirements: [],
    };

    act(() => {
      result.current.applyBlueprint(bookingBlueprint);
    });

    // Booking, payments, and auth must all be present
    expect(result.current.formData.selectedFeatures).toContain('booking');
    expect(result.current.formData.selectedFeatures).toContain('payments');
    expect(result.current.formData.selectedFeatures).toContain('auth');
  });

  it('filters out non-existent/phantom feature IDs if passed in blueprint', () => {
    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    const dirtyBlueprint: ParseIntentResponse = {
      success: true,
      archetypeId: 'ecommerce',
      baseEngineId: 'multipage',
      featureIds: ['commerce', 'phantom_analytics_id', 'non_existent_search', 'cms'],
      brandAssetId: 'comprehensive',
      maintenancePlanId: 'growth',
      suggestedTimeline: '2 to 3 Weeks',
      confidenceScore: 0.95,
      summaryRationale: 'E-commerce test',
      retrieverEngineRecommended: false,
      telemetry: mockTelemetry,
      unrecognizedRequirements: [],
    };

    act(() => {
      result.current.applyBlueprint(dirtyBlueprint);
    });

    expect(result.current.formData.selectedFeatures).toContain('commerce');
    expect(result.current.formData.selectedFeatures).toContain('cms');
    expect(result.current.formData.selectedFeatures).not.toContain('phantom_analytics_id');
    expect(result.current.formData.selectedFeatures).not.toContain('non_existent_search');
  });

  it('keeps generatedScopeCode stable across feature selections and company name updates', () => {
    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    const initialCode = result.current.generatedScopeCode;
    expect(initialCode).toMatch(/^SCOPE-\d{5}$/);

    act(() => {
      result.current.addFeature('auth');
    });

    expect(result.current.generatedScopeCode).toBe(initialCode);

    act(() => {
      result.current.setFormData((prev) => ({ ...prev, companyName: 'New Test Company' }));
    });

    expect(result.current.generatedScopeCode).toBe(initialCode);
  });

  it('preserves lean Phase 1 MVP feature selection without forcibly injecting compulsory features', () => {
    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    const leanMvpBlueprint: ParseIntentResponse = {
      success: true,
      archetypeId: 'saas_app',
      baseEngineId: 'saas',
      featureIds: ['auth'],
      brandAssetId: 'ready',
      maintenancePlanId: 'standard',
      suggestedTimeline: '2 Weeks',
      confidenceScore: 0.99,
      summaryRationale: 'Phase 1 lean MVP',
      retrieverEngineRecommended: false,
      telemetry: mockTelemetry,
      unrecognizedRequirements: [],
    };

    act(() => {
      result.current.applyBlueprint(leanMvpBlueprint);
    });

    expect(result.current.formData.selectedFeatures).toEqual(['auth']);
  });

  it('populates targetAudience only when blank and appends unrecognizedRequirements without duplication', () => {
    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    const firstBlueprint: ParseIntentResponse = {
      success: true,
      engagementMode: 'full',
      archetypeId: 'ecommerce',
      baseEngineId: 'multipage',
      featureIds: ['commerce', 'payments'],
      brandAssetId: 'ready',
      maintenancePlanId: 'standard',
      targetAudience: 'Local bakery customers',
      suggestedTimeline: '2 to 3 Weeks',
      confidenceScore: 0.9,
      summaryRationale: 'Bakery ordering store',
      retrieverEngineRecommended: false,
      telemetry: mockTelemetry,
      unrecognizedRequirements: ['Same-day courier slot dispatch'],
    };

    act(() => {
      result.current.applyBlueprint(firstBlueprint);
    });
    expect(result.current.formData.targetAudience).toBe('Local bakery customers');
    expect(result.current.formData.additionalNotes).toContain('Same-day courier slot dispatch');

    // Repeat apply should not overwrite user targetAudience or duplicate custom notes
    act(() => {
      result.current.applyBlueprint({
        ...firstBlueprint,
        targetAudience: 'Should not overwrite',
      });
    });
    expect(result.current.formData.targetAudience).toBe('Local bakery customers');
    const occurrences = result.current.formData.additionalNotes.split('Same-day courier slot dispatch').length - 1;
    expect(occurrences).toBe(1);
  });

  it('merges active modules with incoming blueprint modules when mode is "merge"', () => {
    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    act(() => {
      result.current.addFeature('ai_rag');
      result.current.addFeature('auth');
    });

    act(() => {
      result.current.applyBlueprint(
        {
          success: true,
          engagementMode: 'full',
          archetypeId: 'saas_app',
          baseEngineId: 'saas',
          featureIds: ['auth', 'payments'],
          brandAssetId: 'ready',
          maintenancePlanId: 'standard',
          suggestedTimeline: '3 to 4 Weeks',
          confidenceScore: 0.9,
          summaryRationale: 'Add payments',
          retrieverEngineRecommended: false,
          telemetry: mockTelemetry,
          unrecognizedRequirements: [],
        },
        { mode: 'merge' }
      );
    });

    expect(result.current.formData.selectedFeatures).toContain('ai_rag');
    expect(result.current.formData.selectedFeatures).toContain('auth');
    expect(result.current.formData.selectedFeatures).toContain('payments');
  });

  it('routes engagementMode="quick" to Quick Service and "diagnostic" to Problem Diagnosis without overwriting typed problemStatement', () => {
    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    act(() => {
      result.current.applyBlueprint({
        success: true,
        engagementMode: 'quick',
        archetypeId: 'custom',
        baseEngineId: 'standalone_embed',
        featureIds: [],
        quickServiceIds: ['speed_optimization', 'seo_audit', 'invalid_id'],
        brandAssetId: 'ready',
        maintenancePlanId: 'self',
        suggestedTimeline: '3 to 5 Days',
        confidenceScore: 0.9,
        summaryRationale: 'Speed and SEO sprint',
        retrieverEngineRecommended: false,
        telemetry: mockTelemetry,
        unrecognizedRequirements: ['Shopify Liquid audit'],
      });
    });

    expect(result.current.serviceType).toBe('quick');
    expect(result.current.engagementMode).toBe('productized');
    expect(result.current.selectedQuickServices).toEqual(['speed_optimization', 'seo_audit']);
    expect(result.current.quickFormData.additionalNotes).toContain('Shopify Liquid audit');

    act(() => {
      result.current.setDiagnosticData((prev) => ({
        ...prev,
        problemStatement: 'Already typed custom workflow bottleneck details.',
      }));
      result.current.applyBlueprint({
        success: true,
        engagementMode: 'diagnostic',
        archetypeId: 'ai_strategy_consulting',
        baseEngineId: 'ai_strategy_audit',
        featureIds: [],
        brandAssetId: 'ready',
        maintenancePlanId: 'self',
        targetAudience: '30-person freight brokerage',
        suggestedTimeline: '48 Hours',
        confidenceScore: 0.88,
        summaryRationale: 'Diagnose spreadsheet sprawl first',
        retrieverEngineRecommended: false,
        telemetry: mockTelemetry,
        unrecognizedRequirements: ['TMS EDI connector'],
      });
    });

    expect(result.current.serviceType).toBe('full');
    expect(result.current.engagementMode).toBe('fde');
    expect(result.current.diagnosticData.problemStatement).toBe('Already typed custom workflow bottleneck details.');
    expect(result.current.formData.targetAudience).toBe('30-person freight brokerage');
  });

  it('rehydrates generatedScopeCode from prateeq_pending_scope_code cookie when present', () => {
    Object.defineProperty(document, 'cookie', {
      writable: true,
      value: 'prateeq_pending_scope_code=SCOPE-77777; prateeq_chat_session_id=session-abc',
    });

    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    expect(result.current.generatedScopeCode).toBe('SCOPE-77777');
    expect(result.current.chatSessionId).toBe('session-abc');
  });

  it('resets auto-persist tracking ref when chat transcript is reset so subsequent conversations auto-persist', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, draftId: 'draft-123' }),
    });
    global.fetch = fetchMock;

    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    // Initial 2-message conversation
    act(() => {
      result.current.setChatTranscript([
        { role: 'user', content: 'Turn 1 user' },
        { role: 'assistant', content: 'Turn 1 assistant' },
      ]);
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 2100));
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);

    // User resets chat
    act(() => {
      result.current.setChatTranscript([]);
    });

    // User starts a new 2-message conversation
    act(() => {
      result.current.setChatTranscript([
        { role: 'user', content: 'Turn 2 new user' },
        { role: 'assistant', content: 'Turn 2 new assistant' },
      ]);
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 2100));
    });

    // Should have saved the second conversation as well
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('validateStep1 blocks progression when targetAudience is blank or < 2 characters', () => {
    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    expect(result.current.formData.targetAudience).toBe('');
    let isValid = false;
    act(() => {
      isValid = result.current.validateStep1();
    });
    expect(isValid).toBe(false);
    expect(result.current.errorMsg).toContain('target audience');

    act(() => {
      result.current.setFormData((prev) => ({ ...prev, targetAudience: '   ' }));
    });
    act(() => {
      isValid = result.current.validateStep1();
    });
    expect(isValid).toBe(false);

    act(() => {
      result.current.setFormData((prev) => ({ ...prev, targetAudience: 'X' }));
    });
    act(() => {
      isValid = result.current.validateStep1();
    });
    expect(isValid).toBe(false);

    act(() => {
      result.current.setFormData((prev) => ({ ...prev, targetAudience: 'B2B SaaS Founders' }));
    });
    act(() => {
      isValid = result.current.validateStep1();
    });
    expect(isValid).toBe(true);
    expect(result.current.errorMsg).toBe('');
  });

  it('clamps popover coordinates safely within narrow viewport bounds', () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 320,
    });

    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    const mockEvent = {
      stopPropagation: vi.fn(),
      currentTarget: {
        getBoundingClientRect: () => ({
          left: 200,
          right: 250,
          top: 100,
          bottom: 120,
          width: 50,
          height: 20,
        }),
      },
    } as unknown as React.MouseEvent<HTMLButtonElement>;

    act(() => {
      result.current.togglePopover(mockEvent, 'test-feature');
    });

    expect(result.current.activePopoverId).toBe('test-feature');
    expect(result.current.popoverAnchor).toBeDefined();
    // Clamped left must not exceed screen width - padding and must not be below 12
    expect(result.current.popoverAnchor?.x).toBeGreaterThanOrEqual(12);
    expect(result.current.popoverAnchor?.x).toBeLessThanOrEqual(320 - 12);
    expect(result.current.popoverAnchor?.y).toBe(126);
  });

  it('sets submitAttempted to true on handleSubmitOnline', async () => {
    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    expect(result.current.submitAttempted).toBe(false);
    const mockEvent = { preventDefault: vi.fn() } as unknown as React.FormEvent;
    await act(async () => {
      await result.current.handleSubmitOnline(mockEvent);
    });
    expect(result.current.submitAttempted).toBe(true);
  });

  it('blocks handleFastPass when agreedToTerms is false', async () => {
    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    expect(result.current.formData.agreedToTerms).toBe(false);
    await act(async () => {
      await result.current.handleFastPass();
    });

    expect(result.current.errorMsg).toContain('commercial terms');
    expect(result.current.submitting).toBe(false);
  });

  it('blocks handleQuickFastPass when agreedToTerms is false', async () => {
    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    act(() => {
      result.current.setSelectedQuickServices(['analytics-setup']);
    });

    expect(result.current.quickFormData.agreedToTerms).toBe(false);
    await act(async () => {
      await result.current.handleQuickFastPass();
    });

    expect(result.current.errorMsg).toContain('commercial terms');
    expect(result.current.submitting).toBe(false);
  });

  it('auto-recommends valid catalog maintenance plan IDs based on engine and features', () => {
    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    // Default first goal uses landing -> basic
    expect(result.current.autoMaintenancePlanId).toBe('basic');

    // Switching to AI strategy audit (no AI build features) -> self
    act(() => {
      result.current.handleGoalChange('ai_strategy_consulting');
    });
    expect(result.current.autoMaintenancePlanId).toBe('self');

    // Switching to multipage -> standard
    act(() => {
      result.current.handleGoalChange('business_multipage');
    });
    expect(result.current.autoMaintenancePlanId).toBe('standard');

    // Adding an AI feature (ai_rag) upgrades recommendation to premium
    act(() => {
      result.current.addFeature('ai_rag');
    });
    expect(result.current.autoMaintenancePlanId).toBe('premium');
  });

  it('handleFastPass validates targetAudience and routes back to Step 1 if missing', async () => {
    vi.mocked(signInWithGoogle).mockClear();
    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    act(() => {
      result.current.setCurrentStep(4);
      result.current.setFormData((prev) => ({
        ...prev,
        agreedToTerms: true,
        targetAudience: '',
      }));
    });

    await act(async () => {
      await result.current.handleFastPass();
    });

    expect(result.current.currentStep).toBe(1);
    expect(result.current.errorMsg).toContain('target audience');
    expect(result.current.submitting).toBe(false);
    expect(signInWithGoogle).not.toHaveBeenCalled();
  });

  it('handleFastPass proceeds to signInWithGoogle when agreedToTerms and targetAudience are valid', async () => {
    vi.mocked(signInWithGoogle).mockClear();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    });

    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    act(() => {
      result.current.setCurrentStep(4);
      result.current.setFormData((prev) => ({
        ...prev,
        agreedToTerms: true,
        targetAudience: 'B2B SaaS Founders',
      }));
    });

    await act(async () => {
      await result.current.handleFastPass();
    });

    expect(result.current.errorMsg).toBe('');
    expect(signInWithGoogle).toHaveBeenCalledTimes(1);
  });

  it('handleQuickSubmit requires valid guest contact email when unauthenticated and submits without forcing OAuth', async () => {
    vi.mocked(signInWithGoogle).mockClear();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    });
    global.fetch = fetchMock;

    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    act(() => {
      result.current.setServiceType('quick');
      result.current.setSelectedQuickServices(['chatbot']);
      result.current.setQuickFormData((prev) => ({
        ...prev,
        agreedToTerms: true,
        companyName: 'Acme Corp',
        contactEmail: 'invalid-email',
      }));
    });

    // Invalid email blocks submission
    await act(async () => {
      await result.current.handleQuickSubmit();
    });
    expect(result.current.errorMsg.toLowerCase()).toContain('email');
    expect(result.current.submitted).toBe(false);
    expect(signInWithGoogle).not.toHaveBeenCalled();

    // Valid guest email + phone submits lead capture & sets submitted=true without signInWithGoogle
    act(() => {
      result.current.setQuickFormData((prev) => ({
        ...prev,
        contactEmail: 'founder@acme.io',
        contactPhone: '+1-555-0199',
      }));
    });

    await act(async () => {
      await result.current.handleQuickSubmit();
    });

    expect(result.current.errorMsg).toBe('');
    expect(result.current.submitted).toBe(true);
    expect(signInWithGoogle).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/client/intake-draft',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"contactEmail":"founder@acme.io"'),
      })
    );
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/contact',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"email":"founder@acme.io"'),
      })
    );
  });

  it('normalizes legacy emoji-prefixed projectGoal from localStorage draft and handleGoalChange', () => {
    const saasGoal = questionnaireDefaults.goals.find((g) => g.id === 'saas_app')!;
    const landingGoal = questionnaireDefaults.goals.find((g) => g.id === 'landing_page')!;
    const store: Record<string, string> = {};
    const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: vi.fn((key: string) => store[key] ?? null),
        setItem: vi.fn((key: string, val: string) => {
          store[key] = String(val);
        }),
        removeItem: vi.fn((key: string) => {
          delete store[key];
        }),
        clear: vi.fn(() => {
          for (const k of Object.keys(store)) delete store[k];
        }),
      },
      writable: true,
      configurable: true,
    });

    try {
      localStorage.setItem(
        'prateeq_pending_scope',
        JSON.stringify({
          projectGoal: `\u{1F680} ${saasGoal.label}`,
          companyName: 'Legacy Draft Co',
        })
      );

      const { result } = renderHook(() =>
        useIntakeFormState(mockResumeData, null, null, false)
      );

      expect(result.current.formData.projectGoal).toBe(saasGoal.label);
      expect(result.current.currentArchetype.id).toBe('saas_app');
      expect(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/u.test(result.current.formData.projectGoal)).toBe(false);

      act(() => {
        result.current.handleGoalChange(`\u{26A1} ${landingGoal.label}`);
      });

      expect(result.current.formData.projectGoal).toBe(landingGoal.label);
      expect(result.current.currentArchetype.id).toBe('landing_page');
    } finally {
      if (prevDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
      } else {
        delete (globalThis as Record<string, unknown>).localStorage;
      }
    }
  });

  it('propagates 40/30/30 paymentStructure into totalCost, scope payload, and dashboard redirect URL', () => {
    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, { paymentStructure: '40/30/30' }, null, false)
    );

    expect(result.current.formData.paymentStructure).toBe('40/30/30');
    expect(result.current.totalCost.paymentStructure).toBe('40/30/30');
    expect(result.current.totalCost.depositINR).toBe(Math.round(result.current.totalCost.totalINR * 0.4));
    expect(result.current.totalCost.betaINR).toBe(Math.round(result.current.totalCost.totalINR * 0.3));

    const payload = result.current.buildScopePayload();
    expect(payload.paymentStructure).toBe('40/30/30');

    const redirectUrl = result.current.getDashboardRedirectUrl(payload);
    expect(redirectUrl).toContain('paymentStructure=40%2F30%2F30');
  });

  it('persists quick-service 40/30/30 split and care plan across quote, scope payload, PDF data, and redirect URL', () => {
    const standardPlan = questionnaireDefaults.maintenancePlans.find((p) => p.id === 'standard')!;
    const { result } = renderHook(() =>
      useIntakeFormState(
        mockResumeData,
        { serviceType: 'quick', quickServiceId: 'chatbot' },
        null,
        false
      )
    );

    act(() => {
      result.current.setFormData((prev) => ({
        ...prev,
        paymentStructure: '40/30/30',
        selectedMaintenanceId: 'standard',
      }));
    });

    expect(result.current.quickPaymentStructure).toBe('40/30/30');
    expect(result.current.quickQuote.paymentStructure).toBe('40/30/30');
    expect(result.current.quickQuote.depositINR).toBe(
      Math.round(result.current.quickQuote.totalINR * 0.4)
    );
    expect(result.current.quickQuote.betaINR).toBe(
      Math.round(result.current.quickQuote.totalINR * 0.3)
    );
    expect(result.current.quickMaintenancePlan?.id).toBe('standard');

    const payload = result.current.buildQuickScopePayload();
    expect(payload.paymentStructure).toBe('40/30/30');
    expect(payload.maintenancePlan).toBe(standardPlan.name);
    expect(payload.totalCostINR).toBe(result.current.quickQuote.totalINR);

    const pdfData = result.current.buildQuickServiceData();
    expect(pdfData.paymentStructure).toBe('40/30/30');
    expect(pdfData.maintenancePlan).toBe(standardPlan.name);
    expect(pdfData.maintenanceCostINR).toBe(standardPlan.priceINR);
    expect(pdfData.maintenanceCostUSD).toBe(standardPlan.priceUSD);
    expect(pdfData.totalBuildCostINR).toBe(result.current.quickQuote.totalINR);

    const redirectUrl = result.current.getDashboardRedirectUrl(payload);
    expect(redirectUrl).toContain('paymentStructure=40%2F30%2F30');
    expect(redirectUrl).toContain('plan=Standard+Care+Plan');

    // A leftover FDE 100% schedule must not leak into quick-service checkout.
    act(() => {
      result.current.setFormData((prev) => ({ ...prev, paymentStructure: '100%' }));
    });
    expect(result.current.quickPaymentStructure).toBe('50/50');
    expect(result.current.buildQuickScopePayload().paymentStructure).toBe('50/50');
  });

  it('handleSubmitOnline requires valid guest email, focuses #intake-contact-email, and blocks blank/invalid email', async () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock;

    const input = document.createElement('input');
    input.id = 'intake-contact-email';
    document.body.appendChild(input);
    const focusSpy = vi.spyOn(input, 'focus');

    const rafOriginal = window.requestAnimationFrame;
    window.requestAnimationFrame = (cb) => {
      cb(0);
      return 0;
    };

    try {
      const { result } = renderHook(() =>
        useIntakeFormState(mockResumeData, null, null, false)
      );

      act(() => {
        result.current.setCurrentStep(4);
        result.current.setFormData((prev) => ({
          ...prev,
          targetAudience: 'B2B Founders',
          agreedToTerms: true,
          contactEmail: '',
        }));
      });

      await act(async () => {
        await result.current.handleSubmitOnline({ preventDefault: vi.fn() } as unknown as React.FormEvent);
      });

      expect(result.current.errorMsg.toLowerCase()).toContain('email');
      expect(result.current.submitted).toBe(false);
      expect(focusSpy).toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      window.requestAnimationFrame = rafOriginal;
      document.body.removeChild(input);
    }
  });

  it('handleSubmitOnline checks /api/contact res.ok and refuses fake success when contact endpoint fails', async () => {
    const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
      const target = String(url);
      if (target === '/api/contact') {
        return {
          ok: false,
          status: 500,
          json: async () => ({ error: 'Email service is not configured.' }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({ success: true }),
      } as Response;
    });
    global.fetch = fetchMock as typeof fetch;

    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, null, null, false)
    );

    act(() => {
      result.current.setCurrentStep(4);
      result.current.setFormData((prev) => ({
        ...prev,
        targetAudience: 'SaaS Founders',
        contactEmail: 'founder@acme.io',
        agreedToTerms: true,
      }));
    });

    await act(async () => {
      await result.current.handleSubmitOnline({ preventDefault: vi.fn() } as unknown as React.FormEvent);
    });

    expect(result.current.submitted).toBe(false);
    expect(result.current.errorMsg).toContain('Email service is not configured.');
  });

  it('does NOT auto-redirect logged-in users after 1200ms in full-project submit or 0ms in quick-service submit', async () => {
    vi.useFakeTimers();
    const originalLocation = window.location;
    let assignedHref = '';
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        ...originalLocation,
        get href() {
          return assignedHref || 'http://localhost:3000/scoping';
        },
        set href(val: string) {
          assignedHref = val;
        },
      },
    });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    });
    global.fetch = fetchMock;

    const loggedInUser = {
      id: 'user-1',
      email: 'client@acme.io',
      user_metadata: { full_name: 'Client User' },
    } as unknown as User;

    try {
      // 1. Full project submit (previously redirected after 1200ms)
      const { result: fullResult } = renderHook(() =>
        useIntakeFormState(mockResumeData, null, loggedInUser, false)
      );

      act(() => {
        fullResult.current.setCurrentStep(4);
        fullResult.current.setFormData((prev) => ({
          ...prev,
          targetAudience: 'Healthcare SMBs',
          agreedToTerms: true,
        }));
      });

      await act(async () => {
        await fullResult.current.handleSubmitOnline({ preventDefault: vi.fn() } as unknown as React.FormEvent);
      });

      await act(async () => {
        vi.advanceTimersByTime(3000);
      });

      expect(fullResult.current.submitted).toBe(true);
      expect(fullResult.current.submittedEmail).toBe('client@acme.io');
      expect(assignedHref).toBe('');

      // 2. Quick service submit (previously redirected at 0ms)
      const { result: quickResult } = renderHook(() =>
        useIntakeFormState(mockResumeData, null, loggedInUser, false)
      );

      act(() => {
        quickResult.current.setServiceType('quick');
        quickResult.current.setSelectedQuickServices(['chatbot']);
        quickResult.current.setQuickFormData((prev) => ({
          ...prev,
          agreedToTerms: true,
        }));
      });

      await act(async () => {
        await quickResult.current.handleQuickSubmit();
      });

      expect(quickResult.current.submitted).toBe(true);
      expect(quickResult.current.submittedEmail).toBe('client@acme.io');
      expect(assignedHref).toBe('');
    } finally {
      vi.useRealTimers();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    }
  });

  it('injects #recaptcha-script, sends recaptchaToken to /api/contact, handles onerror + retry, and keeps emailSubmitAttempted false when targetAudience fails', async () => {
    const originalFetch = global.fetch;
    const originalGrecaptcha = window.grecaptcha;
    vi.stubEnv('NEXT_PUBLIC_RECAPTCHA_SITE_KEY', 'test-site-key-123');
    document.getElementById('recaptcha-script')?.remove();

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    });
    global.fetch = fetchMock;

    const executeMock = vi.fn().mockResolvedValue('verified-recaptcha-token');
    window.grecaptcha = {
      ready: (cb: () => void) => cb(),
      execute: executeMock,
    };

    try {
      const { result } = renderHook(() =>
        useIntakeFormState(mockResumeData, null, null, false)
      );

      const injected = document.getElementById('recaptcha-script') as HTMLScriptElement | null;
      expect(injected).not.toBeNull();
      expect(injected?.src).toContain('https://www.google.com/recaptcha/api.js?render=test-site-key-123');

      // Step 1 validation failure (blank targetAudience) must not trigger emailSubmitAttempted
      act(() => {
        result.current.setCurrentStep(4);
        result.current.setFormData((prev) => ({
          ...prev,
          targetAudience: '',
          contactEmail: 'founder@acme.io',
          agreedToTerms: true,
        }));
      });

      await act(async () => {
        await result.current.handleSubmitOnline({ preventDefault: vi.fn() } as unknown as React.FormEvent);
      });

      expect(result.current.currentStep).toBe(1);
      expect(result.current.emailSubmitAttempted).toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();

      // Valid submission includes recaptchaToken
      act(() => {
        result.current.setCurrentStep(4);
        result.current.setFormData((prev) => ({
          ...prev,
          targetAudience: 'B2B Operations',
          contactEmail: 'founder@acme.io',
          agreedToTerms: true,
        }));
      });

      await act(async () => {
        await result.current.handleSubmitOnline({ preventDefault: vi.fn() } as unknown as React.FormEvent);
      });

      expect(executeMock).toHaveBeenCalledWith('test-site-key-123', { action: 'submit_scope' });
      const contactCall = fetchMock.mock.calls.find(([url]) => url === '/api/contact');
      expect(contactCall).toBeDefined();
      const payload = JSON.parse((contactCall?.[1] as RequestInit).body as string);
      expect(payload.recaptchaToken).toBe('verified-recaptcha-token');
      expect(result.current.submitted).toBe(true);

      // Script error marks recaptchaUnavailable, and loadRecaptchaScript(true) replaces script node
      act(() => {
        injected?.onerror?.(new Event('error'));
      });
      expect(result.current.recaptchaUnavailable).toBe(true);

      act(() => {
        result.current.loadRecaptchaScript(true);
      });
      const reloaded = document.getElementById('recaptcha-script') as HTMLScriptElement | null;
      expect(reloaded).not.toBeNull();
      expect(reloaded).not.toBe(injected);
      act(() => {
        reloaded?.onload?.(new Event('load'));
      });
      expect(result.current.recaptchaUnavailable).toBe(false);
    } finally {
      global.fetch = originalFetch;
      window.grecaptcha = originalGrecaptcha;
      document.getElementById('recaptcha-script')?.remove();
      vi.unstubAllEnvs();
    }
  });

  it('restores metadata.promoCode from localStorage, preserves ?promo= in dashboard redirect, and clears currency-locked promos on toggle', async () => {
    const originalFetch = global.fetch;
    const store: Record<string, string> = {};
    const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: vi.fn((key: string) => store[key] ?? null),
        setItem: vi.fn((key: string, val: string) => {
          store[key] = String(val);
        }),
        removeItem: vi.fn((key: string) => {
          delete store[key];
        }),
        clear: vi.fn(() => {
          for (const k of Object.keys(store)) delete store[k];
        }),
      },
      writable: true,
      configurable: true,
    });

    try {
      localStorage.setItem(
        'prateeq_pending_scope',
        JSON.stringify({
          baseEngine: 'saas',
          selectedFeatures: ['auth'],
          currency: 'INR',
          metadata: {
            promoCode: {
              code: 'TESTFIVE',
              discountType: 'fixed_price',
              discountValue: 5,
              discountAmountINR: 159995,
              discountAmountUSD: 0,
              promoCurrency: 'INR',
            },
          },
        })
      );

      const fetchSpy = vi.fn().mockImplementation(
        async () =>
          new Response(
            JSON.stringify({
              valid: true,
              code: 'TESTFIVE',
              discountType: 'fixed_price',
              discountValue: 5,
              discountAmountINR: 159995,
              discountAmountUSD: 0,
              promoCurrency: 'INR',
              settlementFxRate: 85,
            }),
            { status: 200 }
          )
      );
      global.fetch = fetchSpy as unknown as typeof fetch;

      const { result } = renderHook(() =>
        useIntakeFormState(mockResumeData, null, null, false)
      );

      // Hydrated promo must be revalidated through /api/scoping/validate-promo before being applied
      await waitFor(() => {
        expect(result.current.appliedPromo?.code).toBe('TESTFIVE');
      });
      expect(fetchSpy.mock.calls.some(([url]) => url === '/api/scoping/validate-promo')).toBe(true);
      expect(result.current.appliedPromo?.discountType).toBe('fixed_price');
      expect(result.current.getDashboardRedirectUrl({ scopeCode: 'SCOPE-123' })).toContain('promo=TESTFIVE');

      act(() => {
        result.current.removePromoCode();
      });
      expect(result.current.appliedPromo).toBeNull();

      let applyRes: { ok: boolean; error?: string } | undefined;
      await act(async () => {
        applyRes = await result.current.applyPromoCode('TESTFIVE');
      });
      expect(applyRes?.ok).toBe(true);
      expect(result.current.appliedPromo?.code).toBe('TESTFIVE');
      const validateCall = fetchSpy.mock.calls.find(([url]) => url === '/api/scoping/validate-promo');
      expect(validateCall).toBeDefined();

      // Switching currency to USD must clear INR-locked fixed_price promo
      act(() => {
        result.current.setCurrency('USD');
      });
      expect(result.current.currency).toBe('USD');
      expect(result.current.appliedPromo).toBeNull();
    } finally {
      if (prevDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
      } else {
        delete (globalThis as Record<string, unknown>).localStorage;
      }
      global.fetch = originalFetch;
    }
  });

  it('skips and clears prateeq_pending_scope and sends targetClientEmail instead of admin user.email when admin sets targetClientEmail', async () => {
    const originalFetch = global.fetch;
    const store: Record<string, string> = {};
    const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: vi.fn((key: string) => store[key] ?? null),
        setItem: vi.fn((key: string, val: string) => {
          store[key] = String(val);
        }),
        removeItem: vi.fn((key: string) => {
          delete store[key];
        }),
        clear: vi.fn(() => {
          for (const k of Object.keys(store)) delete store[k];
        }),
      },
      writable: true,
      configurable: true,
    });

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true }), { status: 200 })
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const adminUser = {
      id: 'admin-1',
      email: 'prateeqsharma@gmail.com',
      user_metadata: { full_name: 'Prateek' },
    } as unknown as User;

    try {
      store['prateeq_pending_scope'] = JSON.stringify({ stale: true });
      const { result } = renderHook(() =>
        useIntakeFormState(mockResumeData, null, adminUser, false)
      );

      act(() => {
        result.current.setFormData((prev) => ({
          ...prev,
          targetAudience: 'B2B Founders',
          agreedToTerms: true,
          targetClientEmail: '  Client@Acme.io ',
        }));
      });

      await act(async () => {
        await result.current.handleSubmitOnline({
          preventDefault: vi.fn(),
        } as unknown as React.FormEvent);
      });

      expect(store['prateeq_pending_scope']).toBeUndefined();
      const saveScopeCall = fetchMock.mock.calls.find(([url]) => url === '/api/client/save-scope');
      expect(saveScopeCall).toBeDefined();
      const body = JSON.parse(String(saveScopeCall?.[1]?.body || '{}')) as Record<string, unknown>;
      expect(body.targetClientEmail).toBe('client@acme.io');
      expect(body.clientEmail).toBeUndefined();
    } finally {
      if (prevDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
      } else {
        delete (globalThis as Record<string, unknown>).localStorage;
      }
      global.fetch = originalFetch;
    }
  });

  it('routes handleProceedToDashboard to /admin without writing prateeq_pending_scope during admin client allotment', () => {
    const store: Record<string, string> = {};
    const prevStorageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const prevLocationDescriptor = Object.getOwnPropertyDescriptor(window, 'location');
    const mockLocation = { href: 'http://localhost/scoping' };

    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: vi.fn((key: string) => store[key] ?? null),
        setItem: vi.fn((key: string, val: string) => {
          store[key] = String(val);
        }),
        removeItem: vi.fn((key: string) => {
          delete store[key];
        }),
        clear: vi.fn(() => {
          for (const k of Object.keys(store)) delete store[k];
        }),
      },
      writable: true,
      configurable: true,
    });
    Object.defineProperty(window, 'location', {
      value: mockLocation,
      writable: true,
      configurable: true,
    });

    const adminUser = {
      id: 'admin-1',
      email: 'prateeqsharma@gmail.com',
      user_metadata: { full_name: 'Prateek' },
    } as unknown as User;

    try {
      const { result } = renderHook(() =>
        useIntakeFormState(mockResumeData, null, adminUser, false)
      );

      act(() => {
        result.current.setFormData((prev) => ({
          ...prev,
          targetClientEmail: 'client@acme.io',
        }));
      });

      expect(result.current.isAdminTargetAllotment).toBe(true);

      act(() => {
        result.current.handleProceedToDashboard();
      });

      expect(mockLocation.href).toBe('/admin');
      expect(store['prateeq_pending_scope']).toBeUndefined();
    } finally {
      if (prevStorageDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', prevStorageDescriptor);
      } else {
        delete (globalThis as Record<string, unknown>).localStorage;
      }
      if (prevLocationDescriptor) {
        Object.defineProperty(window, 'location', prevLocationDescriptor);
      }
    }
  });

  it('aborts admin client allotment cleanly without marking submitted on invalid targetClientEmail or non-OK save-scope, and sets submittedEmail to targetClientEmail on success', async () => {
    const originalFetch = global.fetch;
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === '/api/client/save-scope') {
        return {
          ok: false,
          status: 403,
          json: async () => ({ error: 'Forbidden: Target email check failed.' }),
        };
      }
      return { ok: true, json: async () => ({}) };
    });
    global.fetch = fetchMock;

    const adminUser = {
      id: 'admin-1',
      email: 'prateeqsharma@gmail.com',
      user_metadata: { full_name: 'Prateek' },
    } as unknown as User;

    try {
      const { result } = renderHook(() =>
        useIntakeFormState(mockResumeData, null, adminUser, false)
      );

      // 1. Invalid targetClientEmail missing @ must abort before save-scope
      act(() => {
        result.current.setFormData((prev) => ({
          ...prev,
          companyName: 'Acme Labs',
          targetAudience: 'SaaS founders',
          agreedToTerms: true,
          targetClientEmail: 'invalid-email-no-at',
        }));
      });

      await act(async () => {
        await result.current.handleSubmitOnline({
          preventDefault: vi.fn(),
        } as unknown as React.FormEvent);
      });

      expect(result.current.submitted).toBe(false);
      expect(result.current.errorMsg).toMatch(/valid target client email/i);
      expect(fetchMock).not.toHaveBeenCalledWith('/api/client/save-scope', expect.anything());
      expect(fetchMock).not.toHaveBeenCalledWith('/api/contact', expect.anything());

      // 2. Non-OK /api/client/save-scope must abort allotment without firing /api/contact or confetti
      act(() => {
        result.current.setFormData((prev) => ({
          ...prev,
          targetClientEmail: 'client@acme.io',
        }));
      });

      await act(async () => {
        await result.current.handleSubmitOnline({
          preventDefault: vi.fn(),
        } as unknown as React.FormEvent);
      });

      expect(result.current.submitted).toBe(false);
      expect(result.current.errorMsg).toContain('Forbidden: Target email check failed.');
      expect(fetchMock).not.toHaveBeenCalledWith('/api/contact', expect.anything());

      // 3. When save-scope succeeds, submittedEmail reflects the allotted client email
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ success: true }),
      });

      await act(async () => {
        await result.current.handleSubmitOnline({
          preventDefault: vi.fn(),
        } as unknown as React.FormEvent);
      });

      expect(result.current.submitted).toBe(true);
      expect(result.current.submittedEmail).toBe('client@acme.io');
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('aborts handleQuickSubmit cleanly without marking submitted on non-OK save-scope during admin allotment', async () => {
    const originalFetch = global.fetch;
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === '/api/client/save-scope') {
        return {
          ok: false,
          status: 500,
          json: async () => ({ error: 'Database unavailable.' }),
        };
      }
      return { ok: true, json: async () => ({}) };
    });
    global.fetch = fetchMock;

    const adminUser = {
      id: 'admin-1',
      email: 'prateeqsharma@gmail.com',
      user_metadata: { full_name: 'Prateek' },
    } as unknown as User;

    try {
      const { result } = renderHook(() =>
        useIntakeFormState(mockResumeData, null, adminUser, false)
      );

      act(() => {
        result.current.setSelectedQuickServices(['speed-audit']);
        result.current.setQuickFormData((prev) => ({
          ...prev,
          companyName: 'Acme Quick Co',
          agreedToTerms: true,
        }));
        result.current.setFormData((prev) => ({
          ...prev,
          targetClientEmail: 'quickclient@acme.io',
        }));
      });

      await act(async () => {
        await result.current.handleQuickSubmit();
      });

      expect(result.current.submitted).toBe(false);
      expect(result.current.errorMsg).toContain('Database unavailable.');
      expect(fetchMock).not.toHaveBeenCalledWith('/api/contact', expect.anything());
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('reports honest allotted-to-client message when save-scope succeeds and /api/contact fails during admin allotment', async () => {
    const originalFetch = global.fetch;
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === '/api/contact') {
        return {
          ok: false,
          status: 500,
          json: async () => ({ error: 'Email service unavailable.' }),
        };
      }
      return { ok: true, json: async () => ({ success: true }) };
    });
    global.fetch = fetchMock;

    const adminUser = {
      id: 'admin-1',
      email: 'prateeqsharma@gmail.com',
      user_metadata: { full_name: 'Prateek' },
    } as unknown as User;

    try {
      const { result } = renderHook(() =>
        useIntakeFormState(mockResumeData, null, adminUser, false)
      );

      act(() => {
        result.current.setFormData((prev) => ({
          ...prev,
          companyName: 'Acme Labs',
          targetAudience: 'SaaS founders',
          agreedToTerms: true,
          targetClientEmail: 'client@acme.io',
        }));
      });

      await act(async () => {
        await result.current.handleSubmitOnline({
          preventDefault: vi.fn(),
        } as unknown as React.FormEvent);
      });

      expect(result.current.submitted).toBe(false);
      expect(result.current.errorMsg).toContain('Scope allotted and saved to client@acme.io');
      expect(result.current.errorMsg).not.toContain('saved locally');
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('preserves additionalNotes, targetBudget, and phase2Notes in buildScopePayload and sends rich email fallback when PDF fails', async () => {
    const originalFetch = global.fetch;
    const contactPayloads: Array<{ message?: string }> = [];
    global.fetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === '/api/contact' && init?.body) {
        contactPayloads.push(JSON.parse(String(init.body)));
      }
      return { ok: true, json: async () => ({ success: true }) };
    });

    const pdfMod = await import('@/utils/pdfGenerator');
    const spy = vi.spyOn(pdfMod, 'generateQuestionnairePDFBase64').mockRejectedValueOnce(new Error('PDF font error'));

    try {
      const { result } = renderHook(() =>
        useIntakeFormState(mockResumeData, null, null, false, 'global')
      );

      // Geo-IP region='global' defaults currency to USD
      expect(result.current.currency).toBe('USD');

      act(() => {
        result.current.setFormData((prev) => ({
          ...prev,
          companyName: 'Northstar Ops',
          contactEmail: 'ops@northstar.io',
          targetAudience: 'Logistics SMBs',
          additionalNotes: 'Integrate HubSpot webhooks and existing Postgres DB',
          targetBudget: '$4,000 max for Phase 1',
          phase2Notes: 'Defer mobile push notifications to Phase 2',
          agreedToTerms: true,
        }));
      });

      const payload = result.current.buildScopePayload();
      expect(payload.additionalNotes).toContain('Integrate HubSpot webhooks');
      expect(payload.additionalNotes).toContain('$4,000 max for Phase 1');
      expect(payload.additionalNotes).toContain('Defer mobile push notifications');
      expect((payload.metadata as Record<string, unknown>).additionalNotes).toBe(
        'Integrate HubSpot webhooks and existing Postgres DB'
      );

      await act(async () => {
        await result.current.handleSubmitOnline({
          preventDefault: vi.fn(),
        } as unknown as React.FormEvent);
      });

      expect(result.current.submitted).toBe(true);
      expect(contactPayloads).toHaveLength(1);
      expect(contactPayloads[0].message).toContain('Northstar Ops');
      expect(contactPayloads[0].message).toContain('Integrate HubSpot webhooks');
      expect(contactPayloads[0].message).toContain('PDF attachment could not be generated');
    } finally {
      spy.mockRestore();
      global.fetch = originalFetch;
    }
  });

  it('keeps diagnostic mode payload, shareable URL, and pending-scope cookie consistent and under 4KB', () => {
    const clipboardSpy = vi.fn();
    Object.assign(navigator, { clipboard: { writeText: clipboardSpy } });

    const { result } = renderHook(() =>
      useIntakeFormState(mockResumeData, { serviceType: 'full', engagementMode: 'fde', currency: 'USD' }, null, false, 'india')
    );

    // Explicit URL currency overrides geo-IP region
    expect(result.current.currency).toBe('USD');

    const longWorkflow = 'Step detail explaining manual workflow handoffs. '.repeat(90); // > 4KB
    act(() => {
      result.current.setDiagnosticData({
        problemStatement: 'Manual invoice processing takes two days every single week.',
        currentWorkflow: longWorkflow,
        desiredOutcome: 'Under 1 hour turnaround',
        evidenceLinksText: '',
        diagnosticTermsAccepted: true,
      });
    });

    const diagPayload = result.current.buildScopePayload();
    expect(diagPayload.paymentStructure).toBe('100%');
    expect(diagPayload.maintenancePlan).toBe('Not Applicable (48-Hour Diagnosis)');

    act(() => {
      result.current.handleCopyShareableUrl();
    });
    expect(clipboardSpy).toHaveBeenCalledTimes(1);
    const copiedUrl = String(clipboardSpy.mock.calls[0][0]);
    expect(copiedUrl).toContain('mode=diagnostic');
    expect(copiedUrl).toContain('currency=USD');
    expect(copiedUrl).not.toContain('split=');

    act(() => {
      result.current.handleProceedToDashboard();
    });
    const cookieMatch = document.cookie.match(/(?:^|; )prateeq_pending_scope=([^;]*)/);
    expect(cookieMatch).toBeTruthy();
    expect((cookieMatch?.[1] || '').length).toBeLessThanOrEqual(3500);
  });

  it('auto-saves and restores Quick Service draft, preserves draft on URL preset visits, and resets fields on clearDraft', async () => {
    vi.useFakeTimers();
    const store: Record<string, string> = {};
    const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: vi.fn((k: string) => store[k] ?? null),
        setItem: vi.fn((k: string, v: string) => { store[k] = String(v); }),
        removeItem: vi.fn((k: string) => { delete store[k]; }),
        clear: vi.fn(() => { for (const k of Object.keys(store)) delete store[k]; }),
      },
      writable: true,
      configurable: true,
    });

    try {
      const first = renderHook(() => useIntakeFormState(mockResumeData, null, null, false));
      act(() => {
        first.result.current.setServiceType('quick');
        first.result.current.setSelectedQuickServices(['chatbot']);
        first.result.current.setQuickStep(2);
        first.result.current.setQuickFormData((prev) => ({
          ...prev,
          companyName: 'Saved Quick Co',
          siteUrl: 'https://saved-quick.example',
        }));
      });
      act(() => {
        vi.advanceTimersByTime(600);
      });
      expect(store['prateeq_scoping_draft']).toContain('Saved Quick Co');
      first.unmount();

      // Explicit URL preset must NOT overwrite saved draft
      const presetHook = renderHook(() =>
        useIntakeFormState(mockResumeData, { serviceType: 'full', goalId: 'ecommerce' }, null, false)
      );
      act(() => {
        vi.advanceTimersByTime(600);
      });
      expect(store['prateeq_scoping_draft']).toContain('Saved Quick Co');
      presetHook.unmount();

      // Plain reload restores Quick Service state cleanly
      const resumed = renderHook(() => useIntakeFormState(mockResumeData, null, null, false));
      expect(resumed.result.current.hasRestoredDraft).toBe(true);
      expect(resumed.result.current.serviceType).toBe('quick');
      expect(resumed.result.current.selectedQuickServices).toEqual(['chatbot']);
      expect(resumed.result.current.quickStep).toBe(2);
      expect(resumed.result.current.quickFormData.companyName).toBe('Saved Quick Co');

      // Start fresh clears both localStorage and in-memory state
      act(() => {
        resumed.result.current.clearDraft({ resetFields: true });
      });
      expect(store['prateeq_scoping_draft']).toBeUndefined();
      expect(resumed.result.current.hasRestoredDraft).toBe(false);
      expect(resumed.result.current.selectedQuickServices).toEqual([]);
      expect(resumed.result.current.quickFormData.companyName).toBe('');
      resumed.unmount();
    } finally {
      vi.useRealTimers();
      if (prevDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
      } else {
        delete (globalThis as Record<string, unknown>).localStorage;
      }
    }
  });

  it('ignores stale localStorage fields when an explicit ?goal= preset is provided', () => {
    const store: Record<string, string> = {};
    const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: vi.fn((key: string) => store[key] ?? null),
        setItem: vi.fn((key: string, val: string) => { store[key] = String(val); }),
        removeItem: vi.fn((key: string) => { delete store[key]; }),
        clear: vi.fn(() => { for (const k of Object.keys(store)) delete store[k]; }),
      },
      writable: true,
      configurable: true,
    });

    try {
      store['prateeq_pending_scope'] = JSON.stringify({
        companyName: 'Stale Previous Co',
        contactEmail: 'stale@example.com',
        projectGoal: 'Legacy Goal',
        paymentStructure: '40/30/30',
        baseEngineTitle: 'SaaS Engine',
        selectedFeatures: ['Video Streaming'],
      });
      store['prateeq_scoping_draft'] = JSON.stringify({
        serviceType: 'full',
        engagementMode: 'productized',
        currentStep: 4,
        updatedAt: Date.now(),
        formData: {
          companyName: 'Stale Draft Co',
          contactEmail: 'stale-draft@example.com',
          projectGoal: 'Legacy Goal',
          selectedBaseEngineId: 'saas',
          selectedFeatures: ['video'],
          paymentStructure: '40/30/30',
          selectedMaintenanceId: 'premium',
        },
      });

      const { result } = renderHook(() =>
        useIntakeFormState(mockResumeData, { goalId: 'landing_page' }, null, false)
      );

      expect(result.current.currentArchetype.id).toBe('landing_page');
      expect(result.current.formData.companyName).toBe('');
      expect(result.current.formData.contactEmail).toBe('');
      expect(result.current.formData.paymentStructure).toBe('50/50');
      expect(result.current.formData.selectedFeatures).not.toContain('video');
      expect(result.current.currentStep).toBe(1);
    } finally {
      if (prevDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
      } else {
        delete (globalThis as Record<string, unknown>).localStorage;
      }
    }
  });

  it('ignores stale localStorage promos and validates only the explicit ?promo= preset', async () => {
    const originalFetch = global.fetch;
    const store: Record<string, string> = {};
    const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: vi.fn((key: string) => store[key] ?? null),
        setItem: vi.fn((key: string, val: string) => { store[key] = String(val); }),
        removeItem: vi.fn((key: string) => { delete store[key]; }),
        clear: vi.fn(() => { for (const k of Object.keys(store)) delete store[k]; }),
      },
      writable: true,
      configurable: true,
    });

    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || '{}')) as { code: string };
      return new Response(
        JSON.stringify({
          valid: true,
          code: body.code,
          discountType: 'percentage',
          discountValue: 10,
          discountAmountINR: 1000,
          discountAmountUSD: 12,
          promoCurrency: 'ALL',
          settlementFxRate: 85,
        }),
        { status: 200 }
      );
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    try {
      store['prateeq_pending_scope'] = JSON.stringify({
        companyName: 'Stale Previous Co',
        contactEmail: 'stale@example.com',
        metadata: {
          promoCode: {
            code: 'STALE50',
            discountType: 'percentage',
            discountValue: 50,
            discountAmountINR: 50000,
            discountAmountUSD: 600,
            promoCurrency: 'ALL',
          },
        },
      });

      const { result } = renderHook(() =>
        useIntakeFormState(mockResumeData, { promoCode: 'PRATEEQ10' }, null, false)
      );

      await waitFor(() => {
        expect(result.current.appliedPromo?.code).toBe('PRATEEQ10');
      });
      expect(result.current.formData.companyName).toBe('');
      const validateCalls = fetchMock.mock.calls.filter(([url]) => url === '/api/scoping/validate-promo');
      expect(validateCalls).toHaveLength(1);
      const sentBody = JSON.parse(String(validateCalls[0][1]?.body || '{}')) as { code: string };
      expect(sentBody.code).toBe('PRATEEQ10');
    } finally {
      global.fetch = originalFetch;
      if (prevDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
      } else {
        delete (globalThis as Record<string, unknown>).localStorage;
      }
    }
  });

  it('ignores stale localStorage and does not hydrate its promo when an explicit ?currency= preset is provided', () => {
    const originalFetch = global.fetch;
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    const store: Record<string, string> = {};
    const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: vi.fn((key: string) => store[key] ?? null),
        setItem: vi.fn((key: string, val: string) => { store[key] = String(val); }),
        removeItem: vi.fn((key: string) => { delete store[key]; }),
        clear: vi.fn(() => { for (const k of Object.keys(store)) delete store[k]; }),
      },
      writable: true,
      configurable: true,
    });

    try {
      store['prateeq_pending_scope'] = JSON.stringify({
        companyName: 'Stale Previous Co',
        contactEmail: 'stale@example.com',
        paymentStructure: '40/30/30',
        selectedFeatures: ['Video Streaming'],
        metadata: {
          promoCode: {
            code: 'STALE50',
            discountType: 'percentage',
            discountValue: 50,
            discountAmountINR: 50000,
            discountAmountUSD: 600,
            promoCurrency: 'ALL',
          },
        },
      });

      const { result } = renderHook(() =>
        useIntakeFormState(mockResumeData, { currency: 'USD' }, null, false)
      );

      expect(result.current.currency).toBe('USD');
      expect(result.current.formData.companyName).toBe('');
      expect(result.current.formData.contactEmail).toBe('');
      expect(result.current.formData.paymentStructure).toBe('50/50');
      expect(result.current.formData.selectedFeatures).not.toContain('video');
      expect(result.current.appliedPromo).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      global.fetch = originalFetch;
      if (prevDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
      } else {
        delete (globalThis as Record<string, unknown>).localStorage;
      }
    }
  });

  it('revalidates and clears an expired promo restored from localStorage', async () => {
    const originalFetch = global.fetch;
    const store: Record<string, string> = {};
    const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: vi.fn((key: string) => store[key] ?? null),
        setItem: vi.fn((key: string, val: string) => { store[key] = String(val); }),
        removeItem: vi.fn((key: string) => { delete store[key]; }),
        clear: vi.fn(() => { for (const k of Object.keys(store)) delete store[k]; }),
      },
      writable: true,
      configurable: true,
    });

    const infoMock = toast.info as unknown as ReturnType<typeof vi.fn>;
    infoMock.mockClear();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ valid: false, error: 'Promo code "EXPIRED" has expired.' }), {
        status: 400,
      })
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    try {
      store['prateeq_pending_scope'] = JSON.stringify({
        companyName: 'Returning Co',
        selectedFeatures: ['auth'],
        metadata: {
          promoCode: {
            code: 'EXPIRED',
            discountType: 'percentage',
            discountValue: 50,
            discountAmountINR: 50000,
            discountAmountUSD: 600,
            promoCurrency: 'ALL',
          },
        },
      });

      const { result } = renderHook(() =>
        useIntakeFormState(mockResumeData, null, null, false)
      );

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          '/api/scoping/validate-promo',
          expect.objectContaining({ method: 'POST' })
        );
      });
      await waitFor(() => {
        expect(infoMock).toHaveBeenCalledWith(expect.stringContaining('EXPIRED'));
      });
      expect(result.current.appliedPromo).toBeNull();
      expect(result.current.totalCost.promoDiscount).toBeNull();
    } finally {
      global.fetch = originalFetch;
      if (prevDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
      } else {
        delete (globalThis as Record<string, unknown>).localStorage;
      }
    }
  });

  it('clears applied promo and surfaces promoWarning when save-scope rejects the promo', async () => {
    const originalFetch = global.fetch;
    const store: Record<string, string> = {};
    const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: vi.fn((key: string) => store[key] ?? null),
        setItem: vi.fn((key: string, val: string) => { store[key] = String(val); }),
        removeItem: vi.fn((key: string) => { delete store[key]; }),
        clear: vi.fn(() => { for (const k of Object.keys(store)) delete store[k]; }),
      },
      writable: true,
      configurable: true,
    });

    const warningMock = toast.warning as unknown as ReturnType<typeof vi.fn>;
    warningMock.mockClear();

    const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
      const target = String(url);
      if (target === '/api/scoping/validate-promo') {
        return new Response(
          JSON.stringify({
            valid: true,
            code: 'SAVE50',
            discountType: 'percentage',
            discountValue: 50,
            discountAmountINR: 50000,
            discountAmountUSD: 600,
            promoCurrency: 'ALL',
            settlementFxRate: 85,
          }),
          { status: 200 }
        );
      }
      if (target === '/api/client/save-scope') {
        return new Response(
          JSON.stringify({
            success: true,
            promoWarning: 'Promo code "SAVE50" has expired.',
            scope: { total_cost_inr: 100000, total_cost_usd: 1200 },
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const loggedInUser = {
      id: 'user-1',
      email: 'client@acme.io',
      user_metadata: { full_name: 'Client User' },
    } as unknown as User;

    try {
      const pdfMod = await import('@/utils/pdfGenerator');
      (
        pdfMod.generateQuestionnairePDFBase64 as unknown as ReturnType<typeof vi.fn>
      ).mockResolvedValue({ base64: 'mock-base64-pdf' });

      const { result } = renderHook(() =>
        useIntakeFormState(mockResumeData, null, loggedInUser, false)
      );

      act(() => {
        result.current.setCurrentStep(4);
        result.current.setFormData((prev) => ({
          ...prev,
          targetAudience: 'SaaS Founders',
          agreedToTerms: true,
        }));
      });

      let applyRes: { ok: boolean } | undefined;
      await act(async () => {
        applyRes = await result.current.applyPromoCode('SAVE50');
      });
      expect(applyRes?.ok).toBe(true);
      expect(result.current.appliedPromo?.code).toBe('SAVE50');

      await act(async () => {
        await result.current.handleSubmitOnline({
          preventDefault: vi.fn(),
        } as unknown as React.FormEvent);
      });

      expect(result.current.submitted).toBe(true);
      expect(result.current.appliedPromo).toBeNull();
      expect(result.current.promoWarning).toContain('Promo code "SAVE50" has expired.');
      expect(warningMock).toHaveBeenCalledWith(
        expect.stringContaining('Promo code "SAVE50" has expired.')
      );
      const persisted = JSON.parse(store['prateeq_pending_scope'] || '{}') as {
        totalCostINR?: number;
        metadata?: Record<string, unknown>;
      };
      expect(persisted.totalCostINR).toBe(100000);
      expect(persisted.metadata?.promoCode).toBeUndefined();
    } finally {
      global.fetch = originalFetch;
      if (prevDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
      } else {
        delete (globalThis as Record<string, unknown>).localStorage;
      }
    }
  });

  it('blocks logged-in non-admin submit when save-scope fails and keeps draft (M6)', async () => {
    const store: Record<string, string> = {};
    const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store[k] ?? null,
        setItem: (k: string, v: string) => {
          store[k] = String(v);
        },
        removeItem: (k: string) => {
          delete store[k];
        },
      },
    });

    const originalFetch = global.fetch;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const target = String(input);
      if (target === '/api/client/save-scope') {
        return new Response(JSON.stringify({ error: 'Promo code invalid' }), { status: 400 });
      }
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const loggedInUser = {
      id: 'user-2',
      email: 'client@acme.io',
      user_metadata: { full_name: 'Client User' },
    } as unknown as User;

    try {
      const pdfMod = await import('@/utils/pdfGenerator');
      (
        pdfMod.generateQuestionnairePDFBase64 as unknown as ReturnType<typeof vi.fn>
      ).mockResolvedValue({ base64: 'mock-base64-pdf' });

      const { result } = renderHook(() =>
        useIntakeFormState(mockResumeData, null, loggedInUser, false)
      );

      act(() => {
        result.current.setCurrentStep(4);
        result.current.setFormData((prev) => ({
          ...prev,
          companyName: 'Acme Corp',
          targetAudience: 'SaaS Founders',
          agreedToTerms: true,
        }));
      });

      await act(async () => {
        await result.current.handleSubmitOnline({
          preventDefault: vi.fn(),
        } as unknown as React.FormEvent);
      });

      expect(result.current.submitted).toBe(false);
      expect(result.current.errorMsg).toContain('Promo code invalid');
      expect(fetchMock).not.toHaveBeenCalledWith('/api/contact', expect.anything());
      expect(store['prateeq_pending_scope']).toBeDefined();
    } finally {
      global.fetch = originalFetch;
      if (prevDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
      } else {
        delete (globalThis as Record<string, unknown>).localStorage;
      }
    }
  });
});
