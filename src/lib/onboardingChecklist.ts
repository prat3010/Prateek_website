import {
  isFdeDiagnosticScope,
  slugifyDiscoverySystem,
  type ClientScope,
} from '@/lib/clientOrder';
import { formatMoney, type Currency } from '@/lib/pricing';

export type ChecklistCategory = 'financial' | 'design' | 'technical' | 'governance';

export interface ChecklistItem {
  id: string;
  title: string;
  description: string;
  category: ChecklistCategory;
  isMandatory: boolean;
  actionLabel?: string;
  placeholder?: string;
  inputType?: 'checkbox' | 'text' | 'link' | 'payment';
}

export function generateOnboardingChecklist(scope: ClientScope): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  const curr = (scope.currency === 'USD' ? 'USD' : 'INR') as Currency;
  const isUSD = curr === 'USD';
  const total = isUSD ? scope.total_cost_usd : scope.total_cost_inr;
  const fmt = (amt: number) => formatMoney(Math.round(amt), curr);

  const isThreePart = scope.payment_structure === '40/30/30';
  const isCorporateGst =
    scope.tax_invoicing_preference === 'corporate_gst' ||
    scope.onboarding_checklist?.tax_invoicing_preference === 'corporate_gst';

  // FDE Diagnostic branch: suppress website/brand/kickoff & 50/50 split items
  if (isFdeDiagnosticScope(scope)) {
    items.push({
      id: 'diagnostic_fee',
      title: `Pay 100% Upfront Problem Diagnosis Fee (${fmt(total)})`,
      description:
        'Billed only after free fit review. Non-refundable once diagnosis begins; 100% credited toward any pilot approved within 30 calendar days.',
      category: 'financial',
      isMandatory: true,
      inputType: 'payment',
      actionLabel: 'Pay Diagnosis Fee',
    });

    if (isCorporateGst) {
      items.push({
        id: 'gst_credentials',
        title: 'Provide Corporate GSTIN & Billing Address',
        description: '15-digit GSTIN number and registered legal address for GST-compliant invoicing.',
        category: 'financial',
        isMandatory: false,
        inputType: 'text',
        placeholder: 'e.g. 07AAAAA0000A1Z5...',
      });
    }

    const systems = scope.discovery?.systems || [];
    for (const sys of systems) {
      if (sys.access_status === 'requested' || sys.access_status === 'blocked') {
        const slug = slugifyDiscoverySystem(sys.name);
        items.push({
          id: `discovery_access_${slug}`,
          title: `Grant ${sys.access_status === 'blocked' ? 'blocked' : 'read-only'} access to ${sys.name}`,
          description: sys.notes
            ? `${sys.notes} (Invite collaborator or share 1Password/Doppler link — never raw passwords.)`
            : `Coordinate with ${sys.owner || 'the system owner'} for ${sys.integration || 'read-only'} access. Never paste raw passwords or API keys.`,
          category: 'technical',
          isMandatory: true,
          inputType: 'checkbox',
        });
      }
    }

    return items;
  }

  // 1. Financial Milestones
  if (isThreePart) {
    items.push(
      {
        id: 'deposit_upfront',
        title: `Pay 40% Upfront Architecture Deposit (${fmt(total * 0.4)})`,
        description: 'Initiates cloud architecture setup, repository creation, and core system design.',
        category: 'financial',
        isMandatory: true,
        inputType: 'payment',
        actionLabel: 'Pay Deposit',
      },
      {
        id: 'milestone_beta',
        title: `Pay 30% Beta Milestone Balance (${fmt(total * 0.3)})`,
        description: 'Due upon completion and demo sign-off of the UI/UX design system & core API endpoints.',
        category: 'financial',
        isMandatory: true,
        inputType: 'payment',
        actionLabel: 'Pay Beta Milestone',
      },
      {
        id: 'balance_final',
        title: `Pay 30% Final Balance prior to Handover (${fmt(total * 0.3)})`,
        description: 'Due after QA testing approval and prior to production domain mapping.',
        category: 'financial',
        isMandatory: true,
        inputType: 'payment',
        actionLabel: 'Pay Final Balance',
      }
    );
  } else {
    items.push(
      {
        id: 'deposit_upfront',
        title: `Pay 50% Upfront Development Deposit (${fmt(total * 0.5)})`,
        description: 'Locks build slot and initiates core full-stack engineering & architecture setup.',
        category: 'financial',
        isMandatory: true,
        inputType: 'payment',
        actionLabel: 'Pay Upfront Deposit',
      },
      {
        id: 'balance_final',
        title: `Pay 50% Final Balance prior to Handover (${fmt(total * 0.5)})`,
        description: 'Due after QA security audit completion and prior to production domain handover.',
        category: 'financial',
        isMandatory: true,
        inputType: 'payment',
        actionLabel: 'Pay Final Balance',
      }
    );
  }

  // 2. Ownership & Infrastructure Tasks (always collected, collaborator-first).
  items.push(
    {
      id: 'dns_access',
      title: 'Domain Name & Purchase / Registrar Details',
      description:
        'State whether you already own a domain (and registrar: Cloudflare/GoDaddy/Namecheap), plan to buy it yourself, or want us to purchase & transfer it to your account.',
      category: 'technical',
      isMandatory: true,
      inputType: 'text',
      placeholder: 'e.g. Own acme.com on Cloudflare / Need to buy acme.io...',
    },
    {
      id: 'hosting_credentials',
      title: 'Service Ownership Email & Collaborator Access',
      description:
        'Which email should own your cloud accounts (Vercel, Supabase, GitHub, Resend)? We set everything up under your email from Day 1, or you can invite our dev email to existing orgs.',
      category: 'technical',
      isMandatory: true,
      inputType: 'text',
      placeholder: 'e.g. ops@acme.com (create fresh under my email / will invite dev)...',
    }
  );

  // Corporate GST Invoicing Preference Task
  if (isCorporateGst) {
    items.push({
      id: 'gst_credentials',
      title: 'Provide Corporate GSTIN & Billing Address',
      description: '15-digit GSTIN number and registered legal address for GST-compliant invoicing.',
      category: 'financial',
      isMandatory: false,
      inputType: 'text',
      placeholder: 'e.g. 07AAAAA0000A1Z5...',
    });
  }

  // 3. Feature-Module Triggered Technical Credential Requests
  const featureString = (scope.features || []).join(' ').toLowerCase();

  if (featureString.includes('rag') || featureString.includes('ai') || featureString.includes('chatbot')) {
    items.push({
      id: 'ai_credentials',
      title: 'Knowledge Base Docs & LLM Access Preference',
      description:
        'Upload your PDF/Doc source files in Project Files or share a 1Password/Doppler invite link. Never paste raw sk- or AIza keys here.',
      category: 'technical',
      isMandatory: true,
      inputType: 'text',
      placeholder: 'Project Files upload or 1Password/Doppler invite link...',
    });
  }

  if (featureString.includes('payment') || featureString.includes('stripe') || featureString.includes('razorpay')) {
    items.push({
      id: 'payment_credentials',
      title: 'Merchant Account Collaborator Invite (Stripe / Razorpay)',
      description:
        'Invite our developer email as a team/developer member in Stripe or Razorpay (or share a 1Password/Doppler vault link once staging is ready).',
      category: 'technical',
      isMandatory: true,
      inputType: 'text',
      placeholder: 'Collaborator invite email or 1Password/Doppler vault link...',
    });

    items.push({
      id: 'legal_kyc_details',
      title: 'Provide Business Legal Name, Support Email & Policy Links (Required for Payment Gateway KYC)',
      description: isCorporateGst
        ? 'We will reuse the legal name and billing address from your GST details above — share only your public support email and Privacy Policy / Terms / Refund Policy URLs.'
        : 'Share your registered business/legal name, public support email, and Privacy Policy / Terms / Refund Policy URLs required for payment gateway KYC.',
      category: 'governance',
      isMandatory: true,
      inputType: 'text',
      placeholder: isCorporateGst
        ? 'Support email & Privacy / Terms / Refund Policy URLs...'
        : 'Legal name, support email & Privacy / Terms / Refund Policy URLs...',
    });
  }

  if (featureString.includes('auth') || featureString.includes('oauth') || featureString.includes('login')) {
    items.push({
      id: 'oauth_credentials',
      title: 'Social Login Setup (Google / GitHub) — Integration Phase',
      description:
        'We will guide and configure social login once the staging URL exists. Invite the developer to the OAuth project — no raw Client Secret textbox.',
      category: 'technical',
      isMandatory: false,
      inputType: 'text',
      placeholder: 'Staging URL or OAuth project invite email...',
    });
  }

  if (featureString.includes('cms') || featureString.includes('sanity') || featureString.includes('contentful')) {
    items.push({
      id: 'cms_access',
      title: 'Provide Headless CMS Admin Access',
      description: 'Invite developer email to Sanity, Contentful, or Strapi organization workspace.',
      category: 'technical',
      isMandatory: true,
      inputType: 'text',
      placeholder: 'CMS Project ID or Admin Invite URL...',
    });
  }

  if (featureString.includes('migration') || featureString.includes('legacy') || featureString.includes('database')) {
    items.push({
      id: 'legacy_migration_data',
      title: 'Share Legacy Migration Data via Secure Link',
      description:
        'Share a secure Drive/1Password link or upload an anonymized CSV export in Project Files. Never paste raw DB connection strings with passwords.',
      category: 'technical',
      isMandatory: true,
      inputType: 'text',
      placeholder: 'Drive/1Password link or Project Files note...',
    });
  }

  // 4. Design & Brand Asset Tasks
  const brandAssetLower = (scope.brand_asset || '').toLowerCase();
  const designReadinessVal = scope.design_readiness || (scope.onboarding_checklist?.design_readiness as string) || '';

  if (brandAssetLower.includes('figma') || brandAssetLower.includes('specs') || designReadinessVal === 'figma_ready') {
    items.push({
      id: 'figma_access',
      title: 'Share Figma Design System & Vector Brand Icons',
      description: 'Provide edit/view access URL to your Figma design file and brand logo files.',
      category: 'design',
      isMandatory: true,
      inputType: 'link',
      placeholder: 'https://figma.com/file/...',
    });
  } else if (brandAssetLower.includes('wireframe') || designReadinessVal === 'wireframes_ready') {
    items.push({
      id: 'wireframe_signoff',
      title: 'Review & Sign Off on Wireframe Layout Structure',
      description: 'Confirm page hierarchy and content section order before visual UI design phase.',
      category: 'design',
      isMandatory: true,
      inputType: 'checkbox',
    });
  } else {
    items.push({
      id: 'brand_palette',
      title: 'Provide Brand Guidelines & Color Palette Selection',
      description: 'Upload primary brand colors, typography choices, and logo vector files.',
      category: 'design',
      isMandatory: true,
      inputType: 'text',
      placeholder: 'Hex codes (e.g. #0066FF, #0A0F1D) and brand guidelines link...',
    });
  }

  items.push({
    id: 'taste_references',
    title: 'Share 2–3 Websites/Apps You Love & Visual Vibe (Minimal / Corporate / Bold Dark / Playful)',
    description:
      'Share 2–3 reference links and your preferred visual vibe so wireframes match your taste on the first pass.',
    category: 'design',
    isMandatory: false,
    inputType: 'text',
    placeholder: 'e.g. linear.app, stripe.com — Minimal / Bold Dark...',
  });

  // Skip when cms_access is emitted so CMS-hosted copy is not requested twice.
  if (!items.some((item) => item.id === 'cms_access')) {
    items.push({
      id: 'content_copy_source',
      title: 'Share Website/App Copy & Media Source (Google Doc, Notion, or existing site URL)',
      description:
        'Share a Google Doc, Notion page, Drive folder, or existing site URL — or choose "Will provide copy in Project Files during Week 1" below so kickoff is never delayed.',
      category: 'design',
      isMandatory: true,
      inputType: 'link',
      placeholder: 'https://docs.google.com/... or https://notion.so/...',
    });
  }

  // 5. Governance & Async Kickoff
  items.push(
    {
      id: 'stakeholder_contact',
      title: 'Confirm Primary Project Stakeholder & Approver',
      description: 'Name and email of the single contact with final deliverable sign-off authority.',
      category: 'governance',
      isMandatory: true,
      inputType: 'text',
      placeholder: 'Full Name & Email...',
    },
    {
      id: 'async_kickoff_brief',
      title: 'Share the Async Kickoff Brief (5-minute Loom or Written Note)',
      description: 'Record a short walkthrough or write down the goals, must-haves, and launch constraints. No call needed.',
      category: 'governance',
      isMandatory: true,
      inputType: 'link',
      actionLabel: 'Share Kickoff Brief',
      placeholder: 'https://loom.com/share/... or paste your written brief...',
    }
  );

  return items;
}

