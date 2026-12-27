import { timingSafeCompare } from '@/lib/security';

export type CronAuthResult =
  | { ok: true }
  | { ok: false; status: 401 | 503; error: string };

/**
 * M18: Cron endpoints require a dedicated `CRON_SECRET` supplied via the
 * `Authorization: Bearer <CRON_SECRET>` header (as sent by Vercel Cron and
 * GitHub Actions). Query-string secrets and the shared `SYNC_API_KEY`
 * fallback are intentionally rejected so cron credentials can never leak
 * through URLs/logs/referrers or reuse the broader sync key.
 */
export function authorizeCronRequest(req: Request, label = 'cron'): CronAuthResult {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return {
      ok: false,
      status: 503,
      error: `CRON_SECRET is not configured; ${label} is disabled.`,
    };
  }

  const authorization = req.headers.get('authorization') || '';
  const bearer = authorization.startsWith('Bearer ')
    ? authorization.slice(7).trim()
    : '';

  if (!bearer || !timingSafeCompare(bearer, secret)) {
    return { ok: false, status: 401, error: 'Unauthorized' };
  }

  return { ok: true };
}
