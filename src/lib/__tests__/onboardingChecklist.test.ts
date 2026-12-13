import { describe, expect, it } from 'vitest';
import {
  calcOnboardingReadiness,
  generateOnboardingChecklist,
  isChecklistItemCompleted,
  isOnboardingChecklistComplete,
} from '@/lib/onboardingChecklist';
import type { ClientScope } from '@/lib/clientOrder';

const baseScope: ClientScope = {
  id: 'scope-1',
  scope_code: 'SCOPE-12345',
  client_email: 'client@example.com',
  company_name: 'Acme',
  base_engine: 'Full-Stack SaaS MVP Core Engine',
  features: [],
  brand_asset: 'Standard',
  maintenance_plan: 'Self-Managed (30-Day Warranty)',
  total_cost_inr: 100000,
  total_cost_usd: 1200,
  currency: 'INR',
  timeline: 'Standard Turnaround',
  status: 'Draft Proposal',
  deposit_paid: false,
  created_at: '2026-12-01T00:00:00.000Z',
  onboarding_checklist: {},
};

const completedOwnershipItems = {
  dns_access: 'Own acme.com on Cloudflare',
  hosting_credentials: 'ops@acme.com',
};

describe('generateOnboardingChecklist', () => {
  it('asks for an async kickoff brief instead of a call', () => {
    const items = generateOnboardingChecklist(baseScope);
    const ids = items.map((item) => item.id);

    expect(ids).not.toContain('kickoff_call');
    const kickoff = items.find((item) => item.id === 'async_kickoff_brief');
    expect(kickoff?.isMandatory).toBe(true);
    expect(kickoff?.title.toLowerCase()).toContain('async');
    expect(kickoff?.description.toLowerCase()).not.toContain('references');
  });

  it('emits optional taste_references in design category without duplicating across brand or kickoff items', () => {
    const items = generateOnboardingChecklist(baseScope);
    const tasteItem = items.find((item) => item.id === 'taste_references');

    expect(tasteItem).toMatchObject({
      id: 'taste_references',
      title: 'Share 2–3 Websites/Apps You Love & Visual Vibe (Minimal / Corporate / Bold Dark / Playful)',
      category: 'design',
      isMandatory: false,
      inputType: 'text',
    });

    const kickoff = items.find((item) => item.id === 'async_kickoff_brief');
    expect(kickoff?.description.toLowerCase()).not.toContain('references');
  });

  it('does not require a phone number from the stakeholder contact', () => {
    const items = generateOnboardingChecklist(baseScope);
    const stakeholder = items.find((item) => item.id === 'stakeholder_contact');

    expect(stakeholder?.description.toLowerCase()).not.toContain('phone');
    expect(stakeholder?.placeholder?.toLowerCase()).not.toContain('phone');
  });

  it('always emits the domain and service ownership items for every project type', () => {
    const landingPage: ClientScope = {
      ...baseScope,
      base_engine: 'High-Converting Landing Page Engine',
      features: [],
    };

    for (const scope of [baseScope, landingPage]) {
      const items = generateOnboardingChecklist(scope);
      const dns = items.find((item) => item.id === 'dns_access');
      const hosting = items.find((item) => item.id === 'hosting_credentials');

      expect(dns).toMatchObject({
        title: 'Domain Name & Purchase / Registrar Details',
        category: 'technical',
        isMandatory: true,
        inputType: 'text',
      });
      expect(dns?.description).toContain('registrar');
      expect(hosting).toMatchObject({
        title: 'Service Ownership Email & Collaborator Access',
        category: 'technical',
        isMandatory: true,
        inputType: 'text',
      });
      expect(hosting?.description).toContain('We set everything up under your email from Day 1');
    }
  });

  it('uses collaborator-first copy instead of raw secret textboxes', () => {
    const credentialScope: ClientScope = {
      ...baseScope,
      features: ['RAG Chatbot', 'Payments', 'OAuth Login', 'Legacy Database Migration'],
    };
    const items = generateOnboardingChecklist(credentialScope);

    const ai = items.find((item) => item.id === 'ai_credentials');
    expect(ai?.title).toBe('Knowledge Base Docs & LLM Access Preference');
    expect(ai?.description).toContain('1Password/Doppler');
    expect(ai?.placeholder).not.toMatch(/paste .*key/i);

    const payment = items.find((item) => item.id === 'payment_credentials');
    expect(payment?.title).toBe('Merchant Account Collaborator Invite (Stripe / Razorpay)');
    expect(payment?.description).toContain('team/developer member');

    const oauth = items.find((item) => item.id === 'oauth_credentials');
    expect(oauth?.title).toBe('Social Login Setup (Google / GitHub) — Integration Phase');
    expect(oauth?.isMandatory).toBe(false);
    expect(oauth?.placeholder).not.toContain('Client ID & Secret');

    const legacy = items.find((item) => item.id === 'legacy_migration_data');
    expect(legacy?.description).toContain('Drive/1Password');
    expect(legacy?.description).toContain('Never paste raw DB connection strings');
  });

  it('emits content_copy_source unless cms_access is present', () => {
    const nonCmsItems = generateOnboardingChecklist(baseScope);
    const copyItem = nonCmsItems.find((item) => item.id === 'content_copy_source');
    expect(copyItem).toMatchObject({
      category: 'design',
      isMandatory: true,
      inputType: 'link',
    });

    const cmsItems = generateOnboardingChecklist({
      ...baseScope,
      features: ['Sanity Headless CMS'],
    });
    expect(cmsItems.some((item) => item.id === 'cms_access')).toBe(true);
    expect(cmsItems.some((item) => item.id === 'content_copy_source')).toBe(false);
  });

  it('emits legal_kyc_details for payment scopes and reuses GST details for corporate GST clients', () => {
    const standardPayment = generateOnboardingChecklist({
      ...baseScope,
      features: ['Stripe Checkout'],
    });
    const kycStandard = standardPayment.find((item) => item.id === 'legal_kyc_details');
    expect(kycStandard).toMatchObject({
      category: 'governance',
      isMandatory: true,
      inputType: 'text',
    });
    expect(kycStandard?.description).toContain('registered business/legal name');

    const gstPayment = generateOnboardingChecklist({
      ...baseScope,
      features: ['Razorpay Billing'],
      tax_invoicing_preference: 'corporate_gst',
    });
    const kycGst = gstPayment.find((item) => item.id === 'legal_kyc_details');
    expect(kycGst?.description).toContain('reuse the legal name and billing address from your GST details');

    const nonPayment = generateOnboardingChecklist(baseScope);
    expect(nonPayment.some((item) => item.id === 'legal_kyc_details')).toBe(false);
  });
});

