import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { isAdminEmail } from '@/lib/auth';

const INTAKE_LEAD_COLUMNS =
  'id, scope_code, company_name, contact_email, contact_phone, project_goal, target_audience, base_engine_id, base_engine_title, selected_features, brand_asset_option, maintenance_plan, total_cost_inr, total_cost_usd, currency, timeline, additional_notes, inspiration_links, promo_code, discovery, status, visitor_country, chat_session_id, chat_transcript, notes_internal, metadata, created_at, updated_at';

const TRACE_COLUMNS =
  'id, scope_code, session_id, turn_index, user_query, assistant_response, visitor_country, model_used, latency_ms, is_fallback, current_engine, selected_features, quote_inr, quote_usd, agent_intent, agent_reasoning, user_email, created_at';

export async function GET(req: Request) {
  try {
    if (!supabase) {
      return NextResponse.json({ leads: [], traces: [], pagination: { limit: 50, offset: 0, count: 0 } });
    }

    const callerEmail = await getVerifiedSessionEmail(req);
    if (!callerEmail) {
      return NextResponse.json({ error: 'Unauthorized: Session authentication required.' }, { status: 401 });
    }

    if (!isAdminEmail(callerEmail)) {
      return NextResponse.json({ error: 'Forbidden: Admin access required.' }, { status: 403 });
    }

    const url = new URL(req.url);
    const parsedLimit = Number(url.searchParams.get('limit') || 50);
    const parsedOffset = Number(url.searchParams.get('offset') || 0);
    const limit = Number.isFinite(parsedLimit) ? Math.min(200, Math.max(1, Math.floor(parsedLimit))) : 50;
    const offset = Number.isFinite(parsedOffset) ? Math.max(0, Math.floor(parsedOffset)) : 0;

    const leadsBase = supabase
      .from('intake_leads')
      .select(INTAKE_LEAD_COLUMNS)
      .order('created_at', { ascending: false });
    const leadsPromise =
      leadsBase && typeof (leadsBase as unknown as { range?: unknown }).range === 'function'
        ? (leadsBase as unknown as { range: (from: number, to: number) => Promise<{ data: Record<string, unknown>[] | null; error: unknown }> }).range(offset, offset + limit - 1)
        : leadsBase && typeof (leadsBase as unknown as { limit?: unknown }).limit === 'function'
          ? (leadsBase as unknown as { limit: (n: number) => Promise<{ data: Record<string, unknown>[] | null; error: unknown }> }).limit(limit)
          : leadsBase;

    const tracesBase = supabase
      .from('scoping_chat_traces')
      .select(TRACE_COLUMNS)
      .order('created_at', { ascending: false });
    const tracesPromise =
      tracesBase && typeof (tracesBase as unknown as { limit?: unknown }).limit === 'function'
        ? (tracesBase as unknown as { limit: (n: number) => Promise<{ data: Record<string, unknown>[] | null; error: unknown }> }).limit(200)
        : tracesBase;

    const [leadsRes, tracesRes] = await Promise.all([leadsPromise, tracesPromise]);

    if (leadsRes.error) {
      console.warn('Admin fetch intake_leads error:', leadsRes.error);
      return NextResponse.json({ error: 'Failed to load intake leads.' }, { status: 500 });
    }

    const rawLeads = (leadsRes.data || []) as Record<string, unknown>[];
    const rawTraces = (tracesRes.data || []) as Record<string, unknown>[];
    const allTraces = [...rawTraces];

    // Fetch missing traces for older leads that fell outside the latest 200 global traces
    const matchedCodes = new Set(allTraces.map((t) => String(t.scope_code || '')).filter(Boolean));
    const missingScopeCodes = Array.from(
      new Set(
        rawLeads
          .map((l) => String(l.scope_code || '').trim())
          .filter((code) => code && !matchedCodes.has(code))
      )
    );
    if (missingScopeCodes.length > 0) {
      try {
        const extraQuery = supabase.from('scoping_chat_traces').select(TRACE_COLUMNS);
        if (extraQuery && typeof (extraQuery as unknown as { in?: unknown }).in === 'function') {
          const withIn = (
            extraQuery as unknown as {
              in: (col: string, vals: string[]) => {
                order?: (col: string, opts: { ascending: boolean }) => Promise<{ data: Record<string, unknown>[] | null }>;
              };
            }
          ).in('scope_code', missingScopeCodes);
          const extraRes =
            withIn && typeof withIn.order === 'function'
              ? await withIn.order('created_at', { ascending: false })
              : null;
          if (Array.isArray(extraRes?.data)) {
            const seenIds = new Set(allTraces.map((t) => String(t.id || '')));
            for (const row of extraRes.data) {
              const rowId = String(row.id || '');
              if (!rowId || !seenIds.has(rowId)) {
                allTraces.push(row);
                if (rowId) seenIds.add(rowId);
              }
            }
          }
        }
      } catch (extraErr) {
        console.warn('Backfill scoping traces warning:', extraErr);
      }
    }

    // Map traces to lead records by scope_code or session_id
    const enrichedLeads = rawLeads.map((lead) => {
      const matchingTraces = allTraces.filter(
        (t) =>
          (lead.scope_code && t.scope_code === lead.scope_code) ||
          (lead.chat_session_id && t.session_id === lead.chat_session_id)
      );

      const latestTrace = matchingTraces[0];
      return {
        ...lead,
        visitor_country: latestTrace?.visitor_country || lead.visitor_country || 'Unknown',
        model_used: typeof latestTrace?.model_used === 'string' ? latestTrace.model_used : '',
        is_fallback: Boolean(latestTrace?.is_fallback),
        latency_ms: latestTrace?.latency_ms || 0,
        agent_intent: latestTrace?.agent_intent || '',
        agent_reasoning: latestTrace?.agent_reasoning || '',
        turn_count: matchingTraces.length || (Array.isArray(lead.chat_transcript) ? Math.ceil(lead.chat_transcript.length / 2) : 0),
      };
    });

    return NextResponse.json({
      leads: enrichedLeads,
      traces: rawTraces,
      pagination: { limit, offset, count: enrichedLeads.length },
    });
  } catch (err) {
    console.error('Unhandled admin intake leads error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
