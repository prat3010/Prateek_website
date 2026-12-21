import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@/components/ui/Portal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

import { StepCommercials } from '../StepCommercials';
import type { BaseEngineItem, MaintenancePlanOption } from '@/data/resume';

const mockEngine: BaseEngineItem = {
  id: 'saas',
  title: 'Full-Stack SaaS MVP Core',
  tier: 'Growth Tier',
  priceINR: 120000,
  priceUSD: 1500,
  laymanDescription: 'SaaS application with auth, DB, payments',
  techSpecs: 'Next.js 16, Supabase, Stripe',
};

const mockMaintenance: MaintenancePlanOption[] = [
  {
    id: 'essential',
    name: 'Essential Care Plan',
    priceINR: 15000,
    priceUSD: 200,
    period: '/ month',
    badge: 'Recommended',
    laymanDescription: 'Weekly security patches and database backups.',
    techSpecs: 'Automated backups, SLA response < 24h',
    includes: ['Security patches', 'Daily automated backups'],
  },
];

const mockTerms = [
  'Clause 1: 50% upfront deposit required to lock development sprint.',
  'Clause 2: 30-day post-launch warranty covering all bugs and browser inconsistencies.',
  'Clause 3: 100% intellectual property transfer upon final settlement.',
  'Clause 4: Professional liability capped strictly at developer fees paid.',
];

