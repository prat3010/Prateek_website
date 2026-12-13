-- Phase 3 legacy secret scrub (roadmap §3 ordered migration step 3; Phase 2 & 3 item 5).
-- DEPLOY GATE (satisfied 2026-12-13): applied before the zero-secret onboarding copy ships.
-- Depends on client_scopes.handover_pack from 20261212023409_async_delivery_and_ownership.sql.
--
-- Pre-apply read-only audit (2026-12-13, production):
--   onboarding_checklist notes matching secret patterns: 0 notes / 0 scopes
--   project_deliverables rows with non-empty environment_variables: 0 of 0
--   environment-variable names to migrate: 0 across 0 scopes
--   client_scopes with existing handover_pack.env_var_names: 0 of 2
--
-- Applied 2026-12-13 via Supabase MCP as migration version 20261213005759.
-- Recorded step counts:
--   step 1 migrated env-var names: 0 scopes
--   step 2 redacted notes / scopes: 0 notes / 0 scopes
--   step 3 cleared deliverable rows: 0 rows
--
-- Post-apply verification (2026-12-13): matching notes 0; deliverable rows with
-- non-empty environment_variables 0; scopes with handover_pack.env_var_names 0.

-- 1. Preserve env-var NAMES (never values) in handover_pack.env_var_names,
--    merging with any names already present and deduplicating.
DO $$
DECLARE merged_count int;
BEGIN
  WITH env_names AS (
    SELECT pd.scope_id,
           jsonb_agg(DISTINCT env_name ORDER BY env_name) AS names
    FROM public.project_deliverables pd
    CROSS JOIN LATERAL jsonb_object_keys(
      CASE WHEN jsonb_typeof(pd.environment_variables) = 'object'
           THEN pd.environment_variables
           ELSE '{}'::jsonb END
    ) AS k(env_name)
    WHERE pd.scope_id IS NOT NULL
    GROUP BY pd.scope_id
  ),
  merged AS (
    SELECT cs.id,
           (
             SELECT jsonb_agg(DISTINCT existing_name ORDER BY existing_name)
             FROM jsonb_array_elements_text(
               COALESCE(cs.handover_pack->'env_var_names', '[]'::jsonb)
               || COALESCE(env_names.names, '[]'::jsonb)
             ) AS t(existing_name)
           ) AS names
    FROM public.client_scopes cs
    JOIN env_names ON env_names.scope_id = cs.id
  )
  UPDATE public.client_scopes cs
  SET handover_pack = jsonb_set(
        COALESCE(cs.handover_pack, '{}'::jsonb),
        '{env_var_names}',
        merged.names,
        true
      )
  FROM merged
  WHERE cs.id = merged.id;

  GET DIAGNOSTICS merged_count = ROW_COUNT;
  RAISE NOTICE 'Scrub step 1: migrated env-var names for % scope(s).', merged_count;
END $$;

-- 2. Redact raw-secret values from *_note keys and clear the matching item flag
--    so required items are re-prompted through the zero-secret workspace.
DO $$
DECLARE
  scope_row RECORD;
  note_row RECORD;
  updated_checklist jsonb;
  item_id text;
  note_count int := 0;
  scope_count int := 0;
BEGIN
  FOR scope_row IN
    SELECT id, onboarding_checklist
    FROM public.client_scopes
    WHERE jsonb_typeof(onboarding_checklist) = 'object'
  LOOP
    updated_checklist := scope_row.onboarding_checklist;

    FOR note_row IN
      SELECT key, value
      FROM jsonb_each(scope_row.onboarding_checklist)
      WHERE right(key, 5) = '_note'
        AND jsonb_typeof(value) = 'string'
    LOOP
      IF (note_row.value #>> '{}') ~ '(^|[^A-Za-z0-9])(sk-[A-Za-z0-9]|AIza|postgres(ql)?://|retriever_|[Bb]earer )' THEN
        item_id := left(note_row.key, -5);
        updated_checklist := jsonb_set(
          updated_checklist,
          ARRAY[note_row.key],
          to_jsonb('[redacted — re-request via 1Password/Doppler]'::text)
        );

        IF updated_checklist ? item_id THEN
          updated_checklist := jsonb_set(updated_checklist, ARRAY[item_id], 'false'::jsonb);
        END IF;

        note_count := note_count + 1;
      END IF;
    END LOOP;

    IF updated_checklist IS DISTINCT FROM scope_row.onboarding_checklist THEN
      UPDATE public.client_scopes
      SET onboarding_checklist = updated_checklist
      WHERE id = scope_row.id;
      scope_count := scope_count + 1;
    END IF;
  END LOOP;

  RAISE NOTICE 'Scrub step 2: redacted % note(s) across % scope(s).', note_count, scope_count;
END $$;

-- 3. Clear every value from project_deliverables.environment_variables. The
--    column stays in place (empty) until the Phase 4 handover editor ships.
DO $$
DECLARE cleared_count int;
BEGIN
  UPDATE public.project_deliverables
  SET environment_variables = '{}'::jsonb,
      updated_at = timezone('utc'::text, now())
  WHERE environment_variables IS DISTINCT FROM '{}'::jsonb;

  GET DIAGNOSTICS cleared_count = ROW_COUNT;
  RAISE NOTICE 'Scrub step 3: cleared environment_variables on % deliverable row(s).', cleared_count;
END $$;
