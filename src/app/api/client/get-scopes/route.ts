import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { isAdminEmail } from '@/lib/auth';
import { getCollaboratorSeatMap } from '@/lib/scopeAccess';
import { normalizeIndianState } from '@/lib/indianStates';

export async function GET(req: Request) {
  try {
    // The client-supplied email is ignored; scopes are scoped to the
    // verified session email from the Bearer access token.
    const verifiedEmail = await getVerifiedSessionEmail(req);
    if (!verifiedEmail) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }
    const clientEmail = verifiedEmail.toLowerCase();

    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const { searchParams } = new URL(req.url);
    const wantsAll = searchParams.get('all') === 'true' && isAdminEmail(clientEmail);

    // M11: client-level GST billing state lives on the clients profile.
    let clientBillingState: string | undefined;
    if (!wantsAll) {
      try {
        const { data: clientProfile } = await supabase
          .from('clients')
          .select('billing_state')
          .eq('email', clientEmail)
          .maybeSingle();
        if (clientProfile && typeof clientProfile === 'object') {
          const normalized = normalizeIndianState(
            (clientProfile as { billing_state?: unknown }).billing_state
          );
          if (normalized) clientBillingState = normalized;
        }
      } catch (profileErr) {
        console.warn('Client billing state lookup warning in get-scopes:', profileErr);
      }
    }

    try {
      let query = supabase.from('client_scopes').select('*');
      if (!wantsAll) {
        query = query.eq('client_email', clientEmail);
      }
      const { data, error } = await query.order('created_at', { ascending: false });

      if (error) {
        console.warn('Get client_scopes DB error:', error);
        return NextResponse.json({ scopes: [] });
      }

      const scopesList = Array.isArray(data) ? data : [];
      for (const s of scopesList) {
        (s as Record<string, unknown>).viewer_role = wantsAll ? 'admin' : 'owner';
        if (clientBillingState) {
          (s as Record<string, unknown>).billing_state = clientBillingState;
        }
      }

      if (!wantsAll) {
        const seatMap = await getCollaboratorSeatMap(clientEmail);
        if (seatMap.size > 0) {
          const ownedIds = new Set(scopesList.map((s) => String(s.id)));
          const missingIds = Array.from(seatMap.keys()).filter((id) => !ownedIds.has(id));
          if (missingIds.length > 0) {
            try {
              const collabQuery = supabase.from('client_scopes').select('*');
              if (typeof (collabQuery as unknown as { in?: unknown }).in === 'function') {
                const { data: collabScopes } = await (
                  collabQuery as unknown as {
                    in: (col: string, vals: string[]) => Promise<{ data: Array<Record<string, unknown>> | null }>;
                  }
                ).in('id', missingIds);
                if (Array.isArray(collabScopes)) {
                  for (const cs of collabScopes) {
                    const seatRole = seatMap.get(String(cs.id));
                    if (seatRole) {
                      (cs as Record<string, unknown>).viewer_role = seatRole;
                      scopesList.push(cs);
                    }
                  }
                }
              }
            } catch {
              // Non-blocking
            }
          }
        }
      }

      // Enrich scopes with project_deliverables, change_orders, and invoices in a single pass
      if (scopesList.length > 0) {
        try {
          const scopeIds = scopesList.map((s) => s.id).filter(Boolean);
          if (scopeIds.length > 0) {
            // 1. Deliverables. Never select environment_variables: legacy values are
            // scrubbed and must not reach the client response.
            const delivSelect = supabase
              .from('project_deliverables')
              .select(
                'id, scope_id, staging_url, production_url, github_repo, figma_url, signoff_pdf_url, created_at'
              );
            if (typeof (delivSelect as unknown as { in?: unknown }).in === 'function') {
              const { data: delivRows } = await (
                delivSelect as unknown as {
                  in: (col: string, vals: string[]) => Promise<{ data: Array<Record<string, unknown>> | null }>;
                }
              ).in('scope_id', scopeIds);

              if (Array.isArray(delivRows) && delivRows.length > 0) {
                const delivByScopeId = new Map(delivRows.map((d) => [String(d.scope_id), d]));
                for (const s of scopesList) {
                  const matchedDeliv = delivByScopeId.get(String(s.id));
                  if (matchedDeliv) {
                    (s as Record<string, unknown>).deliverables = matchedDeliv;
                  }
                }
              }
            }

            // 2. Change Orders
            const coSelect = supabase.from('scope_change_orders').select('*');
            if (typeof (coSelect as unknown as { in?: unknown }).in === 'function') {
              const { data: coRows } = await (
                coSelect as unknown as {
                  in: (col: string, vals: string[]) => Promise<{ data: Array<Record<string, unknown>> | null }>;
                }
              ).in('scope_id', scopeIds);

              if (Array.isArray(coRows)) {
                const coByScopeId = new Map<string, Array<Record<string, unknown>>>();
                for (const co of coRows) {
                  const sid = String(co.scope_id);
                  if (!coByScopeId.has(sid)) coByScopeId.set(sid, []);
                  coByScopeId.get(sid)!.push(co);
                }
                for (const s of scopesList) {
                  (s as Record<string, unknown>).change_orders = coByScopeId.get(String(s.id)) || [];
                }
              }
            }

            // 3. Invoices
            const invSelect = supabase.from('invoices').select('*');
            if (typeof (invSelect as unknown as { in?: unknown }).in === 'function') {
              const { data: invRows } = await (
                invSelect as unknown as {
                  in: (col: string, vals: string[]) => Promise<{ data: Array<Record<string, unknown>> | null }>;
                }
              ).in('scope_id', scopeIds);

              if (Array.isArray(invRows)) {
                const invByScopeId = new Map<string, Array<Record<string, unknown>>>();
                for (const inv of invRows) {
                  const sid = String(inv.scope_id);
                  if (!invByScopeId.has(sid)) invByScopeId.set(sid, []);
                  invByScopeId.get(sid)!.push(inv);
                }
                for (const s of scopesList) {
                  (s as Record<string, unknown>).invoices = invByScopeId.get(String(s.id)) || [];
                }
              }
            }

            // 4. Project file counts (non-blocking for older mocks)
            try {
              const filesSelect = supabase.from('project_files').select('scope_id');
              if (typeof (filesSelect as unknown as { in?: unknown }).in === 'function') {
                const { data: fileRows } = await (
                  filesSelect as unknown as {
                    in: (col: string, vals: string[]) => Promise<{ data: Array<Record<string, unknown>> | null }>;
                  }
                ).in('scope_id', scopeIds);

                if (Array.isArray(fileRows)) {
                  const fileCountByScopeId = new Map<string, number>();
                  for (const row of fileRows) {
                    const sid = String(row.scope_id || '');
                    if (!sid) continue;
                    fileCountByScopeId.set(sid, (fileCountByScopeId.get(sid) || 0) + 1);
                  }
                  for (const s of scopesList) {
                    (s as Record<string, unknown>).file_count = fileCountByScopeId.get(String(s.id)) || 0;
                  }
                }
              }
            } catch {
              // Ignore if project_files is mocked out in unit tests
            }
          }
        } catch (enrichErr) {
          console.warn('Scope enrichment warning:', enrichErr);
        }
      }

      let allInvoicesList: Array<Record<string, unknown>> = [];
      if (wantsAll) {
        try {
          const { data: rawAllInv } = await supabase
            .from('invoices')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(150);
          allInvoicesList = rawAllInv || [];
        } catch (invErr) {
          console.warn('Admin allInvoices fetch warning:', invErr);
        }
      }

      return NextResponse.json({ scopes: scopesList, allInvoices: allInvoicesList });
    } catch (dbErr) {
      console.warn('Get scopes DB connection warning (returning empty array fallback):', dbErr);
      return NextResponse.json({ scopes: [] });
    }
  } catch (err: unknown) {
    console.error('Get Scopes API error:', err);
    return NextResponse.json({ scopes: [] });
  }
}