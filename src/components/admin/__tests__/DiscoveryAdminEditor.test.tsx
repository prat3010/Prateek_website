import React from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DiscoveryAdminEditor } from '@/components/admin/DiscoveryAdminEditor';
import type { ClientRecord } from '@/app/admin/page';
import type { DiscoveryBrief } from '@/lib/clientOrder';

const BASE_DISCOVERY: DiscoveryBrief = {
  mode: 'fde',
  phase: 'diagnosis',
  status: 'intake',
  problem_statement: 'Sales spends two days assembling quotes from email threads.',
  current_workflow: 'AE collects deal requirements via email and copies into Sheets.',
  systems: [],
  stakeholders: [],
  success_metrics: [],
  unknowns: [],
  assumptions: [],
  out_of_scope: [],
};

function makeScope(discovery: DiscoveryBrief = BASE_DISCOVERY): ClientRecord {
  return {
    id: 'audit-uuid-1',
    scope_code: 'SCOPE-AUDIT1',
    client_email: 'client@acme.com',
    company_name: 'Acme Ops',
    currency: 'INR',
    total_cost_inr: 20000,
    total_cost_usd: 300,
    discovery,
  } as unknown as ClientRecord;
}

describe('DiscoveryAdminEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects invalid JSON before calling fetch and preserves dirty input', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(
      <DiscoveryAdminEditor
        scope={makeScope()}
        getAccessToken={async () => 'admin-token'}
        onSaved={vi.fn()}
        onStatusMessage={vi.fn()}
      />
    );

    const systemsBox = screen.getByLabelText(/Systems \(JSON array\)/i) as HTMLTextAreaElement;
    fireEvent.change(systemsBox, { target: { value: '{not valid json' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Diagnosis Brief/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Systems contains invalid JSON/i);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(systemsBox.value).toBe('{not valid json');
  });

  it('renders 409 FDE_PHASE_GUARD missing prerequisites inline and keeps dirty state', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: async () => ({
          error: "Cannot move FDE phase to 'pilot' until prerequisites are met.",
          code: 'FDE_PHASE_GUARD',
          missing: ["Discovery status must be 'confirmed'", 'At least 1 success metric is required'],
        }),
      })
    );

    render(
      <DiscoveryAdminEditor
        scope={makeScope()}
        getAccessToken={async () => 'admin-token'}
        onSaved={vi.fn()}
        onStatusMessage={vi.fn()}
      />
    );

    const phaseSelect = screen.getByLabelText(/FDE Phase/i) as HTMLSelectElement;
    fireEvent.change(phaseSelect, { target: { value: 'pilot' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Diagnosis Brief/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/Discovery status must be 'confirmed'/i);
    expect(alert).toHaveTextContent(/At least 1 success metric is required/i);
    expect(phaseSelect.value).toBe('pilot');
  });

  it('converts a confirmed diagnosis scope to a linked pilot scope and stamps pilot_scope_code back', async () => {
    const confirmedDiscovery: DiscoveryBrief = {
      ...BASE_DISCOVERY,
      status: 'confirmed',
      success_metrics: [{ metric: 'Turnaround', baseline: '2d', target: '<2h' }],
      pilot_recommendation: { decision: 'pilot', summary: 'Automate quotes for top 20 SKUs.' },
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const onSaved = vi.fn().mockResolvedValue(undefined);
    const onStatusMessage = vi.fn();

    render(
      <DiscoveryAdminEditor
        scope={makeScope(confirmedDiscovery)}
        getAccessToken={async () => 'admin-token'}
        onSaved={onSaved}
        onStatusMessage={onStatusMessage}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Convert to Pilot Scope/i }));
    fireEvent.change(screen.getByPlaceholderText(/INR total/i), { target: { value: '155000' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Linked Pilot Row/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    const createBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(createBody.parentScopeId).toBe('audit-uuid-1');
    expect(createBody.totalCostINR).toBe(155000);
    expect(createBody.discovery.phase).toBe('pilot');
    expect(createBody.metadata.auditFeeCreditApplied).toBe(true);

    const linkBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(linkBody.scopeCode).toBe('SCOPE-AUDIT1');
    expect(linkBody.discovery.pilot_scope_code).toBe(createBody.scopeCode);
    expect(linkBody.discovery.phase).toBe('handover');
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onStatusMessage).toHaveBeenCalled();
  });

  it('explicitly sends cleared optional diagnosis fields while preserving audit-trail metadata', async () => {
    const populatedDiscovery: DiscoveryBrief = {
      ...BASE_DISCOVERY,
      status: 'confirmed',
      desired_outcome: 'Cut turnaround to 1h',
      diagnosis_summary: 'Manual spreadsheet workflow',
      root_cause: 'Missing schema validation',
      options: [{ label: 'Option A', approach: 'Automate intake', effort: 'low', risk: 'low' }],
      pilot_recommendation: { decision: 'pilot', summary: 'Ship intake wizard' },
      diagnosis_ready_at: '2026-12-18T10:00:00.000Z',
      confirmed_at: '2026-12-18T12:00:00.000Z',
      confirmed_by_email: 'client@acme.com',
      pilot_scope_code: 'SCOPE-PILOT9',
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <DiscoveryAdminEditor
        scope={makeScope(populatedDiscovery)}
        getAccessToken={async () => 'admin-token'}
        onSaved={vi.fn().mockResolvedValue(undefined)}
        onStatusMessage={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText(/Desired Outcome/i), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(/Diagnosis Summary/i), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(/Root Cause/i), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(/Pilot Recommendation Summary/i), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(/Options Evaluated \(JSON array\)/i), { target: { value: '[]' } });

    fireEvent.click(screen.getByRole('button', { name: /Save Diagnosis Brief/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.discovery.desired_outcome).toBe('');
    expect(body.discovery.diagnosis_summary).toBe('');
    expect(body.discovery.root_cause).toBe('');
    expect(body.discovery.options).toEqual([]);
    expect(body.discovery.pilot_recommendation).toBeNull();
    expect(body.discovery.diagnosis_ready_at).toBe('2026-12-18T10:00:00.000Z');
    expect(body.discovery.confirmed_at).toBe('2026-12-18T12:00:00.000Z');
    expect(body.discovery.confirmed_by_email).toBe('client@acme.com');
    expect(body.discovery.pilot_scope_code).toBe('SCOPE-PILOT9');
  });
});