const PAYMENT_ITEM_IDS = new Set(['deposit_upfront', 'milestone_beta', 'balance_final', 'diagnostic_fee']);

/**
 * Resolves completion of a non-payment checklist item, honoring legacy
 * `kickoff_call` state for `async_kickoff_brief` when no explicit value is set.
 */
export function isChecklistItemCompleted(
  itemId: string,
  checklist: Record<string, unknown> = {}
): boolean {
  const value =
    checklist[itemId] ??
    (itemId === 'async_kickoff_brief' ? checklist.kickoff_call : undefined);
  return typeof value === 'boolean'
    ? value
    : typeof value === 'string' && value.trim().length > 0;
}

/**
 * True when every mandatory non-payment checklist item has a value.
 * Financial milestones are driven by verified payment flags instead.
 */
export function isOnboardingChecklistComplete(scope: ClientScope): boolean {
  const checklist = scope.onboarding_checklist || {};
  // save-scope can pass a partial row (id + code only); normalize before generating.
  const normalized: ClientScope = {
    ...scope,
    company_name: scope.company_name || '',
    base_engine: scope.base_engine || '',
    features: Array.isArray(scope.features) ? scope.features : [],
    brand_asset: scope.brand_asset || '',
    maintenance_plan: scope.maintenance_plan || '',
    timeline: scope.timeline || '',
    currency: scope.currency || 'INR',
    total_cost_inr: Number(scope.total_cost_inr) || 0,
    total_cost_usd: Number(scope.total_cost_usd) || 0,
    payment_structure: scope.payment_structure || '50/50',
    onboarding_checklist: checklist,
  };
  return generateOnboardingChecklist(normalized)
    .filter((item) => item.isMandatory && !PAYMENT_ITEM_IDS.has(item.id))
    .every((item) => isChecklistItemCompleted(item.id, checklist));
}

