import { Resend } from 'resend';
import { escapeHtml } from '@/utils/sanitize';
import sellerData from '@/data/seller.json';
import { formatMoney, type Currency } from '@/lib/pricing';

function getResendClient(): { resend: Resend; recipient: string } | null {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;
  const recipient = process.env.CONTACT_EMAIL_TO?.trim() || '3010prateeksharma@gmail.com';
  return { resend: new Resend(apiKey), recipient };
}

export function buildDashboardUrl(
  tab?: 'scopes' | 'onboarding' | 'updates' | 'messages' | 'invoices' | 'settings',
  scopeCode?: string
): string {
  const url = new URL('https://prateeq.in/dashboard');
  if (tab) url.searchParams.set('tab', tab);
  if (scopeCode) url.searchParams.set('scope', scopeCode);
  return url.toString();
}

function sanitizeUrl(url: string): string {
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/[<>"'\s]/g, (c) => {
      switch (c) {
        case '<': return '&lt;';
        case '>': return '&gt;';
        case '"': return '&quot;';
        case "'": return '&#x27;';
        default: return '';
      }
    });
  }
  return '#';
}

export interface AdminSignupAlertParams {
  email: string;
  fullName?: string;
  provider?: string;
  signedUpAt?: string;
}

/**
 * Sends an email notification to Prateek when a new user signs up or logs in via Auth.
 */
