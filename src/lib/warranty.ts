import type { ClientScope } from '@/lib/clientOrder';

export type WarrantyState =
  | 'covered_by_retainer'
  | 'active'
  | 'expiring_soon'
  | 'expired'
  | 'not_started';

export interface WarrantyStatus {
  state: WarrantyState;
  daysRemaining: number | null;
  endsAtIso: string | null;
  endsAtFormatted: string | null;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const EXPIRING_SOON_THRESHOLD_DAYS = 7;

/**
 * Computes warranty status & remaining days for a project scope.
 * Uses handover_pack.warranty_ends_at when configured; otherwise falls back to
 * balance_paid_at + 30 days once delivery_stage === 'live'.
 */
export function getWarrantyStatus(scope: ClientScope, now = new Date()): WarrantyStatus {
  if (scope.maintenance_status === 'active') {
    return {
      state: 'covered_by_retainer',
      daysRemaining: null,
      endsAtIso: scope.handover_pack?.warranty_ends_at || null,
      endsAtFormatted: null,
    };
  }

  let endMs: number | null = null;
  let endsAtIso: string | null = null;

  const explicitEnd = scope.handover_pack?.warranty_ends_at?.trim();
  if (explicitEnd) {
    const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(explicitEnd);
    const parsed = new Date(isDateOnly ? `${explicitEnd}T23:59:59.999Z` : explicitEnd);
    if (!Number.isNaN(parsed.getTime())) {
      endMs = parsed.getTime();
      endsAtIso = parsed.toISOString();
    }
  } else if (scope.delivery_stage === 'live' && scope.balance_paid_at) {
    const paidMs = Date.parse(scope.balance_paid_at);
    if (!Number.isNaN(paidMs)) {
      endMs = paidMs + 30 * MS_PER_DAY;
      endsAtIso = new Date(endMs).toISOString();
    }
  }

  if (endMs === null || !endsAtIso) {
    return {
      state: 'not_started',
      daysRemaining: null,
      endsAtIso: null,
      endsAtFormatted: null,
    };
  }

  const diffMs = endMs - now.getTime();
  const daysRemaining = Math.ceil(diffMs / MS_PER_DAY);
  const endsAtFormatted = new Date(endMs).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

  if (diffMs < 0) {
    return {
      state: 'expired',
      daysRemaining: 0,
      endsAtIso,
      endsAtFormatted,
    };
  }

  return {
    state: daysRemaining <= EXPIRING_SOON_THRESHOLD_DAYS ? 'expiring_soon' : 'active',
    daysRemaining,
    endsAtIso,
    endsAtFormatted,
  };
}
