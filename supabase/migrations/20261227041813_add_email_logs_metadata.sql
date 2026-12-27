-- M18: Store structured dedupe metadata (tenant_id/trial_end, week_of) on email_logs
-- so expired-trial reminders dedupe per (tenant_id, trial_end) and weekly digests
-- dedupe per (template_name, recipient_email, week_of) instead of rolling windows.
ALTER TABLE public.email_logs ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;
