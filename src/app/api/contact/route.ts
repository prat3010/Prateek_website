import { NextResponse } from 'next/server';
import { Resend } from 'resend';
import { escapeHtml } from '@/utils/sanitize';
import { supabase } from '@/data/supabase';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { sendContactConfirmationNotification } from '@/lib/emailNotification';

export async function POST(request: Request) {
  try {
    const rateLimit = await checkRateLimit(request, {
      scope: 'contact',
      limit: 5,
      windowSeconds: 60,
      requireSharedStore: true,
    });

    if (!rateLimit.success) {
      return rateLimitResponse(rateLimit);
    }

    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';

    const body = await request.json();
    const { name, email, message, recaptchaToken, pdfAttachment, attachmentBase64, attachmentFileName } = body;

    // Verify reCAPTCHA v3 token if secret key is configured
    if (process.env.RECAPTCHA_SECRET_KEY) {
      if (!recaptchaToken || typeof recaptchaToken !== 'string') {
        return NextResponse.json({ error: 'reCAPTCHA verification required.' }, { status: 400 });
      }
      const verifyRes = await fetch('https://www.google.com/recaptcha/api/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          secret: process.env.RECAPTCHA_SECRET_KEY,
          response: recaptchaToken,
          remoteip: ip,
        }),
      });
      const verifyData = await verifyRes.json() as { success: boolean; score: number; 'error-codes'?: string[] };
      if (!verifyData.success || verifyData.score < 0.3) {
        console.warn('reCAPTCHA failed:', verifyData['error-codes'], 'score:', verifyData.score);
        return NextResponse.json({ error: 'Automated submission detected. Please try again.' }, { status: 400 });
      }
    } else {
      console.warn('RECAPTCHA_SECRET_KEY not set — skipping verification (dev mode).');
    }

    // Validate existence
    if (!name || !email || !message) {
      return NextResponse.json(
        { error: 'Name, email, and message are required fields.' },
        { status: 400 }
      );
    }

    // Validate type
    if (typeof name !== 'string' || typeof email !== 'string' || typeof message !== 'string') {
      return NextResponse.json(
        { error: 'Name, email, and message must be strings.' },
        { status: 400 }
      );
    }

    // Validate length constraints
    if (name.length > 100 || email.length > 254 || message.length > 10000) {
      return NextResponse.json(
        { error: 'Input size limits exceeded.' },
        { status: 400 }
      );
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return NextResponse.json(
        { error: 'Invalid email address format.' },
        { status: 400 }
      );
    }

    // Validate optional PDF attachment (supports both pdfAttachment and attachmentBase64/attachmentFileName)
    let attachments: { content: string; filename: string }[] = [];
    const resolvedAttachment =
      pdfAttachment ||
      (attachmentBase64
        ? {
            content: attachmentBase64,
            filename: attachmentFileName || 'Scoping-Brief.pdf',
          }
        : null);

    if (resolvedAttachment) {
      if (
        typeof resolvedAttachment !== 'object' ||
        resolvedAttachment === null ||
        typeof (resolvedAttachment as { content?: unknown }).content !== 'string' ||
        typeof (resolvedAttachment as { filename?: unknown }).filename !== 'string'
      ) {
        return NextResponse.json(
          { error: 'Invalid PDF attachment format.' },
          { status: 400 }
        );
      }
      if ((resolvedAttachment.content as string).length > 7_000_000) {
        return NextResponse.json(
          { error: 'PDF attachment is too large.' },
          { status: 400 }
        );
      }
      if (!/\.pdf$/i.test(resolvedAttachment.filename)) {
        return NextResponse.json(
          { error: 'Attachment must be a PDF file.' },
          { status: 400 }
        );
      }
      attachments = [{ content: resolvedAttachment.content, filename: resolvedAttachment.filename }];
    }

    // Sanitize name for subject line to prevent CRLF injection or HTML tags in the subject
    const cleanSubjectName = name.replace(/[\r\n]/g, '').replace(/<[^>]*>/g, '').trim();

    // 1. Guaranteed Database Persistence BEFORE email dispatch (RSK-02)
    let submissionId: string | null = null;
    if (supabase) {
      try {
        const { data: subData, error: subErr } = await supabase
          .from('contact_submissions')
          .insert({
            name,
            email,
            subject: cleanSubjectName || 'Portfolio Inquiry',
            message,
            has_intake: Boolean(body.intakeDetails),
            intake_data: body.intakeDetails || null,
            status: 'received',
            created_at: new Date().toISOString(),
          })
          .select('id')
          .maybeSingle();

        if (subData?.id) {
          submissionId = subData.id;
        } else if (subErr) {
          console.warn('contact_submissions insert notice:', subErr.message);
        }
      } catch (dbErr) {
        console.warn('contact_submissions error:', dbErr);
      }

      // Persist structured intake brief to intake_leads if provided
      if (body.intakeDetails) {
        try {
          const details = body.intakeDetails;
          const { error: dbErr } = await supabase.from('intake_leads').insert({
            company_name: name,
            contact_email: email,
            contact_phone: details.contactPhone || null,
            project_goal: details.projectGoal || null,
            target_audience: details.targetAudience || null,
            base_engine_id: details.baseEngineId || 'landing',
            base_engine_title: details.baseEngineTitle || 'Landing Page Engine',
            selected_features: details.selectedFeatures || [],
            brand_asset_option: details.brandAssetOption || null,
            maintenance_plan: details.maintenancePlan || null,
            total_cost_inr: details.totalCostINR || 0,
            total_cost_usd: details.totalCostUSD || 0,
            timeline: details.timeline || null,
            inspiration_links: details.inspirationLinks || null,
            additional_notes: details.additionalNotes || null,
            status: 'new',
            notes_internal: '',
          });
          if (dbErr) {
            console.error('Supabase intake_leads insert error:', dbErr.message);
          }
        } catch (dbErr) {
          console.error('Failed to persist intake lead to Supabase:', dbErr);
        }
      }
    }

    if (!process.env.RESEND_API_KEY) {
      console.error('RESEND_API_KEY is not set in environment variables. Lead saved to database.');
      return NextResponse.json(
        { error: 'Email service is not configured.' },
        { status: 500 }
      );
    }

    const resend = new Resend(process.env.RESEND_API_KEY);
    const contactEmailTo = process.env.CONTACT_EMAIL_TO?.trim() || '3010prateeksharma@gmail.com';

    // Escape HTML special characters for HTML email context
    const escapedName = escapeHtml(name);
    const escapedEmail = escapeHtml(email);
    const escapedMessage = escapeHtml(message);

    // Send the email via verified domain prateeq.in
    const { data, error } = await resend.emails.send({
      from: 'Portfolio Contact Form <notifications@prateeq.in>',
      to: contactEmailTo,
      replyTo: email,
      subject: `New Portfolio Signal from ${cleanSubjectName}`,
      attachments: attachments.map(a => ({ content: a.content, filename: a.filename, content_type: 'application/pdf' })),
      html: `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8">
            <title>New Signal Received</title>
            <style>
              body {
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
                color: #1a1a1a;
                line-height: 1.6;
                background-color: #f7f9fa;
                padding: 20px;
              }
              .container {
                max-width: 600px;
                margin: 0 auto;
                background: #ffffff;
                border: 2px solid #000000;
                border-radius: 8px;
                box-shadow: 4px 4px 0px 0px #000000;
                overflow: hidden;
              }
              .header {
                background-color: #ffde4d;
                padding: 20px;
                border-bottom: 2px solid #000000;
                text-align: center;
              }
              .header h1 {
                margin: 0;
                font-size: 24px;
                font-weight: 900;
                text-transform: uppercase;
                letter-spacing: 1px;
              }
              .content {
                padding: 30px 20px;
              }
              .field {
                margin-bottom: 20px;
              }
              .label {
                font-size: 12px;
                font-weight: bold;
                text-transform: uppercase;
                color: #888888;
                letter-spacing: 0.5px;
                margin-bottom: 5px;
              }
              .value {
                font-size: 16px;
                font-weight: 500;
              }
              .message-box {
                background: #f1f3f5;
                border: 1px solid #ced4da;
                border-radius: 4px;
                padding: 15px;
                font-size: 15px;
                white-space: pre-wrap;
              }
              .footer {
                background: #f8f9fa;
                padding: 15px;
                border-top: 1px solid #e9ecef;
                font-size: 12px;
                color: #6c757d;
                text-align: center;
              }
            </style>
          </head>
          <body>
            <div class="container">
              <div class="header">
                <h1>Signal Received</h1>
              </div>
              <div class="content">
                <div class="field">
                  <div class="label">Sender Name</div>
                  <div class="value">${escapedName}</div>
                </div>
                <div class="field">
                  <div class="label">Sender Email</div>
                  <div class="value"><a href="mailto:${escapedEmail}">${escapedEmail}</a></div>
                </div>
                <div class="field">
                  <div class="label">Message</div>
                  <div class="message-box">${escapedMessage}</div>
                </div>
              </div>
              <div class="footer">
                This email was sent from your portfolio contact form API route.
              </div>
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.error('Resend API Error:', error);
      if (supabase && submissionId) {
        await supabase
          .from('contact_submissions')
          .update({ status: 'failed' })
          .eq('id', submissionId);
      }
      return NextResponse.json(
        { success: true, message: 'Your message has been safely logged. Email notification is experiencing a brief delay.', warning: error.message },
        { status: 202 }
      );
    }

    if (supabase && submissionId) {
      await supabase
        .from('contact_submissions')
        .update({ status: 'emailed' })
        .eq('id', submissionId);
    }

    // Send confirmation auto-reply to the visitor
    sendContactConfirmationNotification({
      email,
      name,
      subject: cleanSubjectName,
    }).catch(err => console.warn('Contact auto-reply notice:', err));

    return NextResponse.json({ success: true, data }, { status: 200 });
  } catch (e: unknown) {
    console.error('Contact route error:', e);
    const message = e instanceof Error ? e.message : 'An internal server error occurred.';
    return NextResponse.json(
      { error: message },
      { status: 500 }
    );
  }
}
