import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { getCollaboratorSeatMap } from '@/lib/scopeAccess';
import { copilotQuerySchema, isFdeDiagnosticScope } from '@/lib/clientOrder';
import { RetrieverClient } from '@/lib/rag-client';
import { loadTenantApiKey } from '@/lib/ragTenantKeys';
import { checkRateLimit, rateLimitResponse, applyRateLimitHeaders } from '@/lib/rateLimit';
import { stripEmojis } from '@/lib/text';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const COPILOT_RETRIEVER_BUDGET_MS = 40_000;

export async function POST(req: NextRequest) {
  try {
    const clientEmail = await getVerifiedSessionEmail(req);
    if (!clientEmail) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }

    // Edge AI Token Shield: 20 requests per minute per authenticated client
    const rateLimit = await checkRateLimit(req, {
      scope: 'copilot',
      limit: 20,
      windowSeconds: 60,
      identifier: clientEmail,
      requireSharedStore: true,
    });

    if (!rateLimit.success) {
      return rateLimitResponse(rateLimit);
    }

    let rawJson: unknown;
    try {
      rawJson = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const parseResult = copilotQuerySchema.safeParse(rawJson);
    if (!parseResult.success) {
      return NextResponse.json({ error: parseResult.error.message, issues: parseResult.error.issues }, { status: 400 });
    }

    const { query, scopeCode, sessionId: requestedSessionId } = parseResult.data;

    if (!supabase) {
      return NextResponse.json({
        answer: 'Supabase service unavailable. Please check your network connection.',
        citations: [],
      }, { status: 503 });
    }

    // 1. Fetch Client Profile & Active Scope (owned + collaborator seats)
    const { data: ownedScopes } = await supabase
      .from('client_scopes')
      .select('*')
      .eq('client_email', clientEmail)
      .order('created_at', { ascending: false });

    const clientScopes = Array.isArray(ownedScopes) ? [...ownedScopes] : [];
    const seatMap = await getCollaboratorSeatMap(clientEmail);
    if (seatMap.size > 0) {
      try {
        const ownedIds = new Set(clientScopes.map((s) => String(s.id)));
        const missingIds = Array.from(seatMap.keys()).filter((id) => !ownedIds.has(id));
        if (missingIds.length > 0) {
          const cq = supabase.from('client_scopes').select('*');
          if (typeof (cq as unknown as { in?: unknown }).in === 'function') {
            const { data: shared } = await (
              cq as unknown as {
                in: (col: string, vals: string[]) => Promise<{ data: Array<Record<string, unknown>> | null }>;
              }
            ).in('id', missingIds);
            if (Array.isArray(shared)) {
              clientScopes.push(...shared);
            }
          }
        }
      } catch {
        // Non-blocking
      }
    }

    if (clientScopes.length === 0) {
      return NextResponse.json({
        answer: 'You do not have an active project scope yet. You can configure and save a new scope in the Scoping Lab (/scoping)!',
        citations: [],
      });
    }

    const activeScope = scopeCode
      ? clientScopes.find((s) => s.scope_code === scopeCode)
      : clientScopes[0];

    if (!activeScope) {
      return NextResponse.json(
        { error: `Project scope "${scopeCode}" was not found for your account.` },
        { status: 404 }
      );
    }
    const metaObj =
      activeScope.metadata && typeof activeScope.metadata === 'object' && !Array.isArray(activeScope.metadata)
        ? (activeScope.metadata as Record<string, unknown>)
        : {};
    const discoveryObj =
      activeScope.discovery && typeof activeScope.discovery === 'object' && !Array.isArray(activeScope.discovery)
        ? (activeScope.discovery as Record<string, unknown>)
        : {};
    const engineTitle = activeScope.base_engine || 'Web App Engine';
    const isThreePart = activeScope.payment_structure === '40/30/30';
    const isDiagnostic =
      activeScope.payment_structure === '100%' || isFdeDiagnosticScope(activeScope);
    const isQuickService =
      !isDiagnostic &&
      (String(engineTitle).toLowerCase().includes('quick service') ||
        metaObj.engineId === 'quick_service' ||
        (Array.isArray(metaObj.quickServiceIds) && metaObj.quickServiceIds.length > 0));
    const quickItems = Array.isArray(metaObj.quickServiceIds)
      ? (metaObj.quickServiceIds as string[])
      : [];
    const rawFeatures = Array.isArray(activeScope.features) ? activeScope.features : [];
    const featuresList = isDiagnostic
      ? '48-Hour Problem Diagnosis (workflow map, architecture options, ROI estimate)'
      : isQuickService
        ? (rawFeatures.length > 0 ? rawFeatures.join(', ') : quickItems.join(', ') || 'Targeted Quick Service sprint')
        : rawFeatures.join(', ') || 'Core web features';
    const timeline = activeScope.timeline || (isDiagnostic ? '48 Hours' : 'Standard Turnaround');
    const maintenance = activeScope.maintenance_plan || '30-Day Warranty';
    const brandAsset = typeof activeScope.brand_asset === 'string' ? activeScope.brand_asset.trim() : '';
    const promoCode =
      (metaObj.promoCode as { code?: string } | undefined)?.code ||
      (metaObj.appliedPromoCode as { code?: string } | undefined)?.code ||
      '';
    const targetAudience =
      typeof metaObj.targetAudience === 'string'
        ? metaObj.targetAudience.trim()
        : typeof activeScope.target_audience === 'string'
          ? activeScope.target_audience.trim()
          : '';
    const problemStatement =
      typeof discoveryObj.problem_statement === 'string'
        ? discoveryObj.problem_statement.trim()
        : '';
    const modeLabel = isDiagnostic
      ? '48-Hour Problem Diagnosis'
      : isQuickService
        ? 'Quick Service Sprint'
        : 'Full Project Build';
    const costINR = activeScope.total_cost_inr ? `₹${activeScope.total_cost_inr.toLocaleString('en-IN')}` : '';
    const costUSD = activeScope.total_cost_usd ? `$${activeScope.total_cost_usd.toLocaleString('en-US')}` : '';
    const deliveryStage = activeScope.delivery_stage || (activeScope.deposit_paid ? 'engineering' : 'architecture');
    const sowHash = activeScope.sow_hash || '';
    const termsLabel = isDiagnostic
      ? '100% Upfront Diagnosis Fee'
      : isThreePart
        ? '40/30/30 Milestone Split'
        : '50/50 Deposit & Completion';
    const depositPctLabel = isThreePart ? '40%' : '50%';
    const milestoneStatuses = isDiagnostic
      ? [
          activeScope.deposit_paid || activeScope.balance_paid || activeScope.is_fully_paid
            ? 'Diagnosis Fee Paid (100%)'
            : 'Diagnosis Fee Pending (100%)',
        ]
      : [
          activeScope.deposit_paid ? `Deposit Confirmed (${depositPctLabel})` : 'Deposit Pending',
          ...(isThreePart && activeScope.beta_paid ? ['Staging Beta Confirmed (30%)'] : []),
          ...(activeScope.balance_paid || activeScope.is_fully_paid
            ? [`Final Balance Settled (${isThreePart ? '30%' : '50%'})`]
            : []),
        ];
    const depositStatusLabel = milestoneStatuses.join(', ');

    // 2. Build Structured Grounding Citations
    const citations: Array<{ id: string; label: string; type: 'sow' | 'milestone' | 'change_order' | 'sla' }> = [];

    let changeOrdersList: Array<{ change_order_number: string; added_features?: string[]; status?: string }> = [];

    if (activeScope.scope_code) {
      citations.push({
        id: `sow-${activeScope.scope_code}`,
        label: sowHash ? `Locked SOW (${activeScope.scope_code})` : `Draft Scope (${activeScope.scope_code})`,
        type: 'sow',
      });

      const { data: coData } = await supabase
        .from('scope_change_orders')
        .select('*')
        .eq('scope_id', activeScope.id)
        .order('created_at', { ascending: true });

      if (coData && coData.length > 0) {
        changeOrdersList = coData;
        const approvedCos = coData.filter((co) => co.status === 'approved' || co.status === 'paid');
        approvedCos.forEach((co) => {
          citations.push({
            id: co.change_order_number,
            label: `Change Order ${co.change_order_number}`,
            type: 'change_order',
          });
        });
      }
    }

    citations.push({
      id: `milestone-${deliveryStage}`,
      label: `Phase Tracker (${deliveryStage.toUpperCase()})`,
      type: 'milestone',
    });

    if (activeScope.maintenance_plan) {
      citations.push({
        id: 'care-sla-plan',
        label: `SLA Plan (${activeScope.maintenance_plan})`,
        type: 'sla',
      });
    }

    // 3. Attempt Authentic RAG Chat Completion from Dedicated Retriever Tenant
    let answerText = '';
    let activeSessionId: string | undefined = requestedSessionId;
    const tenantId = (activeScope.retriever_tenant_id as string | undefined) || '';
    const storedKey = tenantId ? await loadTenantApiKey(tenantId) : null;
    const metadataApiKey = metaObj.retriever_api_key;
    // Encrypted tenant material wins; metadata plaintext stays readable only for legacy scopes.
    const apiKey =
      storedKey?.apiKey || (typeof metadataApiKey === 'string' ? metadataApiKey : '');
    const apiUrl = (
      process.env.RETRIEVER_API_URL || 'https://rag.prateeq.in'
    ).replace(/\/$/, '');

    if (!tenantId || !apiKey) {
      console.warn('Copilot workspace is missing its dedicated Retriever tenant or key.');
    }

    if (tenantId && apiKey) {
      const abortController = new AbortController();
      let timedOut = false;
      const budgetTimer = setTimeout(() => {
        timedOut = true;
        abortController.abort(
          new Error(`Retriever copilot timeout (${COPILOT_RETRIEVER_BUDGET_MS / 1000}s limit)`)
        );
      }, COPILOT_RETRIEVER_BUDGET_MS);
      const onReqAbort = () => abortController.abort();
      if (req.signal) {
        req.signal.addEventListener('abort', onReqAbort, { once: true });
      }

      try {
        const client = new RetrieverClient({
          apiUrl,
          tenantId,
          apiKey,
          userId: String(activeScope.id),
        });

        let sessionId = requestedSessionId;
        if (!sessionId) {
          const session = await client.createSession(abortController.signal);
          sessionId = session?.sessionId || (session as unknown as { session_id?: string })?.session_id;
        }
        if (sessionId) {
          activeSessionId = sessionId;
          const extraContext = [
            brandAsset ? `BrandKit: ${brandAsset}` : '',
            targetAudience ? `Audience: ${targetAudience}` : '',
            promoCode ? `Promo: ${promoCode}` : '',
            problemStatement ? `ProblemBrief: ${problemStatement.slice(0, 400)}` : '',
          ]
            .filter(Boolean)
            .join(' | ');
          const contextHeader = `[Active Project: ${activeScope.scope_code || 'PROJ'} (${activeScope.company_name || 'Client'}) | Mode: ${modeLabel} | Stage: ${deliveryStage.toUpperCase()} | Engine: ${engineTitle} | Scope: ${featuresList} | Investment: ${costINR || costUSD || 'Confirmed'} | Terms: ${termsLabel} (${depositStatusLabel}) | Plan: ${maintenance}${extraContext ? ` | ${extraContext}` : ''}]\n\nClient Inquiry: ${query}`;
          const completion = await client.chatComplete(
            sessionId,
            contextHeader,
            abortController.signal
          );
          if (completion && completion.text) {
            answerText = completion.text;
            if (Array.isArray(completion.citations) && completion.citations.length > 0) {
              for (const c of completion.citations as Array<Record<string, unknown>>) {
                if (c && typeof c === 'object') {
                  const citId = (c.id || c.document_id || c.documentId || `doc-${citations.length + 1}`) as string;
                  const citLabel = (c.label || c.title || c.fileName || c.file_name || 'Verified SOW Excerpt') as string;
                  if (!citations.some((existing) => existing.id === citId)) {
                    citations.push({
                      id: String(citId),
                      label: String(citLabel),
                      type: 'sow',
                    });
                  }
                }
              }
            }
          }
        }
      } catch (ragErr) {
        console.warn('Retriever authentic chat completion failed:', ragErr);
        const isTimeout =
          timedOut ||
          (ragErr instanceof Error &&
            (ragErr.name === 'TimeoutError' || ragErr.name === 'AbortError'));

        return NextResponse.json(
          {
            error: isTimeout
              ? 'The project copilot timed out while contacting Retriever. Please retry.'
              : 'The project copilot could not reach Retriever right now. Please retry.',
            retryable: true,
          },
          { status: isTimeout ? 504 : 502 }
        );
      } finally {
        clearTimeout(budgetTimer);
        if (req.signal) {
          req.signal.removeEventListener('abort', onReqAbort);
        }
      }
    }

    // 4. Grounded Synthesis Fallback if tenant indexing is pending
    const isFallback = !answerText;
    if (isFallback) {
      const stageLabel =
        deliveryStage === 'live'
          ? 'Phase 4: Production Launch (Live)'
          : deliveryStage === 'staging'
          ? 'Phase 3: Staging & QA'
          : deliveryStage === 'engineering'
          ? 'Phase 2: Core Engineering'
          : 'Phase 1: Architecture & Specs';

      const changeOrderSummary =
        changeOrdersList.length > 0
          ? changeOrdersList
              .filter((co) => co.status === 'approved' || co.status === 'paid')
              .map(
                (co) =>
                  `• **Change Order ${co.change_order_number}:** ${(co.added_features || []).join(', ')}`
              )
              .join('\n')
          : '';

      answerText = [
        `**Project Scope Overview (${activeScope.company_name || activeScope.scope_code})**`,
        `• **Mode & Engine:** ${modeLabel} — ${engineTitle}`,
        `• **${isQuickService ? 'Quick Services' : isDiagnostic ? 'Deliverables' : 'Features'}:** ${featuresList}`,
        `• **Timeline:** ${timeline} (${stageLabel})`,
        `• **Commercial Investment:** ${costINR} ${costUSD ? `(${costUSD})` : ''} • Terms: ${termsLabel} • Payment: ${depositStatusLabel}${promoCode ? ` • Promo: ${promoCode}` : ''}`,
        `• **Warranty & Maintenance:** ${maintenance}`,
        brandAsset && !isDiagnostic && !isQuickService ? `• **Brand Kit:** ${brandAsset}` : '',
        targetAudience ? `• **Target Audience:** ${targetAudience}` : '',
        changeOrderSummary,
        sowHash ? `• **SOW Cryptographic Baseline:** \`${sowHash.slice(0, 16)}...\` (Locked)` : '',
      ]
        .filter(Boolean)
        .join('\n');
    }

    const res = NextResponse.json({
      answer: stripEmojis(answerText),
      scope_code: activeScope.scope_code,
      company_name: activeScope.company_name,
      delivery_stage: deliveryStage,
      deposit_paid: Boolean(activeScope.deposit_paid),
      is_fallback: isFallback,
      ...(activeSessionId ? { session_id: activeSessionId } : {}),
      citations,
    });
    return applyRateLimitHeaders(res, rateLimit);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
