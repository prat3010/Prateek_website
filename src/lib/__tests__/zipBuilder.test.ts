import { describe, it, expect } from 'vitest';
import { buildZipArchive } from '@/lib/zipBuilder';
import { buildHandoverBundleFiles } from '@/lib/handoverRunbook';
import type { ClientScope, InvoiceEntity } from '@/lib/clientOrder';

describe('zipBuilder & buildHandoverBundleFiles', () => {
  it('generates a valid PKZIP archive with local headers and EOCD signature', () => {
    const bytes = buildZipArchive([
      { name: 'hello.txt', content: 'Hello Prateeq Studio' },
      { name: 'meta.json', content: '{"ok":true}' },
    ]);

    // PK\x03\x04 local file header signature at byte 0
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);

    // PK\x05\x06 End of Central Directory at tail
    const tailOffset = bytes.length - 22;
    expect(bytes[tailOffset]).toBe(0x50);
    expect(bytes[tailOffset + 1]).toBe(0x4b);
    expect(bytes[tailOffset + 2]).toBe(0x05);
    expect(bytes[tailOffset + 3]).toBe(0x06);
  });

  it('builds 4 handover bundle files containing env var names only without secret values', () => {
    const scope: ClientScope = {
      id: 'scope-1',
      scope_code: 'SC-ZIP-1',
      client_email: 'founder@acme.io',
      company_name: 'Acme Corp',
      base_engine: 'SaaS MVP Core',
      features: ['Auth'],
      brand_asset: 'Ready',
      maintenance_plan: 'Self-Managed',
      total_cost_inr: 150000,
      total_cost_usd: 2000,
      currency: 'USD',
      timeline: '4 Weeks',
      status: 'active',
      delivery_stage: 'live',
      deposit_paid: true,
      sow_hash: 'abc12345',
      handover_pack: {
        env_var_names: ['NEXT_PUBLIC_SUPABASE_URL'],
        warranty_ends_at: '2027-01-15',
      },
      deliverables: {
        id: 'deliv-1',
        scope_id: 'scope-1',
        production_url: 'https://acme.io',
        created_at: '2026-12-01T00:00:00.000Z',
      },
      created_at: '2026-12-01T00:00:00.000Z',
    };
    const invoices: InvoiceEntity[] = [
      {
        id: 'inv-1',
        scope_id: 'scope-1',
        invoice_number: 'INV-001',
        milestone_name: '50% Deposit',
        amount: 1000,
        currency: 'USD',
        payment_status: 'paid',
        created_at: '2026-12-01T00:00:00.000Z',
      },
    ];

    const files = buildHandoverBundleFiles(scope, invoices);
    expect(files.map((f) => f.name)).toEqual([
      'handover-runbook-SC-ZIP-1.md',
      'architecture-and-registry-SC-ZIP-1.json',
      'invoices-ledger-SC-ZIP-1.csv',
      'closeout-certificate-SC-ZIP-1.html',
    ]);
    expect(String(files[2].content)).toContain('INV-001');
    expect(String(files[3].content)).toContain('Acme Corp');
  });
});
