ALTER TABLE intake_leads ADD COLUMN IF NOT EXISTS ip_hash TEXT;
CREATE INDEX IF NOT EXISTS idx_intake_leads_ip_hash ON intake_leads (ip_hash);