export async function sendAdminSignupNotification(params: AdminSignupAlertParams): Promise<boolean> {
  const client = getResendClient();
  if (!client) {
    console.warn('Skipping sendAdminSignupNotification: RESEND_API_KEY not configured.');
    return false;
  }

  const emailEscaped = escapeHtml(params.email);
  const nameEscaped = escapeHtml(params.fullName || 'User');
  const providerEscaped = escapeHtml(params.provider || 'OAuth / Password');
  const timeStr = params.signedUpAt ? escapeHtml(params.signedUpAt) : new Date().toISOString();

  try {
    const { error } = await client.resend.emails.send({
      from: 'Prateeq Studio Auth <notifications@prateeq.in>',
      to: client.recipient,
      subject: `New User Sign-Up Alert: ${params.email}`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px; box-shadow: 0 10px 30px rgba(0,0,0,0.3);">
              <h2 style="color: #38bdf8; margin-top: 0; font-size: 20px;">New User Registered</h2>
              <p style="color: #94a3b8; font-size: 14px;">A user has logged in / signed up on your site platform.</p>
              
              <div style="background: #0f172a; border-radius: 8px; padding: 16px; margin: 16px 0; border: 1px solid #334155;">
                <div style="margin-bottom: 10px;">
                  <strong style="color: #94a3b8; font-size: 12px; text-transform: uppercase;">Email Address</strong>
                  <div style="color: #f8fafc; font-size: 16px; font-weight: 600;"><a href="mailto:${emailEscaped}" style="color: #38bdf8; text-decoration: none;">${emailEscaped}</a></div>
                </div>
                
                <div style="margin-bottom: 10px;">
                  <strong style="color: #94a3b8; font-size: 12px; text-transform: uppercase;">Name / Profile</strong>
                  <div style="color: #f8fafc; font-size: 15px;">${nameEscaped}</div>
                </div>

                <div style="margin-bottom: 10px;">
                  <strong style="color: #94a3b8; font-size: 12px; text-transform: uppercase;">Auth Method</strong>
                  <div style="color: #f8fafc; font-size: 14px;">${providerEscaped}</div>
                </div>

                <div>
                  <strong style="color: #94a3b8; font-size: 12px; text-transform: uppercase;">Timestamp</strong>
                  <div style="color: #cbd5e1; font-size: 13px;">${timeStr}</div>
                </div>
              </div>

              <div style="text-align: center; margin-top: 20px;">
                <a href="https://prateeq.in/dashboard" style="display: inline-block; background: #38bdf8; color: #0f172a; padding: 10px 20px; font-weight: 700; border-radius: 6px; text-decoration: none; font-size: 14px;">Open Client Dashboard</a>
              </div>
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.error('sendAdminSignupNotification error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('sendAdminSignupNotification exception:', err);
    return false;
  }
}

export interface UserWelcomeEmailParams {
  email: string;
  fullName?: string;
}

/**
 * Sends a welcome email to a newly registered user/client.
 */
export async function sendUserWelcomeNotification(params: UserWelcomeEmailParams): Promise<boolean> {
  const client = getResendClient();
  if (!client) {
    console.warn('Skipping sendUserWelcomeNotification: RESEND_API_KEY not configured.');
    return false;
  }

  const nameEscaped = escapeHtml(params.fullName || 'there');

  try {
    const { error } = await client.resend.emails.send({
      from: 'Prateeq Sharma <notifications@prateeq.in>',
      to: params.email,
      replyTo: 'prateeqsharma@gmail.com',
      subject: `Welcome to Prateeq Studio, ${nameEscaped}!`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px; margin: 0;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 28px; box-shadow: 0 10px 30px rgba(0,0,0,0.3);">
              <div style="text-align: center; margin-bottom: 24px;">
                <h1 style="color: #38bdf8; margin: 0; font-size: 24px; font-weight: 800; letter-spacing: -0.5px;">PRATEEQ STUDIO</h1>
                <p style="color: #94a3b8; font-size: 13px; margin: 4px 0 0 0;">High-Performance Engineering &amp; AI Systems</p>
              </div>

              <h2 style="color: #f8fafc; font-size: 18px; margin-top: 0;">Welcome, ${nameEscaped}!</h2>
              <p style="color: #cbd5e1; font-size: 14px; line-height: 1.6;">
                Thank you for creating your account. Whether you're exploring custom software development, reviewing your interactive technical project scope, or utilizing the Retriever AI workspace, your client workspace is ready.
              </p>

              <div style="background: #0f172a; border-radius: 8px; padding: 18px; margin: 20px 0; border: 1px solid #334155;">
                <div style="color: #94a3b8; font-size: 12px; text-transform: uppercase; font-weight: bold; margin-bottom: 8px;">Workspace Quick Links</div>
                <div style="margin-bottom: 8px;">
                  <a href="https://prateeq.in/dashboard" style="color: #38bdf8; text-decoration: none; font-size: 14px; font-weight: 600;">Client Dashboard &rarr;</a>
                  <div style="color: #64748b; font-size: 12px;">Track active project scopes, milestones, and invoice receipts.</div>
                </div>
                <div>
                  <a href="https://prateeq.in/rag/app" style="color: #38bdf8; text-decoration: none; font-size: 14px; font-weight: 600;">Retriever SaaS Studio &rarr;</a>
                  <div style="color: #64748b; font-size: 12px;">Access cognitive hybrid search, document libraries, and API keys.</div>
                </div>
              </div>

              <p style="color: #94a3b8; font-size: 13px; line-height: 1.5;">
                If you have any questions or want to share additional context, reply directly to this email or drop a note in your workspace Project Messages.
              </p>

              <div style="border-top: 1px solid #334155; margin-top: 24px; padding-top: 16px; font-size: 12px; color: #64748b; text-align: center;">
                ${escapeHtml(sellerData.name)} &bull; ${escapeHtml(sellerData.city)}, ${escapeHtml(sellerData.country)} &bull; <a href="https://prateeq.in" style="color: #38bdf8; text-decoration: none;">prateeq.in</a>
              </div>
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.warn('sendUserWelcomeNotification error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendUserWelcomeNotification exception:', err);
    return false;
  }
}

export interface ContactConfirmationParams {
  email: string;
  name?: string;
  subject?: string;
}

/**
 * Sends a confirmation auto-reply when a visitor submits the contact form.
 */
export async function sendContactConfirmationNotification(params: ContactConfirmationParams): Promise<boolean> {
  const client = getResendClient();
  if (!client) return false;

  const nameEscaped = escapeHtml(params.name || 'there');
  const subjectEscaped = escapeHtml(params.subject || 'Portfolio Inquiry');

  try {
    const { error } = await client.resend.emails.send({
      from: 'Prateeq Sharma <notifications@prateeq.in>',
      to: params.email,
      replyTo: 'prateeqsharma@gmail.com',
      subject: `We've received your message: ${subjectEscaped}`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px; margin: 0;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 28px; box-shadow: 0 10px 30px rgba(0,0,0,0.3);">
              <h2 style="color: #38bdf8; margin-top: 0; font-size: 20px;">Message Received</h2>
              <p style="color: #cbd5e1; font-size: 14px; line-height: 1.6;">
                Hi ${nameEscaped},<br><br>
                Thank you for reaching out! Your inquiry regarding <strong>${subjectEscaped}</strong> has been received and logged directly into our engineering backlog.
              </p>
              <p style="color: #94a3b8; font-size: 13px; line-height: 1.5;">
                I personally review all signals and will get back to you within 24 hours.
              </p>
              <div style="border-top: 1px solid #334155; margin-top: 24px; padding-top: 16px; font-size: 12px; color: #64748b; text-align: center;">
                Prateeq Sharma &bull; <a href="https://prateeq.in" style="color: #38bdf8; text-decoration: none;">prateeq.in</a>
              </div>
            </div>
          </body>
        </html>
      `,
    });
    if (error) {
      console.warn('sendContactConfirmationNotification error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendContactConfirmationNotification exception:', err);
    return false;
  }
}

export interface AdminIntakeLeadAlertParams {
  scopeCode: string;
  companyName: string;
  contactEmail: string;
  contactPhone?: string;
  baseEngineTitle: string;
  totalCostINR: number;
  totalCostUSD: number;
  timeline?: string;
}

/**
 * Sends an email notification when a prospect creates an intake lead on /scoping.
 */
export async function sendAdminIntakeLeadNotification(params: AdminIntakeLeadAlertParams): Promise<boolean> {
  const client = getResendClient();
  if (!client) return false;

  const codeEscaped = escapeHtml(params.scopeCode);
  const companyEscaped = escapeHtml(params.companyName);
  const emailEscaped = escapeHtml(params.contactEmail);
  const phoneEscaped = escapeHtml(params.contactPhone || 'N/A');
  const engineEscaped = escapeHtml(params.baseEngineTitle);

  try {
    const { error } = await client.resend.emails.send({
      from: 'Prateeq Studio Scoping <notifications@prateeq.in>',
      to: client.recipient,
      subject: `New Intake Lead: ${params.companyName} (${params.scopeCode})`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px;">
              <h2 style="color: #34d399; margin-top: 0; font-size: 20px;">New Scoping Intake Lead</h2>
              
              <div style="background: #0f172a; border-radius: 8px; padding: 16px; margin: 16px 0; border: 1px solid #334155;">
                <p style="margin: 4px 0;"><strong>Scope Code:</strong> <span style="color: #34d399;">${codeEscaped}</span></p>
                <p style="margin: 4px 0;"><strong>Company/Prospect:</strong> ${companyEscaped}</p>
                <p style="margin: 4px 0;"><strong>Email:</strong> <a href="mailto:${emailEscaped}" style="color: #38bdf8;">${emailEscaped}</a></p>
                <p style="margin: 4px 0;"><strong>Phone:</strong> ${phoneEscaped}</p>
                <p style="margin: 4px 0;"><strong>Engine:</strong> ${engineEscaped}</p>
                <p style="margin: 4px 0;"><strong>Estimated Investment:</strong> ₹${params.totalCostINR.toLocaleString()} / $${params.totalCostUSD.toLocaleString()}</p>
                <p style="margin: 4px 0;"><strong>Timeline:</strong> ${escapeHtml(params.timeline || 'Standard')}</p>
              </div>

              <p style="color: #94a3b8; font-size: 13px;">View and manage this lead in your Sweet Sync local dashboard under Commercial & Client Ops.</p>
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.error('sendAdminIntakeLeadNotification error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('sendAdminIntakeLeadNotification exception:', err);
    return false;
  }
}

export interface AdminScopeSavedAlertParams {
  scopeCode: string;
  companyName: string;
  clientEmail: string;
  baseEngineTitle: string;
  totalCostINR: number;
  totalCostUSD: number;
}

/**
 * Sends an email notification when a client confirms or updates a scope on /dashboard.
 */
export async function sendAdminScopeSavedNotification(params: AdminScopeSavedAlertParams): Promise<boolean> {
  const client = getResendClient();
  if (!client) return false;

  try {
    const { error } = await client.resend.emails.send({
      from: 'Prateeq Studio Workspace <notifications@prateeq.in>',
      to: client.recipient,
      subject: `Client Scope Confirmed: ${params.companyName} (${params.scopeCode})`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px;">
              <h2 style="color: #a78bfa; margin-top: 0; font-size: 20px;">Client Scope Brief Confirmed</h2>
              
              <div style="background: #0f172a; border-radius: 8px; padding: 16px; margin: 16px 0; border: 1px solid #334155;">
                <p style="margin: 4px 0;"><strong>Scope Code:</strong> <span style="color: #a78bfa;">${escapeHtml(params.scopeCode)}</span></p>
                <p style="margin: 4px 0;"><strong>Client Email:</strong> ${escapeHtml(params.clientEmail)}</p>
                <p style="margin: 4px 0;"><strong>Company:</strong> ${escapeHtml(params.companyName)}</p>
                <p style="margin: 4px 0;"><strong>Engine:</strong> ${escapeHtml(params.baseEngineTitle)}</p>
                <p style="margin: 4px 0;"><strong>Total Valuation:</strong> ₹${params.totalCostINR.toLocaleString()} / $${params.totalCostUSD.toLocaleString()}</p>
              </div>
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.error('sendAdminScopeSavedNotification error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('sendAdminScopeSavedNotification exception:', err);
    return false;
  }
}

export interface PaymentConfirmationAlertParams {
  clientEmail: string;
  clientName?: string;
  scopeCode?: string;
  projectName?: string;
  invoiceNumber?: string;
  milestoneName?: string;
  amount: number;
  currency: string;
  paymentId?: string;
}

/**
 * Sends payment confirmation emails to both Prateek (admin alert) and the Client (official payment receipt).
 */
export async function sendPaymentConfirmationNotifications(
  params: PaymentConfirmationAlertParams
): Promise<boolean> {
  const client = getResendClient();
  if (!client) return false;

  const formattedAmount =
    params.currency?.toUpperCase() === 'USD'
      ? `$${Number(params.amount || 0).toLocaleString('en-US')}`
      : `₹${Number(params.amount || 0).toLocaleString('en-IN')}`;
  const scopeLabel = escapeHtml(params.scopeCode || params.invoiceNumber || 'Custom Project');
  const projectLabel = escapeHtml(params.projectName || params.clientName || 'Client Project');
  const milestoneLabel = escapeHtml(params.milestoneName || '50% Scope Deposit & Sprint Lock');
  const paymentIdLabel = escapeHtml(params.paymentId || 'Verified via Razorpay');
  const clientEmailEscaped = escapeHtml(params.clientEmail);

  try {
    // 1. Admin Alert
    await client.resend.emails.send({
      from: 'Prateeq Studio Billing <notifications@prateeq.in>',
      to: client.recipient,
      subject: `Payment Received: ${formattedAmount} — ${params.projectName || params.scopeCode || params.invoiceNumber}`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #10b981; border-radius: 12px; padding: 24px;">
              <h2 style="color: #10b981; margin-top: 0; font-size: 20px;">Milestone Payment Captured</h2>
              <div style="background: #0f172a; border-radius: 8px; padding: 16px; margin: 16px 0; border: 1px solid #334155;">
                <p style="margin: 4px 0;"><strong>Amount Paid:</strong> <span style="color: #10b981; font-weight: 700;">${formattedAmount}</span></p>
                <p style="margin: 4px 0;"><strong>Project / Company:</strong> ${projectLabel}</p>
                <p style="margin: 4px 0;"><strong>Scope / Invoice:</strong> ${scopeLabel}</p>
                <p style="margin: 4px 0;"><strong>Milestone:</strong> ${milestoneLabel}</p>
                <p style="margin: 4px 0;"><strong>Client Email:</strong> <a href="mailto:${clientEmailEscaped}" style="color: #38bdf8;">${clientEmailEscaped}</a></p>
                <p style="margin: 4px 0;"><strong>Razorpay Payment ID:</strong> <code>${paymentIdLabel}</code></p>
              </div>
              <div style="text-align: center; margin-top: 20px;">
                <a href="https://prateeq.in/admin" style="display: inline-block; background: #10b981; color: #0f172a; padding: 10px 20px; font-weight: 700; border-radius: 6px; text-decoration: none; font-size: 14px;">Manage Order in Admin Console</a>
              </div>
            </div>
          </body>
        </html>
      `,
    });

    // 2. Client Receipt
    if (params.clientEmail && params.clientEmail.includes('@')) {
      await client.resend.emails.send({
        from: 'Prateeq Studio <notifications@prateeq.in>',
        to: params.clientEmail,
        subject: `Payment Receipt (${formattedAmount}) — ${params.projectName || 'Prateeq Studio'}`,
        html: `
          <!DOCTYPE html>
          <html>
            <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
              <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px;">
                <h2 style="color: #10b981; margin-top: 0; font-size: 20px;">Payment Confirmed & Sprint Locked</h2>
                <p style="color: #cbd5e1; font-size: 14px; line-height: 1.6;">
                  Thank you! Your payment of <strong>${formattedAmount}</strong> for <strong>${projectLabel}</strong> has been verified and recorded.
                </p>
                <div style="background: #0f172a; border-radius: 8px; padding: 16px; margin: 16px 0; border: 1px solid #334155;">
                  <p style="margin: 4px 0;"><strong>Reference:</strong> ${scopeLabel}</p>
                  <p style="margin: 4px 0;"><strong>Milestone:</strong> ${milestoneLabel}</p>
                  <p style="margin: 4px 0;"><strong>Amount Paid:</strong> ${formattedAmount}</p>
                  <p style="margin: 4px 0;"><strong>Transaction ID:</strong> <code>${paymentIdLabel}</code></p>
                </div>
                <p style="color: #94a3b8; font-size: 13px; line-height: 1.5;">
                  You can download your official PDF invoice, complete your onboarding checklist, and track live engineering milestones anytime in your Client Workspace.
                </p>
                <div style="text-align: center; margin-top: 20px;">
                  <a href="https://prateeq.in/dashboard" style="display: inline-block; background: #38bdf8; color: #0f172a; padding: 10px 20px; font-weight: 700; border-radius: 6px; text-decoration: none; font-size: 14px;">Open Client Workspace →</a>
                </div>
              </div>
            </body>
          </html>
        `,
      });
    }
    return true;
  } catch (err) {
    console.warn('sendPaymentConfirmationNotifications warning:', err);
    return false;
  }
}

export interface AdminChangeOrderAlertParams {
  changeOrderNumber: string;
  scopeCode: string;
  companyName: string;
  clientEmail: string;
  addedFeatures: string[];
  removedFeatures: string[];
  priceDeltaINR: number;
  priceDeltaUSD: number;
}

/**
 * Sends an email notification when a client submits a Phase 2 Change Order on /dashboard.
 */
export async function sendAdminChangeOrderNotification(
  params: AdminChangeOrderAlertParams
): Promise<boolean> {
  const client = getResendClient();
  if (!client) return false;

  try {
    const { error } = await client.resend.emails.send({
      from: 'Prateeq Studio Workspace <notifications@prateeq.in>',
      to: client.recipient,
      subject: `Change Order Submitted: ${params.changeOrderNumber} (${params.companyName})`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #f59e0b; border-radius: 12px; padding: 24px;">
              <h2 style="color: #f59e0b; margin-top: 0; font-size: 20px;">Phase 2 Change Order Requested</h2>
              <div style="background: #0f172a; border-radius: 8px; padding: 16px; margin: 16px 0; border: 1px solid #334155;">
                <p style="margin: 4px 0;"><strong>Change Order:</strong> <span style="color: #f59e0b;">${escapeHtml(params.changeOrderNumber)}</span></p>
                <p style="margin: 4px 0;"><strong>Scope Code:</strong> ${escapeHtml(params.scopeCode)}</p>
                <p style="margin: 4px 0;"><strong>Company:</strong> ${escapeHtml(params.companyName)}</p>
                <p style="margin: 4px 0;"><strong>Client Email:</strong> ${escapeHtml(params.clientEmail)}</p>
                <p style="margin: 4px 0;"><strong>Added Features:</strong> ${escapeHtml(params.addedFeatures.join(', ') || 'None')}</p>
                <p style="margin: 4px 0;"><strong>Removed Features:</strong> ${escapeHtml(params.removedFeatures.join(', ') || 'None')}</p>
                <p style="margin: 4px 0;"><strong>Price Delta:</strong> +₹${Number(params.priceDeltaINR || 0).toLocaleString('en-IN')} / +$${Number(params.priceDeltaUSD || 0).toLocaleString('en-US')}</p>
              </div>
            </div>
          </body>
        </html>
      `,
    });
    return !error;
  } catch (err) {
    console.warn('sendAdminChangeOrderNotification warning:', err);
    return false;
  }
}

export interface AdminOnboardingCompleteParams {
  scopeCode: string;
  companyName: string;
  clientEmail: string;
  checklistSummary: string;
}

/**
 * Sends a notification when a client completes 100% of their post-deposit onboarding checklist.
 */
export async function sendAdminOnboardingCompletedNotification(
  params: AdminOnboardingCompleteParams
): Promise<boolean> {
  const client = getResendClient();
  if (!client) return false;

  try {
    const { error } = await client.resend.emails.send({
      from: 'Prateeq Studio Workspace <notifications@prateeq.in>',
      to: client.recipient,
      subject: `Onboarding Checklist 100% Complete: ${params.companyName} (${params.scopeCode})`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #34d399; border-radius: 12px; padding: 24px;">
              <h2 style="color: #34d399; margin-top: 0; font-size: 20px;">Client Completed All Onboarding Prerequisites</h2>
              <div style="background: #0f172a; border-radius: 8px; padding: 16px; margin: 16px 0; border: 1px solid #334155;">
                <p style="margin: 4px 0;"><strong>Scope Code:</strong> ${escapeHtml(params.scopeCode)}</p>
                <p style="margin: 4px 0;"><strong>Company:</strong> ${escapeHtml(params.companyName)}</p>
                <p style="margin: 4px 0;"><strong>Client Email:</strong> ${escapeHtml(params.clientEmail)}</p>
                <p style="margin: 8px 0 4px;"><strong>Submitted Checklist & Links:</strong></p>
                <pre style="white-space: pre-wrap; color: #cbd5e1; font-size: 12px;">${escapeHtml(params.checklistSummary)}</pre>
              </div>
              <div style="text-align: center; margin-top: 20px;">
                <a href="https://prateeq.in/admin?tab=clients" style="display: inline-block; background: #34d399; color: #0f172a; padding: 10px 20px; font-weight: 700; border-radius: 6px; text-decoration: none; font-size: 14px;">Open Client Scope</a>
              </div>
            </div>
          </body>
        </html>
      `,
    });
    return !error;
  } catch (err) {
    console.warn('sendAdminOnboardingCompletedNotification warning:', err);
    return false;
  }
}

export interface RetrieverSubscriptionAlertParams {
  subscriberEmail: string;
  subscriberName?: string;
  planTier: string;
  amountFormatted: string;
  subscriptionId: string;
  paymentId?: string;
  tenantId: string;
  monthlyTokenLimit: number;
}

/**
 * Sends both an Owner Alert and a Subscriber Receipt + Workspace Onboarding email
 * when a Retriever SaaS subscription is purchased or renewed via Razorpay.
 */
export async function sendRetrieverSubscriptionNotifications(
  params: RetrieverSubscriptionAlertParams
): Promise<{ adminSent: boolean; subscriberSent: boolean }> {
  const client = getResendClient();
  if (!client) return { adminSent: false, subscriberSent: false };

  const tierLabel = (params.planTier || 'starter').toUpperCase();
  const displayName = params.subscriberName || params.subscriberEmail.split('@')[0];
  const tokenQuotaFormatted = Number(params.monthlyTokenLimit || 250000).toLocaleString('en-US');

  let adminSent = false;
  let subscriberSent = false;

  try {
    const { error: adminErr } = await client.resend.emails.send({
      from: 'Prateeq Studio Workspace <notifications@prateeq.in>',
      to: client.recipient,
      subject: `[Retriever SaaS] ${tierLabel} Subscription Activated: ${params.subscriberEmail} (${params.amountFormatted}/mo)`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #38bdf8; border-radius: 12px; padding: 24px;">
              <h2 style="color: #38bdf8; margin-top: 0; font-size: 20px;">Retriever SaaS Subscription Active</h2>
              <p style="color: #94a3b8; font-size: 14px;">A subscriber has activated or renewed a Retriever AI RAG Engine subscription.</p>
              <div style="background: #0f172a; border-radius: 8px; padding: 16px; margin: 16px 0; border: 1px solid #334155;">
                <p style="margin: 4px 0;"><strong>Subscriber:</strong> ${escapeHtml(displayName)} (${escapeHtml(params.subscriberEmail)})</p>
                <p style="margin: 4px 0;"><strong>Plan Tier:</strong> <span style="color: #38bdf8; font-weight: 700;">${escapeHtml(tierLabel)}</span> (${escapeHtml(params.amountFormatted)}/mo)</p>
                <p style="margin: 4px 0;"><strong>Token Quota:</strong> ${escapeHtml(tokenQuotaFormatted)} tokens/mo</p>
                <p style="margin: 4px 0;"><strong>Tenant ID:</strong> <code>${escapeHtml(params.tenantId)}</code></p>
                <p style="margin: 4px 0;"><strong>Subscription ID:</strong> <code>${escapeHtml(params.subscriptionId)}</code></p>
                ${params.paymentId ? `<p style="margin: 4px 0;"><strong>Payment ID:</strong> <code>${escapeHtml(params.paymentId)}</code></p>` : ''}
              </div>
              <a href="https://prateeq.in/admin" style="display: inline-block; background: #38bdf8; color: #0f172a; font-weight: 700; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-size: 14px;">Open Admin Control Center →</a>
            </div>
          </body>
        </html>
      `,
    });
    adminSent = !adminErr;
  } catch (err) {
    console.warn('sendRetrieverSubscriptionNotifications (admin) warning:', err);
  }

  if (params.subscriberEmail && params.subscriberEmail.includes('@')) {
    try {
      const { error: subErr } = await client.resend.emails.send({
        from: 'Retriever AI by Prateeq <notifications@prateeq.in>',
        to: params.subscriberEmail,
        subject: `Your Retriever ${tierLabel} Workspace is Live (${params.amountFormatted}/mo Receipt)`,
        html: `
          <!DOCTYPE html>
          <html>
            <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
              <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #34d399; border-radius: 12px; padding: 24px;">
                <h2 style="color: #34d399; margin-top: 0; font-size: 20px;">Welcome to Retriever ${escapeHtml(tierLabel)}</h2>
                <p style="color: #cbd5e1; font-size: 14px;">Hi ${escapeHtml(displayName)}, your Retriever AI RAG subscription has been verified and your isolated pgvector tenant workspace is active.</p>
                <div style="background: #0f172a; border-radius: 8px; padding: 16px; margin: 16px 0; border: 1px solid #334155;">
                  <p style="margin: 4px 0;"><strong>Active Plan:</strong> <span style="color: #34d399; font-weight: 700;">Retriever ${escapeHtml(tierLabel)}</span> (${escapeHtml(params.amountFormatted)}/month)</p>
                  <p style="margin: 4px 0;"><strong>Monthly Token Quota:</strong> ${escapeHtml(tokenQuotaFormatted)} tokens/mo</p>
                  <p style="margin: 4px 0;"><strong>Workspace Tenant ID:</strong> <code>${escapeHtml(params.tenantId)}</code></p>
                  <p style="margin: 4px 0;"><strong>Subscription Reference:</strong> <code>${escapeHtml(params.subscriptionId)}</code></p>
                  ${params.paymentId ? `<p style="margin: 4px 0;"><strong>Payment Reference:</strong> <code>${escapeHtml(params.paymentId)}</code></p>` : ''}
                </div>
                <p style="color: #94a3b8; font-size: 13px; margin-bottom: 16px;">You can upload documents, configure hybrid search &amp; system prompts, and copy your 1-line embed widget directly in the RAG App Studio:</p>
                <a href="https://prateeq.in/rag/app" style="display: inline-block; background: #34d399; color: #0f172a; font-weight: 700; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-size: 14px;">Open Retriever App Studio →</a>
              </div>
            </body>
          </html>
        `,
      });
      subscriberSent = !subErr;
    } catch (err) {
      console.warn('sendRetrieverSubscriptionNotifications (subscriber) warning:', err);
    }
  }

  return { adminSent, subscriberSent };
}

export interface ClientMilestoneAlertParams {
  clientEmail: string;
  clientName?: string;
  companyName: string;
  scopeCode: string;
  previousStage?: string;
  newStage: string;
  stagingUrl?: string;
  productionUrl?: string;
  githubRepo?: string;
  customNotes?: string;
}

/**
 * Sends an email notification to the client when the operator advances the project delivery stage.
 */
export async function sendClientMilestoneStageAdvancedNotification(
  params: ClientMilestoneAlertParams
): Promise<boolean> {
  const client = getResendClient();
  if (!client || !params.clientEmail || !params.clientEmail.includes('@')) {
    return false;
  }

  const stage = (params.newStage || '').toLowerCase();
  const companyEscaped = escapeHtml(params.companyName);
  const codeEscaped = escapeHtml(params.scopeCode);
  const nameEscaped = escapeHtml(params.clientName || 'Partner');

  let stageTitle = 'Milestone Updated';
  let badgeText = 'MILESTONE UPDATE';
  let badgeColor = '#a78bfa';
  let subject = `Project Milestone Update — ${params.companyName} (${params.scopeCode})`;
  let headline = `Your Project Stage Has Been Updated`;
  let stageDescription = `Your project milestone has progressed to ${escapeHtml(params.newStage.toUpperCase())}.`;
  const workspaceStageUrl = buildDashboardUrl('updates', params.scopeCode);
  let primaryCtaUrl = workspaceStageUrl;
  let primaryCtaText = 'Open Client Workspace →';

  if (stage === 'engineering') {
    stageTitle = 'Active Engineering Sprint';
    badgeText = 'SPRINT ACTIVE';
    badgeColor = '#38bdf8';
    subject = `Engineering Sprint Started — ${params.companyName} (${params.scopeCode})`;
    headline = `Engineering Sprint Commenced`;
    stageDescription = `The technical blueprint has been locked, and active engineering has begun! Architecture scaffolding, data models, and core feature logic are actively being built.`;
    primaryCtaText = 'Track Sprint in Workspace →';
  } else if (stage === 'staging') {
    stageTitle = 'Staging Preview Ready';
    badgeText = 'READY FOR CLIENT REVIEW';
    badgeColor = '#f59e0b';
    subject = `Staging Preview Ready for Review — ${params.companyName} (${params.scopeCode})`;
    headline = `Staging Build Ready for Review`;
    stageDescription = `Your application has been deployed to the isolated staging environment. You can now test live feature interactions, inspect UI responsiveness across mobile & desktop, and submit sign-off.`;
    if (params.stagingUrl) {
      primaryCtaUrl = params.stagingUrl;
      primaryCtaText = 'Open Live Staging Preview →';
    }
  } else if (stage === 'live') {
    stageTitle = 'Production Live';
    badgeText = 'PRODUCTION LIVE';
    badgeColor = '#10b981';
    subject = `Production Deployment Live — ${params.companyName} (${params.scopeCode})`;
    headline = `Your Application is Officially Live!`;
    stageDescription = `Congratulations! All sprint milestones, DNS configurations, and SSL certifications have been completed. Your application is officially deployed and live in production.`;
    if (params.productionUrl) {
      primaryCtaUrl = params.productionUrl;
      primaryCtaText = 'Visit Live Production Website →';
    }
  }

  const deliverablesHtml: string[] = [];
  if (params.stagingUrl) {
    const safeUrl = sanitizeUrl(params.stagingUrl);
    deliverablesHtml.push(
      `<p style="margin: 4px 0;"><strong>Staging URL:</strong> <a href="${safeUrl}" style="color: #38bdf8; text-decoration: underline;" target="_blank" rel="noopener">${safeUrl}</a></p>`
    );
  }
  if (params.productionUrl) {
    const safeUrl = sanitizeUrl(params.productionUrl);
    deliverablesHtml.push(
      `<p style="margin: 4px 0;"><strong>Production URL:</strong> <a href="${safeUrl}" style="color: #10b981; text-decoration: underline;" target="_blank" rel="noopener">${safeUrl}</a></p>`
    );
  }
  if (params.githubRepo) {
    const safeUrl = sanitizeUrl(params.githubRepo);
    deliverablesHtml.push(
      `<p style="margin: 4px 0;"><strong>Repository:</strong> <a href="${safeUrl}" style="color: #cbd5e1; text-decoration: underline;" target="_blank" rel="noopener">${safeUrl}</a></p>`
    );
  }

  try {
    const { error } = await client.resend.emails.send({
      from: 'Prateeq Studio Workspace <notifications@prateeq.in>',
      to: params.clientEmail,
      subject,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px; margin: 0;">
            <div style="max-width: 580px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 28px; box-shadow: 0 10px 30px rgba(0,0,0,0.35);">
              <div style="display: inline-block; background: rgba(255,255,255,0.06); border: 1px solid ${badgeColor}; color: ${badgeColor}; padding: 4px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; margin-bottom: 12px;">
                ${badgeText}
              </div>
              <h2 style="color: #f8fafc; margin-top: 0; font-size: 22px; font-weight: 700;">${headline}</h2>
              <p style="color: #cbd5e1; font-size: 14px; line-height: 1.6;">
                Hi ${nameEscaped}, we have an exciting update on your project with Prateeq Studio.
              </p>
              
              <div style="background: #0f172a; border-radius: 8px; padding: 18px; margin: 20px 0; border: 1px solid #334155;">
                <p style="margin: 4px 0;"><strong>Project:</strong> ${companyEscaped}</p>
                <p style="margin: 4px 0;"><strong>Scope Reference:</strong> <span style="color: #38bdf8; font-weight: 600;">${codeEscaped}</span></p>
                <p style="margin: 4px 0;"><strong>Current Stage:</strong> <span style="color: ${badgeColor}; font-weight: 700;">${escapeHtml(stageTitle)}</span></p>
                <div style="margin-top: 12px; padding-top: 12px; border-top: 1px solid rgba(255,255,255,0.08); color: #cbd5e1; font-size: 13px; line-height: 1.5;">
                  ${stageDescription}
                </div>
                ${deliverablesHtml.length > 0 ? `
                  <div style="margin-top: 12px; padding-top: 12px; border-top: 1px solid rgba(255,255,255,0.08); font-size: 13px;">
                    ${deliverablesHtml.join('')}
                  </div>
                ` : ''}
              </div>

              ${params.customNotes ? `
                <div style="background: rgba(56, 189, 248, 0.05); border-left: 3px solid #38bdf8; padding: 12px 16px; margin: 16px 0; border-radius: 4px;">
                  <p style="color: #94a3b8; font-size: 12px; margin: 0 0 4px; text-transform: uppercase; font-weight: 600;">Note from Prateek</p>
                  <p style="color: #f8fafc; font-size: 13px; margin: 0; line-height: 1.5;">${escapeHtml(params.customNotes)}</p>
                </div>
              ` : ''}

              <div style="text-align: center; margin: 28px 0 10px;">
                <a href="${escapeHtml(primaryCtaUrl)}" style="display: inline-block; background: ${badgeColor}; color: #0f172a; padding: 12px 24px; font-weight: 700; border-radius: 8px; text-decoration: none; font-size: 14px; box-shadow: 0 4px 14px rgba(0,0,0,0.25);">
                  ${escapeHtml(primaryCtaText)}
                </a>
              </div>

              ${primaryCtaUrl !== workspaceStageUrl ? `
                <div style="text-align: center; margin-top: 10px;">
                  <a href="${escapeHtml(workspaceStageUrl)}" style="color: #94a3b8; font-size: 12px; text-decoration: underline;">
                    Manage Scope & Invoices in Client Workspace →
                  </a>
                </div>
              ` : ''}
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.error('sendClientMilestoneStageAdvancedNotification error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('sendClientMilestoneStageAdvancedNotification exception:', err);
    return false;
  }
}

export interface ClientChangeOrderAlertParams {
  clientEmail: string;
  clientName?: string;
  companyName: string;
  scopeCode: string;
  changeOrderNumber: string;
  action: 'approve' | 'reject' | 'mark_paid';
  addedFeatures?: string[];
  removedFeatures?: string[];
  priceDeltaINR?: number;
  priceDeltaUSD?: number;
  invoiceNumber?: string;
  invoiceId?: string;
}

/**
 * Sends an email notification to the client when their Phase 2 Change Order is approved, rejected, or marked paid.
 */
export async function sendClientChangeOrderUpdateNotification(
  params: ClientChangeOrderAlertParams
): Promise<boolean> {
  const client = getResendClient();
  if (!client || !params.clientEmail || !params.clientEmail.includes('@')) {
    return false;
  }

  const coNumberEscaped = escapeHtml(params.changeOrderNumber);
  const companyEscaped = escapeHtml(params.companyName);
  const codeEscaped = escapeHtml(params.scopeCode);
  const nameEscaped = escapeHtml(params.clientName || 'Partner');

  const addedStr = (params.addedFeatures && params.addedFeatures.length > 0)
    ? params.addedFeatures.join(', ')
    : 'None';
  const removedStr = (params.removedFeatures && params.removedFeatures.length > 0)
    ? params.removedFeatures.join(', ')
    : 'None';

  const deltaFormatted = `+₹${Number(params.priceDeltaINR || 0).toLocaleString('en-IN')} / +$${Number(params.priceDeltaUSD || 0).toLocaleString('en-US')}`;

  let badgeText = 'CHANGE ORDER APPROVED';
  let badgeColor = '#10b981';
  let subject = `Change Order Approved: ${params.changeOrderNumber} — ${params.companyName}`;
  let headline = `Change Order Approved & Scheduled`;
  let description = `Prateek has approved your change order request. The scope adjustments have been merged into the engineering roadmap.`;

  if (params.action === 'reject') {
    badgeText = 'CHANGE ORDER DECLINED';
    badgeColor = '#ef4444';
    subject = `Change Order Update: ${params.changeOrderNumber} — ${params.companyName}`;
    headline = `Change Order Declined / Cancelled`;
    description = `Your change order request has been reviewed and declined or held for discussion. Any associated pending milestone invoice has been cancelled with zero balance due.`;
  } else if (params.action === 'mark_paid') {
    badgeText = 'CHANGE ORDER SETTLED & MERGED';
    badgeColor = '#38bdf8';
    subject = `Change Order Settled: ${params.changeOrderNumber} — ${params.companyName}`;
    headline = `Change Order Payment Confirmed`;
    description = `Payment for this change order has been received and verified. The requested feature additions are now officially part of your project deliverable scope.`;
  }

  try {
    const { error } = await client.resend.emails.send({
      from: 'Prateeq Studio Workspace <notifications@prateeq.in>',
      to: params.clientEmail,
      subject,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px; margin: 0;">
            <div style="max-width: 580px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 28px; box-shadow: 0 10px 30px rgba(0,0,0,0.35);">
              <div style="display: inline-block; background: rgba(255,255,255,0.06); border: 1px solid ${badgeColor}; color: ${badgeColor}; padding: 4px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; margin-bottom: 12px;">
                ${badgeText}
              </div>
              <h2 style="color: #f8fafc; margin-top: 0; font-size: 22px; font-weight: 700;">${headline}</h2>
              <p style="color: #cbd5e1; font-size: 14px; line-height: 1.6;">
                Hi ${nameEscaped}, here is an update on your change order request for <strong>${companyEscaped}</strong>.
              </p>

              <div style="background: #0f172a; border-radius: 8px; padding: 18px; margin: 20px 0; border: 1px solid #334155;">
                <p style="margin: 4px 0;"><strong>Change Order:</strong> <span style="color: #38bdf8; font-weight: 700;">${coNumberEscaped}</span></p>
                <p style="margin: 4px 0;"><strong>Project Scope:</strong> ${codeEscaped}</p>
                <p style="margin: 4px 0;"><strong>Added Features:</strong> <span style="color: #34d399;">${escapeHtml(addedStr)}</span></p>
                ${removedStr !== 'None' ? `<p style="margin: 4px 0;"><strong>Removed Features:</strong> <span style="color: #f87171;">${escapeHtml(removedStr)}</span></p>` : ''}
                <p style="margin: 4px 0;"><strong>Valuation Adjustment:</strong> ${deltaFormatted}</p>
                <div style="margin-top: 12px; padding-top: 12px; border-top: 1px solid rgba(255,255,255,0.08); color: #cbd5e1; font-size: 13px; line-height: 1.5;">
                  ${description}
                </div>
              </div>

              ${params.action === 'approve' && (Number(params.priceDeltaINR || 0) > 0 || Number(params.priceDeltaUSD || 0) > 0) ? `
                <p style="color: #94a3b8; font-size: 13px; line-height: 1.5;">
                  A supplementary milestone invoice is now available in your Client Workspace ledger for online settlement.
                </p>
              ` : ''}

              <div style="text-align: center; margin: 24px 0 10px;">
                <a href="${escapeHtml(buildDashboardUrl(params.action === 'approve' ? 'invoices' : 'scopes', params.scopeCode))}" style="display: inline-block; background: ${badgeColor}; color: #0f172a; padding: 12px 24px; font-weight: 700; border-radius: 8px; text-decoration: none; font-size: 14px;">
                  Open Client Workspace →
                </a>
              </div>
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.error('sendClientChangeOrderUpdateNotification error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('sendClientChangeOrderUpdateNotification exception:', err);
    return false;
  }
}

export interface FinalBalanceAlertParams {
  clientEmail: string;
  clientName?: string;
  companyName: string;
  scopeCode: string;
  invoiceNumber: string;
  amount: number;
  currency: string;
  paymentId?: string;
  productionUrl?: string;
  githubRepo?: string;
  figmaUrl?: string;
  maintenancePlan?: string;
}

/**
 * Sends the official 100% Zero-Balance Clearance & Final Handover receipt to the client,
 * and notifies the operator to finalize handover deliverables.
 */
export async function sendFinalBalanceSettlementNotifications(
  params: FinalBalanceAlertParams
): Promise<{ adminSent: boolean; clientSent: boolean }> {
  const client = getResendClient();
  if (!client) return { adminSent: false, clientSent: false };

  const formattedAmount =
    params.currency?.toUpperCase() === 'USD'
      ? `$${Number(params.amount || 0).toLocaleString('en-US')}`
      : `₹${Number(params.amount || 0).toLocaleString('en-IN')}`;

  const companyEscaped = escapeHtml(params.companyName);
  const codeEscaped = escapeHtml(params.scopeCode);
  const invEscaped = escapeHtml(params.invoiceNumber);
  const paymentIdEscaped = escapeHtml(params.paymentId || 'Verified via Razorpay');
  const nameEscaped = escapeHtml(params.clientName || 'Partner');
  const clientEmailEscaped = escapeHtml(params.clientEmail);
  const planEscaped = escapeHtml(params.maintenancePlan || 'Standard Launch Warranty (30 Days)');

  let adminSent = false;
  let clientSent = false;

  // 1. Admin Handover Checklist Alert
  try {
    const { error: adminErr } = await client.resend.emails.send({
      from: 'Prateeq Studio Billing <notifications@prateeq.in>',
      to: client.recipient,
      subject: `Full Balance Settled: ${params.companyName} (${params.scopeCode}) — Handover Due`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px; margin: 0;">
            <div style="max-width: 580px; margin: 0 auto; background: #1e293b; border: 1px solid #10b981; border-radius: 12px; padding: 28px;">
              <div style="display: inline-block; background: rgba(16, 185, 129, 0.1); border: 1px solid #10b981; color: #10b981; padding: 4px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; text-transform: uppercase; margin-bottom: 12px;">
                100% REVENUE CAPTURED
              </div>
              <h2 style="color: #10b981; margin-top: 0; font-size: 22px;">Final Balance Captured &amp; Settled</h2>
              <div style="background: #0f172a; border-radius: 8px; padding: 18px; margin: 16px 0; border: 1px solid #334155;">
                <p style="margin: 4px 0;"><strong>Company:</strong> ${companyEscaped}</p>
                <p style="margin: 4px 0;"><strong>Scope Reference:</strong> ${codeEscaped}</p>
                <p style="margin: 4px 0;"><strong>Invoice Reference:</strong> ${invEscaped}</p>
                <p style="margin: 4px 0;"><strong>Balance Settled:</strong> <span style="color: #10b981; font-weight: 700;">${formattedAmount}</span></p>
                <p style="margin: 4px 0;"><strong>Client Email:</strong> <a href="mailto:${clientEmailEscaped}" style="color: #38bdf8;">${clientEmailEscaped}</a></p>
                <p style="margin: 4px 0;"><strong>Razorpay Payment ID:</strong> <code>${paymentIdEscaped}</code></p>
                <p style="margin: 4px 0;"><strong>Maintenance Plan:</strong> ${planEscaped}</p>
              </div>

              <div style="background: rgba(16, 185, 129, 0.05); border: 1px dashed #10b981; border-radius: 8px; padding: 16px; margin: 16px 0;">
                <h4 style="color: #34d399; margin: 0 0 8px; font-size: 14px; text-transform: uppercase;">Final Handover Action Items</h4>
                <ul style="margin: 0; padding-left: 20px; color: #cbd5e1; font-size: 13px; line-height: 1.6;">
                  <li>Transfer full admin permissions to GitHub repository</li>
                  <li>Confirm custom domain DNS records and SSL certificates</li>
                  <li>Provide client with production credentials &amp; API keys</li>
                  <li>Archive staging build &amp; log sign-off receipt</li>
                </ul>
              </div>

              <div style="text-align: center; margin-top: 20px;">
                <a href="https://prateeq.in/admin" style="display: inline-block; background: #10b981; color: #0f172a; padding: 12px 24px; font-weight: 700; border-radius: 8px; text-decoration: none; font-size: 14px;">
                  Open Admin Control Center →
                </a>
              </div>
            </div>
          </body>
        </html>
      `,
    });
    adminSent = !adminErr;
  } catch (err) {
    console.warn('sendFinalBalanceSettlementNotifications (admin) error:', err);
  }

  // 2. Client 100% Zero-Balance Clearance & IP Transfer Receipt
  if (params.clientEmail && params.clientEmail.includes('@')) {
    const deliverablesList: string[] = [];
    if (params.productionUrl) {
      const safeUrl = sanitizeUrl(params.productionUrl);
      deliverablesList.push(`<li><strong>Live Website:</strong> <a href="${safeUrl}" style="color: #10b981; text-decoration: underline;" target="_blank" rel="noopener">${safeUrl}</a></li>`);
    }
    if (params.githubRepo) {
      const safeUrl = sanitizeUrl(params.githubRepo);
      deliverablesList.push(`<li><strong>Source Code Repository:</strong> <a href="${safeUrl}" style="color: #38bdf8; text-decoration: underline;" target="_blank" rel="noopener">${safeUrl}</a></li>`);
    }
    if (params.figmaUrl) {
      const safeUrl = sanitizeUrl(params.figmaUrl);
      deliverablesList.push(`<li><strong>Design System &amp; Figma Specs:</strong> <a href="${safeUrl}" style="color: #a78bfa; text-decoration: underline;" target="_blank" rel="noopener">${safeUrl}</a></li>`);
    }

    try {
      const { error: clientErr } = await client.resend.emails.send({
        from: 'Prateeq Studio <notifications@prateeq.in>',
        to: params.clientEmail,
        subject: `Project Fully Settled & Handover Complete — ${params.companyName} (${params.scopeCode})`,
        html: `
          <!DOCTYPE html>
          <html>
            <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px; margin: 0;">
              <div style="max-width: 580px; margin: 0 auto; background: #1e293b; border: 1px solid #10b981; border-radius: 12px; padding: 28px; box-shadow: 0 10px 30px rgba(0,0,0,0.35);">
                <div style="display: inline-block; background: rgba(16, 185, 129, 0.1); border: 1px solid #10b981; color: #10b981; padding: 4px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; text-transform: uppercase; margin-bottom: 12px;">
                  100% PAID — ZERO-BALANCE CLEARANCE
                </div>
                <h2 style="color: #10b981; margin-top: 0; font-size: 22px;">Project Settled &amp; Handover Complete</h2>
                <p style="color: #cbd5e1; font-size: 14px; line-height: 1.6;">
                  Hi ${nameEscaped}, thank you! Your final balance payment of <strong>${formattedAmount}</strong> has been received and verified. With this settlement, <strong>${companyEscaped}</strong> holds official <strong>Zero-Balance Commercial Clearance</strong> on Scope <strong>#${codeEscaped}</strong>.
                </p>

                <div style="background: #0f172a; border-radius: 8px; padding: 18px; margin: 20px 0; border: 1px solid #334155;">
                  <p style="margin: 4px 0;"><strong>Project:</strong> ${companyEscaped}</p>
                  <p style="margin: 4px 0;"><strong>Scope Reference:</strong> ${codeEscaped}</p>
                  <p style="margin: 4px 0;"><strong>Settlement Invoice:</strong> ${invEscaped}</p>
                  <p style="margin: 4px 0;"><strong>Final Amount Settled:</strong> <span style="color: #10b981; font-weight: 700;">${formattedAmount}</span></p>
                  <p style="margin: 4px 0;"><strong>Outstanding Balance:</strong> <span style="color: #10b981; font-weight: 700;">$0.00 / ₹0.00 (Zero Balance)</span></p>
                  <p style="margin: 4px 0;"><strong>Transaction Reference:</strong> <code>${paymentIdEscaped}</code></p>
                </div>

                <div style="background: rgba(16, 185, 129, 0.05); border-left: 3px solid #10b981; padding: 14px 16px; margin: 18px 0; border-radius: 4px;">
                  <strong style="color: #34d399; font-size: 13px; text-transform: uppercase;">Commercial Intellectual Property Clearance</strong>
                  <p style="color: #cbd5e1; font-size: 13px; margin: 6px 0 0; line-height: 1.5;">
                    In accordance with our Master Services Agreement, full intellectual property and source code copyright for custom bespoke assets is hereby released to <strong>${companyEscaped}</strong>.
                  </p>
                </div>

                ${deliverablesList.length > 0 ? `
                  <div style="margin: 18px 0;">
                    <p style="color: #94a3b8; font-size: 13px; font-weight: 600; text-transform: uppercase; margin-bottom: 8px;">Handover Deliverables</p>
                    <ul style="margin: 0; padding-left: 20px; color: #cbd5e1; font-size: 13px; line-height: 1.6;">
                      ${deliverablesList.join('')}
                    </ul>
                  </div>
                ` : ''}

                <div style="background: #0f172a; border-radius: 8px; padding: 14px 16px; margin: 18px 0; border: 1px solid #334155;">
                  <strong style="color: #38bdf8; font-size: 13px;">Maintenance &amp; Ongoing Support</strong>
                  <p style="color: #94a3b8; font-size: 13px; margin: 4px 0 0; line-height: 1.5;">
                    Active Plan: <span style="color: #f8fafc; font-weight: 600;">${planEscaped}</span>. You can manage maintenance tickets, change requests, and PDF invoices anytime directly in your workspace.
                  </p>
                </div>

                <div style="text-align: center; margin: 28px 0 10px;">
                  <a href="https://prateeq.in/dashboard" style="display: inline-block; background: #10b981; color: #0f172a; padding: 12px 24px; font-weight: 700; border-radius: 8px; text-decoration: none; font-size: 14px;">
                    Open Client Workspace &amp; Ledger →
                  </a>
                </div>
              </div>
            </body>
          </html>
        `,
      });
      clientSent = !clientErr;
    } catch (err) {
      console.warn('sendFinalBalanceSettlementNotifications (client) error:', err);
    }
  }

  return { adminSent, clientSent };
}

export interface HotLeadAlertParams {
  sessionId: string;
  scopeCode?: string;
  userQuery: string;
  assistantSummary?: string;
  totalINR: number;
  totalUSD: number;
  engine: string;
  featureCount: number;
  featureLabels: string[];
  turnIndex: number;
  visitorCountry?: string;
  userEmail?: string | null;
  isEscrow?: boolean;
  reasoning?: string;
}

/**
 * Sends an instant high-priority executive alert email to Prateek when a hot scoping lead or escrow escalation occurs.
 */
export async function sendHotLeadAlertNotification(params: HotLeadAlertParams): Promise<boolean> {
  const client = getResendClient();
  if (!client) {
    console.warn('Skipping sendHotLeadAlertNotification: RESEND_API_KEY not configured.');
    return false;
  }

  const queryEscaped = escapeHtml(params.userQuery || 'N/A');
  const engineEscaped = escapeHtml(params.engine.toUpperCase() || 'CUSTOM');
  const countryEscaped = escapeHtml(params.visitorCountry || 'Global / Unknown');
  const scopeCodeEscaped = escapeHtml(params.scopeCode || 'DRAFT');
  const userEmailEscaped = params.userEmail ? escapeHtml(params.userEmail) : 'Anonymous Visitor';
  const featuresEscaped = params.featureLabels
    .map(
      (f) =>
        `<span style="display: inline-block; background: #334155; color: #38bdf8; padding: 2px 8px; border-radius: 4px; font-size: 11px; margin: 2px 4px 2px 0;">${escapeHtml(f)}</span>`
    )
    .join('');
  const quoteFormatted = `$${params.totalUSD.toLocaleString('en-US')} / ₹${params.totalINR.toLocaleString('en-IN')}`;

  const subject = params.isEscrow
    ? `ESCROW ESCALATION: Bespoke/Physical Inquiry (${countryEscaped})`
    : `HOT SCOPING LEAD: ${quoteFormatted} [${engineEscaped}] (${countryEscaped})`;

  const adminUrl = 'https://prateeq.in/admin';

  try {
    const { error } = await client.resend.emails.send({
      from: 'Prateeq Studio Scoping <notifications@prateeq.in>',
      to: client.recipient,
      subject,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 600px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px; box-shadow: 0 10px 30px rgba(0,0,0,0.3);">
              <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid #334155; padding-bottom: 14px; margin-bottom: 18px;">
                <h2 style="color: ${params.isEscrow ? '#f59e0b' : '#38bdf8'}; margin: 0; font-size: 20px;">
                  ${params.isEscrow ? 'Executive Escrow Escalation' : 'High-Value Scoping Prospect'}
                </h2>
                <span style="background: ${params.isEscrow ? 'rgba(245, 158, 11, 0.2)' : 'rgba(56, 189, 248, 0.2)'}; color: ${params.isEscrow ? '#fbbf24' : '#38bdf8'}; border: 1px solid ${params.isEscrow ? '#f59e0b' : '#38bdf8'}; border-radius: 6px; padding: 4px 10px; font-size: 12px; font-weight: 700;">
                  Turn ${params.turnIndex}
                </span>
              </div>

              <div style="background: #0f172a; border-radius: 8px; padding: 16px; margin-bottom: 18px; border: 1px solid #334155;">
                <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
                  <span style="color: #94a3b8; font-size: 13px;">Estimated Investment:</span>
                  <strong style="color: #4ade80; font-size: 15px;">${quoteFormatted}</strong>
                </div>
                <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
                  <span style="color: #94a3b8; font-size: 13px;">Target Engine:</span>
                  <span style="color: #f8fafc; font-size: 13px; font-weight: 600;">${engineEscaped} Core</span>
                </div>
                <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
                  <span style="color: #94a3b8; font-size: 13px;">Visitor Origin:</span>
                  <span style="color: #f8fafc; font-size: 13px;">${countryEscaped}</span>
                </div>
                <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
                  <span style="color: #94a3b8; font-size: 13px;">Prospect Identity:</span>
                  <span style="color: #38bdf8; font-size: 13px;">${userEmailEscaped}</span>
                </div>
                <div style="display: flex; justify-content: space-between;">
                  <span style="color: #94a3b8; font-size: 13px;">Scope Code:</span>
                  <code style="color: #cbd5e1; font-size: 12px;">${scopeCodeEscaped}</code>
                </div>
              </div>

              <div style="margin-bottom: 18px;">
                <strong style="color: #94a3b8; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; display: block; margin-bottom: 6px;">
                  Prospect Inquiry / Need:
                </strong>
                <div style="background: #0f172a; border-left: 3px solid #38bdf8; padding: 12px 14px; border-radius: 4px; font-size: 14px; color: #f1f5f9; line-height: 1.5; font-style: italic;">
                  &ldquo;${queryEscaped}&rdquo;
                </div>
              </div>

              ${
                params.featureLabels.length > 0
                  ? `
                <div style="margin-bottom: 20px;">
                  <strong style="color: #94a3b8; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; display: block; margin-bottom: 6px;">
                    Included Modules (${params.featureCount}):
                  </strong>
                  <div>${featuresEscaped}</div>
                </div>
              `
                  : ''
              }

              <div style="text-align: center; margin-top: 24px;">
                <a href="${adminUrl}" style="display: inline-block; background: #38bdf8; color: #0f172a; padding: 12px 24px; font-weight: 700; border-radius: 8px; text-decoration: none; font-size: 14px;">
                  Open Admin Command Center →
                </a>
              </div>
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.warn('sendHotLeadAlertNotification Resend error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendHotLeadAlertNotification network exception:', err);
    return false;
  }
}

export interface PlaygroundFulfillmentEmailParams {
  customerName: string;
  customerEmail: string;
  orderNumber: string;
  productTitle: string;
  productSlug: string;
  amount: number;
  currency: string;
  licenseKey: string;
  downloadSignedUrl: string;
  downloadToken: string;
  githubUsername?: string;
  githubRepoSource?: string;
}

/**
 * Sends digital goods fulfillment receipt with license key, 24h signed URL,
 * permanent tokenized re-download link, and statutory GST LUT export notice.
 */
export async function sendPlaygroundFulfillmentEmail(params: PlaygroundFulfillmentEmailParams): Promise<boolean> {
  const client = getResendClient();
  if (!client) {
    console.warn('Skipping sendPlaygroundFulfillmentEmail: RESEND_API_KEY not configured.');
    return false;
  }

  const nameEscaped = escapeHtml(params.customerName);
  const titleEscaped = escapeHtml(params.productTitle);
  const orderEscaped = escapeHtml(params.orderNumber);
  const licenseEscaped = escapeHtml(params.licenseKey);
  const currencyEscaped = escapeHtml(params.currency);
  const amountStr = `${currencyEscaped} ${params.amount.toLocaleString()}`;
  const signedUrlSanitized = sanitizeUrl(params.downloadSignedUrl);
  const magicLink = `https://prateeq.in/api/playground/download?token=${encodeURIComponent(params.downloadToken)}&order=${encodeURIComponent(params.orderNumber)}`;
  const magicLinkSanitized = sanitizeUrl(magicLink);

  const ghNotice = (params.githubUsername && params.githubRepoSource)
    ? `<div style="background: rgba(0, 230, 118, 0.08); border: 1px solid rgba(0, 230, 118, 0.25); border-radius: 8px; padding: 14px; margin: 16px 0; color: #f8fafc; font-size: 13px;">
         <strong style="color: #00e676;">✓ GitHub Collaborator Access:</strong> An invitation has been dispatched to GitHub <strong>@${escapeHtml(params.githubUsername)}</strong> for repository <code>${escapeHtml(params.githubRepoSource)}</code>. Check your notifications on GitHub to accept collaborator access.
       </div>`
    : '';

  try {
    const { error } = await client.resend.emails.send({
      from: 'Prateeq Studio Digital <orders@prateeq.in>',
      to: params.customerEmail,
      subject: `Your Digital Goods: ${params.productTitle} License & Download // Prateeq Studio`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, -apple-system, sans-serif; background: #08090c; color: #f8fafc; padding: 32px 16px; margin: 0;">
            <div style="max-width: 600px; margin: 0 auto; background: #12151d; border: 1px solid #232938; border-radius: 12px; padding: 28px; box-shadow: 0 16px 40px rgba(0,0,0,0.5);">
              
              <div style="border-bottom: 1px solid #232938; padding-bottom: 20px; margin-bottom: 20px;">
                <div style="color: #00e676; font-size: 12px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase;">PRATEEQ STUDIO // DIGITAL FULFILLMENT</div>
                <h1 style="color: #ffffff; font-size: 22px; margin: 8px 0 4px 0;">Order Confirmed & Delivered</h1>
                <div style="color: #94a3b8; font-size: 13px;">Order Number: <strong style="color: #f1f5f9; font-family: monospace;">${orderEscaped}</strong></div>
              </div>

              <p style="color: #cbd5e1; font-size: 14px; line-height: 1.6;">
                Hi ${nameEscaped},<br />
                Thank you for purchasing <strong>${titleEscaped}</strong>. Your commercial software license and production package are ready below.
              </p>

              <!-- License Key Display Box -->
              <div style="background: #090b10; border: 1px solid #283044; border-radius: 8px; padding: 18px; margin: 20px 0;">
                <div style="color: #94a3b8; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 6px;">Your Software License Key</div>
                <div style="color: #00e676; font-family: 'JetBrains Mono', monospace; font-size: 18px; font-weight: 700; letter-spacing: 0.04em;">${licenseEscaped}</div>
                <div style="color: #64748b; font-size: 11px; margin-top: 6px;">Perpetual Single-Developer Commercial License • Keep this key for updates</div>
              </div>

              <!-- Instant Download CTA Button -->
              <div style="text-align: center; margin: 24px 0;">
                <a href="${signedUrlSanitized}" style="display: inline-block; background: #00e676; color: #08090c; padding: 14px 28px; font-weight: 700; border-radius: 8px; text-decoration: none; font-size: 15px; box-shadow: 0 4px 16px rgba(0, 230, 118, 0.3);">
                  Download Release Package (.zip) &darr;
                </a>
                <div style="color: #64748b; font-size: 11px; margin-top: 8px;">Authenticated & quota-protected download link (10 downloads included). Use the lifetime magic link anytime.</div>
              </div>

              ${ghNotice}

              <!-- Lifetime Magic Re-download Link -->
              <div style="background: #181d28; border: 1px solid #283044; border-radius: 8px; padding: 14px; margin: 20px 0;">
                <strong style="color: #38bdf8; font-size: 13px;">Permanent Magic Re-download Link:</strong>
                <p style="color: #94a3b8; font-size: 12px; margin: 6px 0 10px 0; line-height: 1.5;">
                  Non-Google or guest buyer? Bookmark this private link to generate fresh signed downloads anytime up to your quota limit:
                </p>
                <div style="word-break: break-all;">
                  <a href="${magicLinkSanitized}" style="color: #38bdf8; font-family: monospace; font-size: 11px; text-decoration: underline;">
                    ${magicLinkSanitized}
                  </a>
                </div>
              </div>

              <!-- Itemized Receipt Summary -->
              <div style="border-top: 1px solid #232938; padding-top: 18px; margin-top: 24px;">
                <div style="color: #94a3b8; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 10px;">Itemized Receipt</div>
                <table style="width: 100%; font-size: 13px; color: #cbd5e1; border-collapse: collapse;">
                  <tr>
                    <td style="padding: 6px 0;">${titleEscaped} (Commercial Release)</td>
                    <td style="padding: 6px 0; text-align: right; font-weight: 600; color: #f8fafc;">${amountStr}</td>
                  </tr>
                  <tr style="border-top: 1px solid #1e2433;">
                    <td style="padding: 8px 0; font-weight: 700; color: #ffffff;">Total Settled</td>
                    <td style="padding: 8px 0; text-align: right; font-weight: 700; color: #00e676;">${amountStr}</td>
                  </tr>
                </table>
              </div>

              <!-- Statutory GST LUT Notice -->
              <div style="border-top: 1px solid #232938; padding-top: 16px; margin-top: 20px; font-size: 11px; color: #64748b; line-height: 1.5;">
                <strong style="color: #94a3b8;">Statutory Tax & Export Notice:</strong><br />
                Export of software services without payment of integrated tax (IGST) under Letter of Undertaking (LUT) in terms of Section 16(3)(a) of IGST Act, 2017.<br />
                Entity: Prateeq Studio • Prateek Sharma • New Delhi, India.<br />
                Need help or custom scoping? Reply directly to this email or visit <a href="https://prateeq.in/dashboard" style="color: #38bdf8; text-decoration: none;">prateeq.in/dashboard</a>.
              </div>

            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.warn('sendPlaygroundFulfillmentEmail Resend error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendPlaygroundFulfillmentEmail network exception:', err);
    return false;
  }
}




export interface ProjectMessageAlertParams {
  recipientRole: 'admin' | 'client';
  clientEmail: string;
  companyName: string;
  scopeCode: string;
  senderEmail: string;
  body: string;
}

/**
 * Notifies the other side of a project message thread. Admin messages alert
 * the client; client messages alert the admin inbox.
 */
export async function sendProjectMessageNotification(
  params: ProjectMessageAlertParams
): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return false;

  const adminRecipient = process.env.CONTACT_EMAIL_TO?.trim() || '3010prateeksharma@gmail.com';
  const to = params.recipientRole === 'admin' ? adminRecipient : params.clientEmail;
  if (!to) return false;

  const isAdminRecipient = params.recipientRole === 'admin';
  const company = escapeHtml(params.companyName || 'Client Project');
  const scope = escapeHtml(params.scopeCode);
  const sender = escapeHtml(params.senderEmail);
  const preview = escapeHtml(params.body.slice(0, 800));
  const subject = isAdminRecipient
    ? `New project message: ${params.companyName || params.scopeCode} (#${params.scopeCode})`
    : `Prateek replied in your workspace (#${params.scopeCode})`;
  const heading = isAdminRecipient ? 'New Client Message' : 'New Message from Prateek';
  const ctaLabel = isAdminRecipient ? 'Open Admin Inbox' : 'Open Client Dashboard';
  const ctaUrl = isAdminRecipient
    ? `https://prateeq.in/admin?tab=messages&scope=${encodeURIComponent(params.scopeCode)}`
    : buildDashboardUrl('messages', params.scopeCode);

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: 'Prateeq Studio Workspace <notifications@prateeq.in>',
      to,
      subject,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px;">
              <h2 style="color: #38bdf8; margin-top: 0; font-size: 20px;">${heading}</h2>
              <p style="color: #94a3b8; font-size: 14px; margin: 0 0 12px;">
                <strong style="color: #cbd5e1;">${company}</strong> · Scope #${scope}
              </p>
              <div style="background: #0f172a; border-radius: 8px; padding: 16px; margin: 16px 0; border: 1px solid #334155;">
                <p style="margin: 0 0 8px; color: #94a3b8; font-size: 12px; text-transform: uppercase;">From ${sender}</p>
                <p style="margin: 0; color: #f8fafc; font-size: 14px; line-height: 1.6; white-space: pre-wrap;">${preview}</p>
              </div>
              <div style="text-align: center; margin-top: 20px;">
                <a href="${ctaUrl}" style="display: inline-block; background: #38bdf8; color: #0f172a; padding: 10px 20px; font-weight: 700; border-radius: 6px; text-decoration: none; font-size: 14px;">${ctaLabel}</a>
              </div>
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.warn('sendProjectMessageNotification Resend error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendProjectMessageNotification exception:', err);
    return false;
  }
}

export interface WeeklyDigestProject {
  companyName: string;
  scopeCode: string;
  stage: string;
  updates: string[];
  nextStep?: string;
}

export interface ClientWeeklyDigestParams {
  clientEmail: string;
  clientName?: string;
  weekOf: string;
  projects: WeeklyDigestProject[];
}

/**
 * Sends the Friday written digest: a compact summary of what shipped, what is
 * next, and what needs client attention across active projects.
 */
export async function sendClientWeeklyDigestNotification(
  params: ClientWeeklyDigestParams
): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !params.clientEmail || !params.clientEmail.includes('@')) return false;
  if (params.projects.length === 0) return false;

  const name = escapeHtml(params.clientName || 'Partner');
  const weekOf = escapeHtml(params.weekOf);

  const projectBlocks = params.projects
    .map((project) => {
      const updates = project.updates.length
        ? project.updates.map((line) => `<li style="margin: 0 0 6px; color: #f8fafc;">${escapeHtml(line)}</li>`).join('')
        : '<li style="margin: 0; color: #94a3b8;">No new build log entries this week.</li>';
      const nextStep = project.nextStep
        ? `<p style="margin: 12px 0 0; color: #94a3b8; font-size: 13px;"><strong style="color: #cbd5e1;">Next:</strong> ${escapeHtml(project.nextStep)}</p>`
        : '';
      return `
        <div style="background: #0f172a; border-radius: 8px; padding: 16px; margin: 0 0 14px; border: 1px solid #334155;">
          <p style="margin: 0 0 2px; color: #38bdf8; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em;">
            ${escapeHtml(project.stage || 'In progress')}
          </p>
          <h3 style="margin: 0 0 10px; color: #f8fafc; font-size: 16px;">
            ${escapeHtml(project.companyName)} <span style="color: #94a3b8; font-weight: 400;">#${escapeHtml(project.scopeCode)}</span>
          </h3>
          <ul style="margin: 0; padding-left: 18px; font-size: 14px; line-height: 1.6;">${updates}</ul>
          ${nextStep}
        </div>
      `;
    })
    .join('');

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: 'Prateeq Studio Workspace <notifications@prateeq.in>',
      to: params.clientEmail,
      subject: `Friday build digest — week of ${params.weekOf}`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 600px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px;">
              <h2 style="color: #38bdf8; margin-top: 0; font-size: 20px;">Friday build digest</h2>
              <p style="color: #94a3b8; font-size: 14px; margin: 0 0 18px;">
                Hi ${name}, here is the written summary for <strong style="color: #cbd5e1;">${weekOf}</strong>.
                No call needed — reply in your workspace if anything needs a decision.
              </p>
              ${projectBlocks}
              <div style="text-align: center; margin-top: 20px;">
                <a href="${escapeHtml(buildDashboardUrl('updates', params.projects[0]?.scopeCode))}" style="display: inline-block; background: #38bdf8; color: #0f172a; padding: 10px 20px; font-weight: 700; border-radius: 6px; text-decoration: none; font-size: 14px;">Open Client Workspace</a>
              </div>
              <p style="color: #64748b; font-size: 12px; margin: 18px 0 0; text-align: center;">
                You can turn this digest off under Profile &amp; Subscriptions in your dashboard.
              </p>
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.warn('sendClientWeeklyDigestNotification Resend error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendClientWeeklyDigestNotification exception:', err);
    return false;
  }
}

export interface ProjectFileUploadedParams {
  recipientRole: 'admin' | 'client';
  recipientEmail?: string | null;
  uploaderEmail: string;
  scopeCode: string;
  companyName?: string;
  fileName: string;
  fileSizeBytes?: number;
  contentType?: string;
}

/**
 * Notifies admin when a client uploads a workspace file, or notifies client when admin uploads a deliverable.
 */
export async function sendProjectFileUploadedNotification(
  params: ProjectFileUploadedParams
): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn('Skipping sendProjectFileUploadedNotification: RESEND_API_KEY not configured.');
    return false;
  }

  const scopeLabel = escapeHtml(params.scopeCode);
  const companyLabel = params.companyName ? ` (${escapeHtml(params.companyName)})` : '';
  const safeFileName = escapeHtml(params.fileName);
  const safeUploader = escapeHtml(params.uploaderEmail);
  const safeType = escapeHtml(params.contentType || 'application/octet-stream');
  const sizeKb =
    typeof params.fileSizeBytes === 'number' && params.fileSizeBytes >= 0
      ? `${Math.max(1, Math.round(params.fileSizeBytes / 1024))} KB`
      : 'Attached';

  if (params.recipientRole === 'admin') {
    const client = getResendClient();
    if (!client) return false;
    try {
      const { error } = await client.resend.emails.send({
        from: 'Prateeq Studio Workspace <notifications@prateeq.in>',
        to: client.recipient,
        replyTo: params.uploaderEmail,
        subject: `[Client File] ${params.scopeCode}: ${params.fileName}`,
        html: `
          <!DOCTYPE html>
          <html>
            <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
              <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px;">
                <h2 style="color: #38bdf8; margin-top: 0;">Client File Uploaded</h2>
                <p style="color: #cbd5e1; line-height: 1.5;">
                  <strong>${safeUploader}</strong> uploaded a file for project <strong>${scopeLabel}${companyLabel}</strong>.
                </p>
                <div style="background: #0f172a; border: 1px solid #334155; border-radius: 8px; padding: 14px; margin: 16px 0; font-size: 13px; color: #cbd5e1;">
                  <div><strong>File:</strong> ${safeFileName}</div>
                  <div><strong>Size:</strong> ${escapeHtml(sizeKb)} &bull; <strong>Type:</strong> ${safeType}</div>
                </div>
                <div style="text-align: center; margin-top: 20px;">
                  <a href="https://prateeq.in/admin?tab=messages&amp;scope=${encodeURIComponent(params.scopeCode)}" style="display: inline-block; background: #38bdf8; color: #0f172a; padding: 10px 20px; font-weight: 700; border-radius: 6px; text-decoration: none;">Open Admin Inbox</a>
                </div>
              </div>
            </body>
          </html>
        `,
      });
      if (error) {
        console.warn('sendProjectFileUploadedNotification (admin) Resend error:', error);
        return false;
      }
      return true;
    } catch (err) {
      console.warn('sendProjectFileUploadedNotification (admin) exception:', err);
      return false;
    }
  }

  if (!params.recipientEmail || !params.recipientEmail.includes('@')) {
    return false;
  }

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: 'Prateeq Studio Workspace <notifications@prateeq.in>',
      to: params.recipientEmail,
      replyTo: sellerData.email,
      subject: `New file uploaded for ${params.scopeCode}: ${params.fileName}`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px;">
              <h2 style="color: #38bdf8; margin-top: 0;">New Workspace File Available</h2>
              <p style="color: #cbd5e1; line-height: 1.5;">
                A new deliverable or document has been added to project <strong>${scopeLabel}${companyLabel}</strong>.
              </p>
              <div style="background: #0f172a; border: 1px solid #334155; border-radius: 8px; padding: 14px; margin: 16px 0; font-size: 13px; color: #cbd5e1;">
                <div><strong>File:</strong> ${safeFileName}</div>
                <div><strong>Size:</strong> ${escapeHtml(sizeKb)}</div>
              </div>
              <div style="text-align: center; margin-top: 20px;">
                <a href="${escapeHtml(buildDashboardUrl('messages', params.scopeCode))}" style="display: inline-block; background: #38bdf8; color: #0f172a; padding: 10px 20px; font-weight: 700; border-radius: 6px; text-decoration: none;">Download in Client Workspace</a>
              </div>
            </div>
          </body>
        </html>
      `,
    });
    if (error) {
      console.warn('sendProjectFileUploadedNotification (client) Resend error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendProjectFileUploadedNotification (client) exception:', err);
    return false;
  }
}

export interface AdminMilestoneApprovalParams {
  scopeCode: string;
  companyName?: string;
  clientEmail: string;
  milestoneKey: string;
  deliveryStage?: string;
  checklist?: Array<{ label: string; checked: boolean }>;
  notes?: string;
}

/**
 * Alerts Prateek when a client submits an async milestone sign-off (architecture / staging / final).
 */
export async function sendAdminMilestoneApprovalNotification(
  params: AdminMilestoneApprovalParams
): Promise<boolean> {
  const client = getResendClient();
  if (!client) {
    console.warn('Skipping sendAdminMilestoneApprovalNotification: RESEND_API_KEY not configured.');
    return false;
  }

  const stageLabelMap: Record<string, string> = {
    architecture: 'Architecture & Blueprint Sign-off',
    staging: 'Beta / Staging Preview Approval',
    final: 'Final Handover & Launch Sign-off',
  };
  const milestoneLabel = stageLabelMap[params.milestoneKey] || params.milestoneKey;
  const safeScope = escapeHtml(params.scopeCode);
  const safeCompany = params.companyName ? ` (${escapeHtml(params.companyName)})` : '';
  const safeClient = escapeHtml(params.clientEmail);
  const safeNotes = params.notes ? escapeHtml(params.notes) : '';
  const checklistItems = (params.checklist || [])
    .map(
      (item) =>
        `<li style="margin-bottom: 4px; color: #cbd5e1;">${item.checked ? '[x]' : '[ ]'} ${escapeHtml(item.label)}</li>`
    )
    .join('');

  try {
    const { error } = await client.resend.emails.send({
      from: 'Prateeq Studio Workspace <notifications@prateeq.in>',
      to: client.recipient,
      replyTo: params.clientEmail,
      subject: `[Milestone Sign-Off] ${params.scopeCode} — ${milestoneLabel}`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px;">
              <h2 style="color: #10b981; margin-top: 0;">Client Milestone Approved</h2>
              <p style="color: #cbd5e1; line-height: 1.5;">
                <strong>${safeClient}</strong> signed off on <strong>${escapeHtml(milestoneLabel)}</strong> for <strong>${safeScope}${safeCompany}</strong>.
              </p>
              ${params.deliveryStage ? `<p style="color: #94a3b8; font-size: 13px;">Stage at sign-off: ${escapeHtml(params.deliveryStage)}</p>` : ''}
              ${checklistItems ? `<ul style="padding-left: 18px; font-size: 13px;">${checklistItems}</ul>` : ''}
              ${safeNotes ? `<div style="background: #0f172a; border: 1px solid #334155; border-radius: 8px; padding: 12px; color: #cbd5e1; font-size: 13px; margin-top: 12px;"><strong>Client Notes:</strong><br/>${safeNotes}</div>` : ''}
              <div style="text-align: center; margin-top: 20px;">
                <a href="https://prateeq.in/admin" style="display: inline-block; background: #38bdf8; color: #0f172a; padding: 10px 20px; font-weight: 700; border-radius: 6px; text-decoration: none;">Review in Admin Console</a>
              </div>
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.warn('sendAdminMilestoneApprovalNotification Resend error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendAdminMilestoneApprovalNotification exception:', err);
    return false;
  }
}

export interface ClientBuildLogEventParams {
  clientEmail: string;
  scopeCode: string;
  companyName?: string;
  eventType: string;
  title: string;
  body?: string;
  nextAction?: string;
}

/**
 * Sends an immediate email alert to the client when admin posts a client-visible build log update.
 */
export async function sendClientBuildLogEventNotification(
  params: ClientBuildLogEventParams
): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !params.clientEmail || !params.clientEmail.includes('@')) {
    return false;
  }

  const badgeLabel = params.eventType.replace(/_/g, ' ').toUpperCase();
  const safeScope = escapeHtml(params.scopeCode);
  const safeCompany = params.companyName ? ` (${escapeHtml(params.companyName)})` : '';
  const safeTitle = escapeHtml(params.title);
  const safeBody = params.body ? escapeHtml(params.body) : '';
  const safeNextAction = params.nextAction ? escapeHtml(params.nextAction) : '';

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: 'Prateeq Studio Workspace <notifications@prateeq.in>',
      to: params.clientEmail,
      replyTo: sellerData.email,
      subject: `[${badgeLabel}] ${params.scopeCode}: ${params.title}`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px;">
              <div style="font-size: 11px; font-weight: 700; letter-spacing: 0.08em; color: #38bdf8; margin-bottom: 6px;">
                ${escapeHtml(badgeLabel)} &bull; ${safeScope}${safeCompany}
              </div>
              <h2 style="color: #f8fafc; margin-top: 0; font-size: 20px;">${safeTitle}</h2>
              ${safeBody ? `<p style="color: #cbd5e1; font-size: 14px; line-height: 1.6; white-space: pre-wrap;">${safeBody}</p>` : ''}
              ${safeNextAction ? `<div style="background: #0f172a; border-left: 3px solid #f59e0b; padding: 12px 14px; margin: 16px 0; color: #fde68a; font-size: 13px;"><strong>Next step needed:</strong> ${safeNextAction}</div>` : ''}
              <div style="text-align: center; margin-top: 20px;">
                <a href="${escapeHtml(buildDashboardUrl('updates', params.scopeCode))}" style="display: inline-block; background: #38bdf8; color: #0f172a; padding: 10px 20px; font-weight: 700; border-radius: 6px; text-decoration: none;">Open Client Workspace</a>
              </div>
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.warn('sendClientBuildLogEventNotification Resend error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendClientBuildLogEventNotification exception:', err);
    return false;
  }
}

export interface ClientInvoiceIssuedParams {
  clientEmail: string;
  clientName?: string;
  invoiceNumber: string;
  amount: number;
  currency: Currency;
  milestoneName?: string;
  paymentUrl: string;
  dueDate?: string;
  customerNotes?: string;
  taxAmount?: number;
  lineItems?: Array<{ description: string; quantity?: number; amount: number }>;
}

/**
 * Dispatches an invoice notification email via Resend with line items and secure Razorpay payment URL.
 */
export async function sendClientInvoiceIssuedNotification(
  params: ClientInvoiceIssuedParams
): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !params.clientEmail || !params.clientEmail.includes('@')) {
    return false;
  }

  const formattedTotal = formatMoney(params.amount, params.currency);
  const safeName = escapeHtml(params.clientName || 'there');
  const safeNumber = escapeHtml(params.invoiceNumber);
  const safeMilestone = escapeHtml(params.milestoneName || 'Project Milestone');
  const invoicesUrl = buildDashboardUrl('invoices');
  const hasPaymentUrl = Boolean(params.paymentUrl && /^https?:\/\//i.test(params.paymentUrl.trim()));
  const safePaymentUrl = hasPaymentUrl ? sanitizeUrl(params.paymentUrl) : invoicesUrl;
  const safeDue = params.dueDate ? escapeHtml(params.dueDate) : 'Upon receipt';
  const safeNotes = params.customerNotes ? escapeHtml(params.customerNotes) : '';
  const itemsHtml = (params.lineItems || [])
    .map(
      (item) =>
        `<tr>
          <td style="padding: 8px 0; border-bottom: 1px solid #334155; color: #cbd5e1; font-size: 13px;">${escapeHtml(item.description)}${item.quantity && item.quantity > 1 ? ` &times; ${item.quantity}` : ''}</td>
          <td style="padding: 8px 0; border-bottom: 1px solid #334155; color: #f8fafc; font-size: 13px; text-align: right; font-weight: 600;">${escapeHtml(formatMoney(item.amount * (item.quantity || 1), params.currency))}</td>
        </tr>`
    )
    .join('');
  const taxHtml =
    typeof params.taxAmount === 'number' && params.taxAmount > 0
      ? `<tr>
          <td style="padding: 8px 0; border-bottom: 1px solid #334155; color: #94a3b8; font-size: 13px;">Applicable Tax / GST</td>
          <td style="padding: 8px 0; border-bottom: 1px solid #334155; color: #cbd5e1; font-size: 13px; text-align: right; font-weight: 600;">${escapeHtml(formatMoney(params.taxAmount, params.currency))}</td>
        </tr>`
      : '';

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: 'Prateeq Studio Billing <notifications@prateeq.in>',
      to: params.clientEmail,
      replyTo: sellerData.email,
      subject: `Invoice #${params.invoiceNumber} — ${formattedTotal} (${params.milestoneName || 'Project Milestone'})`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 580px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px;">
              <h2 style="color: #38bdf8; margin-top: 0;">Invoice #${safeNumber} Issued</h2>
              <p style="color: #cbd5e1; font-size: 14px; line-height: 1.5;">
                Hi ${safeName}, an invoice for <strong>${safeMilestone}</strong> has been generated for your project.
              </p>
              <div style="background: #0f172a; border: 1px solid #334155; border-radius: 8px; padding: 16px; margin: 16px 0;">
                <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
                  <span style="color: #94a3b8; font-size: 13px;">Amount Due</span>
                  <strong style="color: #38bdf8; font-size: 18px;">${escapeHtml(formattedTotal)}</strong>
                </div>
                <div style="color: #94a3b8; font-size: 12px;">Due Date: <strong style="color: #cbd5e1;">${safeDue}</strong></div>
                ${itemsHtml || taxHtml ? `<table style="width: 100%; border-collapse: collapse; margin-top: 12px;">${itemsHtml}${taxHtml}</table>` : ''}
              </div>
              ${safeNotes ? `<p style="color: #94a3b8; font-size: 13px; margin: 12px 0;">${safeNotes}</p>` : ''}
              <div style="text-align: center; margin-top: 22px;">
                ${hasPaymentUrl ? `<a href="${safePaymentUrl}" style="display: inline-block; background: #10b981; color: #052e16; padding: 12px 24px; font-weight: 700; border-radius: 6px; text-decoration: none; margin-right: 10px;">Pay Invoice Securely</a>` : ''}
                <a href="${escapeHtml(invoicesUrl)}" style="display: inline-block; background: #334155; color: #f8fafc; padding: 12px 18px; font-weight: 600; border-radius: 6px; text-decoration: none;">Open Workspace</a>
              </div>
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.warn('sendClientInvoiceIssuedNotification Resend error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendClientInvoiceIssuedNotification exception:', err);
    return false;
  }
}

export interface OverdueInvoiceReminderParams {
  clientEmail: string;
  clientName?: string;
  invoiceNumber: string;
  amount: number;
  currency: Currency;
  milestoneName?: string;
  paymentUrl?: string | null;
  dueDate: string;
  daysOverdue: number;
}

/**
 * Sends an automated overdue invoice reminder to the client.
 */
export async function sendOverdueInvoiceReminderNotification(
  params: OverdueInvoiceReminderParams
): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !params.clientEmail || !params.clientEmail.includes('@')) {
    return false;
  }

  const formattedTotal = formatMoney(params.amount, params.currency);
  const safeName = escapeHtml(params.clientName || 'there');
  const safeNumber = escapeHtml(params.invoiceNumber);
  const safeMilestone = escapeHtml(params.milestoneName || 'Project Milestone');
  const invoicesUrl = buildDashboardUrl('invoices');
  const safePaymentUrl = sanitizeUrl(params.paymentUrl || invoicesUrl);

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: 'Prateeq Studio Billing <notifications@prateeq.in>',
      to: params.clientEmail,
      replyTo: sellerData.email,
      subject:
        params.daysOverdue <= 0
          ? `Reminder: Invoice #${params.invoiceNumber} (${formattedTotal}) is due today`
          : `Reminder: Invoice #${params.invoiceNumber} (${formattedTotal}) is overdue`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px;">
              <h2 style="color: #f59e0b; margin-top: 0;">${params.daysOverdue <= 0 ? 'Invoice Payment Due Today' : 'Overdue Invoice Reminder'}</h2>
              <p style="color: #cbd5e1; font-size: 14px; line-height: 1.5;">
                Hi ${safeName}, invoice <strong>#${safeNumber}</strong> (${safeMilestone}) for <strong>${escapeHtml(formattedTotal)}</strong> ${
                  params.daysOverdue <= 0
                    ? `is due today (<strong>${escapeHtml(params.dueDate)}</strong>).`
                    : `was due on <strong>${escapeHtml(params.dueDate)}</strong> (${params.daysOverdue} day(s) ago).`
                }
              </p>
              <div style="text-align: center; margin-top: 22px;">
                <a href="${safePaymentUrl}" style="display: inline-block; background: #38bdf8; color: #0f172a; padding: 12px 24px; font-weight: 700; border-radius: 6px; text-decoration: none;">Complete Payment</a>
              </div>
              <p style="color: #64748b; font-size: 12px; margin-top: 18px;">
                Already settled? Reply to this email or check your Invoice Ledger at <a href="${escapeHtml(invoicesUrl)}" style="color: #38bdf8;">prateeq.in/dashboard</a>.
              </p>
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.warn('sendOverdueInvoiceReminderNotification Resend error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendOverdueInvoiceReminderNotification exception:', err);
    return false;
  }
}

