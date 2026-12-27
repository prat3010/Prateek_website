import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import questionnaireDefaults from '@/data/intakeQuestionnaireDefaults.json';
import type { ResumeData } from '@/data/resume';
import * as ThemeContextModule from '@/context/ThemeContext';
import * as AuthContextModule from '@/context/AuthContext';

vi.mock('lenis/react', () => ({
  useLenis: () => null,
}));

vi.mock('@/components/ui/Portal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/utils/pdfGenerator', () => ({
  generateQuestionnairePDF: vi.fn().mockResolvedValue(undefined),
  generateQuestionnairePDFBase64: vi.fn().mockResolvedValue({ base64: 'mock-pdf-b64' }),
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

import IntakeForm from '../IntakeForm';

const mockResumeData = {
  intake: questionnaireDefaults,
} as unknown as ResumeData;

describe('IntakeForm Phase 0 Integration', () => {
  let prevLocalStorageDescriptor: PropertyDescriptor | undefined;
  let localStorageStore: Record<string, string>;

  beforeEach(() => {
    vi.restoreAllMocks();
    prevLocalStorageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    localStorageStore = {};
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: vi.fn((key: string) => localStorageStore[key] ?? null),
        setItem: vi.fn((key: string, val: string) => {
          localStorageStore[key] = String(val);
        }),
        removeItem: vi.fn((key: string) => {
          delete localStorageStore[key];
        }),
        clear: vi.fn(() => {
          for (const k of Object.keys(localStorageStore)) delete localStorageStore[k];
        }),
      },
      writable: true,
      configurable: true,
    });
    document.cookie = 'audience=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';

    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: null,
      session: null,
      loading: false,
      loginWithGoogle: vi.fn(),
      loginWithMagicLink: vi.fn(),
      logout: vi.fn(),
      getAccessToken: vi.fn().mockResolvedValue(null),
    });

    vi.spyOn(ThemeContextModule, 'useTheme').mockReturnValue({
      theme: 'light',
      toggleTheme: vi.fn(),
      isNoir: false,
      isDetailsHidden: false,
      toggleDetailsHidden: vi.fn(),
      audience: null,
      setAudience: vi.fn(),
      prevAudience: null,
      modeTransitionSeed: 0,
      region: 'india',
      setRegion: vi.fn(),
    } as unknown as ReturnType<typeof ThemeContextModule.useTheme>);
  });

  afterEach(() => {
    if (prevLocalStorageDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', prevLocalStorageDescriptor);
    } else {
      delete (globalThis as Record<string, unknown>).localStorage;
    }
  });

  it('defaults locally to business copy when audience === null without writing cookie or localStorage, and preserves wizard state when switching audience', () => {
    const mockSetAudience = vi.fn();
    let currentAudience: ThemeContextModule.Audience | null = null;

    vi.spyOn(ThemeContextModule, 'useTheme').mockImplementation(() => ({
      theme: 'light',
      toggleTheme: vi.fn(),
      isNoir: false,
      isDetailsHidden: false,
      toggleDetailsHidden: vi.fn(),
      audience: currentAudience,
      setAudience: mockSetAudience,
      prevAudience: null,
      modeTransitionSeed: 0,
      region: 'india',
      setRegion: vi.fn(),
    }));

    const { rerender } = render(<IntakeForm resumeData={mockResumeData} defaultAudience="business" />);

    expect(screen.getByText(/Project Scope & Instant Estimate/i)).toBeDefined();
    expect(screen.getByText(/One-person engineering & AI studio vs\. bloated boutique agencies/i)).toBeDefined();
    expect(screen.getByText(/fixed price after review/i)).toBeDefined();
    expect(mockSetAudience).not.toHaveBeenCalled();
    expect(document.cookie).not.toContain('audience=');
    expect(window.localStorage.getItem('audience')).toBeNull();

    // Advance into Full Project Build -> Step 1
    fireEvent.click(screen.getByRole('radio', { name: /Full Project Build/i }));
    const audienceInput = screen.getByLabelText(/Target Audience Persona/i) as HTMLInputElement;
    fireEvent.change(audienceInput, { target: { value: 'D2C Retail Founders' } });

    // Switch audience to developer — wizard step and typed targetAudience must survive
    currentAudience = 'developer';
    rerender(<IntakeForm resumeData={mockResumeData} defaultAudience="business" />);

    expect(screen.getByText(/Interactive Scoping & Estimate Engine/i)).toBeDefined();
    expect((screen.getByLabelText(/Target Audience Persona/i) as HTMLInputElement).value).toBe(
      'D2C Retail Founders'
    );
  });

  it('renders the payment milestone legal clause matching the selected 50/50 or 40/30/30 split', () => {
    render(
      <IntakeForm
        resumeData={mockResumeData}
        defaultAudience="business"
        initialPreset={{ serviceType: 'full', goalId: 'business_multipage' }}
      />
    );

    fireEvent.change(screen.getByLabelText(/Target Audience Persona/i), {
      target: { value: 'Fintech' },
    });
    fireEvent.click(screen.getByRole('tab', { name: /Step 4:/i }));
    fireEvent.click(screen.getByRole('button', { name: /View Full Legal Terms/i }));

    const termsBox = document.getElementById('intake-commercial-terms-list') as HTMLElement;
    expect(termsBox).toBeTruthy();
    expect(termsBox.textContent).toContain('Payment Milestone Structure (50% / 50%)');

    fireEvent.click(screen.getByRole('radio', { name: /40% \/ 30% \/ 30% Milestone/i }));
    expect(termsBox.textContent).toContain('Payment Milestone Structure (40% / 30% / 30%)');
    expect(termsBox.textContent).not.toContain('Payment Milestone Structure (50% / 50%)');

    fireEvent.click(screen.getByRole('radio', { name: /50% \/ 50% Standard/i }));
    expect(termsBox.textContent).toContain('Payment Milestone Structure (50% / 50%)');
    expect(termsBox.textContent).not.toContain('Payment Milestone Structure (40% / 30% / 30%)');
  });

  it('renders Step 4 Submit & Fast-Pass enabled before terms, replaces anonymous quote with quiet reassurance, validates email/terms, and shows explicit success card', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    });
    global.fetch = fetchMock;

    render(
      <IntakeForm
        resumeData={mockResumeData}
        defaultAudience="business"
        initialPreset={{ serviceType: 'full', goalId: 'business_multipage' }}
      />
    );

    // Fill Step 1 required target audience and jump to Step 4
    fireEvent.change(screen.getByLabelText(/Target Audience Persona/i), {
      target: { value: 'Hospitality SMBs' },
    });
    fireEvent.click(screen.getByRole('tab', { name: /Step 4:/i }));

    // Anonymous testimonial removed; quiet non-link reassurance present
    expect(screen.queryByText(/B2B SaaS Founder/i)).toBeNull();
    const reassurance = screen.getByText(
      /Every brief goes straight to my inbox — I review scope, timeline, and budget myself before we confirm anything\./i
    );
    expect(reassurance).toBeDefined();
    expect(reassurance.querySelector('a')).toBeNull();

    const submitBtn = screen.getByRole('button', { name: /Send my brief for review/i });
    const fastPassBtn = screen.getByRole('button', { name: /1-CLICK GOOGLE FAST-PASS/i });
    expect(submitBtn).not.toBeDisabled();
    expect(fastPassBtn).not.toBeDisabled();

    // Clicking Fast-Pass without agreedToTerms shows terms alert WITHOUT marking guest email invalid
    fireEvent.click(fastPassBtn);
    expect(screen.getByText(/You must accept the terms to submit your scope\./i)).toBeDefined();
    const emailInput = document.getElementById('intake-contact-email') as HTMLInputElement;
    expect(emailInput.getAttribute('aria-invalid')).toBe('false');

    // Clicking Submit without guest email marks #intake-contact-email invalid
    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(emailInput.getAttribute('aria-invalid')).toBe('true');
    });
    expect(emailInput.className).toContain('inputError');

    // Fill valid email and accept terms, then submit
    fireEvent.change(emailInput, { target: { value: 'founder@hospitality.co' } });
    const termsCheckbox = document.getElementById('intake-agreed-to-terms') as HTMLInputElement;
    fireEvent.click(termsCheckbox);
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Your brief is with me\./i })).toBeDefined();
    });

    expect(screen.getByText(/founder@hospitality\.co/i)).toBeDefined();
    expect(screen.getByText(/reply within 24 hours/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /Download Proposal PDF/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Continue to Dashboard/i })).toBeDefined();
    const messageLink = screen.getByRole('link', { name: /Send a message/i });
    expect(messageLink.getAttribute('href')).toBe('/#contact');
  });

  it('does not mark a valid guest email invalid when /api/contact fails with a server error mentioning email', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: 'Email service is not configured.' }),
    });
    global.fetch = fetchMock;

    render(
      <IntakeForm
        resumeData={mockResumeData}
        defaultAudience="business"
        initialPreset={{ serviceType: 'full', goalId: 'business_multipage' }}
      />
    );

    fireEvent.change(screen.getByLabelText(/Target Audience Persona/i), {
      target: { value: 'Logistics SMBs' },
    });
    fireEvent.click(screen.getByRole('tab', { name: /Step 4:/i }));

    const emailInput = document.getElementById('intake-contact-email') as HTMLInputElement;
    fireEvent.change(emailInput, { target: { value: 'ops@logistics.co' } });
    fireEvent.click(document.getElementById('intake-agreed-to-terms') as HTMLInputElement);
    fireEvent.click(screen.getByRole('button', { name: /Send my brief for review/i }));

    await waitFor(() => {
      expect(screen.getByText(/Email service is not configured\./i)).toBeDefined();
    });

    expect(emailInput.getAttribute('aria-invalid')).toBe('false');
    expect(emailInput.className).not.toContain('inputError');
  });

  it('routes "Start with a 48-Hour Problem Diagnosis" into the 2-step diagnostic flow without targetAudience or StepCommercials', async () => {
    render(<IntakeForm resumeData={mockResumeData} defaultAudience="business" />);

    const diagBtn = screen.getByRole('radio', {
      name: /Start with a 48-Hour Problem Diagnosis/i,
    });
    fireEvent.click(diagBtn);

    expect(screen.getByText(/STEP 1: TELL US ABOUT THE PROBLEM/i)).toBeDefined();
    expect(screen.queryByLabelText(/Target Audience Persona/i)).toBeNull();
    expect(screen.queryByTestId('ai-scoping-prompt-bar')).toBeNull();

    // Validation blocks short symptom entries
    fireEvent.click(screen.getByRole('button', { name: /NEXT: REQUEST DIAGNOSIS/i }));
    expect(screen.getByRole('alert').textContent).toMatch(/at least 20 characters/i);

    fireEvent.change(document.getElementById('diag-problem-statement')!, {
      target: { value: 'Sales spends two days rebuilding quotes manually from scattered email threads.' },
    });
    fireEvent.change(document.getElementById('diag-current-workflow')!, {
      target: { value: 'Account executives copy requirements from email into spreadsheets and Word docs.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /NEXT: REQUEST DIAGNOSIS/i }));

    await waitFor(() => {
      expect(screen.getByText(/STEP 2: 48-HOUR PROBLEM DIAGNOSIS/i)).toBeDefined();
    });
    expect(screen.getByRole('button', { name: /Request 48-hour diagnosis/i })).toBeDefined();
    expect(screen.getAllByText(/100% credited/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/50\/50 Deposit/i)).toBeNull();
    // Single contact email input on Step 2 only (no duplicate email on Step 1)
    expect(document.getElementById('diag-contact-email')).toBeNull();
    expect(document.getElementById('intake-contact-email')).toBeTruthy();
    // Submitting without explicit diagnosis fee acknowledgment checkbox is blocked
    fireEvent.change(document.getElementById('intake-contact-email')!, {
      target: { value: 'ops@acme.io' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Request 48-hour diagnosis/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/acknowledge the diagnosis fee terms/i).length).toBeGreaterThanOrEqual(1);
    });
  });

  it('allows browsing Step 2 pricing before entering targetAudience in Step 1', () => {
    render(
      <IntakeForm
        resumeData={mockResumeData}
        defaultAudience="business"
        initialPreset={{ serviceType: 'full', goalId: 'business_multipage' }}
      />
    );
    fireEvent.click(screen.getByRole('tab', { name: /Step 2:/i }));
    expect(screen.getByText(/STEP 2: CHOOSE YOUR FOUNDATION & ADD-ONS/i)).toBeDefined();
  });

  it('displays the allotted target client email rather than the admin email after admin allotment submission', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: {
        id: 'admin-1',
        email: 'prateeqsharma@gmail.com',
        user_metadata: { full_name: 'Prateek' },
      } as unknown as ReturnType<typeof AuthContextModule.useAuth>['user'],
      session: null,
      loading: false,
      loginWithGoogle: vi.fn(),
      loginWithMagicLink: vi.fn(),
      logout: vi.fn(),
      getAccessToken: vi.fn().mockResolvedValue('admin-jwt'),
    });

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    });

    render(
      <IntakeForm
        resumeData={mockResumeData}
        defaultAudience="business"
        initialPreset={{ serviceType: 'full', goalId: 'business_multipage' }}
      />
    );

    fireEvent.change(screen.getByLabelText(/Target Audience Persona/i), {
      target: { value: 'Fintech' },
    });
    fireEvent.click(screen.getByRole('tab', { name: /Step 4:/i }));

    const targetEmailInput = document.getElementById('intake-target-client-email') as HTMLInputElement;
    expect(targetEmailInput).toBeTruthy();
    fireEvent.change(targetEmailInput, { target: { value: 'ceo@allotted-client.io' } });
    fireEvent.click(document.getElementById('intake-agreed-to-terms') as HTMLInputElement);
    fireEvent.click(screen.getByRole('button', { name: /Send my brief for review/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Your brief is with me\./i })).toBeDefined();
    });

    expect(screen.getByText(/ceo@allotted-client\.io/i)).toBeDefined();
    expect(screen.queryByText(/prateeqsharma@gmail\.com/i)).toBeNull();
    expect(screen.getByRole('button', { name: /Open Admin Control Center/i })).toBeDefined();
  });
});
