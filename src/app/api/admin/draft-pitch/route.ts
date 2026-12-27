import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/data/supabase';
import { getVerifiedSessionEmail } from '@/lib/sessionVerify';
import { isAdminEmail } from '@/lib/auth';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { stripEmojis } from '@/lib/text';
import outreachDefaults from '@/data/outreach_defaults.json';
import sellerData from '@/data/seller.json';

export const maxDuration = 45;

interface ProposalDraft {
  subject: string;
  emailBody: string;
  keyPainPoints: string[];
}

async function callGeminiForProposal(prompt: string, apiKey: string): Promise<string | null> {
  if (!apiKey) return null;
  const models = ['gemini-3.6-flash', 'gemini-2.5-flash'];

  for (const model of models) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 20000);

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
          signal: controller.signal,
        }
      );

      clearTimeout(timeoutId);
      if (!res.ok) continue;

      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (typeof text === 'string') return text.trim();
    } catch {
      // Failover to next model
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const resendApiKey = process.env.RESEND_API_KEY || '';
    const geminiApiKey = process.env.GEMINI_API_KEY || '';
    const userEmail = await getVerifiedSessionEmail(req);
    if (!userEmail) {
      return NextResponse.json({ error: 'Unauthorized: Authentication required' }, { status: 401 });
    }
    if (!isAdminEmail(userEmail)) {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    if (!supabase) {
      return NextResponse.json({ error: 'Supabase configuration missing' }, { status: 500 });
    }

    const body = await req.json().catch(() => ({}));
    const { leadId, scopeCode, action = 'draft', subject, emailBody, inviteUrl, resend } = body;

    const rl = await checkRateLimit(req, {
      scope: 'admin_draft_pitch',
      limit: 20,
      windowSeconds: 60,
      identifier: userEmail,
    });
    if (!rl.success) {
      return rateLimitResponse(rl);
    }

    if (!leadId && !scopeCode) {
      return NextResponse.json({ error: 'Missing leadId or scopeCode' }, { status: 400 });
    }

    let query = supabase.from('intake_leads').select('*');
    if (leadId) {
      query = query.eq('id', leadId);
    } else {
      query = query.eq('scope_code', scopeCode);
    }

    const { data: lead, error: fetchErr } = await query.maybeSingle();

    if (fetchErr || !lead) {
      return NextResponse.json({ error: 'Lead not found in intake_leads' }, { status: 404 });
    }

    // Action 1: Direct Send via Resend
    if (action === 'send') {
      if (!resendApiKey) {
        return NextResponse.json(
          { error: 'RESEND_API_KEY is not configured on the server.' },
          { status: 500 }
        );
      }

      const recipientEmail = (lead.contact_email || '').trim().toLowerCase();
      if (!recipientEmail || !recipientEmail.includes('@')) {
        return NextResponse.json(
          { error: 'Invalid or missing contact email for this lead.' },
          { status: 400 }
        );
      }

      if (
        recipientEmail === 'lead@unauthenticated.client' ||
        recipientEmail.endsWith('@unauthenticated.client')
      ) {
        return NextResponse.json(
          { error: 'Cannot send proposal to an unauthenticated placeholder email.' },
          { status: 400 }
        );
      }

      const currentStatus = typeof lead.status === 'string' ? lead.status.toLowerCase() : '';
      if (currentStatus === 'unsubscribed' || lead.unsubscribed === true) {
        return NextResponse.json(
          { error: 'Recipient has unsubscribed / is suppressed.' },
          { status: 409 }
        );
      }
      if ((currentStatus === 'contacted' || currentStatus === 'sent') && resend !== true) {
        return NextResponse.json(
          { error: `Lead is already '${currentStatus}'. Pass resend=true to re-send.` },
          { status: 409 }
        );
      }

      const emailSubject = subject || `Software Architecture Proposal for ${lead.company_name || 'Client'}`;
      const emailContent = emailBody;

      if (!emailContent || typeof emailContent !== 'string') {
        return NextResponse.json({ error: 'emailBody is required for dispatch.' }, { status: 400 });
      }

      try {
        const resendRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${resendApiKey}`,
          },
          body: JSON.stringify({
            from: 'Prateek Sharma <notifications@prateeq.in>',
            to: [recipientEmail],
            reply_to: '3010prateeksharma@gmail.com',
            subject: emailSubject,
            text: emailContent,
            headers: {
              'List-Unsubscribe': '<mailto:notifications@prateeq.in?subject=unsubscribe>',
              'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
            },
          }),
        });

        if (!resendRes.ok) {
          const errBody = await resendRes.text().catch(() => '');
          console.error('Resend email error:', resendRes.status, errBody);
          return NextResponse.json(
            { error: `Email dispatch failed (status ${resendRes.status}): ${errBody}` },
            { status: 502 }
          );
        }

        const { error: statusUpdateErr } = await supabase
          .from('intake_leads')
          .update({ status: 'contacted' })
          .eq('id', lead.id);
        if (statusUpdateErr) {
          console.error('Failed to update intake_leads status after send:', statusUpdateErr);
        }

        return NextResponse.json({
          success: true,
          message: `Proposal dispatched to ${recipientEmail} successfully!`,
        });
      } catch (sendErr: unknown) {
        const msg = sendErr instanceof Error ? sendErr.message : String(sendErr);
        return NextResponse.json({ error: `Failed to dispatch email: ${msg}` }, { status: 500 });
      }
    }

    // Action 2: Generate AI Proposal Draft
    const prospectInquiries = Array.isArray(lead.chat_transcript)
      ? lead.chat_transcript
          .filter((m: { role?: string; content?: string }) => m.role === 'user')
          .map((m: { content?: string }) => m.content)
          .slice(-6)
          .join('\n- ')
      : '';

    const selectedFeaturesList = Array.isArray(lead.selected_features)
      ? lead.selected_features.join(', ')
      : 'Standard core modules';
    const workspaceCtaUrl =
      typeof inviteUrl === 'string' && inviteUrl.trim().startsWith('https://')
        ? inviteUrl.trim()
        : outreachDefaults.ctaDeepLink || 'https://prateeq.in/demo/dashboard';

    const engineLabel =
      lead.base_engine_title ||
      (typeof lead.base_engine_id === 'string' && lead.base_engine_id.trim()
        ? lead.base_engine_id.trim().toUpperCase()
        : 'CUSTOM SCOPE');
    const companyLabel =
      typeof lead.company_name === 'string' && lead.company_name.trim()
        ? lead.company_name.trim()
        : 'Client';
    const fallbackSubject = `Phase 1 Architecture & Live Demo for ${companyLabel}`;
    const fallbackBody = `Hi ${companyLabel} Team,

I'm Prateek Sharma — a one-person engineering & AI studio shipping Next.js 16 + Supabase & RAG builds directly with founders (zero agency overhead).
For ${engineLabel} (${selectedFeaturesList}), I deliver a de-risked Phase 1 Core MVP in 1–3 weeks with sub-second APIs, strict Postgres RLS, and 100% day-one ownership — inspect a live workspace here: ${workspaceCtaUrl}
Reply directly or review the async workspace to kick off (no calls needed).

Prateek Sharma • prateeq.in • ${sellerData.phone}`;

    const fallbackPainPoints = [
      `Deploying ${lead.base_engine_title || 'MVP'} on a verified production stack`,
      `De-risking delivery with a Phase 1 Core Lean MVP roadmap`,
      `Enforcing strict PostgreSQL Row-Level Security (RLS)`,
    ];

    const fallbackDraft: ProposalDraft = {
      subject: fallbackSubject,
      emailBody: fallbackBody,
      keyPainPoints: fallbackPainPoints,
    };

    if (!geminiApiKey) {
      return NextResponse.json({ success: true, draft: fallbackDraft, isFallback: true });
    }

    const geminiPrompt = `You are writing a high-signal B2B outreach email as Prateek Sharma (one-person Forward Deployed Engineer & AI Solutions Architect at prateeq.in).

Prospect Context:
- Company Name: ${lead.company_name}
- Scope Code: ${lead.scope_code}
- Base Engine: ${lead.base_engine_title || lead.base_engine_id}
- Active Modules: ${selectedFeaturesList}
- Total Investment: ₹${Number(lead.total_cost_inr || 0).toLocaleString()} / $${Number(lead.total_cost_usd || 0).toLocaleString()}
- Target Timeline: ${lead.timeline || '1–3 Weeks'}
- Prospect Inquiries / Chat Transcript:
${prospectInquiries ? `- ${prospectInquiries}` : 'Client explored interactive scoping lab.'}

Rules:
1. Strictly follow this 3-step format (max 4-5 lines total, zero fluff):
   - Line 1 (Who): Solo engineering & AI studio building production Next.js 16 + Supabase & RAG apps directly (zero agency overhead).
   - Line 2 (Proof + CTA): Concrete numbers (1–3 week Phase 1 MVP sprint, sub-second APIs, Postgres RLS, 100% day-one repo/cloud ownership) + workspace link: ${workspaceCtaUrl}
   - Line 3 (Direct Ask): 1-line async ask (no calls needed).
2. Sign off with:
Prateek Sharma • prateeq.in • ${sellerData.phone}
3. Provide a crisp email Subject line and 2-3 key pain points identified from their inquiry. Do not use any emojis.

Return VALID JSON ONLY with this schema (no markdown fences, no extra text):
{
  "subject": "...",
  "emailBody": "...",
  "keyPainPoints": ["...", "..."]
}`;

    const rawResponse = await callGeminiForProposal(geminiPrompt, geminiApiKey);

    if (rawResponse) {
      try {
        let cleaned = rawResponse.trim();
        if (cleaned.startsWith('```')) {
          cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        }
        const parsed = JSON.parse(cleaned);
        if (parsed.subject && parsed.emailBody) {
          return NextResponse.json({
            success: true,
            draft: {
              subject: stripEmojis(String(parsed.subject)),
              emailBody: stripEmojis(String(parsed.emailBody)),
              keyPainPoints: Array.isArray(parsed.keyPainPoints)
                ? parsed.keyPainPoints.map((p: unknown) => stripEmojis(String(p)))
                : fallbackPainPoints,
            },
            isFallback: false,
          });
        }
      } catch {
        // Fallback to deterministic template if JSON parsing failed
      }
    }

    return NextResponse.json({ success: true, draft: fallbackDraft, isFallback: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown drafting error';
    console.error('Fatal draft pitch error:', error);
    return NextResponse.json({ error: message, success: false }, { status: 500 });
  }
}