export interface TrialExpiryReminderParams {
  recipientEmail: string;
  tenantName: string;
  tenantId: string;
  planTier: string;
  status: 'expiring' | 'expired';
  daysRemaining?: number;
  trialEndsAt: string;
}

/**
 * Sends a reminder when a RAG SaaS workspace trial is expiring within 48h or has expired.
 */
export async function sendTrialExpiryReminderNotification(
  params: TrialExpiryReminderParams
): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !params.recipientEmail || !params.recipientEmail.includes('@')) {
    return false;
  }

  const safeTenant = escapeHtml(params.tenantName);
  const safePlan = escapeHtml(params.planTier);
  const isExpired = params.status === 'expired';
  const subject = isExpired
    ? `Action needed: Your Retriever trial for ${params.tenantName} has ended`
    : `Reminder: Your Retriever trial for ${params.tenantName} expires soon`;

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: 'Prateeq Studio <notifications@prateeq.in>',
      to: params.recipientEmail,
      replyTo: sellerData.email,
      subject,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px;">
              <h2 style="color: ${isExpired ? '#f87171' : '#f59e0b'}; margin-top: 0;">
                ${isExpired ? 'Retriever Trial Ended' : 'Retriever Trial Expiring Soon'}
              </h2>
              <p style="color: #cbd5e1; font-size: 14px; line-height: 1.5;">
                Your workspace <strong>${safeTenant}</strong> (${safePlan}) ${
                  isExpired
                    ? `reached the end of its trial window on <strong>${escapeHtml(params.trialEndsAt)}</strong>.`
                    : `expires in <strong>${params.daysRemaining ?? 1} day(s)</strong> on <strong>${escapeHtml(params.trialEndsAt)}</strong>.`
                }
              </p>
              <div style="text-align: center; margin-top: 22px;">
                <a href="https://prateeq.in/rag#pricing" style="display: inline-block; background: #38bdf8; color: #0f172a; padding: 12px 24px; font-weight: 700; border-radius: 6px; text-decoration: none;">Upgrade Workspace Plan</a>
              </div>
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.warn('sendTrialExpiryReminderNotification Resend error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendTrialExpiryReminderNotification exception:', err);
    return false;
  }
}