describe('StepCommercials Component', () => {
  it('renders summary box with itemized volume bundle savings line', () => {
    const totalCost = {
      totalINR: 165000,
      totalUSD: 2100,
      featuresINR: 60000,
      featuresUSD: 800,
      brandOpt: { label: 'Included', priceINR: 0, priceUSD: 0 },
      bundleDiscountPercent: 10,
      bundleDiscountAmountINR: 6000,
      bundleDiscountAmountUSD: 80,
    };

    render(
      <StepCommercials
        selectedEngine={mockEngine}
        totalCost={totalCost}
        maintenancePlans={mockMaintenance}
        formData={{
          selectedFeatures: ['auth', 'admin', 'payments'],
          selectedMaintenanceId: 'essential',
          timeline: 'Fast-Track MVP (2–3 weeks)',
          additionalNotes: '',
          hostingOwnership: 'client_owned',
          taxInvoicingPreference: 'standard',
          agreedToTerms: false,
          contactEmail: 'founder@acme.corp',
          contactPhone: '+1-555-0199',
        }}
        autoMaintenancePlanId="essential"
        activePopoverId={null}
        setActivePopoverId={vi.fn()}
        popoverAnchor={null}
        setPopoverAnchor={vi.fn()}
        currency="INR"
        priceInCurrency={(inr, usd) => `₹${inr.toLocaleString()} / $${usd}`}
        timelineOptions={['Fast-Track MVP (2–3 weeks)']}
        termsList={mockTerms}
        togglePopover={vi.fn()}
        onChangeField={vi.fn()}
      />
    );

    expect(screen.getByText(/VOLUME BUNDLE SAVINGS \(-10%\)/i)).toBeDefined();
    const savingsRow = screen.getByText(/VOLUME BUNDLE SAVINGS \(-10%\)/i).parentElement;
    expect(savingsRow?.textContent).toContain('₹6,000');
    expect(screen.getByText(/Estimated build investment/i)).toBeDefined();
    expect(screen.getByText(/Fixed price after review/i)).toBeDefined();
    expect(screen.getAllByText(/excluding applicable taxes/i).length).toBeGreaterThanOrEqual(1);
  });

  it('renders zero-rated export note in USD mode and 18% GST note in INR mode for corporate_gst', () => {
    const totalCost = {
      totalINR: 165000,
      totalUSD: 2100,
      featuresINR: 60000,
      featuresUSD: 800,
      brandOpt: { label: 'Included', priceINR: 0, priceUSD: 0 },
    };

    const { rerender } = render(
      <StepCommercials
        selectedEngine={mockEngine}
        totalCost={totalCost}
        maintenancePlans={mockMaintenance}
        formData={{
          selectedFeatures: ['auth'],
          selectedMaintenanceId: 'essential',
          timeline: 'Standard (3–4 weeks)',
          additionalNotes: '',
          hostingOwnership: 'client_owned',
          taxInvoicingPreference: 'standard',
          agreedToTerms: false,
        }}
        autoMaintenancePlanId="essential"
        activePopoverId={null}
        setActivePopoverId={vi.fn()}
        popoverAnchor={null}
        setPopoverAnchor={vi.fn()}
        currency="USD"
        priceInCurrency={(inr, usd) => `$${usd} / ₹${inr.toLocaleString()}`}
        timelineOptions={['Standard (3–4 weeks)']}
        termsList={mockTerms}
        togglePopover={vi.fn()}
        onChangeField={vi.fn()}
      />
    );

    expect(screen.getAllByText(/excluding applicable taxes/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/18% GST/i)).toBeNull();

    rerender(
      <StepCommercials
        selectedEngine={mockEngine}
        totalCost={totalCost}
        maintenancePlans={mockMaintenance}
        formData={{
          selectedFeatures: ['auth'],
          selectedMaintenanceId: 'essential',
          timeline: 'Standard (3–4 weeks)',
          additionalNotes: '',
          hostingOwnership: 'client_owned',
          taxInvoicingPreference: 'corporate_gst',
          agreedToTerms: false,
        }}
        autoMaintenancePlanId="essential"
        activePopoverId={null}
        setActivePopoverId={vi.fn()}
        popoverAnchor={null}
        setPopoverAnchor={vi.fn()}
        currency="USD"
        priceInCurrency={(inr, usd) => `$${usd} / ₹${inr.toLocaleString()}`}
        timelineOptions={['Standard (3–4 weeks)']}
        termsList={mockTerms}
        togglePopover={vi.fn()}
        onChangeField={vi.fn()}
      />
    );

    expect(screen.getAllByText(/excluding applicable taxes/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/zero-rated exports of services/i)).toBeDefined();
    expect(screen.queryByText(/Applicable 18% GST/i)).toBeNull();

    render(
      <StepCommercials
        selectedEngine={mockEngine}
        totalCost={totalCost}
        maintenancePlans={mockMaintenance}
        formData={{
          selectedFeatures: ['auth'],
          selectedMaintenanceId: 'essential',
          timeline: 'Standard (3–4 weeks)',
          additionalNotes: '',
          hostingOwnership: 'client_owned',
          taxInvoicingPreference: 'corporate_gst',
          agreedToTerms: false,
        }}
        autoMaintenancePlanId="essential"
        activePopoverId={null}
        setActivePopoverId={vi.fn()}
        popoverAnchor={null}
        setPopoverAnchor={vi.fn()}
        currency="INR"
        priceInCurrency={(inr, usd) => `₹${inr.toLocaleString()} / $${usd}`}
        timelineOptions={['Standard (3–4 weeks)']}
        termsList={mockTerms}
        togglePopover={vi.fn()}
        onChangeField={vi.fn()}
      />
    );

    expect(screen.getByText(/Applicable 18% GST/i)).toBeDefined();
  });

  it('opens and scrolls to the terms accordion when clicking the MSA button inside the checkbox row without toggling checkbox', () => {
    const onChangeField = vi.fn();
    const scrollIntoViewMock = vi.fn();
    const originalScrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    const rafOriginal = window.requestAnimationFrame;
    window.requestAnimationFrame = (cb) => {
      cb(0);
      return 0;
    };

    try {
      render(
        <StepCommercials
          selectedEngine={mockEngine}
          totalCost={{
            totalINR: 200000,
            totalUSD: 2500,
            featuresINR: 80000,
            featuresUSD: 1000,
            brandOpt: { label: 'Included', priceINR: 0, priceUSD: 0 },
          }}
          maintenancePlans={mockMaintenance}
          formData={{
            selectedFeatures: ['auth'],
            selectedMaintenanceId: 'essential',
            timeline: 'Standard (3–4 weeks)',
            additionalNotes: '',
            hostingOwnership: 'client_owned',
            taxInvoicingPreference: 'standard',
            agreedToTerms: false,
          }}
          autoMaintenancePlanId="essential"
          activePopoverId={null}
          setActivePopoverId={vi.fn()}
          popoverAnchor={null}
          setPopoverAnchor={vi.fn()}
          currency="INR"
          priceInCurrency={(inr, usd) => `₹${inr.toLocaleString()} / $${usd}`}
          timelineOptions={['Standard (3–4 weeks)']}
          termsList={mockTerms}
          togglePopover={vi.fn()}
          onChangeField={onChangeField}
        />
      );

      expect(screen.queryByText(/Clause 1:/i)).toBeNull();
      const msaBtn = screen.getByRole('button', {
        name: /Master Services Agreement & Standard Commercial Terms/i,
      });
      fireEvent.click(msaBtn);

      const termsList = document.getElementById('intake-commercial-terms-list');
      expect(screen.getByText(/Clause 1: 50% upfront deposit/i)).toBeDefined();
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(termsList);
      expect(onChangeField).not.toHaveBeenCalledWith('agreedToTerms', true);

      // Clicking MSA button again while already expanded keeps it open, re-scrolls, and keeps focus
      fireEvent.click(msaBtn);
      expect(screen.getByText(/Clause 1: 50% upfront deposit/i)).toBeDefined();
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(2);
      expect(document.activeElement).toBe(termsList);
    } finally {
      Element.prototype.scrollIntoView = originalScrollIntoView;
      window.requestAnimationFrame = rafOriginal;
    }
  });

  it('sets aria-required, aria-invalid, and error styling on #intake-contact-email when contactEmailError is true for guests', () => {
    render(
      <StepCommercials
        selectedEngine={mockEngine}
        totalCost={{
          totalINR: 200000,
          totalUSD: 2500,
          featuresINR: 80000,
          featuresUSD: 1000,
          brandOpt: { label: 'Included', priceINR: 0, priceUSD: 0 },
        }}
        maintenancePlans={mockMaintenance}
        formData={{
          selectedFeatures: ['auth'],
          selectedMaintenanceId: 'essential',
          timeline: 'Standard (3–4 weeks)',
          additionalNotes: '',
          hostingOwnership: 'client_owned',
          taxInvoicingPreference: 'standard',
          agreedToTerms: false,
          contactEmail: '',
        }}
        autoMaintenancePlanId="essential"
        activePopoverId={null}
        setActivePopoverId={vi.fn()}
        popoverAnchor={null}
        setPopoverAnchor={vi.fn()}
        currency="INR"
        priceInCurrency={(inr, usd) => `₹${inr.toLocaleString()} / $${usd}`}
        timelineOptions={['Standard (3–4 weeks)']}
        termsList={mockTerms}
        togglePopover={vi.fn()}
        onChangeField={vi.fn()}
        contactEmailError={true}
        user={null}
      />
    );

    const emailInput = document.getElementById('intake-contact-email') as HTMLInputElement;
    expect(emailInput).toBeTruthy();
    expect(emailInput.getAttribute('aria-required')).toBe('true');
    expect(emailInput.getAttribute('aria-invalid')).toBe('true');
    expect(emailInput.className).toContain('inputError');
    expect(screen.getByText(/Please enter a valid contact email address/i)).toBeDefined();
  });

  it('renders itemized promo code savings line when promoDiscount is active', () => {
    const totalCost = {
      totalINR: 155000,
      totalUSD: 1950,
      featuresINR: 60000,
      featuresUSD: 800,
      brandOpt: { label: 'Included', priceINR: 0, priceUSD: 0 },
      promoDiscount: {
        code: 'LAUNCH10',
        discountType: 'percentage' as const,
        discountValue: 10,
        discountAmountINR: 10000,
        discountAmountUSD: 150,
      },
      promoDiscountAmountINR: 10000,
      promoDiscountAmountUSD: 150,
    };

    render(
      <StepCommercials
        selectedEngine={mockEngine}
        totalCost={totalCost}
        maintenancePlans={mockMaintenance}
        formData={{
          selectedFeatures: ['auth', 'admin'],
          selectedMaintenanceId: 'essential',
          timeline: 'Standard (3–4 weeks)',
          additionalNotes: '',
          hostingOwnership: 'client_owned',
          taxInvoicingPreference: 'standard',
          agreedToTerms: false,
        }}
        autoMaintenancePlanId="essential"
        activePopoverId={null}
        setActivePopoverId={vi.fn()}
        popoverAnchor={null}
        setPopoverAnchor={vi.fn()}
        currency="USD"
        priceInCurrency={(inr, usd) => `₹${inr.toLocaleString()} / $${usd}`}
        timelineOptions={['Standard (3–4 weeks)']}
        termsList={mockTerms}
        togglePopover={vi.fn()}
        onChangeField={vi.fn()}
      />
    );

    const promoRow = screen.getByText(/PROMO CODE SAVINGS \(LAUNCH10\)/i).closest('div');
    expect(promoRow).toBeDefined();
    expect(promoRow?.textContent).toContain('$150');
  });

  it('displays computed 50% milestone figures and commercial guarantees', () => {
    const totalCost = {
      totalINR: 200000,
      totalUSD: 2500,
      featuresINR: 80000,
      featuresUSD: 1000,
      brandOpt: { label: 'Included', priceINR: 0, priceUSD: 0 },
      depositINR: 100000,
      depositUSD: 1250,
      balanceINR: 100000,
      balanceUSD: 1250,
    };

    render(
      <StepCommercials
        selectedEngine={mockEngine}
        totalCost={totalCost}
        maintenancePlans={mockMaintenance}
        formData={{
          selectedFeatures: ['auth', 'admin'],
          selectedMaintenanceId: 'essential',
          timeline: 'Standard (3–4 weeks)',
          additionalNotes: '',
          hostingOwnership: 'client_owned',
          taxInvoicingPreference: 'standard',
          agreedToTerms: false,
        }}
        autoMaintenancePlanId="essential"
        activePopoverId={null}
        setActivePopoverId={vi.fn()}
        popoverAnchor={null}
        setPopoverAnchor={vi.fn()}
        currency="INR"
        priceInCurrency={(inr, usd) => `₹${inr.toLocaleString()} / $${usd}`}
        timelineOptions={['Standard (3–4 weeks)']}
        termsList={mockTerms}
        togglePopover={vi.fn()}
        onChangeField={vi.fn()}
      />
    );

    expect(screen.getByText(/50% Milestone Lock/i)).toBeDefined();
    expect(screen.getByText(/30-Day Post-Launch Warranty/i)).toBeDefined();
    expect(screen.getAllByText(/100% IP Transfer/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Capped Commercial Liability/i)).toBeDefined();

    expect(screen.getAllByText(/Upfront Deposit/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/₹1,00,000/i).length).toBe(2);
    expect(screen.getByText(/Final Handoff/i)).toBeDefined();
  });

  it('toggles expandable full legal terms accordion on click', () => {
    const totalCost = {
      totalINR: 200000,
      totalUSD: 2500,
      featuresINR: 80000,
      featuresUSD: 1000,
      brandOpt: { label: 'Included', priceINR: 0, priceUSD: 0 },
    };

    render(
      <StepCommercials
        selectedEngine={mockEngine}
        totalCost={totalCost}
        maintenancePlans={mockMaintenance}
        formData={{
          selectedFeatures: ['auth'],
          selectedMaintenanceId: 'essential',
          timeline: 'Standard (3–4 weeks)',
          additionalNotes: '',
          hostingOwnership: 'client_owned',
          taxInvoicingPreference: 'standard',
          agreedToTerms: false,
        }}
        autoMaintenancePlanId="essential"
        activePopoverId={null}
        setActivePopoverId={vi.fn()}
        popoverAnchor={null}
        setPopoverAnchor={vi.fn()}
        currency="INR"
        priceInCurrency={(inr, usd) => `₹${inr.toLocaleString()} / $${usd}`}
        timelineOptions={['Standard (3–4 weeks)']}
        termsList={mockTerms}
        togglePopover={vi.fn()}
        onChangeField={vi.fn()}
      />
    );

    const toggleBtn = screen.getByRole('button', { name: /View Full Legal Terms/i });
    expect(toggleBtn).toBeDefined();

    expect(screen.queryByText(/Clause 1:/i)).toBeNull();

    fireEvent.click(toggleBtn);
    expect(screen.getByText(/Clause 1: 50% upfront deposit/i)).toBeDefined();
    expect(screen.getByText(/Clause 3: 100% intellectual property/i)).toBeDefined();

    fireEvent.click(toggleBtn);
    expect(screen.queryByText(/Clause 1:/i)).toBeNull();
  });

  it('renders deferred contact email and phone inputs and triggers onChangeField', () => {
    const onChange = vi.fn();
    const totalCost = {
      totalINR: 200000,
      totalUSD: 2500,
      featuresINR: 80000,
      featuresUSD: 1000,
      brandOpt: { label: 'Included', priceINR: 0, priceUSD: 0 },
    };

    render(
      <StepCommercials
        selectedEngine={mockEngine}
        totalCost={totalCost}
        maintenancePlans={mockMaintenance}
        formData={{
          selectedFeatures: ['auth'],
          selectedMaintenanceId: 'essential',
          timeline: 'Standard (3–4 weeks)',
          additionalNotes: '',
          hostingOwnership: 'client_owned',
          taxInvoicingPreference: 'standard',
          agreedToTerms: false,
          contactEmail: '',
          contactPhone: '',
        }}
        autoMaintenancePlanId="essential"
        activePopoverId={null}
        setActivePopoverId={vi.fn()}
        popoverAnchor={null}
        setPopoverAnchor={vi.fn()}
        currency="INR"
        priceInCurrency={(inr, usd) => `₹${inr.toLocaleString()} / $${usd}`}
        timelineOptions={['Standard (3–4 weeks)']}
        termsList={mockTerms}
        togglePopover={vi.fn()}
        onChangeField={onChange}
      />
    );

    const emailInput = screen.getByLabelText(/Contact Email/i);
    expect(emailInput).toBeDefined();
    fireEvent.change(emailInput, { target: { value: 'ceo@startup.io' } });
    expect(onChange).toHaveBeenCalledWith('contactEmail', 'ceo@startup.io');

    const phoneInput = screen.getByLabelText(/Contact Phone or WhatsApp/i);
    expect(phoneInput).toBeDefined();
    fireEvent.change(phoneInput, { target: { value: '+91 99999 88888' } });
    expect(onChange).toHaveBeenCalledWith('contactPhone', '+91 99999 88888');
  });

  it('supports roving focus across maintenance plans and popover dialog focus return', () => {
    const rafOriginal = window.requestAnimationFrame;
    window.requestAnimationFrame = (cb) => {
      cb(0);
      return 0;
    };

    const plans: MaintenancePlanOption[] = [
      ...mockMaintenance,
      {
        id: 'premium',
        name: 'Scale & AI Ops',
        priceINR: 30000,
        priceUSD: 400,
        period: '/ month',
        badge: 'Scale',
        laymanDescription: 'Priority 4h SLA.',
        techSpecs: '24/7 telemetry & vector monitoring',
        includes: ['4h SLA'],
      },
    ];

    function Harness() {
      const [activeId, setActiveId] = React.useState<string | null>(null);
      const [anchor, setAnchor] = React.useState<{ x: number; y: number } | null>(null);
      return (
        <StepCommercials
          selectedEngine={mockEngine}
          totalCost={{
            totalINR: 200000,
            totalUSD: 2500,
            featuresINR: 80000,
            featuresUSD: 1000,
            brandOpt: { label: 'Included', priceINR: 0, priceUSD: 0 },
          }}
          maintenancePlans={plans}
          formData={{
            selectedFeatures: ['auth'],
            selectedMaintenanceId: 'essential',
            timeline: 'Standard (3–4 weeks)',
            additionalNotes: '',
            hostingOwnership: 'client_owned',
            taxInvoicingPreference: 'standard',
            agreedToTerms: false,
          }}
          autoMaintenancePlanId="essential"
          activePopoverId={activeId}
          setActivePopoverId={setActiveId}
          popoverAnchor={anchor}
          setPopoverAnchor={setAnchor}
          currency="INR"
          priceInCurrency={(inr, usd) => `₹${inr.toLocaleString()} / $${usd}`}
          timelineOptions={['Standard (3–4 weeks)']}
          termsList={mockTerms}
          togglePopover={(_e, id) => {
            setActiveId(id);
            setAnchor({ x: 50, y: 100 });
          }}
          onChangeField={vi.fn()}
        />
      );
    }

    try {
      render(<Harness />);
      const careRadiogroup = screen.getByRole('radiogroup', { name: /Maintenance Care Plan/i });
      const careRadios = Array.from(careRadiogroup.querySelectorAll('[role="radio"]')) as HTMLElement[];
      expect(careRadios.length).toBe(2);

      careRadios[0].focus();
      fireEvent.keyDown(careRadios[0], { key: 'ArrowRight' });
      expect(document.activeElement).toBe(careRadios[1]);

      fireEvent.keyDown(careRadios[1], { key: 'Home' });
      expect(document.activeElement).toBe(careRadios[0]);

      fireEvent.keyDown(careRadios[0], { key: 'End' });
      expect(document.activeElement).toBe(careRadios[1]);

      const infoBtn = screen.getByRole('button', {
        name: /View SLA Coverage & Technical Deliverables for Essential Care Plan/i,
      });
      infoBtn.focus();
      fireEvent.click(infoBtn);

      expect(
        screen.getByRole('dialog', { name: /Essential Care Plan SLA Coverage/i })
      ).toBeDefined();

      fireEvent.click(screen.getByRole('button', { name: /Close details/i }));
      expect(document.activeElement).toBe(infoBtn);
    } finally {
      window.requestAnimationFrame = rafOriginal;
    }
  });

  it('switches between 50/50 and 40/30/30 milestone splits and renders 3 cash tranches', () => {
    const onChangeField = vi.fn();
    const totalCost = {
      totalINR: 200000,
      totalUSD: 2500,
      featuresINR: 80000,
      featuresUSD: 1000,
      brandOpt: { label: 'Included', priceINR: 0, priceUSD: 0 },
    };

    const { rerender } = render(
      <StepCommercials
        selectedEngine={mockEngine}
        totalCost={totalCost}
        maintenancePlans={mockMaintenance}
        formData={{
          selectedFeatures: ['auth', 'admin'],
          selectedMaintenanceId: 'essential',
          paymentStructure: '50/50',
          timeline: 'Standard (3–4 weeks)',
          additionalNotes: '',
          hostingOwnership: 'client_owned',
          taxInvoicingPreference: 'standard',
          agreedToTerms: false,
        }}
        autoMaintenancePlanId="essential"
        activePopoverId={null}
        setActivePopoverId={vi.fn()}
        popoverAnchor={null}
        setPopoverAnchor={vi.fn()}
        currency="INR"
        priceInCurrency={(inr, usd) => `₹${inr.toLocaleString()} / $${usd}`}
        timelineOptions={['Standard (3–4 weeks)']}
        termsList={mockTerms}
        togglePopover={vi.fn()}
        onChangeField={onChangeField}
      />
    );

    const splitBtn = screen.getByRole('radio', { name: /40% \/ 30% \/ 30% Milestone/i });
    fireEvent.click(splitBtn);
    expect(onChangeField).toHaveBeenCalledWith('paymentStructure', '40/30/30');

    rerender(
      <StepCommercials
        selectedEngine={mockEngine}
        totalCost={totalCost}
        maintenancePlans={mockMaintenance}
        formData={{
          selectedFeatures: ['auth', 'admin'],
          selectedMaintenanceId: 'essential',
          paymentStructure: '40/30/30',
          timeline: 'Standard (3–4 weeks)',
          additionalNotes: '',
          hostingOwnership: 'client_owned',
          taxInvoicingPreference: 'standard',
          agreedToTerms: false,
        }}
        autoMaintenancePlanId="essential"
        activePopoverId={null}
        setActivePopoverId={vi.fn()}
        popoverAnchor={null}
        setPopoverAnchor={vi.fn()}
        currency="INR"
        priceInCurrency={(inr, usd) => `₹${inr.toLocaleString()} / $${usd}`}
        timelineOptions={['Standard (3–4 weeks)']}
        termsList={mockTerms}
        togglePopover={vi.fn()}
        onChangeField={onChangeField}
      />
    );

    expect(screen.getByText(/40\/30\/30 Milestone Split/i)).toBeDefined();
    expect(screen.getByText(/^Staging Beta QA$/i)).toBeDefined();
    expect(screen.getByText(/^₹80,000 \/ \$1,000$/)).toBeDefined();
    expect(screen.getAllByText(/^₹60,000 \/ \$750$/).length).toBe(2);
  });

  it('renders client-friendly hosting ownership labels and preserves the hostingOwnership values', () => {
    const onChangeField = vi.fn();
    const totalCost = {
      totalINR: 200000,
      totalUSD: 2500,
      featuresINR: 80000,
      featuresUSD: 1000,
      brandOpt: { label: 'Included', priceINR: 0, priceUSD: 0 },
    };

    const { rerender } = render(
      <StepCommercials
        selectedEngine={mockEngine}
        totalCost={totalCost}
        maintenancePlans={mockMaintenance}
        formData={{
          selectedFeatures: ['auth'],
          selectedMaintenanceId: 'essential',
          timeline: 'Standard (3–4 weeks)',
          additionalNotes: '',
          hostingOwnership: 'client_owned',
          taxInvoicingPreference: 'standard',
          agreedToTerms: false,
        }}
        autoMaintenancePlanId="essential"
        activePopoverId={null}
        setActivePopoverId={vi.fn()}
        popoverAnchor={null}
        setPopoverAnchor={vi.fn()}
        currency="INR"
        priceInCurrency={(inr, usd) => `₹${inr.toLocaleString()} / $${usd}`}
        timelineOptions={['Standard (3–4 weeks)']}
        termsList={mockTerms}
        togglePopover={vi.fn()}
        onChangeField={onChangeField}
      />
    );

    const existingSetup = screen.getByRole('radio', {
      name: /I already have a domain \/ hosting setup/i,
    });
    const managedSetup = screen.getByRole('radio', {
      name: /Set up domain & hosting for me \(100% owned by me\)/i,
    });

    expect(existingSetup.getAttribute('aria-checked')).toBe('true');
    expect(managedSetup.getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByText(/Vercel/i)).toBeNull();

    fireEvent.click(managedSetup);
    expect(onChangeField).toHaveBeenCalledWith('hostingOwnership', 'needs_setup');

    rerender(
      <StepCommercials
        selectedEngine={mockEngine}
        totalCost={totalCost}
        maintenancePlans={mockMaintenance}
        formData={{
          selectedFeatures: ['auth'],
          selectedMaintenanceId: 'essential',
          timeline: 'Standard (3–4 weeks)',
          additionalNotes: '',
          hostingOwnership: 'needs_setup',
          taxInvoicingPreference: 'standard',
          agreedToTerms: false,
        }}
        autoMaintenancePlanId="essential"
        activePopoverId={null}
        setActivePopoverId={vi.fn()}
        popoverAnchor={null}
        setPopoverAnchor={vi.fn()}
        currency="INR"
        priceInCurrency={(inr, usd) => `₹${inr.toLocaleString()} / $${usd}`}
        timelineOptions={['Standard (3–4 weeks)']}
        termsList={mockTerms}
        togglePopover={vi.fn()}
        onChangeField={onChangeField}
      />
    );

    expect(
      screen
        .getByRole('radio', { name: /Set up domain & hosting for me \(100% owned by me\)/i })
        .getAttribute('aria-checked')
    ).toBe('true');

    fireEvent.click(
      screen.getByRole('radio', { name: /I already have a domain \/ hosting setup/i })
    );
    expect(onChangeField).toHaveBeenCalledWith('hostingOwnership', 'client_owned');
  });

  it('renders inline PromoCodeInlineBox in Step 4 and supports applying and removing promos', async () => {
    const onApplyPromo = vi.fn().mockResolvedValue({ ok: true });
    const onRemovePromo = vi.fn();
    const totalCost = {
      totalINR: 5,
      totalUSD: 2000,
      featuresINR: 40000,
      featuresUSD: 500,
      brandOpt: { label: 'Included', priceINR: 0, priceUSD: 0 },
      promoDiscountAmountINR: 159995,
      promoDiscountAmountUSD: 0,
    };

    const { rerender } = render(
      <StepCommercials
        selectedEngine={mockEngine}
        totalCost={totalCost}
        maintenancePlans={mockMaintenance}
        formData={{
          selectedFeatures: ['auth'],
          selectedMaintenanceId: 'essential',
          timeline: 'Standard (3–4 weeks)',
          additionalNotes: '',
          hostingOwnership: 'client_owned',
          taxInvoicingPreference: 'standard',
          agreedToTerms: false,
        }}
        autoMaintenancePlanId="essential"
        activePopoverId={null}
        setActivePopoverId={vi.fn()}
        popoverAnchor={null}
        setPopoverAnchor={vi.fn()}
        currency="INR"
        priceInCurrency={(inr, usd) => `₹${inr.toLocaleString()} / $${usd}`}
        timelineOptions={['Standard (3–4 weeks)']}
        termsList={mockTerms}
        togglePopover={vi.fn()}
        onChangeField={vi.fn()}
        promoCode={null}
        onApplyPromo={onApplyPromo}
        onRemovePromo={onRemovePromo}
      />
    );

    const promoInput = screen.getByLabelText(/Promo code or partner referral/i);
    fireEvent.change(promoInput, { target: { value: 'TESTFIVE' } });
    fireEvent.click(screen.getByRole('button', { name: /^Apply$/i }));
    expect(onApplyPromo).toHaveBeenCalledWith('TESTFIVE');

    rerender(
      <StepCommercials
        selectedEngine={mockEngine}
        totalCost={totalCost}
        maintenancePlans={mockMaintenance}
        formData={{
          selectedFeatures: ['auth'],
          selectedMaintenanceId: 'essential',
          timeline: 'Standard (3–4 weeks)',
          additionalNotes: '',
          hostingOwnership: 'client_owned',
          taxInvoicingPreference: 'standard',
          agreedToTerms: false,
        }}
        autoMaintenancePlanId="essential"
        activePopoverId={null}
        setActivePopoverId={vi.fn()}
        popoverAnchor={null}
        setPopoverAnchor={vi.fn()}
        currency="INR"
        priceInCurrency={(inr, usd) => `₹${inr.toLocaleString()} / $${usd}`}
        timelineOptions={['Standard (3–4 weeks)']}
        termsList={mockTerms}
        togglePopover={vi.fn()}
        onChangeField={vi.fn()}
        promoCode={{
          code: 'TESTFIVE',
          discountType: 'fixed_price',
          discountValue: 5,
          discountAmountINR: 159995,
          discountAmountUSD: 0,
          promoCurrency: 'INR',
        }}
        onApplyPromo={onApplyPromo}
        onRemovePromo={onRemovePromo}
      />
    );

    expect(screen.getByText(/TESTFIVE applied \(Fixed total ₹5\)/i)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /^Remove$/i }));
    expect(onRemovePromo).toHaveBeenCalled();
  });

  it('renders admin-only Allot to Client Email input only for admin users', () => {
    const onChangeField = vi.fn();
    const totalCost = {
      totalINR: 200000,
      totalUSD: 2500,
      featuresINR: 80000,
      featuresUSD: 1000,
      brandOpt: { label: 'Included', priceINR: 0, priceUSD: 0 },
    };

    const { rerender } = render(
      <StepCommercials
        selectedEngine={mockEngine}
        totalCost={totalCost}
        maintenancePlans={mockMaintenance}
        formData={{
          selectedFeatures: ['auth'],
          selectedMaintenanceId: 'essential',
          timeline: 'Standard (3–4 weeks)',
          additionalNotes: '',
          hostingOwnership: 'client_owned',
          taxInvoicingPreference: 'standard',
          agreedToTerms: false,
          targetClientEmail: '',
        }}
        autoMaintenancePlanId="essential"
        activePopoverId={null}
        setActivePopoverId={vi.fn()}
        popoverAnchor={null}
        setPopoverAnchor={vi.fn()}
        currency="INR"
        priceInCurrency={(inr, usd) => `₹${inr.toLocaleString()} / $${usd}`}
        timelineOptions={['Standard (3–4 weeks)']}
        termsList={mockTerms}
        togglePopover={vi.fn()}
        onChangeField={onChangeField}
        user={{ email: 'client@example.com' } as never}
      />
    );

    expect(screen.queryByLabelText(/Allot to Client Email/i)).toBeNull();

    rerender(
      <StepCommercials
        selectedEngine={mockEngine}
        totalCost={totalCost}
        maintenancePlans={mockMaintenance}
        formData={{
          selectedFeatures: ['auth'],
          selectedMaintenanceId: 'essential',
          timeline: 'Standard (3–4 weeks)',
          additionalNotes: '',
          hostingOwnership: 'client_owned',
          taxInvoicingPreference: 'standard',
          agreedToTerms: false,
          targetClientEmail: '',
        }}
        autoMaintenancePlanId="essential"
        activePopoverId={null}
        setActivePopoverId={vi.fn()}
        popoverAnchor={null}
        setPopoverAnchor={vi.fn()}
        currency="INR"
        priceInCurrency={(inr, usd) => `₹${inr.toLocaleString()} / $${usd}`}
        timelineOptions={['Standard (3–4 weeks)']}
        termsList={mockTerms}
        togglePopover={vi.fn()}
        onChangeField={onChangeField}
        user={{ email: 'prateeqsharma@gmail.com' } as never}
      />
    );

    const allotInput = screen.getByLabelText(/Allot to Client Email/i);
    fireEvent.change(allotInput, { target: { value: 'prospect@acme.io' } });
    expect(onChangeField).toHaveBeenCalledWith('targetClientEmail', 'prospect@acme.io');
  });
});