export function calcOnboardingReadiness(scope: ClientScope): { total: number; completed: number; percent: number } {
  const list = generateOnboardingChecklist(scope);
  const checklistState = scope.onboarding_checklist || {};

  let completedCount = 0;
  list.forEach((item) => {
    // Financial milestones strictly derive from verified database scope flags
    if (item.id === 'diagnostic_fee') {
      if (scope.deposit_paid || scope.is_fully_paid || scope.balance_paid) completedCount++;
      return;
    }
    if (item.id === 'deposit_upfront') {
      if (scope.deposit_paid) completedCount++;
      return;
    }
    if (item.id === 'balance_final') {
      if (scope.balance_paid) completedCount++;
      return;
    }
    if (item.id === 'milestone_beta') {
      const isThreePart = scope.payment_structure === '40/30/30';
      if (
        scope.beta_paid ||
        scope.balance_paid ||
        scope.delivery_stage === 'live' ||
        (!isThreePart && scope.delivery_stage === 'staging')
      ) {
        completedCount++;
      }
      return;
    }

    if (isChecklistItemCompleted(item.id, checklistState)) {
      completedCount++;
    }
  });

  const total = list.length;
  const percent = total > 0 ? Math.round((completedCount / total) * 100) : 0;
  return { total, completed: completedCount, percent };
}
