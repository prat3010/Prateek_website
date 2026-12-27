import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { authorizeCronRequest } from '@/lib/cronAuth';
import {
  sendAdminLifecycleSummaryNotification,
  sendOverdueInvoiceReminderNotification,
  sendTrialExpiryReminderNotification,
} from '@/lib/emailNotification';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const LIFECYCLE_LOG_TEMPLATES = [
  'lifecycle_overdue_invoice',
  'lifecycle_trial_expiring',
  'lifecycle_trial_expired',
  'lifecycle_admin_summary',
];

async function safeInsertEmailLog(entry: {
  template_name: string;
  recipient_email: string;
  subject: string;
  status: 'sent' | 'failed';
  metadata?: Record<string, unknown>;
}) {
  if (!supabase) return;
  try {
    const table = supabase.from('email_logs') as unknown as {
      insert?: (row: Record<string, unknown>) => Promise<unknown>;
    };
    if (typeof table?.insert === 'function') {
      await table.insert(entry);
    }
  } catch (err) {
    console.warn('Lifecycle email_logs insert warning:', err);
  }
}

async function handleLifecycleChecks(req: NextRequest) {
  const auth = authorizeCronRequest(req, 'lifecycle cron');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (!supabase) {
    return NextResponse.json({ ok: true, message: 'Degraded dev mode: no Supabase client.' });
  }

  const report: {
    expiringTrials: Array<{
      tenantId: string;
      name: string;
      daysRemaining: number;
      planTier?: string;
      trialEndsAt?: string;
      ownerEmail?: string | null;
    }>;
    expiredTrials: Array<{
      tenantId: string;
      name: string;
      planTier?: string;
      trialEndsAt?: string;
      ownerEmail?: string | null;
    }>;
    overdueInvoices: Array<{
      invoiceNumber: string;
      amount: number;
      currency?: string;
      daysPastDue: number;
      customerEmail?: string | null;
      customerName?: string | null;
      milestoneName?: string | null;
      paymentUrl?: string | null;
      dueDate?: string;
    }>;
  } = {
    expiringTrials: [],
    expiredTrials: [],
    overdueInvoices: [],
  };

  try {
    // 1. Audit RAG SaaS Trials
    const { data: tenants } = await supabase
      .from('rag_tenants')
      .select('tenant_id, client_id, name, plan_tier, is_active, created_at')
      .eq('is_active', true);

    const { data: subs } = await supabase
      .from('rag_subscriptions')
      .select('tenant_id, plan_tier, is_active, razorpay_subscription_id');

    let tenantMembers: Array<{ tenant_id: string; email: string; role?: string }> = [];
    try {
      const { data: membersData } = await supabase
        .from('rag_tenant_members')
        .select('tenant_id, email, role');
      tenantMembers = (membersData as typeof tenantMembers | null) || [];
    } catch {
      tenantMembers = [];
    }

    const clientEmailById = new Map<string, string>();
    const clientIds = Array.from(
      new Set(
        (tenants || [])
          .map((t) => (t as { client_id?: string | null }).client_id)
          .filter((id): id is string => Boolean(id))
      )
    );
    if (clientIds.length > 0) {
      try {
        const { data: clientRows } = await supabase
          .from('clients')
          .select('id, email')
          .in('id', clientIds);
        for (const row of (clientRows as Array<{ id?: string; email?: string }> | null) || []) {
          if (row?.id && row?.email) {
            clientEmailById.set(row.id, row.email.toLowerCase());
          }
        }
      } catch {
        // Non-blocking fallback
      }
    }

    const ownerByTenant = new Map<string, string>();
    for (const member of tenantMembers) {
      if (!member?.tenant_id || !member?.email) continue;
      const existing = ownerByTenant.get(member.tenant_id);
      if (!existing || member.role === 'owner') {
        ownerByTenant.set(member.tenant_id, member.email.toLowerCase());
      }
    }

    const paidTenantIds = new Set(
      (subs || [])
        .filter((s) => s.is_active && Boolean(s.razorpay_subscription_id))
        .map((s) => s.tenant_id)
    );

    const now = Date.now();
    for (const t of tenants || []) {
      if (paidTenantIds.has(t.tenant_id)) continue;
      if (t.plan_tier !== 'starter' && t.plan_tier !== 'free') continue;

      const createdMs = t.created_at ? new Date(t.created_at).getTime() : now;
      const elapsedDays = Math.floor((now - createdMs) / (1000 * 60 * 60 * 24));
      const remaining = Math.max(0, 7 - elapsedDays);
      const trialEndsAt = new Date(createdMs + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const linkedClientId = (t as { client_id?: string | null }).client_id || '';
      const ownerEmail =
        ownerByTenant.get(t.tenant_id) ||
        (linkedClientId ? clientEmailById.get(linkedClientId) || null : null);

      if (remaining === 0) {
        report.expiredTrials.push({
          tenantId: t.tenant_id,
          name: t.name,
          planTier: t.plan_tier,
          trialEndsAt,
          ownerEmail,
        });
      } else if (remaining <= 2) {
        report.expiringTrials.push({
          tenantId: t.tenant_id,
          name: t.name,
          daysRemaining: remaining,
          planTier: t.plan_tier,
          trialEndsAt,
          ownerEmail,
        });
      }
    }

    // 2. Audit Overdue Invoices
    const { data: invoices } = await supabase
      .from('invoices')
      .select(
        'id, invoice_number, amount, currency, payment_status, created_at, customer_email, customer_name, milestone_name, payment_url, due_date'
      )
      .in('payment_status', ['issued', 'pending']);

    for (const inv of invoices || []) {
      const amountNum = Number(inv.amount) || 0;
      if (amountNum <= 0) continue;
      const createdMs = inv.created_at ? new Date(inv.created_at).getTime() : now;
      const parsedDueMs =
        typeof inv.due_date === 'string' && inv.due_date
          ? new Date(inv.due_date).getTime()
          : Number.NaN;
      const dueMs = Number.isFinite(parsedDueMs)
        ? parsedDueMs
        : createdMs + 7 * 24 * 60 * 60 * 1000;
      if (now >= dueMs) {
        const daysPastDue = Math.max(0, Math.floor((now - dueMs) / (1000 * 60 * 60 * 24)));
        const dueDate = new Date(dueMs).toISOString().slice(0, 10);
        report.overdueInvoices.push({
          invoiceNumber: inv.invoice_number,
          amount: amountNum,
          currency: inv.currency === 'USD' ? 'USD' : 'INR',
          daysPastDue,
          customerEmail: (inv as { customer_email?: string | null }).customer_email || null,
          customerName: (inv as { customer_name?: string | null }).customer_name || null,
          milestoneName: (inv as { milestone_name?: string | null }).milestone_name || null,
          paymentUrl: (inv as { payment_url?: string | null }).payment_url || null,
          dueDate,
        });
      }
    }

    // 3. Deduplicate recent automated reminders via email_logs
    let recentLogs: Array<{
      template_name?: string;
      recipient_email?: string;
      subject?: string;
      status?: string;
      created_at?: string;
      metadata?: unknown;
    }> = [];
    try {
      const { data: logsData } = await supabase
        .from('email_logs')
        .select('template_name, recipient_email, subject, status, created_at, metadata')
        .in('template_name', LIFECYCLE_LOG_TEMPLATES);
      recentLogs = (logsData as typeof recentLogs | null) || [];
    } catch {
      recentLogs = [];
    }

    // M18: expired-trial reminders dedupe by (tenant_id, trial_end), so a given
    // trial end date is reminded at most once even months later. Legacy rows
    // logged before metadata existed fall back to subject + log date >= trial end.
    const wasExpiredTrialSent = (trial: {
      tenantId: string;
      name: string;
      trialEndsAt?: string;
    }) => {
      const legacySubject = `Action needed: Your Retriever trial for ${trial.name} has ended`;
      return recentLogs.some((log) => {
        if (log.status !== 'sent' || log.template_name !== 'lifecycle_trial_expired') return false;
        const meta =
          log.metadata && typeof log.metadata === 'object'
            ? (log.metadata as Record<string, unknown>)
            : null;
        if (meta && typeof meta.tenant_id === 'string') {
          return (
            meta.tenant_id === trial.tenantId &&
            typeof meta.trial_end === 'string' &&
            meta.trial_end === trial.trialEndsAt
          );
        }
        if ((log.subject || '') !== legacySubject) return false;
        if (!trial.trialEndsAt || !log.created_at) return false;
        const logMs = new Date(log.created_at).getTime();
        const trialEndMs = new Date(`${trial.trialEndsAt}T00:00:00.000Z`).getTime();
        return Number.isFinite(logMs) && Number.isFinite(trialEndMs) && logMs >= trialEndMs;
      });
    };

    const wasSentRecently = (
      templateName: string,
      recipientEmail: string,
      matcher: string | RegExp,
      windowMs: number
    ) => {
      const targetEmail = recipientEmail.toLowerCase();
      return recentLogs.some((log) => {
        if (log.status !== 'sent' || log.template_name !== templateName) return false;
        if ((log.recipient_email || '').toLowerCase() !== targetEmail) return false;
        const subject = log.subject || '';
        if (matcher instanceof RegExp) {
          if (!matcher.test(subject)) return false;
        } else if (matcher && subject !== matcher && !subject.includes(matcher)) {
          return false;
        }
        const ts = log.created_at ? new Date(log.created_at).getTime() : 0;
        return ts > 0 && now - ts < windowMs;
      });
    };

    let emailsSentCount = 0;
    let skippedDuplicateCount = 0;
    const clientReminderWindowMs = 71 * 60 * 60 * 1000;
    const expiringTrialReminderWindowMs = 7 * 24 * 60 * 60 * 1000;
    const adminSummaryWindowMs = 23 * 60 * 60 * 1000;

    for (const inv of report.overdueInvoices) {
      if (!inv.customerEmail || !inv.customerEmail.includes('@')) continue;
      const escapedInvNum = inv.invoiceNumber.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const invoiceBoundaryRegex = new RegExp(`#${escapedInvNum}(?![A-Za-z0-9_-])`);
      if (wasSentRecently('lifecycle_overdue_invoice', inv.customerEmail, invoiceBoundaryRegex, clientReminderWindowMs)) {
        skippedDuplicateCount++;
        continue;
      }
      const sent = await sendOverdueInvoiceReminderNotification({
        clientEmail: inv.customerEmail,
        clientName: inv.customerName || undefined,
        invoiceNumber: inv.invoiceNumber,
        amount: inv.amount,
        currency: inv.currency === 'USD' ? 'USD' : 'INR',
        milestoneName: inv.milestoneName || undefined,
        paymentUrl: inv.paymentUrl,
        dueDate: inv.dueDate || new Date().toISOString().slice(0, 10),
        daysOverdue: inv.daysPastDue,
      });
      await safeInsertEmailLog({
        template_name: 'lifecycle_overdue_invoice',
        recipient_email: inv.customerEmail,
        subject: `Reminder: Invoice #${inv.invoiceNumber} is overdue`,
        status: sent ? 'sent' : 'failed',
      });
      if (sent) emailsSentCount++;
    }

    for (const trial of report.expiringTrials) {
      if (!trial.ownerEmail || !trial.ownerEmail.includes('@')) continue;
      const expectedSubject = `Reminder: Your Retriever trial for ${trial.name} expires soon`;
      if (wasSentRecently('lifecycle_trial_expiring', trial.ownerEmail, expectedSubject, expiringTrialReminderWindowMs)) {
        skippedDuplicateCount++;
        continue;
      }
      const sent = await sendTrialExpiryReminderNotification({
        recipientEmail: trial.ownerEmail,
        tenantName: trial.name,
        tenantId: trial.tenantId,
        planTier: trial.planTier || 'starter',
        status: 'expiring',
        daysRemaining: trial.daysRemaining,
        trialEndsAt: trial.trialEndsAt || new Date().toISOString().slice(0, 10),
      });
      await safeInsertEmailLog({
        template_name: 'lifecycle_trial_expiring',
        recipient_email: trial.ownerEmail,
        subject: expectedSubject,
        status: sent ? 'sent' : 'failed',
      });
      if (sent) emailsSentCount++;
    }

    for (const trial of report.expiredTrials) {
      if (!trial.ownerEmail || !trial.ownerEmail.includes('@')) continue;
      const expectedSubject = `Action needed: Your Retriever trial for ${trial.name} has ended`;
      if (wasExpiredTrialSent(trial)) {
        skippedDuplicateCount++;
        continue;
      }
      const sent = await sendTrialExpiryReminderNotification({
        recipientEmail: trial.ownerEmail,
        tenantName: trial.name,
        tenantId: trial.tenantId,
        planTier: trial.planTier || 'starter',
        status: 'expired',
        trialEndsAt: trial.trialEndsAt || new Date().toISOString().slice(0, 10),
      });
      await safeInsertEmailLog({
        template_name: 'lifecycle_trial_expired',
        recipient_email: trial.ownerEmail,
        subject: expectedSubject,
        status: sent ? 'sent' : 'failed',
        metadata: { tenant_id: trial.tenantId, trial_end: trial.trialEndsAt || '' },
      });
      if (sent) emailsSentCount++;
    }

    const hasFindings =
      report.overdueInvoices.length > 0 ||
      report.expiringTrials.length > 0 ||
      report.expiredTrials.length > 0;
    const adminRecipient = process.env.CONTACT_EMAIL_TO?.trim() || '3010prateeksharma@gmail.com';
    if (hasFindings && !wasSentRecently('lifecycle_admin_summary', adminRecipient, '', adminSummaryWindowMs)) {
      const adminSent = await sendAdminLifecycleSummaryNotification({
        expiringTrialsCount: report.expiringTrials.length,
        expiredTrialsCount: report.expiredTrials.length,
        overdueInvoicesCount: report.overdueInvoices.length,
        emailsSentCount,
        overdueDetails: report.overdueInvoices.map((inv) => ({
          invoiceNumber: inv.invoiceNumber,
          clientEmail: inv.customerEmail,
          amount: inv.amount,
          currency: inv.currency === 'USD' ? 'USD' : 'INR',
          dueDate: inv.dueDate || '',
        })),
        trialDetails: [
          ...report.expiringTrials.map((tr) => ({
            tenantName: tr.name,
            status: 'expiring' as const,
            trialEndsAt: tr.trialEndsAt || '',
          })),
          ...report.expiredTrials.map((tr) => ({
            tenantName: tr.name,
            status: 'expired' as const,
            trialEndsAt: tr.trialEndsAt || '',
          })),
        ],
      });
      await safeInsertEmailLog({
        template_name: 'lifecycle_admin_summary',
        recipient_email: adminRecipient,
        subject: `[Lifecycle Cron] ${report.overdueInvoices.length} overdue invoice(s)`,
        status: adminSent ? 'sent' : 'failed',
      });
    }

    return NextResponse.json({
      ok: true,
      timestamp: new Date().toISOString(),
      summary: {
        expiringTrialsCount: report.expiringTrials.length,
        expiredTrialsCount: report.expiredTrials.length,
        overdueInvoicesCount: report.overdueInvoices.length,
        emailsSentCount,
        skippedDuplicateCount,
      },
      report,
    });
  } catch (err: unknown) {
    console.error('Lifecycle checks cron error:', err);
    const msg = err instanceof Error ? err.message : 'Lifecycle checks failed';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return handleLifecycleChecks(req);
}

export async function POST(req: NextRequest) {
  return handleLifecycleChecks(req);
}
