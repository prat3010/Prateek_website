import { supabase } from '@/data/supabase';

export type ClientNotificationKind = 'message_email' | 'milestone_email' | 'digest_email';

/**
 * Reads a client's notification preference. Missing rows and database errors
 * default to sending: preferences are an opt-out, never a silent delivery gap.
 */
export async function shouldSendClientEmail(
  email: string | null | undefined,
  kind: ClientNotificationKind
): Promise<boolean> {
  const normalized = email?.trim().toLowerCase() || '';
  if (!normalized.includes('@')) return false;
  if (!supabase) return true;

  try {
    const { data, error } = await supabase
      .from('notification_preferences')
      .select('message_email, milestone_email, digest_email')
      .eq('client_email', normalized)
      .maybeSingle();
    if (error || !data) return true;
    return data[kind] !== false;
  } catch {
    return true;
  }
}
