import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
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
}));

vi.mock('canvas-confetti', () => ({
  default: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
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
});