export interface AdminLifecycleSummaryParams {
  expiringTrialsCount: number;
  expiredTrialsCount: number;
  overdueInvoicesCount: number;
  emailsSentCount: number;
  overdueDetails: Array<{
    invoiceNumber: string;
    clientEmail?: string | null;
    amount: number;
    currency: Currency;
    dueDate: string;
  }>;
  trialDetails: Array<{
    tenantName: string;
    status: 'expiring' | 'expired';
    trialEndsAt: string;
  }>;
}

/**
 * Alerts admin with a concise lifecycle summary whenever overdue invoices or expiring/expired trials are detected.
 */
export async function sendAdminLifecycleSummaryNotification(
  params: AdminLifecycleSummaryParams
): Promise<boolean> {
  const client = getResendClient();
  if (!client) {
    console.warn('Skipping sendAdminLifecycleSummaryNotification: RESEND_API_KEY not configured.');
    return false;
  }

  const overdueRows = params.overdueDetails
    .map(
      (inv) =>
        `<li>#${escapeHtml(inv.invoiceNumber)} — ${escapeHtml(formatMoney(inv.amount, inv.currency))} (${escapeHtml(inv.clientEmail || 'no email')}, due ${escapeHtml(inv.dueDate)})</li>`
    )
    .join('');
  const trialRows = params.trialDetails
    .map(
      (tr) =>
        `<li>${escapeHtml(tr.tenantName)} (${escapeHtml(tr.status)}, ends ${escapeHtml(tr.trialEndsAt)})</li>`
    )
    .join('');

  try {
    const { error } = await client.resend.emails.send({
      from: 'Prateeq Studio Cron <notifications@prateeq.in>',
      to: client.recipient,
      subject: `[Lifecycle Cron] ${params.overdueInvoicesCount} overdue invoice(s), ${params.expiringTrialsCount + params.expiredTrialsCount} trial alert(s)`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 580px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px;">
              <h2 style="color: #38bdf8; margin-top: 0;">Daily Lifecycle Check Summary</h2>
              <p style="color: #cbd5e1; font-size: 14px;">
                Overdue invoices: <strong>${params.overdueInvoicesCount}</strong> &bull;
                Expiring trials: <strong>${params.expiringTrialsCount}</strong> &bull;
                Expired trials: <strong>${params.expiredTrialsCount}</strong> &bull;
                Client emails sent: <strong>${params.emailsSentCount}</strong>
              </p>
              ${overdueRows ? `<h3 style="color: #f59e0b; font-size: 14px;">Overdue Invoices</h3><ul style="font-size: 13px; color: #cbd5e1;">${overdueRows}</ul>` : ''}
              ${trialRows ? `<h3 style="color: #38bdf8; font-size: 14px;">RAG Trial Notices</h3><ul style="font-size: 13px; color: #cbd5e1;">${trialRows}</ul>` : ''}
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.warn('sendAdminLifecycleSummaryNotification Resend error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendAdminLifecycleSummaryNotification exception:', err);
    return false;
  }
}

export interface AdminQaRevisionParams {
  scopeCode: string;
  companyName: string;
  clientEmail: string;
  area: string;
  description: string;
  referenceUrl?: string;
  roundNumber: number;
  isReopen?: boolean;
  clientNote?: string;
}

/**
 * Alerts admin when a client logs a new staging QA revision or reopens a fixed item.
 */
export async function sendAdminQaRevisionNotification(
  params: AdminQaRevisionParams
): Promise<boolean> {
  const client = getResendClient();
  if (!client) return false;

  const isReopen = Boolean(params.isReopen);
  const safeRef = params.referenceUrl ? sanitizeUrl(params.referenceUrl) : '';

  try {
    const { error } = await client.resend.emails.send({
      from: 'Prateeq Studio QA <notifications@prateeq.in>',
      to: client.recipient,
      subject: isReopen
        ? `QA Revision Reopened (Round #${params.roundNumber}): ${params.companyName} (${params.scopeCode})`
        : `New QA Revision (Round #${params.roundNumber}): ${params.companyName} (${params.scopeCode})`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid ${isReopen ? '#f59e0b' : '#38bdf8'}; border-radius: 12px; padding: 24px;">
              <h2 style="color: ${isReopen ? '#f59e0b' : '#38bdf8'}; margin-top: 0;">
                ${isReopen ? 'Staging QA Item Reopened' : 'New Staging QA Revision Logged'}
              </h2>
              <div style="background: #0f172a; border-radius: 8px; padding: 16px; margin: 16px 0; border: 1px solid #334155;">
                <p style="margin: 4px 0;"><strong>Scope:</strong> ${escapeHtml(params.companyName)} (${escapeHtml(params.scopeCode)})</p>
                <p style="margin: 4px 0;"><strong>Client:</strong> ${escapeHtml(params.clientEmail)}</p>
                <p style="margin: 4px 0;"><strong>Round:</strong> #${params.roundNumber}</p>
                <p style="margin: 4px 0;"><strong>Area:</strong> ${escapeHtml(params.area)}</p>
                <p style="margin: 8px 0 4px;"><strong>Details:</strong></p>
                <p style="margin: 0; color: #cbd5e1; white-space: pre-wrap;">${escapeHtml(params.description)}</p>
                ${params.clientNote ? `<p style="margin: 10px 0 4px;"><strong>Reopen Reason:</strong></p><p style="margin: 0; color: #fde68a; white-space: pre-wrap;">${escapeHtml(params.clientNote)}</p>` : ''}
                ${safeRef !== '' && safeRef !== '#' ? `<p style="margin: 10px 0 0;"><strong>Reference URL:</strong> <a href="${safeRef}" style="color: #38bdf8;">${safeRef}</a></p>` : ''}
              </div>
              <div style="text-align: center; margin-top: 18px;">
                <a href="https://prateeq.in/admin" style="display: inline-block; background: #38bdf8; color: #0f172a; padding: 10px 20px; font-weight: 700; border-radius: 6px; text-decoration: none;">Open Admin QA Queue</a>
              </div>
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.warn('sendAdminQaRevisionNotification Resend error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendAdminQaRevisionNotification exception:', err);
    return false;
  }
}

export interface ClientQaRevisionUpdatedParams {
  clientEmail: string;
  companyName: string;
  scopeCode: string;
  area: string;
  status: string;
  adminNote?: string;
}

/**
 * Notifies the client when admin updates a staging QA revision status (in_progress / fixed).
 */
export async function sendClientQaRevisionUpdatedNotification(
  params: ClientQaRevisionUpdatedParams
): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !params.clientEmail || !params.clientEmail.includes('@')) {
    return false;
  }

  const statusLabel =
    params.status === 'fixed'
      ? 'Ready for Verification (Fixed)'
      : params.status === 'in_progress'
      ? 'In Progress'
      : params.status;
  const accentColor = params.status === 'fixed' ? '#10b981' : '#38bdf8';

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: 'Prateeq Studio QA <notifications@prateeq.in>',
      to: params.clientEmail,
      replyTo: sellerData.email,
      subject: `QA Revision Update (${statusLabel}) — ${params.companyName} (${params.scopeCode})`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid ${accentColor}; border-radius: 12px; padding: 24px;">
              <h2 style="color: ${accentColor}; margin-top: 0;">Staging QA Revision Updated</h2>
              <p style="color: #cbd5e1; font-size: 14px; line-height: 1.5;">
                Your QA revision item for <strong>${escapeHtml(params.companyName)}</strong> (#${escapeHtml(params.scopeCode)}) has been updated.
              </p>
              <div style="background: #0f172a; border-radius: 8px; padding: 16px; margin: 16px 0; border: 1px solid #334155;">
                <p style="margin: 4px 0;"><strong>Area:</strong> ${escapeHtml(params.area)}</p>
                <p style="margin: 4px 0;"><strong>New Status:</strong> <span style="color: ${accentColor}; font-weight: 700;">${escapeHtml(statusLabel)}</span></p>
                ${params.adminNote ? `<p style="margin: 10px 0 4px;"><strong>Developer Note:</strong></p><p style="margin: 0; color: #cbd5e1; white-space: pre-wrap;">${escapeHtml(params.adminNote)}</p>` : ''}
              </div>
              <div style="text-align: center; margin-top: 18px;">
                <a href="${escapeHtml(buildDashboardUrl('scopes', params.scopeCode))}" style="display: inline-block; background: ${accentColor}; color: #0f172a; padding: 10px 20px; font-weight: 700; border-radius: 6px; text-decoration: none;">Review in Staging Preview</a>
              </div>
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.warn('sendClientQaRevisionUpdatedNotification Resend error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendClientQaRevisionUpdatedNotification exception:', err);
    return false;
  }
}

export interface ClientScopeAllotmentEmailParams {
  clientEmail: string;
  companyName: string;
  scopeCode: string;
  baseEngineTitle?: string;
  totalCostINR?: number;
  totalCostUSD?: number;
  currency?: string;
  validUntil?: string | null;
  stagingUrl?: string;
  productionUrl?: string;
  inviteUrl: string;
}

/**
 * Sends a branded scope allotment invite with a scanner-safe /auth/confirm CTA
 * and optional staging/demo preview link.
 */
export async function sendClientScopeAllotmentNotification(
  params: ClientScopeAllotmentEmailParams
): Promise<boolean> {
  const client = getResendClient();
  if (!client || !params.clientEmail || !params.clientEmail.includes('@')) {
    return false;
  }

  const companyEscaped = escapeHtml(params.companyName || 'Your Project');
  const codeEscaped = escapeHtml(params.scopeCode);
  const engineEscaped = escapeHtml(params.baseEngineTitle || 'Custom Architecture');
  const curr: Currency = params.currency === 'USD' ? 'USD' : 'INR';
  const amountVal = curr === 'USD' ? Number(params.totalCostUSD || 0) : Number(params.totalCostINR || 0);
  const amountStr = amountVal > 0 ? formatMoney(amountVal, curr) : '';
  const validUntilDateOnly =
    typeof params.validUntil === 'string' &&
    /^(\d{4}-\d{2}-\d{2})(?:T00:00:00(?:\.0+)?(?:Z|\+00:00))?$/i.test(params.validUntil.trim());
  const parsedValidUntil = params.validUntil ? new Date(params.validUntil) : null;
  const validUntilStr =
    parsedValidUntil && !Number.isNaN(parsedValidUntil.getTime())
      ? parsedValidUntil.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
          ...(validUntilDateOnly ? { timeZone: 'UTC' } : {}),
        })
      : '';
  const safeInviteUrl = sanitizeUrl(params.inviteUrl);
  const safeStagingUrl = params.stagingUrl ? sanitizeUrl(params.stagingUrl) : '';
  const safeProdUrl = params.productionUrl ? sanitizeUrl(params.productionUrl) : '';

  try {
    const { error } = await client.resend.emails.send({
      from: 'Prateeq Studio Workspace <notifications@prateeq.in>',
      to: params.clientEmail,
      replyTo: sellerData.email,
      subject: `Your Project Scope is Ready — ${params.companyName} (#${params.scopeCode})`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px; margin: 0;">
            <div style="max-width: 580px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 28px; box-shadow: 0 10px 30px rgba(0,0,0,0.35);">
              <div style="display: inline-block; background: rgba(56, 189, 248, 0.12); border: 1px solid #38bdf8; color: #38bdf8; padding: 4px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; margin-bottom: 12px;">
                WORKSPACE INVITATION
              </div>
              <h2 style="color: #f8fafc; margin-top: 0; font-size: 22px; font-weight: 700;">Your Project Workspace is Ready</h2>
              <p style="color: #cbd5e1; font-size: 14px; line-height: 1.6;">
                Your custom architecture scope for <strong>${companyEscaped}</strong> has been prepared and allotted to your email. Review deliverables, milestones, and ownership terms asynchronously with zero calls required.
              </p>

              <div style="background: #0f172a; border-radius: 8px; padding: 18px; margin: 20px 0; border: 1px solid #334155;">
                <p style="margin: 4px 0;"><strong>Scope Reference:</strong> <span style="color: #38bdf8; font-weight: 700;">#${codeEscaped}</span></p>
                <p style="margin: 4px 0;"><strong>Architecture:</strong> ${engineEscaped}</p>
                ${amountStr ? `<p style="margin: 4px 0;"><strong>Quoted Investment:</strong> ${escapeHtml(amountStr)}</p>` : ''}
                ${validUntilStr ? `<p style="margin: 4px 0;"><strong>Quote Valid Until:</strong> ${escapeHtml(validUntilStr)}</p>` : ''}
                ${safeStagingUrl && safeStagingUrl !== '#' ? `<p style="margin: 8px 0 4px;"><strong>Demo / Staging Preview:</strong> <a href="${safeStagingUrl}" style="color: #38bdf8; text-decoration: underline;" target="_blank" rel="noopener">${safeStagingUrl}</a></p>` : ''}
                ${safeProdUrl && safeProdUrl !== '#' ? `<p style="margin: 4px 0;"><strong>Live Preview:</strong> <a href="${safeProdUrl}" style="color: #10b981; text-decoration: underline;" target="_blank" rel="noopener">${safeProdUrl}</a></p>` : ''}
              </div>

              <div style="text-align: center; margin: 26px 0 12px;">
                <a href="${safeInviteUrl}" style="display: inline-block; background: #38bdf8; color: #0f172a; padding: 12px 24px; font-weight: 700; border-radius: 8px; text-decoration: none; font-size: 14px;">
                  Access Dashboard &amp; Set Password &rarr;
                </a>
              </div>

              <p style="color: #94a3b8; font-size: 12px; line-height: 1.5; text-align: center; margin-top: 16px;">
                100% client-owned domain, code repository, and cloud accounts from Day 1.
              </p>
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.warn('sendClientScopeAllotmentNotification Resend error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendClientScopeAllotmentNotification exception:', err);
    return false;
  }
}

export interface AdminQuoteRefreshAlertParams {
  scopeCode: string;
  companyName: string;
  clientEmail: string;
  expiredAt?: string | null;
}

/**
 * Alerts Prateek when a client requests a 1-click quote validity refresh on an expired draft scope.
 */
export async function sendAdminQuoteRefreshNotification(
  params: AdminQuoteRefreshAlertParams
): Promise<boolean> {
  const client = getResendClient();
  if (!client) return false;

  const safeScope = escapeHtml(params.scopeCode);
  const safeCompany = escapeHtml(params.companyName || 'Client Project');
  const safeEmail = escapeHtml(params.clientEmail);
  const adminUrl = 'https://prateeq.in/admin?tab=clients';

  try {
    const { error } = await client.resend.emails.send({
      from: 'Prateeq Studio Workspace <notifications@prateeq.in>',
      to: client.recipient,
      replyTo: params.clientEmail,
      subject: `[Quote Refresh Requested] #${params.scopeCode} — ${params.companyName || params.clientEmail}`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px;">
              <h2 style="color: #38bdf8; margin-top: 0;">Quote Validity Refresh Requested</h2>
              <p style="color: #cbd5e1; font-size: 14px; line-height: 1.5;">
                <strong>${safeEmail}</strong> requested a quote validity refresh for <strong>${safeCompany}</strong> (<code>#${safeScope}</code>).
              </p>
              ${params.expiredAt ? `<p style="color: #94a3b8; font-size: 13px;">Previous expiry: ${escapeHtml(params.expiredAt)}</p>` : ''}
              <div style="text-align: center; margin-top: 20px;">
                <a href="${adminUrl}" style="display: inline-block; background: #38bdf8; color: #0f172a; padding: 10px 20px; font-weight: 700; border-radius: 6px; text-decoration: none;">Update Valid-Until Date in Admin</a>
              </div>
            </div>
          </body>
        </html>
      `,
    });
    if (error) {
      console.warn('sendAdminQuoteRefreshNotification Resend error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendAdminQuoteRefreshNotification exception:', err);
    return false;
  }
}

export interface CollaboratorInviteEmailParams {
  collaboratorEmail: string;
  invitedByEmail: string;
  companyName: string;
  scopeCode: string;
  role: 'viewer' | 'finance' | 'approver';
}

/**
 * Notifies an invited stakeholder/collaborator that they have been granted a seat on a client scope.
 */
export async function sendCollaboratorInviteNotification(
  params: CollaboratorInviteEmailParams
): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !params.collaboratorEmail || !params.collaboratorEmail.includes('@')) {
    return false;
  }

  const roleLabel =
    params.role === 'approver'
      ? 'Approver (QA, Files & Milestone Sign-off)'
      : params.role === 'finance'
      ? 'Finance (Invoices & Payments)'
      : 'Viewer (Read-Only Stakeholder)';
  const safeCompany = escapeHtml(params.companyName || 'Project Workspace');
  const safeScope = escapeHtml(params.scopeCode);
  const safeInviter = escapeHtml(params.invitedByEmail);
  const dashboardUrl = buildDashboardUrl('scopes', params.scopeCode);

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: 'Prateeq Studio Workspace <notifications@prateeq.in>',
      to: params.collaboratorEmail,
      replyTo: sellerData.email,
      subject: `Workspace Invite: ${params.companyName || params.scopeCode} (#${params.scopeCode})`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px;">
              <h2 style="color: #38bdf8; margin-top: 0;">You've Been Added to a Project Workspace</h2>
              <p style="color: #cbd5e1; font-size: 14px; line-height: 1.6;">
                <strong>${safeInviter}</strong> invited you to collaborate on <strong>${safeCompany}</strong> (<code>#${safeScope}</code>).
              </p>
              <div style="background: #0f172a; border: 1px solid #334155; border-radius: 8px; padding: 14px; margin: 16px 0; font-size: 13px; color: #cbd5e1;">
                <div><strong>Assigned Seat:</strong> ${escapeHtml(roleLabel)}</div>
                <div><strong>Sign in with:</strong> ${escapeHtml(params.collaboratorEmail)}</div>
              </div>
              <div style="text-align: center; margin-top: 20px;">
                <a href="${escapeHtml(dashboardUrl)}" style="display: inline-block; background: #38bdf8; color: #0f172a; padding: 10px 20px; font-weight: 700; border-radius: 6px; text-decoration: none;">Open Client Workspace</a>
              </div>
            </div>
          </body>
        </html>
      `,
    });
    if (error) {
      console.warn('sendCollaboratorInviteNotification Resend error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendCollaboratorInviteNotification exception:', err);
    return false;
  }
}

export interface AdminDiscoveryConfirmedParams {
  scopeCode: string;
  companyName: string;
  clientEmail: string;
  pilotDecision?: string;
  summary?: string;
}

/**
 * Notifies the operator when a client confirms their 48-hour problem diagnosis brief & findings.
 */
export async function sendAdminDiscoveryBriefConfirmedNotification(
  params: AdminDiscoveryConfirmedParams
): Promise<boolean> {
  const client = getResendClient();
  if (!client) return false;

  const safeScope = escapeHtml(params.scopeCode);
  const safeCompany = escapeHtml(params.companyName || 'Client Project');
  const safeEmail = escapeHtml(params.clientEmail);
  const safeDecision = params.pilotDecision ? escapeHtml(params.pilotDecision) : 'pilot';
  const safeSummary = params.summary ? escapeHtml(params.summary.slice(0, 400)) : '';
  const adminUrl = 'https://prateeq.in/admin?tab=clients';

  try {
    const { error } = await client.resend.emails.send({
      from: 'Prateeq Studio Workspace <notifications@prateeq.in>',
      to: client.recipient,
      replyTo: params.clientEmail,
      subject: `[Diagnosis Confirmed] #${params.scopeCode} — ${params.companyName || params.clientEmail}`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #10b981; border-radius: 12px; padding: 24px;">
              <h2 style="color: #10b981; margin-top: 0;">Problem Diagnosis Confirmed</h2>
              <p style="color: #cbd5e1; font-size: 14px; line-height: 1.5;">
                <strong>${safeEmail}</strong> confirmed the diagnosis brief and findings for <strong>${safeCompany}</strong> (<code>#${safeScope}</code>).
              </p>
              <div style="background: #0f172a; border: 1px solid #334155; border-radius: 8px; padding: 14px; margin: 16px 0; font-size: 13px; color: #cbd5e1;">
                <div><strong>Recommendation:</strong> ${safeDecision}</div>
                ${safeSummary ? `<p style="margin: 8px 0 0; color: #94a3b8;">${safeSummary}</p>` : ''}
              </div>
              <div style="text-align: center; margin-top: 20px;">
                <a href="${adminUrl}" style="display: inline-block; background: #10b981; color: #0f172a; padding: 10px 20px; font-weight: 700; border-radius: 6px; text-decoration: none;">Review &amp; Convert to Pilot</a>
              </div>
            </div>
          </body>
        </html>
      `,
    });
    if (error) {
      console.warn('sendAdminDiscoveryBriefConfirmedNotification Resend error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendAdminDiscoveryBriefConfirmedNotification exception:', err);
    return false;
  }
}

export interface ClientDiagnosisReadyParams {
  clientEmail: string;
  companyName: string;
  scopeCode: string;
  diagnosisSummary?: string;
  pilotDecision?: string;
}

/**
 * Notifies the client when their 48-hour problem diagnosis is ready to review and confirm.
 */
export async function sendClientDiagnosisReadyNotification(
  params: ClientDiagnosisReadyParams
): Promise<boolean> {
  const client = getResendClient();
  if (!client || !params.clientEmail || !params.clientEmail.includes('@')) {
    return false;
  }

  const safeCompany = escapeHtml(params.companyName || 'Your Project');
  const safeScope = escapeHtml(params.scopeCode);
  const safeSummary = params.diagnosisSummary ? escapeHtml(params.diagnosisSummary.slice(0, 500)) : '';
  const dashboardUrl = buildDashboardUrl('scopes', params.scopeCode);

  try {
    const { error } = await client.resend.emails.send({
      from: 'Prateeq Studio Workspace <notifications@prateeq.in>',
      to: params.clientEmail,
      subject: `Your 48-Hour Diagnosis Is Ready — ${params.companyName || params.scopeCode}`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #38bdf8; border-radius: 12px; padding: 24px;">
              <div style="display: inline-block; background: rgba(56,189,248,0.12); border: 1px solid #38bdf8; color: #38bdf8; padding: 4px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; text-transform: uppercase; margin-bottom: 12px;">
                READY FOR REVIEW
              </div>
              <h2 style="color: #f8fafc; margin-top: 0;">Your 48-Hour Problem Diagnosis Is Ready</h2>
              <p style="color: #cbd5e1; font-size: 14px; line-height: 1.6;">
                Findings, systems map, options, and the pilot recommendation for <strong>${safeCompany}</strong> (<code>#${safeScope}</code>) are ready in your workspace.
              </p>
              ${safeSummary ? `
                <div style="background: #0f172a; border: 1px solid #334155; border-radius: 8px; padding: 14px; margin: 16px 0; font-size: 13px; color: #cbd5e1;">
                  <strong style="color: #38bdf8;">Summary:</strong> ${safeSummary}
                </div>
              ` : ''}
              <div style="text-align: center; margin-top: 22px;">
                <a href="${escapeHtml(dashboardUrl)}" style="display: inline-block; background: #38bdf8; color: #0f172a; padding: 11px 22px; font-weight: 700; border-radius: 8px; text-decoration: none;">Review &amp; Confirm Diagnosis →</a>
              </div>
            </div>
          </body>
        </html>
      `,
    });
    if (error) {
      console.warn('sendClientDiagnosisReadyNotification Resend error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendClientDiagnosisReadyNotification exception:', err);
    return false;
  }
}

export interface ClientFdePhaseAdvancedParams {
  clientEmail: string;
  companyName: string;
  scopeCode: string;
  previousPhase: string;
  newPhase: string;
}

/**
 * Notifies the client when the operator advances the FDE engagement phase.
 */
export async function sendClientFdePhaseAdvancedNotification(
  params: ClientFdePhaseAdvancedParams
): Promise<boolean> {
  const client = getResendClient();
  if (!client || !params.clientEmail || !params.clientEmail.includes('@')) {
    return false;
  }

  const phaseLabel = params.newPhase.charAt(0).toUpperCase() + params.newPhase.slice(1);
  const safeCompany = escapeHtml(params.companyName || 'Your Project');
  const safeScope = escapeHtml(params.scopeCode);
  const dashboardUrl = buildDashboardUrl('scopes', params.scopeCode);

  try {
    const { error } = await client.resend.emails.send({
      from: 'Prateeq Studio Workspace <notifications@prateeq.in>',
      to: params.clientEmail,
      subject: `Engagement Phase Updated to ${phaseLabel} — ${params.companyName || params.scopeCode}`,
      html: `
        <!DOCTYPE html>
        <html>
          <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px;">
            <div style="max-width: 560px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px;">
              <div style="display: inline-block; background: rgba(16,185,129,0.12); border: 1px solid #10b981; color: #10b981; padding: 4px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; text-transform: uppercase; margin-bottom: 12px;">
                PHASE UPDATE
              </div>
              <h2 style="color: #f8fafc; margin-top: 0;">Engagement Moved to ${escapeHtml(phaseLabel)}</h2>
              <p style="color: #cbd5e1; font-size: 14px; line-height: 1.6;">
                Your project <strong>${safeCompany}</strong> (<code>#${safeScope}</code>) has moved from <strong>${escapeHtml(params.previousPhase)}</strong> to <strong>${escapeHtml(phaseLabel)}</strong>.
              </p>
              <div style="text-align: center; margin-top: 22px;">
                <a href="${escapeHtml(dashboardUrl)}" style="display: inline-block; background: #10b981; color: #0f172a; padding: 11px 22px; font-weight: 700; border-radius: 8px; text-decoration: none;">Open Client Workspace →</a>
              </div>
            </div>
          </body>
        </html>
      `,
    });
    if (error) {
      console.warn('sendClientFdePhaseAdvancedNotification Resend error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('sendClientFdePhaseAdvancedNotification exception:', err);
    return false;
  }
}
