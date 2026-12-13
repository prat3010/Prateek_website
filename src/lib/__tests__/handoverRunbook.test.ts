import { describe, expect, it } from 'vitest';
import { buildHandoverRunbook } from '@/lib/handoverRunbook';
import type { ClientScope } from '@/lib/clientOrder';

function makeScope(overrides: Partial<ClientScope> = {}): ClientScope {
  return {
    id: 'scope-runbook-1',
    scope_code: 'SCOPE-RUNBOOK-1',
    client_email: 'client@example.com',
    company_name: 'Runbook Co',
    base_engine: 'Full-Stack Web Engine',
    features: [],
    brand_asset: 'Standard',
    maintenance_plan: 'Care Retainer',
    total_cost_inr: 100000,
    total_cost_usd: 1200,
    currency: 'INR',
    timeline: '4-6 Weeks',
    status: 'active',
    deposit_paid: true,
    created_at: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('buildHandoverRunbook', () => {
  it('includes decisions, registry, names only, rotation, warranty, and the checklist', () => {
    const markdown = buildHandoverRunbook(
      makeScope({
        architecture_decisions: [
          {
            layer: 'Frontend & Hosting',
            choice: 'Next.js on Vercel',
            rationale: 'Managed deploys.',
            est_monthly_cost: 'free tier',
          },
        ],
        service_registry: [
          {
            service: 'Domain',
            provider: 'Cloudflare',
            owner_email: 'ops@acme.com',
            plan_tier: 'Free',
            access_status: 'client_owned',
          },
        ],
        handover_pack: {
          env_var_names: ['NEXT_PUBLIC_SUPABASE_URL', 'RETRIEVER_API_URL'],
          rotation_notes: 'Rotate quarterly.',
          warranty_ends_at: '2027-01-31',
          go_live_checklist: { ssl_active: true, webhooks_live: false },
        },
      })
    );

    expect(markdown).toContain('# Handover Runbook — Runbook Co (#SCOPE-RUNBOOK-1)');
    expect(markdown).toContain('**Frontend & Hosting — Next.js on Vercel**');
    expect(markdown).toContain('**Domain** — Cloudflare');
    expect(markdown).toContain('Client Owned');
    expect(markdown).toContain('- `NEXT_PUBLIC_SUPABASE_URL`');
    expect(markdown).toContain('Rotate quarterly.');
    expect(markdown).toContain('Warranty ends 2027-01-31.');
    expect(markdown).toContain('- [x] SSL certificate active');
    expect(markdown).toContain('- [ ] Payment webhooks live');
    expect(markdown).toContain('The developer holds collaborator access only.');
  });

  it('falls back to honest empty-state copy', () => {
    const markdown = buildHandoverRunbook(makeScope());
    expect(markdown).toContain('_Architecture blueprint will be published here once the sprint starts._');
    expect(markdown).toContain('_Service ownership registry will be published here._');
    expect(markdown).toContain('_No environment variables were recorded for this project._');
    expect(markdown).toContain('_Go-live checklist has not been recorded yet._');
  });
});
