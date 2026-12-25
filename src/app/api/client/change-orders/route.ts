import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { isAdminEmail } from '@/lib/auth';
import {
  sendAdminChangeOrderNotification,
  sendClientChangeOrderUpdateNotification,
} from '@/lib/emailNotification';
import {
  calculateChangeOrderDelta,
  matchFeatureFromList,
  matchQuickServiceFromList,
  mergeChangeOrderIntoScope,
  resolveFeatureDependencies,
  type PricingSnapshot,
  type PromoDiscountInfo,
} from '@/lib/pricing';
import { getActivePricingCatalog } from '@/lib/pricingCatalog';
import { resolveClientScopeRole } from '@/lib/scopeAccess';
import { canPerformScopeAction } from '@/lib/scopePermissions';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const scopeCode = searchParams.get('scopeCode');

    if (!scopeCode) {
      return NextResponse.json({ error: 'Missing scopeCode parameter' }, { status: 400 });
    }

    const clientEmail = await getVerifiedSessionEmail(req);
    if (!clientEmail) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }

    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    // Verify scope ownership
    const { data: scope, error: scopeErr } = await supabase
      .from('client_scopes')
      .select('id, client_email')
      .eq('scope_code', scopeCode)
      .maybeSingle();

    if (scopeErr) {
      return NextResponse.json({ error: scopeErr.message }, { status: 500 });
    }
    if (!scope) {
      return NextResponse.json({ error: 'Scope not found or unauthorized' }, { status: 404 });
    }
    const role = await resolveClientScopeRole(
      scope as { id: string; client_email?: string | null },
      clientEmail,
      isAdminEmail(clientEmail)
    );
    if (!role || !canPerformScopeAction(role, 'view_scope')) {
      return NextResponse.json({ error: 'Scope not found or unauthorized' }, { status: 404 });
    }

    const { data: changeOrders, error: coErr } = await supabase
      .from('scope_change_orders')
      .select('*')
      .eq('scope_id', scope.id)
      .order('created_at', { ascending: false });

    if (coErr) {
      return NextResponse.json({ error: coErr.message }, { status: 500 });
    }

    return NextResponse.json({ changeOrders: changeOrders || [] });
  } catch (err: unknown) {
    console.error('GET Change Orders API error:', err);
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const payload = await req.json();
    const {
      scopeCode,
      addedFeatures = [],
      removedFeatures = [],
      priceDeltaINR = 0,
      priceDeltaUSD = 0,
      timelineImpact = 'Standard Delivery',
      metadata = {},
    } = payload;

    if (!scopeCode) {
      return NextResponse.json({ error: 'Missing scopeCode' }, { status: 400 });
    }

    const clientEmail = await getVerifiedSessionEmail(req);
    if (!clientEmail) {
      return NextResponse.json({ error: 'Unauthorized: valid session required.' }, { status: 401 });
    }
    const isAdmin = isAdminEmail(clientEmail);

    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    // 1. Verify Scope Existence and Ownership
    const { data: scope, error: scopeErr } = await supabase
      .from('client_scopes')
      .select('id, client_id, client_email, company_name, base_engine, features, brand_asset, maintenance_plan, currency, deposit_paid, pricing_snapshot, metadata')
      .eq('scope_code', scopeCode)
      .maybeSingle();

    if (scopeErr) {
      return NextResponse.json({ error: scopeErr.message }, { status: 500 });
    }
    if (!scope || (!isAdmin && (!scope.client_email || scope.client_email.toLowerCase() !== clientEmail.toLowerCase()))) {
      return NextResponse.json({ error: 'Scope not found or unauthorized' }, { status: 404 });
    }

    if (!scope.deposit_paid) {
      return NextResponse.json({ error: 'Deposit has not been paid for this scope. Please customize the draft directly.' }, { status: 400 });
    }

    // 2. Generate Change Order Number
    const countRes = await supabase
      .from('scope_change_orders')
      .select('id', { count: 'exact', head: true })
      .eq('scope_id', scope.id);
    const coIndex = (countRes.count ?? 0) + 1;
    const coNumber = `CO-${scopeCode}-${String(coIndex).padStart(2, '0')}`;

    // 3. Compute authoritative net feature delta against snapshot unit prices + active catalog
    const catalog = await getActivePricingCatalog();
    const rawAddedArr = Array.isArray(addedFeatures) ? addedFeatures.map(String).map((s) => s.trim()).filter(Boolean) : [];
    const rawRemovedArr = Array.isArray(removedFeatures) ? removedFeatures.map(String).map((s) => s.trim()).filter(Boolean) : [];

    const scopeMeta = (scope.metadata && typeof scope.metadata === 'object' ? scope.metadata : {}) as Record<string, unknown>;
    const rawEngine = (scope.base_engine || '').trim().toLowerCase();
    const isQuickService =
      rawEngine.startsWith('quick service') ||
      rawEngine === 'quick_service' ||
      scopeMeta.engineId === 'quick_service' ||
      (scope.pricing_snapshot as PricingSnapshot | null)?.engine?.id === 'quick_service';

    const allAddedMatched = isQuickService
      ? rawAddedArr.every((f) => Boolean(matchQuickServiceFromList(f, catalog.quickServices || [])))
      : rawAddedArr.every((f) => Boolean(matchFeatureFromList(f, catalog.features)));
    const allRemovedMatched = isQuickService
      ? rawRemovedArr.every((f) => Boolean(matchQuickServiceFromList(f, catalog.quickServices || [])))
      : rawRemovedArr.every((f) => Boolean(matchFeatureFromList(f, catalog.features)));

    const existingPromo =
      (scopeMeta.promoCode as PromoDiscountInfo | undefined) ??
      (scopeMeta.appliedPromoCode as PromoDiscountInfo | undefined) ??
      null;
    const coDelta = calculateChangeOrderDelta({
      baseEngineTitle: scope.base_engine,
      currentFeatures: Array.isArray(scope.features) ? scope.features : [],
      addedFeatures: rawAddedArr,
      removedFeatures: rawRemovedArr,
      brandAssetOption: scope.brand_asset,
      maintenancePlan: scope.maintenance_plan,
      promoCode: existingPromo,
      snapshot: (scope.pricing_snapshot as PricingSnapshot | null) || null,
      catalog,
    });

    if (!isAdmin) {
      if ((rawAddedArr.length === 0 && rawRemovedArr.length === 0) || !allAddedMatched || !allRemovedMatched || !coDelta.matched) {
        return NextResponse.json(
          {
            error: 'All change order features must match canonical catalog modules. Contact engineering for bespoke custom line items.',
          },
          { status: 400 }
        );
      }

      if (isQuickService) {
        const currentQuickIds = (Array.isArray(scope.features) ? scope.features : [])
          .map((s) => matchQuickServiceFromList(String(s), catalog.quickServices || [])?.id)
          .filter((id): id is string => Boolean(id));
        const removedSet = new Set(coDelta.matchedRemovedIds);
        const remainingQuickIds = new Set([
          ...currentQuickIds.filter((id) => !removedSet.has(id)),
          ...coDelta.matchedAddedIds,
        ]);
        if (remainingQuickIds.size === 0) {
          return NextResponse.json(
            {
              error: 'Quick Service sprints must retain at least one active module. Contact engineering to cancel the sprint.',
            },
            { status: 400 }
          );
        }
      }
    }

    const canUseCatalogDelta = coDelta.matched && allAddedMatched && allRemovedMatched;
    const verifiedDeltaINR = canUseCatalogDelta ? coDelta.deltaINR : Math.max(0, Number(priceDeltaINR) || 0);
    const verifiedDeltaUSD = canUseCatalogDelta ? coDelta.deltaUSD : Math.max(0, Number(priceDeltaUSD) || 0);

    // Expand transitive dependencies into persisted added_features when using catalog matching
    let finalAddedFeatures = rawAddedArr;
    if (canUseCatalogDelta && coDelta.matchedAddedIds.length > 0) {
      if (isQuickService) {
        finalAddedFeatures = coDelta.matchedAddedIds
          .map((id) => (catalog.quickServices || []).find((q) => q.id === id)?.label)
          .filter((lbl): lbl is string => Boolean(lbl));
      } else {
        const currentIds = new Set(
          (Array.isArray(scope.features) ? scope.features : [])
            .map((s) => matchFeatureFromList(String(s), catalog.features)?.id)
            .filter((id): id is string => Boolean(id))
        );
        const extraDeps = resolveFeatureDependencies(coDelta.matchedAddedIds, catalog.features).filter(
          (depId) => !currentIds.has(depId)
        );
        const expandedIds = Array.from(new Set([...coDelta.matchedAddedIds, ...extraDeps]));
        finalAddedFeatures = expandedIds
          .map((id) => catalog.features.find((f) => f.id === id)?.label)
          .filter((lbl): lbl is string => Boolean(lbl));
      }
    }

    // 4. Create Milestone Invoice if price delta > 0
    let invoiceId: string | null = null;
    const currency = scope.currency || 'INR';
    const amount = currency === 'INR' ? verifiedDeltaINR : verifiedDeltaUSD;

    if (amount > 0) {
      const invNumber = `INV-${scopeCode}-CO${String(coIndex).padStart(2, '0')}`;
      const { data: newInvoice, error: invErr } = await supabase
        .from('invoices')
        .insert({
          invoice_number: invNumber,
          scope_id: scope.id,
          client_id: scope.client_id,
          customer_name: scope.company_name,
          customer_email: scope.client_email || clientEmail,
          milestone_name: `Phase 2 Change Order: ${coNumber}`,
          milestone_type: 'change_order',
          amount,
          currency,
          payment_status: 'pending',
          issue_date: new Date().toISOString(),
          customer_notes: `Change Order Additions: ${finalAddedFeatures.join(', ')}`,
        })
        .select('id')
        .maybeSingle();

      // H8: never create a positive-delta change order without a persisted invoice.
      if (invErr || !newInvoice?.id) {
        return NextResponse.json(
          { error: 'Could not create the change order invoice. No change order was recorded.' },
          { status: 500 }
        );
      }
      invoiceId = newInvoice.id;
    }

    // 5. Insert Change Order
    const { data: changeOrder, error: insertErr } = await supabase
      .from('scope_change_orders')
      .insert({
        scope_id: scope.id,
        change_order_number: coNumber,
        requested_by_email: clientEmail,
        added_features: finalAddedFeatures,
        removed_features: rawRemovedArr,
        price_delta_inr: verifiedDeltaINR,
        price_delta_usd: verifiedDeltaUSD,
        timeline_impact: timelineImpact,
        status: invoiceId ? 'invoiced' : 'pending',
        invoice_id: invoiceId,
        metadata,
      })
      .select('*')
      .single();

    if (insertErr) {
      // Roll back the orphaned invoice if the change order row could not be stored.
      if (invoiceId) {
        const { error: rollbackErr } = await supabase
          .from('invoices')
          .delete()
          .eq('id', invoiceId);
        if (rollbackErr) {
          console.error('Failed to roll back orphaned change order invoice:', rollbackErr);
        }
      }
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    sendAdminChangeOrderNotification({
      changeOrderNumber: coNumber,
      scopeCode,
      companyName: scope.company_name || scopeCode,
      clientEmail,
      addedFeatures: finalAddedFeatures,
      removedFeatures: rawRemovedArr,
      priceDeltaINR: verifiedDeltaINR,
      priceDeltaUSD: verifiedDeltaUSD,
    }).catch((err) => console.warn('Change order email alert warning:', err));

    return NextResponse.json({
      success: true,
      changeOrder,
      invoiceId,
    }, { status: 201 });
  } catch (err: unknown) {
    console.error('POST Change Orders API error:', err);
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Internal Server Error' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const sessionEmail = await getVerifiedSessionEmail(req);
    if (!sessionEmail || !isAdminEmail(sessionEmail)) {
      return NextResponse.json({ error: 'Unauthorized: admin access required.' }, { status: 403 });
    }

    if (!supabase) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }
    const db = supabase;

    let body: { changeOrderId?: string; action?: string } = {};
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
    }

    const { changeOrderId, action } = body;
    if (!changeOrderId || !action || !['approve', 'reject', 'mark_paid'].includes(action)) {
      return NextResponse.json(
        { error: 'Missing or invalid parameters. "changeOrderId" and "action" (approve | reject | mark_paid) are required.' },
        { status: 400 }
      );
    }

    // 1. Fetch target change order
    const { data: co, error: coErr } = await supabase
      .from('scope_change_orders')
      .select('*')
      .eq('id', changeOrderId)
      .maybeSingle();

    if (coErr) {
      return NextResponse.json({ error: coErr.message }, { status: 500 });
    }
    if (!co) {
      return NextResponse.json({ error: 'Change order not found' }, { status: 404 });
    }

    const nowIso = new Date().toISOString();

    // Look up linked scope details to enrich client notifications
    let linkedScope: { scope_code?: string; company_name?: string; client_email?: string } | null = null;
    if (co.scope_id) {
      try {
        const { data: s } = await supabase
          .from('client_scopes')
          .select('scope_code, company_name, client_email')
          .eq('id', co.scope_id)
          .maybeSingle();
        linkedScope = s;
      } catch (err) {
        console.warn('Failed to fetch linked scope for change order alert:', err);
      }
    }

    const notifyClient = (actionType: 'approve' | 'reject' | 'mark_paid') => {
      const notifyEmail = co.requested_by_email || linkedScope?.client_email;
      if (notifyEmail) {
        sendClientChangeOrderUpdateNotification({
          clientEmail: notifyEmail,
          companyName: linkedScope?.company_name || 'Your Project',
          scopeCode: linkedScope?.scope_code || '',
          changeOrderNumber: co.change_order_number,
          action: actionType,
          addedFeatures: Array.isArray(co.added_features) ? co.added_features : [],
          removedFeatures: Array.isArray(co.removed_features) ? co.removed_features : [],
          priceDeltaINR: Number(co.price_delta_inr || 0),
          priceDeltaUSD: Number(co.price_delta_usd || 0),
          invoiceId: co.invoice_id || undefined,
        }).catch((err) => console.warn('Client change order notification warning:', err));
      }
    };

    const singleRow = (value: unknown): Record<string, unknown> | null => {
      if (Array.isArray(value)) return (value[0] as Record<string, unknown>) || null;
      return (value as Record<string, unknown>) || null;
    };

    // H8: every state transition is guarded by the expected current status so
    // concurrent or repeated requests cannot re-run side effects.
    const transitionChangeOrder = async (allowedFrom: string[], nextStatus: string) => {
      const { data, error } = await db
        .from('scope_change_orders')
        .update({ status: nextStatus, updated_at: nowIso })
        .eq('id', changeOrderId)
        .in('status', allowedFrom)
        .select('*')
        .maybeSingle();
      if (error) return { updated: null, error };
      return { updated: singleRow(data), error: null };
    };

    const rollbackChangeOrderStatus = async (previousStatus: string, expectedStatus: string) => {
      if (!previousStatus) return;
      const { error } = await db
        .from('scope_change_orders')
        .update({ status: previousStatus, updated_at: nowIso })
        .eq('id', changeOrderId)
        .eq('status', expectedStatus);
      if (error) {
        console.error('Failed to roll back change order status:', error);
      }
    };

    if (action === 'approve') {
      const { updated, error: upErr } = await transitionChangeOrder(
        ['pending', 'invoiced'],
        'approved'
      );
      if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });
      if (!updated) {
        return NextResponse.json(
          { error: `Change order cannot be approved from status "${co.status || 'unknown'}".` },
          { status: 409 }
        );
      }
      notifyClient('approve');
      return NextResponse.json({ success: true, changeOrder: updated });
    }

    if (action === 'reject') {
      const priorStatus = typeof co.status === 'string' ? co.status : '';
      const { updated, error: upErr } = await transitionChangeOrder(
        ['pending', 'invoiced', 'approved'],
        'rejected'
      );
      if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });
      if (!updated) {
        return NextResponse.json(
          { error: `Change order cannot be rejected from status "${co.status || 'unknown'}".` },
          { status: 409 }
        );
      }

      // Cancel linked invoice if present and not paid
      if (co.invoice_id) {
        const { error: cancelErr } = await supabase
          .from('invoices')
          .update({ payment_status: 'cancelled', updated_at: nowIso })
          .eq('id', co.invoice_id)
          .neq('payment_status', 'paid');
        if (cancelErr) {
          await rollbackChangeOrderStatus(priorStatus, 'rejected');
          return NextResponse.json(
            { error: 'Could not cancel the linked change order invoice.' },
            { status: 500 }
          );
        }
      }

      notifyClient('reject');
      return NextResponse.json({ success: true, changeOrder: updated });
    }

    if (action === 'mark_paid') {
      const priorStatus = typeof co.status === 'string' ? co.status : '';
      // 1. Claim the single transition into 'paid' (invoiced/approved -> paid).
      const { updated: updatedCo, error: upErr } = await transitionChangeOrder(
        ['invoiced', 'approved'],
        'paid'
      );
      if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });
      if (!updatedCo) {
        return NextResponse.json(
          { error: `Change order cannot be marked paid from status "${co.status || 'unknown'}".` },
          { status: 409 }
        );
      }

      // 2. Mark invoice paid if linked
      if (co.invoice_id) {
        const { error: invoiceErr } = await supabase
          .from('invoices')
          .update({
            payment_status: 'paid',
            paid_at: nowIso,
            updated_at: nowIso,
          })
          .eq('id', co.invoice_id)
          .neq('payment_status', 'paid');
        if (invoiceErr) {
          await rollbackChangeOrderStatus(priorStatus, 'paid');
          return NextResponse.json(
            { error: 'Could not mark the linked change order invoice paid.' },
            { status: 500 }
          );
        }
      }

      // 3. Merge features and add price delta into client_scopes exactly once
      if (co.scope_id) {
        const { data: scope, error: scopeErr } = await supabase
          .from('client_scopes')
          .select('*')
          .eq('id', co.scope_id)
          .maybeSingle();

        if (scopeErr) {
          await rollbackChangeOrderStatus(priorStatus, 'paid');
          return NextResponse.json(
            { error: 'Could not load the linked scope for the change order.' },
            { status: 500 }
          );
        }
        if (!scope) {
          await rollbackChangeOrderStatus(priorStatus, 'paid');
          return NextResponse.json(
            { error: 'Linked scope for this change order was not found.' },
            { status: 500 }
          );
        }

        const catalog = await getActivePricingCatalog();
        const merged = mergeChangeOrderIntoScope({
          scope,
          addedFeatures: Array.isArray(co.added_features) ? co.added_features : [],
          removedFeatures: Array.isArray(co.removed_features) ? co.removed_features : [],
          priceDeltaINR: Number(co.price_delta_inr) || 0,
          priceDeltaUSD: Number(co.price_delta_usd) || 0,
          catalog,
        });

        const { error: mergeErr } = await supabase
          .from('client_scopes')
          .update({
            features: merged.mergedFeatures,
            total_cost_inr: merged.nextTotalINR,
            total_cost_usd: merged.nextTotalUSD,
            ...(merged.nextSnapshot ? { pricing_snapshot: merged.nextSnapshot } : {}),
            ...(merged.nextMetadata ? { metadata: merged.nextMetadata } : {}),
            updated_at: nowIso,
          })
          .eq('id', scope.id);
        if (mergeErr) {
          await rollbackChangeOrderStatus(priorStatus, 'paid');
          return NextResponse.json(
            { error: 'Could not merge the change order into the scope. No changes were applied.' },
            { status: 500 }
          );
        }
      }

      notifyClient('mark_paid');
      return NextResponse.json({ success: true, changeOrder: updatedCo });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err: unknown) {
    console.error('PATCH Change Orders API error:', err);
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Internal Server Error' }, { status: 500 });
  }
}

