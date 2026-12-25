export const RAG_SEAT_LIMITS = {
  starter: 5,
  pro: 25,
  business: 100,
} as const;

/** Returns the workspace member seat cap for a Retriever subscription tier. */
export function getRagSeatLimit(planTier: string | null | undefined): number {
  const normalized = (planTier || '').trim().toLowerCase();
  if (normalized === 'business' || normalized === 'enterprise') {
    return RAG_SEAT_LIMITS.business;
  }
  if (normalized === 'pro' || normalized === 'growth') {
    return RAG_SEAT_LIMITS.pro;
  }
  return RAG_SEAT_LIMITS.starter;
}
