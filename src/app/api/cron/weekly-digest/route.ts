import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { authorizeCronRequest } from '@/lib/cronAuth';
import {
  sendClientWeeklyDigestNotification,
  type WeeklyDigestProject,
} from '@/lib/emailNotification';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

interface ScopeRow {
  id: string;
  scope_code: string;
  company_name: string;
  client_email: string | null;
  delivery_stage: string | null;
  status: string | null;
  deposit_paid: boolean | null;
}

interface EventRow {
  scope_id: string;
  event_type: string;
  title: string;
  created_at: string;
  visible_to_client: boolean | null;
}

interface PreferenceRow {
  client_email: string;
  digest_email: boolean;
}

const NEXT_STEP: Record<string, string> = {
  architecture: 'Review the architecture brief and sign off in your dashboard.',
  engineering: 'The staging preview is next; watch the build log for the deploy entry.',
  staging: 'Review the staging build and complete the milestone checklist.',
  live: 'Handover is complete — use the workspace for support and change requests.',
};

function stageLabel(stage: string | null): string {
  switch ((stage || '').toLowerCase()) {
    case 'architecture':
      return 'Architecture';
    case 'engineering':
      return 'Engineering';
    case 'staging':
      return 'Staging review';
    case 'live':
      return 'Live';
    default:
      return 'In progress';
  }
}

function weekOf(date: Date): string {
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

async function handleWeeklyDigest(req: NextRequest) {
  const auth = authorizeCronRequest(req, 'weekly digest');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (!supabase) {
    return NextResponse.json({ ok: true, message: 'Degraded dev mode: no Supabase client.' });
  }

  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

  try {
    const { data: scopes, error: scopeError } = await supabase
      .from('client_scopes')
      .select('id, scope_code, company_name, client_email, delivery_stage, status, deposit_paid')
      .neq('status', 'cancelled');

    if (scopeError) {
      return NextResponse.json({ error: scopeError.message }, { status: 500 });
    }

    const eligible = ((scopes || []) as ScopeRow[]).filter(
      (scope) =>
        Boolean(scope.client_email?.includes('@')) &&
        scope.deposit_paid === true
    );

    if (eligible.length === 0) {
      return NextResponse.json({
        ok: true,
        weekOf: weekOf(now),
        summary: { eligibleClients: 0, sent: 0, skippedOptOut: 0, failed: 0 },
      });
    }

    const scopeIds = eligible.map((scope) => scope.id);
    const emails = Array.from(
      new Set(eligible.map((scope) => (scope.client_email || '').toLowerCase()))
    );

    const currentWeekOf = weekOf(now);
    const [eventsResult, preferencesResult, digestLogsResult] = await Promise.all([
      supabase
        .from('project_events')
        .select('scope_id, event_type, title, created_at, visible_to_client')
        .in('scope_id', scopeIds)
        .gte('created_at', weekAgo)
        .order('created_at', { ascending: false }),
      supabase
        .from('notification_preferences')
        .select('client_email, digest_email')
        .in('client_email', emails),
      supabase
        .from('email_logs')
        .select('template_name, recipient_email, subject, status, metadata')
        .in('template_name', ['weekly_digest'])
        .in('recipient_email', emails),
    ]);

    if (eventsResult.error) {
      return NextResponse.json({ error: eventsResult.error.message }, { status: 500 });
    }
    if (digestLogsResult.error) {
      return NextResponse.json({ error: digestLogsResult.error.message }, { status: 500 });
    }

    // M18: never send the same client more than one digest per weekOf value.
    const alreadySentThisWeek = new Set<string>();
    for (const log of (digestLogsResult.data || []) as Array<{
      recipient_email?: string | null;
      subject?: string | null;
      status?: string | null;
      metadata?: unknown;
    }>) {
      if (log.status !== 'sent' || !log.recipient_email) continue;
      const meta =
        log.metadata && typeof log.metadata === 'object'
          ? (log.metadata as Record<string, unknown>)
          : null;
      const sameWeek =
        meta?.week_of === currentWeekOf ||
        (log.subject || '').includes(`week of ${currentWeekOf}`);
      if (sameWeek) alreadySentThisWeek.add(log.recipient_email.toLowerCase());
    }

    const eventsByScope = new Map<string, EventRow[]>();
    for (const event of (eventsResult.data || []) as EventRow[]) {
      if (event.visible_to_client === false) continue;
      const list = eventsByScope.get(event.scope_id) || [];
      if (list.length < 5) {
        list.push(event);
        eventsByScope.set(event.scope_id, list);
      }
    }

    const preferenceMap = new Map<string, boolean>();
    for (const row of (preferencesResult.data || []) as PreferenceRow[]) {
      preferenceMap.set(row.client_email.toLowerCase(), row.digest_email !== false);
    }

    const byEmail = new Map<string, ScopeRow[]>();
    for (const scope of eligible) {
      const email = (scope.client_email || '').toLowerCase();
      const list = byEmail.get(email) || [];
      list.push(scope);
      byEmail.set(email, list);
    }

    const logRows: Array<Record<string, unknown>> = [];
    let sent = 0;
    let skippedOptOut = 0;
    let skippedDuplicate = 0;
    let failed = 0;

    for (const [email, clientScopes] of byEmail) {
      if (preferenceMap.get(email) === false) {
        skippedOptOut += 1;
        continue;
      }
      if (alreadySentThisWeek.has(email)) {
        skippedDuplicate += 1;
        continue;
      }

      const projects: WeeklyDigestProject[] = clientScopes.map((scope) => ({
        companyName: scope.company_name || 'Your project',
        scopeCode: scope.scope_code,
        stage: stageLabel(scope.delivery_stage),
        updates: (eventsByScope.get(scope.id) || []).map((event) => event.title),
        nextStep: NEXT_STEP[(scope.delivery_stage || '').toLowerCase()] || NEXT_STEP.architecture,
      }));

      const delivered = await sendClientWeeklyDigestNotification({
        clientEmail: email,
        weekOf: weekOf(now),
        projects,
      });

      if (delivered) {
        sent += 1;
      } else {
        failed += 1;
      }

      logRows.push({
        template_name: 'weekly_digest',
        recipient_email: email,
        subject: `Friday build digest — week of ${currentWeekOf}`,
        status: delivered ? 'sent' : 'failed',
        metadata: { week_of: currentWeekOf },
        error_message: delivered ? null : 'Resend delivery failed or not configured.',
      });
    }

    if (logRows.length > 0) {
      const { error: logError } = await supabase.from('email_logs').insert(logRows);
      if (logError) {
        console.warn('Weekly digest email log warning:', logError.message);
      }
    }

    return NextResponse.json({
      ok: true,
      weekOf: currentWeekOf,
      summary: {
        eligibleClients: byEmail.size,
        sent,
        skippedOptOut,
        skippedDuplicate,
        failed,
      },
    });
  } catch (err: unknown) {
    console.error('Weekly digest cron error:', err);
    const message = err instanceof Error ? err.message : 'Weekly digest failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return handleWeeklyDigest(req);
}
