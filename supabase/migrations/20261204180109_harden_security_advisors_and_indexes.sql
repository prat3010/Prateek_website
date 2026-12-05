-- Clears the remaining SQL-fixable Supabase advisor warnings:
--   * unindexed FKs on client_scopes.catalog_version and pricing_drift_events.scope_id
--   * anon/authenticated EXECUTE on SECURITY DEFINER helpers
--   * mutable search_path on analytics, purge, and lead-conversion functions
--   * auth.*() re-evaluated per row in client RLS policies
--
-- The RLS policies use ((SELECT auth.jwt()) ->> 'email') rather than
-- (SELECT auth.jwt() ->> 'email') because the Supabase linter requires the
-- auth.*() call itself to be inside the subquery.

CREATE INDEX IF NOT EXISTS idx_client_scopes_catalog_version
  ON public.client_scopes (catalog_version);

CREATE INDEX IF NOT EXISTS idx_pricing_drift_events_scope_id
  ON public.pricing_drift_events (scope_id);

-- Restrict SECURITY DEFINER functions to the service role.
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_analytics_summary(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_analytics_summary(timestamptz) TO service_role;

REVOKE ALL ON FUNCTION public.convert_draft_lead_to_scope(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.convert_draft_lead_to_scope(text, text, text) TO service_role;

-- Pin search_path and schema-qualify table references.
CREATE OR REPLACE FUNCTION public.convert_draft_lead_to_scope(
  p_draft_token text,
  p_client_email text,
  p_full_name text DEFAULT ''::text
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_lead RECORD;
  v_client_id UUID;
  v_scope_id UUID;
BEGIN
  SELECT * INTO v_lead
  FROM public.intake_leads
  WHERE (draft_token IS NOT NULL AND draft_token = p_draft_token AND draft_token != '')
     OR (contact_email = p_client_email AND status = 'new')
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_lead IS NULL THEN
    RETURN json_build_object('success', false, 'reason', 'No matching pending lead found');
  END IF;

  INSERT INTO public.clients AS c (email, full_name, company_name, phone)
  VALUES (p_client_email, COALESCE(p_full_name, ''), v_lead.company_name, COALESCE(v_lead.contact_phone, ''))
  ON CONFLICT (email) DO UPDATE SET
    company_name = EXCLUDED.company_name,
    phone = CASE WHEN c.phone = '' THEN EXCLUDED.phone ELSE c.phone END,
    updated_at = NOW()
  RETURNING id INTO v_client_id;

  INSERT INTO public.client_scopes (
    scope_code,
    client_id,
    client_email,
    company_name,
    client_phone,
    base_engine,
    features,
    brand_asset,
    maintenance_plan,
    total_cost_inr,
    total_cost_usd,
    timeline,
    status
  ) VALUES (
    COALESCE(NULLIF(v_lead.scope_code, ''), 'SCOPE-' || floor(10000 + random() * 90000)::text),
    v_client_id,
    p_client_email,
    v_lead.company_name,
    COALESCE(v_lead.contact_phone, ''),
    v_lead.base_engine_title,
    v_lead.selected_features,
    COALESCE(v_lead.brand_asset_option, 'Standard'),
    COALESCE(v_lead.maintenance_plan, 'Self-Managed (30-Day Warranty)'),
    v_lead.total_cost_inr,
    v_lead.total_cost_usd,
    COALESCE(v_lead.timeline, 'Standard Turnaround'),
    'Draft Proposal'
  )
  ON CONFLICT (scope_code) DO NOTHING
  RETURNING id INTO v_scope_id;

  UPDATE public.intake_leads
  SET status = 'converted',
      notes_internal = 'Converted to client_scope ' || COALESCE(v_scope_id::text, '')
  WHERE id = v_lead.id;

  RETURN json_build_object(
    'success', true,
    'client_id', v_client_id,
    'scope_id', v_scope_id,
    'scope_code', v_lead.scope_code
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_analytics_summary(cutoff_time timestamp with time zone)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  result JSON;
BEGIN
  WITH stats AS (
    SELECT
      COUNT(*) FILTER (WHERE is_bot = FALSE) as total_views,
      COUNT(*) FILTER (WHERE is_bot = TRUE) as total_bots,
      COUNT(DISTINCT ip_hash) FILTER (WHERE is_bot = FALSE) as unique_visitors,
      COUNT(*) FILTER (WHERE is_bot = FALSE AND device = 'desktop') as desktop_count,
      COUNT(*) FILTER (WHERE is_bot = FALSE AND device = 'mobile') as mobile_count,
      COUNT(*) FILTER (WHERE is_bot = FALSE AND device = 'tablet') as tablet_count
    FROM public.page_visits
    WHERE created_at >= cutoff_time
  ),
  pages AS (
    SELECT COALESCE(json_agg(p), '[]'::json) as popular_pages FROM (
      SELECT path, COUNT(*) as count
      FROM public.page_visits
      WHERE is_bot = FALSE AND created_at >= cutoff_time
      GROUP BY path
      ORDER BY count DESC
      LIMIT 6
    ) p
  ),
  referrers AS (
    SELECT COALESCE(json_agg(r), '[]'::json) as top_referrers FROM (
      SELECT referrer as name, COUNT(*) as count
      FROM public.page_visits
      WHERE is_bot = FALSE AND created_at >= cutoff_time
      GROUP BY referrer
      ORDER BY count DESC
      LIMIT 10
    ) r
  ),
  countries AS (
    SELECT COALESCE(json_agg(c), '[]'::json) as top_countries FROM (
      SELECT country as code, COUNT(*) as count
      FROM public.page_visits
      WHERE is_bot = FALSE AND created_at >= cutoff_time
      GROUP BY country
      ORDER BY count DESC
      LIMIT 5
    ) c
  ),
  timeline AS (
    SELECT COALESCE(json_agg(t), '[]'::json) as daily_views FROM (
      SELECT
        DATE_TRUNC('day', created_at AT TIME ZONE 'UTC')::DATE::TEXT as date_str,
        COUNT(*) as count
      FROM public.page_visits
      WHERE is_bot = FALSE AND created_at >= (NOW() AT TIME ZONE 'UTC') - INTERVAL '14 days'
      GROUP BY DATE_TRUNC('day', created_at AT TIME ZONE 'UTC')
      ORDER BY date_str ASC
    ) t
  )
  SELECT row_to_json(res) INTO result FROM (
    SELECT
      s.total_views,
      s.total_bots,
      s.unique_visitors,
      s.desktop_count,
      s.mobile_count,
      s.tablet_count,
      p.popular_pages,
      r.top_referrers,
      c.top_countries,
      t.daily_views
    FROM stats s
    CROSS JOIN pages p
    CROSS JOIN referrers r
    CROSS JOIN countries c
    CROSS JOIN timeline t
  ) res;

  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.purge_old_page_visits()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF random() < 0.01 THEN
    DELETE FROM public.page_visits WHERE created_at < NOW() - INTERVAL '90 days';
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.purge_old_webhooks()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF random() < 0.05 THEN
    DELETE FROM public.processed_webhooks WHERE processed_at < NOW() - INTERVAL '60 days';
  END IF;
  RETURN NULL;
END;
$function$;

-- Wrap auth.*() calls so RLS policies evaluate them once per query.
ALTER POLICY "Clients can select own scopes" ON public.client_orders
  USING (client_email = ((SELECT auth.jwt()) ->> 'email'));

ALTER POLICY "Clients can select own client_scopes" ON public.client_scopes
  USING (client_email = ((SELECT auth.jwt()) ->> 'email'));

ALTER POLICY "Clients can select own profile" ON public.clients
  USING (email = ((SELECT auth.jwt()) ->> 'email'));

ALTER POLICY "Clients can select own invoices" ON public.invoices
  USING (((SELECT auth.jwt()) ->> 'email') = (
    SELECT clients.email FROM public.clients WHERE clients.id = invoices.client_id
  ));

ALTER POLICY "Clients can select own deliverables" ON public.project_deliverables
  USING (((SELECT auth.jwt()) ->> 'email') = (
    SELECT client_scopes.client_email FROM public.client_scopes WHERE client_scopes.id = project_deliverables.scope_id
  ));

ALTER POLICY "Clients can select own RAG subscriptions" ON public.rag_subscriptions
  USING (((SELECT auth.jwt()) ->> 'email') = (
    SELECT clients.email FROM public.clients WHERE clients.id = rag_subscriptions.client_id
  ));

ALTER POLICY "Users can select own memberships" ON public.rag_tenant_members
  USING ((user_id = (SELECT auth.uid())) OR (email = ((SELECT auth.jwt()) ->> 'email')));

ALTER POLICY "Members can select matching rag_tenants" ON public.rag_tenants
  USING (tenant_id IN (
    SELECT rag_tenant_members.tenant_id
    FROM public.rag_tenant_members
    WHERE (rag_tenant_members.user_id = (SELECT auth.uid()))
       OR (rag_tenant_members.email = ((SELECT auth.jwt()) ->> 'email'))
  ));