describe('isOnboardingChecklistComplete', () => {
  it('ignores payment milestones but requires every mandatory non-payment item', () => {
    const partial: ClientScope = {
      ...baseScope,
      onboarding_checklist: {
        ...completedOwnershipItems,
        brand_palette: 'Brand kit: https://example.com/brand',
        content_copy_source: true,
        stakeholder_contact: 'Dana <dana@example.com>',
      },
    };
    expect(isOnboardingChecklistComplete(partial)).toBe(false);

    const complete: ClientScope = {
      ...partial,
      onboarding_checklist: {
        ...partial.onboarding_checklist,
        async_kickoff_brief: 'https://loom.com/share/abc',
      },
    };
    expect(isOnboardingChecklistComplete(complete)).toBe(true);
  });

  it('treats a legacy completed kickoff call as satisfying the async brief', () => {
    const legacy: ClientScope = {
      ...baseScope,
      onboarding_checklist: {
        ...completedOwnershipItems,
        brand_palette: 'Brand kit: https://example.com/brand',
        content_copy_source: 'https://docs.google.com/doc/123',
        stakeholder_contact: 'Dana <dana@example.com>',
        kickoff_call: true,
      },
    };
    expect(isOnboardingChecklistComplete(legacy)).toBe(true);
  });

  it('intentionally drops previously complete scopes until the new ownership items are filled', () => {
    const legacyComplete: ClientScope = {
      ...baseScope,
      onboarding_checklist: {
        brand_palette: 'Brand kit: https://example.com/brand',
        content_copy_source: true,
        stakeholder_contact: 'Dana <dana@example.com>',
        async_kickoff_brief: 'https://loom.com/share/abc',
      },
    };
    expect(isOnboardingChecklistComplete(legacyComplete)).toBe(false);

    const withOwnership: ClientScope = {
      ...legacyComplete,
      onboarding_checklist: {
        ...legacyComplete.onboarding_checklist,
        ...completedOwnershipItems,
      },
    };
    expect(isOnboardingChecklistComplete(withOwnership)).toBe(true);
  });
});

describe('calcOnboardingReadiness & isChecklistItemCompleted', () => {
  it('counts legacy kickoff_call toward async_kickoff_brief readiness when async_kickoff_brief is unset', () => {
    const legacy: ClientScope = {
      ...baseScope,
      onboarding_checklist: {
        kickoff_call: true,
      },
    };
    const withoutKickoff = calcOnboardingReadiness(baseScope);
    const withLegacyKickoff = calcOnboardingReadiness(legacy);

    expect(withLegacyKickoff.completed).toBe(withoutKickoff.completed + 1);
    expect(isChecklistItemCompleted('async_kickoff_brief', legacy.onboarding_checklist)).toBe(true);
  });

  it('counts the always-on domain and service ownership items toward readiness', () => {
    const withoutOwnership = calcOnboardingReadiness(baseScope);
    const withOwnership = calcOnboardingReadiness({
      ...baseScope,
      onboarding_checklist: completedOwnershipItems,
    });

    expect(withOwnership.completed).toBe(withoutOwnership.completed + 2);
  });

  it('respects explicit false on async_kickoff_brief even if legacy kickoff_call is true', () => {
    const unchecked: ClientScope = {
      ...baseScope,
      onboarding_checklist: {
        kickoff_call: true,
        async_kickoff_brief: false,
      },
    };
    expect(isChecklistItemCompleted('async_kickoff_brief', unchecked.onboarding_checklist)).toBe(false);
    expect(isOnboardingChecklistComplete(unchecked)).toBe(false);
  });

  it('treats whitespace-only strings as incomplete', () => {
    expect(isChecklistItemCompleted('async_kickoff_brief', { async_kickoff_brief: '   ' })).toBe(false);
  });
});
