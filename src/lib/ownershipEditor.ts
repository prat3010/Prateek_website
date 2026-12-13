import type { BlockerStatus, HandoverPack } from '@/lib/clientOrder';

/**
 * Shared state + validation for the admin "Ownership, Architecture & Go-Live"
 * editor. JSON arrays are edited as text and parsed on save; environment
 * variables are names only — never secret values.
 */

export const GO_LIVE_CHECKLIST_FIELDS = [
  { key: 'ssl_active', label: 'SSL certificate active' },
  { key: 'mx_preserved', label: 'Email MX records preserved' },
  { key: 'webhooks_live', label: 'Payment webhooks live' },
  { key: 'analytics_verified', label: 'Analytics verified' },
  { key: 'ownership_confirmed', label: 'Service ownership confirmed' },
] as const;

export interface OwnershipEditState {
  architectureDecisions: string;
  serviceRegistry: string;
  envVarNames: string;
  rotationNotes: string;
  warrantyEndsAt: string;
  careLogLastBackup: string;
  careLogLastDependencyAudit: string;
  careLogUptimeNote: string;
  goLiveChecklist: Record<string, boolean>;
  validUntil: string;
  validUntilDirty: boolean;
  blockerState: BlockerStatus['state'];
  blockerReason: string;
}

interface OwnershipRow {
  architecture_decisions?: unknown;
  service_registry?: unknown;
  handover_pack?: unknown;
  valid_until?: string | null;
  blocker_status?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function toJsonText(value: unknown): string {
  return Array.isArray(value) && value.length > 0 ? JSON.stringify(value, null, 2) : '';
}

export function deriveOwnershipEdit(row: OwnershipRow): OwnershipEditState {
  const pack = isRecord(row.handover_pack) ? (row.handover_pack as HandoverPack) : {};
  const blocker = isRecord(row.blocker_status) ? row.blocker_status : {};
  const blockerState: BlockerStatus['state'] =
    blocker.state === 'waiting_on_client' || blocker.state === 'waiting_on_third_party'
      ? blocker.state
      : 'clear';
  return {
    architectureDecisions: toJsonText(row.architecture_decisions),
    serviceRegistry: toJsonText(row.service_registry),
    envVarNames: (pack.env_var_names ?? []).filter((name) => typeof name === 'string').join('\n'),
    rotationNotes: pack.rotation_notes ?? '',
    warrantyEndsAt: pack.warranty_ends_at ?? '',
    careLogLastBackup: pack.care_log_summary?.last_backup_check ?? '',
    careLogLastDependencyAudit: pack.care_log_summary?.last_dependency_audit ?? '',
    careLogUptimeNote: pack.care_log_summary?.uptime_note ?? '',
    goLiveChecklist: { ...(pack.go_live_checklist ?? {}) },
    validUntil: typeof row.valid_until === 'string' && row.valid_until
      ? row.valid_until.slice(0, 10)
      : '',
    validUntilDirty: false,
    blockerState,
    blockerReason: blockerState !== 'clear' && typeof blocker.reason === 'string' ? blocker.reason : '',
  };
}

export function parseOwnershipJsonArray(
  text: string,
  label: string
): { value: Record<string, unknown>[]; error?: string } {
  if (!text.trim()) return { value: [] };
  try {
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed)) {
      return { value: [], error: `${label} must be a JSON array.` };
    }
    return { value: parsed.filter((item): item is Record<string, unknown> => isRecord(item)) };
  } catch {
    return { value: [], error: `${label} is not valid JSON.` };
  }
}

export interface OwnershipSavePayload {
  architectureDecisions: Record<string, unknown>[];
  serviceRegistry: Record<string, unknown>[];
  handoverPack: HandoverPack;
  /** Present only when the admin actually edited the date, so untouched timestamps are preserved. */
  validUntil?: string | null;
  blockerStatus: BlockerStatus;
}

export function buildOwnershipSavePayload(
  edit: OwnershipEditState,
  existingPack?: HandoverPack
): { payload?: OwnershipSavePayload; error?: string } {
  const decisions = parseOwnershipJsonArray(edit.architectureDecisions, 'Architecture decisions');
  if (decisions.error) return { error: decisions.error };
  const registry = parseOwnershipJsonArray(edit.serviceRegistry, 'Service registry');
  if (registry.error) return { error: registry.error };

  const envVarNames = edit.envVarNames
    .split('\n')
    .map((name) => name.trim())
    .filter(Boolean);

  const careLogSummary: NonNullable<HandoverPack['care_log_summary']> = {};
  if (edit.careLogLastBackup.trim()) careLogSummary.last_backup_check = edit.careLogLastBackup.trim();
  if (edit.careLogLastDependencyAudit.trim()) {
    careLogSummary.last_dependency_audit = edit.careLogLastDependencyAudit.trim();
  }
  if (edit.careLogUptimeNote.trim()) careLogSummary.uptime_note = edit.careLogUptimeNote.trim();

  const goLiveChecklist: Record<string, boolean> = {};
  GO_LIVE_CHECKLIST_FIELDS.forEach(({ key }) => {
    goLiveChecklist[key] = Boolean(edit.goLiveChecklist[key]);
  });

  const preservedPack: HandoverPack = { ...(existingPack ?? {}) };
  // Drop the old summary so clearing every care-log field actually clears it.
  delete preservedPack.care_log_summary;

  const handoverPack: HandoverPack = {
    ...preservedPack,
    env_var_names: envVarNames,
    rotation_notes: edit.rotationNotes.trim(),
    warranty_ends_at: edit.warrantyEndsAt.trim(),
    go_live_checklist: goLiveChecklist,
    ...(Object.keys(careLogSummary).length > 0 ? { care_log_summary: careLogSummary } : {}),
  };

  const validUntil = edit.validUntilDirty
    ? edit.validUntil.trim() || null
    : undefined;

  const blockerReasonTrimmed = edit.blockerReason.trim().slice(0, 500);
  const blockerStatus: BlockerStatus =
    edit.blockerState === 'clear'
      ? { state: 'clear' }
      : {
          state: edit.blockerState,
          ...(blockerReasonTrimmed ? { reason: blockerReasonTrimmed } : {}),
        };

  return {
    payload: {
      architectureDecisions: decisions.value,
      serviceRegistry: registry.value,
      handoverPack,
      ...(validUntil !== undefined ? { validUntil } : {}),
      blockerStatus,
    },
  };
}
