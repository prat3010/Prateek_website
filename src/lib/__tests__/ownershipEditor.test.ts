import { describe, expect, it } from 'vitest';
import {
  buildOwnershipSavePayload,
  deriveOwnershipEdit,
  type OwnershipEditState,
} from '@/lib/ownershipEditor';
import type { HandoverPack } from '@/lib/clientOrder';

function makeEdit(overrides: Partial<OwnershipEditState> = {}): OwnershipEditState {
  return {
    architectureDecisions: '',
    serviceRegistry: '',
    envVarNames: '',
    rotationNotes: '',
    warrantyEndsAt: '',
    careLogLastBackup: '',
    careLogLastDependencyAudit: '',
    careLogUptimeNote: '',
    goLiveChecklist: {},
    validUntil: '',
    validUntilDirty: false,
    blockerState: 'clear',
    blockerReason: '',
    ...overrides,
  };
}

describe('deriveOwnershipEdit', () => {
  it('maps row JSON, env names, care log, go-live, and date-only validUntil', () => {
    const edit = deriveOwnershipEdit({
      architecture_decisions: [{ layer: 'Frontend', choice: 'Next.js' }],
      service_registry: [{ service: 'Domain' }],
      handover_pack: {
        env_var_names: ['NEXT_PUBLIC_SUPABASE_URL'],
        rotation_notes: 'Rotate quarterly.',
        warranty_ends_at: '2027-01-31',
        go_live_checklist: { ssl_active: true },
        care_log_summary: { last_backup_check: '2026-12-01' },
      },
      valid_until: '2027-02-01T10:30:00.000Z',
    });

    expect(JSON.parse(edit.architectureDecisions)).toEqual([{ layer: 'Frontend', choice: 'Next.js' }]);
    expect(edit.envVarNames).toBe('NEXT_PUBLIC_SUPABASE_URL');
    expect(edit.careLogLastBackup).toBe('2026-12-01');
    expect(edit.goLiveChecklist.ssl_active).toBe(true);
    expect(edit.validUntil).toBe('2027-02-01');
    expect(edit.validUntilDirty).toBe(false);
    expect(edit.blockerState).toBe('clear');
    expect(edit.blockerReason).toBe('');
  });

  it('derives non-clear blocker_status fields', () => {
    const edit = deriveOwnershipEdit({
      blocker_status: {
        state: 'waiting_on_client',
        reason: 'Need Cloudflare invite',
        since: '2026-12-10T00:00:00.000Z',
      },
    });
    expect(edit.blockerState).toBe('waiting_on_client');
    expect(edit.blockerReason).toBe('Need Cloudflare invite');
  });

  it('renders empty editor state for a row without ownership data', () => {
    const edit = deriveOwnershipEdit({});
    expect(edit.architectureDecisions).toBe('');
    expect(edit.careLogLastBackup).toBe('');
    expect(edit.validUntil).toBe('');
  });
});

describe('buildOwnershipSavePayload', () => {
  it('trims env names onto new lines and rebuilds the care log', () => {
    const { payload } = buildOwnershipSavePayload(
      makeEdit({
        envVarNames: '  NEXT_PUBLIC_SUPABASE_URL \n\nRETRIEVER_API_URL  ',
        careLogLastBackup: ' 2026-12-02 ',
        careLogUptimeNote: 'No incidents.',
      })
    );

    expect(payload?.handoverPack.env_var_names).toEqual([
      'NEXT_PUBLIC_SUPABASE_URL',
      'RETRIEVER_API_URL',
    ]);
    expect(payload?.handoverPack.care_log_summary).toEqual({
      last_backup_check: '2026-12-02',
      uptime_note: 'No incidents.',
    });
  });

  it('clears a stale care_log_summary when every care field is emptied', () => {
    const existingPack: HandoverPack = {
      admin_login_url: 'https://admin.example.com',
      care_log_summary: {
        last_backup_check: '2026-11-01',
        last_dependency_audit: '2026-11-02',
        uptime_note: 'Old note.',
      },
    };

    const { payload } = buildOwnershipSavePayload(makeEdit(), existingPack);

    expect(payload?.handoverPack.care_log_summary).toBeUndefined();
    expect(payload?.handoverPack.admin_login_url).toBe('https://admin.example.com');
  });

  it('omits validUntil when untouched so external timestamp changes survive', () => {
    const { payload } = buildOwnershipSavePayload(makeEdit({ validUntil: '2027-02-01' }));
    expect(payload && 'validUntil' in payload).toBe(false);
  });

  it('sends null when the admin explicitly clears the date', () => {
    const { payload } = buildOwnershipSavePayload(
      makeEdit({ validUntil: '', validUntilDirty: true })
    );
    expect(payload?.validUntil).toBeNull();
  });

  it('sends the edited date when dirty', () => {
    const { payload } = buildOwnershipSavePayload(
      makeEdit({ validUntil: ' 2027-03-01 ', validUntilDirty: true })
    );
    expect(payload?.validUntil).toBe('2027-03-01');
  });

  it('normalizes the go-live checklist to the five known keys', () => {
    const { payload } = buildOwnershipSavePayload(
      makeEdit({ goLiveChecklist: { ssl_active: true, unknown_key: true } })
    );
    expect(payload?.handoverPack.go_live_checklist).toEqual({
      ssl_active: true,
      mx_preserved: false,
      webhooks_live: false,
      analytics_verified: false,
      ownership_confirmed: false,
    });
  });

  it('rejects malformed JSON before any request is built', () => {
    const invalidDecisions = buildOwnershipSavePayload(
      makeEdit({ architectureDecisions: '{not json' })
    );
    expect(invalidDecisions.payload).toBeUndefined();
    expect(invalidDecisions.error).toMatch(/not valid JSON/i);

    const nonArrayRegistry = buildOwnershipSavePayload(
      makeEdit({ serviceRegistry: '{"service":"Domain"}' })
    );
    expect(nonArrayRegistry.payload).toBeUndefined();
    expect(nonArrayRegistry.error).toMatch(/must be a JSON array/i);
  });

  it('builds blockerStatus and strips reason when clear', () => {
    const paused = buildOwnershipSavePayload(
      makeEdit({ blockerState: 'waiting_on_third_party', blockerReason: '  Stripe KYC review  ' })
    );
    expect(paused.payload?.blockerStatus).toEqual({
      state: 'waiting_on_third_party',
      reason: 'Stripe KYC review',
    });

    const cleared = buildOwnershipSavePayload(
      makeEdit({ blockerState: 'clear', blockerReason: 'stale reason' })
    );
    expect(cleared.payload?.blockerStatus).toEqual({ state: 'clear' });
  });
});
