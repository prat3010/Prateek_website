import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { isAdminEmail } from '@/lib/auth';
import { getCollaboratorSeatMap } from '@/lib/scopeAccess';
import { normalizeIndianState } from '@/lib/indianStates';
import {
  CLIENT_INVOICE_COLUMNS,
  CLIENT_SCOPE_COLUMNS,
  SCOPE_CHANGE_ORDER_COLUMNS,
  sanitizeReturnedMetadata,
} from '@/lib/clientSafeRows';

function sanitizeScopeRow(row: Record<string, unknown>): Record<string, unknown> {
  if (row.metadata !== undefined) {
    row.metadata = sanitizeReturnedMetadata(row.metadata);
  }
  return row;
}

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
      let query = supabase.from('client_scopes').select(CLIENT_SCOPE_COLUMNS);
      if (!wantsAll) {
        query = query.eq('client_email', clientEmail);
      }
      const { data, error } = await query.order('created_at', { ascending: false });

      if (error) {
        console.error('Get client_scopes DB error:', error);
        return NextResponse.json({ error: 'Failed to load projects.' }, { status: 500 });
      }

      const rawScopes = (Array.isArray(data) ? data : []) as unknown as Array<
        Record<string, unknown>
      >;
      const scopesList = rawScopes.map((s) => sanitizeScopeRow({ ...s }));
      for (const s of scopesList) {
        s.viewer_role = wantsAll ? 'admin' : 'owner';
        if (clientBillingState) {
          s.billing_state = clientBillingState;
        }
      }

      if (!wantsAll) {
        const seatMap = await getCollaboratorSeatMap(clientEmail);
        if (seatMap.size > 0) {
          const ownedIds = new Set(scopesList.map((s) => String(s.id)));
          const missingIds = Array.from(seatMap.keys()).filter((id) => !ownedIds.has(id));
          if (missingIds.length > 0) {
            const collabQuery = supabase.from('client_scopes').select(CLIENT_SCOPE_COLUMNS);
            if (typeof (collabQuery as unknown as { in?: unknown }).in === 'function') {
              const { data: collabScopes, error: collabError } = await (
                collabQuery as unknown as {
                  in: (
                    col: string,
                    vals: string[]
                  ) => Promise<{
                    data: Array<Record<string, unknown>> | null;
                    error?: { message?: string } | null;
                  }>;
                }
              ).in('id', missingIds);
              if (collabError) {
                console.error('Get collaborator client_scopes DB error:', collabError);
                return NextResponse.json({ error: 'Failed to load projects.' }, { status: 500 });
              }
              if (Array.isArray(collabScopes)) {
                for (const cs of collabScopes) {
                  const seatRole = seatMap.get(String(cs.id));
                  if (seatRole) {
                    const safe = sanitizeScopeRow({ ...cs });
                    safe.viewer_role = seatRole;
                    if (clientBillingState) {
                      safe.billing_state = clientBillingState;
                    }
                    scopesList.push(safe);
                  }
                }
              }
            }
          }
        }
      }

      // Enrich scopes with project_deliverables, change_orders, and invoices in a single pass
      if (scopesList.length > 0) {
        const scopeIds = scopesList
          .map((s) => (s.id ? String(s.id) : ''))
          .filter(Boolean);
        if (scopeIds.length > 0) {
          // 1. Deliverables. Never select environment_variables: legacy values are
          // scrubbed and must not reach the client response.
          const delivSelect = supabase
            .from('project_deliverables')
            .select(
              'id, scope_id, staging_url, production_url, github_repo, figma_url, signoff_pdf_url, created_at'
            );
          if (typeof (delivSelect as unknown as { in?: unknown }).in === 'function') {
            const { data: delivRows, error: delivError } = await (
              delivSelect as unknown as {
                in: (
                  col: string,
                  vals: string[]
                ) => Promise<{
                  data: Array<Record<string, unknown>> | null;
                  error?: { message?: string } | null;
                }>;
              }
            ).in('scope_id', scopeIds);
            if (delivError) {
              console.error('Get deliverables DB error:', delivError);
              return NextResponse.json({ error: 'Failed to load projects.' }, { status: 500 });
            }

            if (Array.isArray(delivRows) && delivRows.length > 0) {
              const delivByScopeId = new Map(delivRows.map((d) => [String(d.scope_id), d]));
              for (const s of scopesList) {
                const matchedDeliv = delivByScopeId.get(String(s.id));
                if (matchedDeliv) {
                  s.deliverables = matchedDeliv;
                }
              }
            }
          }

          // 2. Change Orders
          const coSelect = supabase.from('scope_change_orders').select(SCOPE_CHANGE_ORDER_COLUMNS);
          if (typeof (coSelect as unknown as { in?: unknown }).in === 'function') {
            const { data: coRows, error: coError } = await (
              coSelect as unknown as {
                in: (
                  col: string,
                  vals: string[]
                ) => Promise<{
                  data: Array<Record<string, unknown>> | null;
                  error?: { message?: string } | null;
                }>;
              }
            ).in('scope_id', scopeIds);
            if (coError) {
              console.error('Get scope_change_orders DB error:', coError);
              return NextResponse.json({ error: 'Failed to load projects.' }, { status: 500 });
            }

            if (Array.isArray(coRows)) {
              const coByScopeId = new Map<string, Array<Record<string, unknown>>>();
              for (const co of coRows) {
                const sid = String(co.scope_id);
                if (!coByScopeId.has(sid)) coByScopeId.set(sid, []);
                const safeCo = { ...co };
                if (safeCo.metadata !== undefined) {
                  safeCo.metadata = sanitizeReturnedMetadata(safeCo.metadata);
                }
                coByScopeId.get(sid)!.push(safeCo);
              }
              for (const s of scopesList) {
                s.change_orders = coByScopeId.get(String(s.id)) || [];
              }
            }
          }

          // 3. Invoices
          const invSelect = supabase.from('invoices').select(CLIENT_INVOICE_COLUMNS);
          if (typeof (invSelect as unknown as { in?: unknown }).in === 'function') {
            const { data: invRows, error: invError } = await (
              invSelect as unknown as {
                in: (
                  col: string,
                  vals: string[]
                ) => Promise<{
                  data: Array<Record<string, unknown>> | null;
                  error?: { message?: string } | null;
                }>;
              }
            ).in('scope_id', scopeIds);
            if (invError) {
              console.error('Get scopes invoices DB error:', invError);
              return NextResponse.json({ error: 'Failed to load projects.' }, { status: 500 });
            }

            if (Array.isArray(invRows)) {
              const invByScopeId = new Map<string, Array<Record<string, unknown>>>();
              for (const inv of invRows) {
                const sid = String(inv.scope_id);
                if (!invByScopeId.has(sid)) invByScopeId.set(sid, []);
                invByScopeId.get(sid)!.push(inv);
              }
              for (const s of scopesList) {
                s.invoices = invByScopeId.get(String(s.id)) || [];
              }
            }
          }

          // 4. Project file counts (non-blocking when mocks omit project_files)
          try {
            const filesSelect = supabase.from('project_files').select('scope_id');
            if (typeof (filesSelect as unknown as { in?: unknown }).in === 'function') {
              const { data: fileRows, error: filesError } = await (
                filesSelect as unknown as {
                  in: (
                    col: string,
                    vals: string[]
                  ) => Promise<{
                    data: Array<Record<string, unknown>> | null;
                    error?: { message?: string } | null;
                  }>;
                }
              ).in('scope_id', scopeIds);
              if (filesError) {
                console.error('Get project_files count DB error:', filesError);
                return NextResponse.json({ error: 'Failed to load projects.' }, { status: 500 });
              }

              if (Array.isArray(fileRows)) {
                const fileCountByScopeId = new Map<string, number>();
                for (const row of fileRows) {
                  const sid = String(row.scope_id || '');
                  if (!sid) continue;
                  fileCountByScopeId.set(sid, (fileCountByScopeId.get(sid) || 0) + 1);
                }
                for (const s of scopesList) {
                  s.file_count = fileCountByScopeId.get(String(s.id)) || 0;
                }
              }
            }
          } catch (filesErr) {
            // Ignore if project_files is mocked out in unit tests
            console.warn('Project file count warning:', filesErr);
          }
        }
      }

      let allInvoicesList: Array<Record<string, unknown>> = [];
      if (wantsAll) {
        try {
          const { data: rawAllInv, error: allInvError } = await supabase
            .from('invoices')
            .select(CLIENT_INVOICE_COLUMNS)
            .order('created_at', { ascending: false })
            .limit(150);
          if (allInvError) {
            console.error('Admin allInvoices fetch DB error:', allInvError);
            return NextResponse.json({ error: 'Failed to load projects.' }, { status: 500 });
          }
          allInvoicesList = (rawAllInv || []) as unknown as Array<Record<string, unknown>>;
        } catch (invErr) {
          console.error('Admin allInvoices fetch error:', invErr);
          return NextResponse.json({ error: 'Failed to load projects.' }, { status: 500 });
        }
      }

      return NextResponse.json({ scopes: scopesList, allInvoices: allInvoicesList });
    } catch (dbErr) {
      console.error('Get scopes DB error:', dbErr);
      return NextResponse.json({ error: 'Failed to load projects.' }, { status: 500 });
    }
  } catch (err: unknown) {
    console.error('Get Scopes API error:', err);
    return NextResponse.json({ error: 'Failed to load projects.' }, { status: 500 });
  }
}
