import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { sendAdminIntakeLeadNotification } from '@/lib/emailNotification';
import { getIpHash } from '@/lib/security';
import { intakeDraftSchema } from '@/lib/clientOrder';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { getActivePricingCatalog } from '@/lib/pricingCatalog';
import {
  recalculateCanonicalScopeQuote,
  type Currency,
  type PromoDiscountInfo,
} from '@/lib/pricing';
import { validatePromoCodeServer } from '@/lib/promo';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';

interface ServerIntakeTotals {
  matched: boolean;
  totalINR: number;
  totalUSD: number;
}

async function computeServerTotals(params: {
  engineTitle?: string;
  engineId?: string;
  features?: string[];
  brandAssetOption?: string;
  maintenancePlan?: string;
  promoCode?: string;
  currency: Currency;
}): Promise<ServerIntakeTotals> {
  const catalog = await getActivePricingCatalog();
  let engineTitle = (params.engineTitle || '').trim();

  if (!engineTitle) {
    const engineId = (params.engineId || '').trim().toLowerCase();
    if (engineId === 'quick_service') {
      engineTitle = 'quick_service';
    } else if (engineId) {
      engineTitle = catalog.engines.find((e) => e.id.toLowerCase() === engineId)?.title || '';
    }
  }

  if (!engineTitle) {
    return { matched: false, totalINR: 0, totalUSD: 0 };
  }

  const baseInput = {
    baseEngineTitle: engineTitle,
    selectedFeatures: params.features || [],
    brandAssetOption: params.brandAssetOption,
    maintenancePlan: params.maintenancePlan,
    promoCode: null,
  };
  const base = recalculateCanonicalScopeQuote(baseInput, catalog);
  if (!base.matched) {
    return { matched: false, totalINR: 0, totalUSD: 0 };
  }

  let validatedPromo: PromoDiscountInfo | null = null;
  const promoCode = (params.promoCode || '').trim();
  if (promoCode) {
    const subtotal =
      params.currency === 'USD'
        ? (base.grossTotalUSD ?? base.totalUSD)
        : (base.grossTotalINR ?? base.totalINR);
    const promoValidation = await validatePromoCodeServer({
      code: promoCode,
      currency: params.currency,
      subtotal,
    });
    if (promoValidation.valid) {
      validatedPromo = promoValidation.promo;
    }
  }

  const canonical = validatedPromo
    ? recalculateCanonicalScopeQuote({ ...baseInput, promoCode: validatedPromo }, catalog)
    : base;

  return {
    matched: canonical.matched,
    totalINR: canonical.totalINR,
    totalUSD: canonical.totalUSD,
  };
}

export async function POST(req: Request) {
  try {
    let rawJson: unknown;
    try {
      rawJson = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const parseResult = intakeDraftSchema.safeParse(rawJson);
    if (!parseResult.success) {
      return NextResponse.json({ error: parseResult.error.message, issues: parseResult.error.issues }, { status: 400 });
    }

    const payload = parseResult.data;
    const rawObj = (rawJson && typeof rawJson === 'object') ? (rawJson as Record<string, unknown>) : {};

    if (!payload.companyName && !payload.contactEmail) {
      return NextResponse.json({ error: 'Invalid intake lead payload: companyName or contactEmail required' }, { status: 400 });
    }

    const scopeCode = (typeof rawObj.scopeCode === 'string' && rawObj.scopeCode.trim())
      ? rawObj.scopeCode.trim()
      : `SCOPE-${Math.floor(10000 + Math.random() * 90000)}`;

    const draftToken = `draft_${crypto.randomUUID()}`;

    if (!supabase) {
      const isProd = process.env.NODE_ENV === 'production';
      const res = NextResponse.json({ success: true, draftId: draftToken, scopeCode });
      res.cookies.set('prateeq_draft_token', draftToken, {
        path: '/',
        maxAge: 604800,
        sameSite: 'lax',
        httpOnly: true,
        secure: isProd,
      });
      res.cookies.set('prateeq_pending_scope_code', scopeCode, {
        path: '/',
        maxAge: 604800,
        sameSite: 'lax',
        secure: isProd,
      });
      return res;
    }

    // 1. Check if an existing intake lead with this scope_code already exists for update
    if (scopeCode) {
      const { data: existingLead, error: existingLeadError } = await supabase
        .from('intake_leads')
        .select('id, draft_token, notes_internal, contact_email, company_name, base_engine_id, base_engine_title, selected_features, brand_asset_option, maintenance_plan, contact_phone, total_cost_inr, total_cost_usd, timeline, promo_code')
        .eq('scope_code', scopeCode)
        .maybeSingle();

      if (existingLeadError) {
        console.warn('Intake lead lookup DB error:', existingLeadError);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
      }

      if (existingLead?.id) {
        const updateRateLimit = await checkRateLimit(req, {
          scope: 'intake_draft_update',
          limit: 10,
          windowSeconds: 60,
          requireSharedStore: true,
        });
        if (!updateRateLimit.success) {
          return rateLimitResponse(updateRateLimit);
        }

        // IDOR Defense: fail closed when a lead has no stored token; otherwise verify
        // caller owns this lead via draft token cookie/body or verified session email.
        const cookieMatch = (req.headers.get('cookie') || '').match(/(?:^|;\s*)prateeq_draft_token=([^;]+)/);
        const cookieDraftToken = cookieMatch ? decodeURIComponent(cookieMatch[1]).trim() : null;
        const providedDraftToken = (typeof rawObj.draftToken === 'string' && rawObj.draftToken.trim())
          ? rawObj.draftToken.trim()
          : cookieDraftToken;
        const storedDraftToken = typeof existingLead.draft_token === 'string'
          ? existingLead.draft_token.trim()
          : '';

        if (!storedDraftToken) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        const sessionEmail = await getVerifiedSessionEmail(req);
        const isTokenOwner = Boolean(providedDraftToken && providedDraftToken === storedDraftToken);
        const isEmailOwner = Boolean(sessionEmail && existingLead.contact_email && sessionEmail.toLowerCase() === existingLead.contact_email.toLowerCase());

        if (!isTokenOwner && !isEmailOwner) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        const rawHasPricingInput = [
          'baseEngineTitle',
          'baseEngineId',
          'selectedFeatures',
          'brandAssetOption',
          'maintenancePlan',
          'totalCostINR',
          'totalCostUSD',
          'promoCode',
          'metadata',
        ].some((key) => rawObj[key] !== undefined);

        let verifiedTotals: ServerIntakeTotals | null = null;
        if (rawHasPricingInput) {
          const existingFeatures = Array.isArray(existingLead.selected_features)
            ? existingLead.selected_features.filter((f): f is string => typeof f === 'string')
            : [];
          verifiedTotals = await computeServerTotals({
            engineTitle:
              rawObj.baseEngineTitle !== undefined
                ? payload.baseEngineTitle
                : (typeof existingLead.base_engine_title === 'string' ? existingLead.base_engine_title : undefined),
            engineId:
              rawObj.baseEngineId !== undefined
                ? payload.baseEngineId
                : (typeof existingLead.base_engine_id === 'string' ? existingLead.base_engine_id : undefined),
            features:
              rawObj.selectedFeatures !== undefined
                ? payload.selectedFeatures || []
                : existingFeatures,
            brandAssetOption:
              rawObj.brandAssetOption !== undefined
                ? payload.brandAssetOption
                : (typeof existingLead.brand_asset_option === 'string' ? existingLead.brand_asset_option : undefined),
            maintenancePlan:
              rawObj.maintenancePlan !== undefined
                ? payload.maintenancePlan
                : (typeof existingLead.maintenance_plan === 'string' ? existingLead.maintenance_plan : undefined),
            promoCode:
              payload.promoCode ??
              (typeof existingLead.promo_code === 'string' ? existingLead.promo_code : undefined),
            currency: payload.currency === 'USD' ? 'USD' : 'INR',
          });
          if (!verifiedTotals.matched) {
            return NextResponse.json(
              { error: 'Unrecognized base engine. Please select a valid engine from the pricing catalog.' },
              { status: 400 }
            );
          }
        }

        const effectiveCostINR = verifiedTotals
          ? verifiedTotals.totalINR
          : Number(existingLead.total_cost_inr) || 0;
        const effectiveCostUSD = verifiedTotals
          ? verifiedTotals.totalUSD
          : Number(existingLead.total_cost_usd) || 0;

        const updatePayload: Record<string, unknown> = {
          company_name: payload.companyName || undefined,
          contact_email: payload.contactEmail || undefined,
          contact_phone: payload.contactPhone || undefined,
          project_goal: payload.projectGoal || undefined,
          target_audience: payload.targetAudience || undefined,
          base_engine_id: payload.baseEngineId || undefined,
          base_engine_title: payload.baseEngineTitle || undefined,
          selected_features: payload.selectedFeatures || undefined,
          brand_asset_option: payload.brandAssetOption || undefined,
          maintenance_plan: payload.maintenancePlan || undefined,
          total_cost_inr: verifiedTotals ? verifiedTotals.totalINR : undefined,
          total_cost_usd: verifiedTotals ? verifiedTotals.totalUSD : undefined,
          timeline: payload.timeline || undefined,
          inspiration_links: payload.inspirationLinks || undefined,
          additional_notes: payload.additionalNotes || undefined,
          chat_session_id: payload.chatSessionId || (typeof rawObj.chatSessionId === 'string' ? rawObj.chatSessionId.trim() : undefined),
          chat_transcript: payload.chatTranscript || (Array.isArray(rawObj.chatTranscript) ? rawObj.chatTranscript : undefined),
          promo_code: payload.promoCode ?? undefined,
          ...(payload.discovery !== undefined ? { discovery: payload.discovery } : {}),
        };

        const effectiveEmail = payload.contactEmail || existingLead.contact_email;
        const effectiveCompany = payload.companyName || existingLead.company_name;
        const effectiveChat = payload.chatTranscript || (Array.isArray(rawObj.chatTranscript) ? rawObj.chatTranscript : undefined);

        const hasRealEmail = Boolean(effectiveEmail && effectiveEmail !== 'lead@unauthenticated.client');
        const hasCustomCompany = Boolean(
          effectiveCompany &&
          effectiveCompany !== 'Untitled Project' &&
          effectiveCompany !== 'My Custom Project'
        );
        const hasSufficientChat = Boolean(Array.isArray(effectiveChat) && effectiveChat.length >= 6);

        let shouldSendAlert = false;
        if (existingLead.notes_internal !== 'alert_sent' && (hasRealEmail || hasCustomCompany || hasSufficientChat)) {
          shouldSendAlert = true;
          updatePayload.notes_internal = 'alert_sent';
        }

        const { data, error } = await supabase
          .from('intake_leads')
          .update(updatePayload)
          .eq('id', existingLead.id)
          .select('id, draft_token')
          .maybeSingle();

        if (error) {
          console.warn('Update intake_lead DB error:', error);
          return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
        }

        if (shouldSendAlert) {
          sendAdminIntakeLeadNotification({
            scopeCode,
            companyName: (effectiveCompany || 'Untitled Project') as string,
            contactEmail: (effectiveEmail || 'lead@unauthenticated.client') as string,
            contactPhone: (payload.contactPhone || existingLead.contact_phone || '') as string,
            baseEngineTitle: (payload.baseEngineTitle || existingLead.base_engine_title || 'Full-Stack Web Engine') as string,
            totalCostINR: effectiveCostINR,
            totalCostUSD: effectiveCostUSD,
            timeline: (payload.timeline || existingLead.timeline || 'Standard') as string,
          }).catch(err => console.warn('Failed to send admin intake lead email alert on update:', err));
        }

        const isProd = process.env.NODE_ENV === 'production';
        const res = NextResponse.json({ success: true, draftId: data?.id || existingLead.id, scopeCode });
        res.cookies.set('prateeq_draft_token', storedDraftToken, {
          path: '/',
          maxAge: 604800,
          sameSite: 'lax',
          httpOnly: true,
          secure: isProd,
        });
        res.cookies.set('prateeq_pending_scope_code', scopeCode, {
          path: '/',
          maxAge: 604800,
          sameSite: 'lax',
          secure: isProd,
        });
        return res;
      }
    }

    const forwardedFor = req.headers.get('x-forwarded-for');
    const ip = forwardedFor ? forwardedFor.split(',')[0].trim() : '127.0.0.1';
    const ipHash = await getIpHash(ip);

    // Rate limit: max 5 drafts per IP per hour
    const { count: recentCount } = await supabase
      .from('intake_leads')
      .select('id', { count: 'exact', head: true })
      .eq('ip_hash', ipHash)
      .gte('created_at', new Date(Date.now() - 3600_000).toISOString());
    if (recentCount !== null && recentCount >= 5) {
      return NextResponse.json(
        { error: 'Too many draft submissions. Please try again later.' },
        { status: 429 }
      );
    }

    const verifiedTotals = await computeServerTotals({
      engineTitle: payload.baseEngineTitle,
      engineId: payload.baseEngineId,
      features: payload.selectedFeatures || [],
      brandAssetOption: payload.brandAssetOption,
      maintenancePlan: payload.maintenancePlan,
      promoCode: payload.promoCode,
      currency: payload.currency === 'USD' ? 'USD' : 'INR',
    });
    if (!verifiedTotals.matched) {
      return NextResponse.json(
        { error: 'Unrecognized base engine. Please select a valid engine from the pricing catalog.' },
        { status: 400 }
      );
    }

    const leadData = {
      draft_token: draftToken,
      scope_code: scopeCode,
      ip_hash: ipHash,
      company_name: payload.companyName || 'Untitled Project',
      contact_email: payload.contactEmail || 'lead@unauthenticated.client',
      contact_phone: payload.contactPhone || '',
      project_goal: payload.projectGoal || '',
      target_audience: payload.targetAudience || '',
      base_engine_id: payload.baseEngineId || 'custom-engine',
      base_engine_title: payload.baseEngineTitle || 'Full-Stack Web Engine',
      selected_features: payload.selectedFeatures || [],
      brand_asset_option: payload.brandAssetOption || 'Standard',
      maintenance_plan: payload.maintenancePlan || 'Standard',
      total_cost_inr: verifiedTotals.totalINR,
      total_cost_usd: verifiedTotals.totalUSD,
      timeline: payload.timeline || 'Standard',
      inspiration_links: payload.inspirationLinks || '',
      additional_notes: payload.additionalNotes || '',
      chat_session_id: payload.chatSessionId || (typeof rawObj.chatSessionId === 'string' ? rawObj.chatSessionId.trim() : null),
      chat_transcript: payload.chatTranscript || (Array.isArray(rawObj.chatTranscript) ? rawObj.chatTranscript : []),
      promo_code: payload.promoCode ?? null,
      discovery: payload.discovery ?? {},
      notes_internal: '',
      status: 'new',
      created_at: new Date().toISOString(),
    };

    // Trigger admin email alert for meaningful intake lead (prevent spam from 1-message anonymous visits)
    const hasRealEmail = Boolean(leadData.contact_email && leadData.contact_email !== 'lead@unauthenticated.client');
    const hasCustomCompany = Boolean(
      leadData.company_name &&
      leadData.company_name !== 'Untitled Project' &&
      leadData.company_name !== 'My Custom Project'
    );
    const hasSufficientChat = Boolean(Array.isArray(leadData.chat_transcript) && leadData.chat_transcript.length >= 6);
    const shouldSendInsertAlert = hasRealEmail || hasCustomCompany || hasSufficientChat;

    if (shouldSendInsertAlert) {
      leadData.notes_internal = 'alert_sent';
    }

    const { data, error } = await supabase
      .from('intake_leads')
      .insert(leadData)
      .select('id, draft_token')
      .maybeSingle();

    if (error) {
      console.warn('Persist intake_lead DB error:', error);
      return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }

    if (shouldSendInsertAlert) {
      sendAdminIntakeLeadNotification({
        scopeCode,
        companyName: leadData.company_name,
        contactEmail: leadData.contact_email,
        contactPhone: leadData.contact_phone,
        baseEngineTitle: leadData.base_engine_title,
        totalCostINR: leadData.total_cost_inr,
        totalCostUSD: leadData.total_cost_usd,
        timeline: leadData.timeline,
      }).catch(err => console.warn('Failed to send admin intake lead email alert:', err));
    }

    const response = NextResponse.json({ success: true, draftId: data?.id || draftToken, scopeCode });

    // Set cookie with 7 day retention
    const isProd = process.env.NODE_ENV === 'production';
    response.cookies.set('prateeq_draft_token', draftToken, {
      path: '/',
      maxAge: 604800,
      sameSite: 'lax',
      httpOnly: true,
      secure: isProd,
    });
    response.cookies.set('prateeq_pending_scope_code', scopeCode, {
      path: '/',
      maxAge: 604800,
      sameSite: 'lax',
      secure: isProd,
    });

    return response;
  } catch (err: unknown) {
    console.error('Intake draft API error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
