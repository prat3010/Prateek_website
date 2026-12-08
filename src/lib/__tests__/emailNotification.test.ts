import { describe, it, expect, vi, beforeEach } from 'vitest';

const sendMock = vi.fn();

vi.mock('resend', () => ({
  Resend: class MockResend {
    emails = {
      send: sendMock,
    };
  },
}));

import {
  sendClientMilestoneStageAdvancedNotification,
  sendClientChangeOrderUpdateNotification,
  sendFinalBalanceSettlementNotifications,
  sendAdminSignupNotification,
  sendAdminIntakeLeadNotification,
  sendAdminScopeSavedNotification,
  sendPaymentConfirmationNotifications,
  sendAdminChangeOrderNotification,
  sendAdminOnboardingCompletedNotification,
  sendHotLeadAlertNotification,
  sendUserWelcomeNotification,
  sendProjectFileUploadedNotification,
  sendAdminMilestoneApprovalNotification,
  sendClientBuildLogEventNotification,
  sendClientInvoiceIssuedNotification,
  sendOverdueInvoiceReminderNotification,
  sendTrialExpiryReminderNotification,
  sendAdminLifecycleSummaryNotification,
} from '@/lib/emailNotification';

describe('emailNotification service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('RESEND_API_KEY', 're_test_key_12345');
    vi.stubEnv('CONTACT_EMAIL_TO', 'prateek@test.com');
    sendMock.mockResolvedValue({ data: { id: 'email_msg_123' }, error: null });
  });

  describe('sendClientMilestoneStageAdvancedNotification', () => {
    it('returns false when RESEND_API_KEY is missing', async () => {
      vi.stubEnv('RESEND_API_KEY', '');
      const result = await sendClientMilestoneStageAdvancedNotification({
        clientEmail: 'client@acme.com',
        companyName: 'Acme Corp',
        scopeCode: 'SCOPE-101',
        newStage: 'engineering',
      });
      expect(result).toBe(false);
      expect(sendMock).not.toHaveBeenCalled();
    });

    it('returns false when clientEmail is invalid', async () => {
      const result = await sendClientMilestoneStageAdvancedNotification({
        clientEmail: 'invalid-email',
        companyName: 'Acme Corp',
        scopeCode: 'SCOPE-101',
        newStage: 'engineering',
      });
      expect(result).toBe(false);
      expect(sendMock).not.toHaveBeenCalled();
    });

    it('sends engineering sprint commenced email with azure badge', async () => {
      const result = await sendClientMilestoneStageAdvancedNotification({
        clientEmail: 'founder@startup.io',
        clientName: 'Sarah Connor',
        companyName: 'Cyberdyne Systems',
        scopeCode: 'SCOPE-CYBER-01',
        newStage: 'engineering',
      });

      expect(result).toBe(true);
      expect(sendMock).toHaveBeenCalledTimes(1);
      const call = sendMock.mock.calls[0][0];
      expect(call.to).toBe('founder@startup.io');
      expect(call.subject).toContain('Engineering Sprint Started — Cyberdyne Systems (SCOPE-CYBER-01)');
      expect(call.html).toContain('SPRINT ACTIVE');
      expect(call.html).toContain('Sarah Connor');
      expect(call.html).toContain('SCOPE-CYBER-01');
    });

    it('sends staging preview ready alert with clickable staging URL', async () => {
      const result = await sendClientMilestoneStageAdvancedNotification({
        clientEmail: 'founder@startup.io',
        companyName: 'Cyberdyne Systems',
        scopeCode: 'SCOPE-CYBER-01',
        newStage: 'staging',
        stagingUrl: 'https://staging.cyberdyne.io',
        githubRepo: 'https://github.com/prateek/cyberdyne',
      });

      expect(result).toBe(true);
      const call = sendMock.mock.calls[0][0];
      expect(call.subject).toContain('Staging Preview Ready for Review');
      expect(call.html).toContain('READY FOR CLIENT REVIEW');
      expect(call.html).toContain('https://staging.cyberdyne.io');
      expect(call.html).toContain('https://github.com/prateek/cyberdyne');
    });

    it('sends production live alert with live website CTA', async () => {
      const result = await sendClientMilestoneStageAdvancedNotification({
        clientEmail: 'founder@startup.io',
        companyName: 'Cyberdyne Systems',
        scopeCode: 'SCOPE-CYBER-01',
        newStage: 'live',
        productionUrl: 'https://cyberdyne.io',
        customNotes: 'All DNS records and SSL certs are live and verified.',
      });

      expect(result).toBe(true);
      const call = sendMock.mock.calls[0][0];
      expect(call.subject).toContain('Production Deployment Live');
      expect(call.html).toContain('PRODUCTION LIVE');
      expect(call.html).toContain('https://cyberdyne.io');
      expect(call.html).toContain('All DNS records and SSL certs are live and verified.');
    });

    it('handles Resend API error cleanly without throwing', async () => {
      sendMock.mockResolvedValueOnce({ data: null, error: { message: 'Rate limit exceeded' } });
      const result = await sendClientMilestoneStageAdvancedNotification({
        clientEmail: 'founder@startup.io',
        companyName: 'Cyberdyne',
        scopeCode: 'SCOPE-01',
        newStage: 'staging',
      });
      expect(result).toBe(false);
    });
  });

  describe('sendClientChangeOrderUpdateNotification', () => {
    it('sends change order approved notification', async () => {
      const result = await sendClientChangeOrderUpdateNotification({
        clientEmail: 'client@example.com',
        clientName: 'Alex Mercer',
        companyName: 'Gentek Inc',
        scopeCode: 'SCOPE-GEN-1',
        changeOrderNumber: 'CO-SCOPE-GEN-1-01',
        action: 'approve',
        addedFeatures: ['AI Search Studio', 'RBAC Multi-Tenancy'],
        removedFeatures: [],
        priceDeltaINR: 35000,
        priceDeltaUSD: 450,
      });

      expect(result).toBe(true);
      expect(sendMock).toHaveBeenCalledTimes(1);
      const call = sendMock.mock.calls[0][0];
      expect(call.to).toBe('client@example.com');
      expect(call.subject).toContain('Change Order Approved: CO-SCOPE-GEN-1-01 — Gentek Inc');
      expect(call.html).toContain('CHANGE ORDER APPROVED');
      expect(call.html).toContain('AI Search Studio');
      expect(call.html).toContain('Alex Mercer');
      expect(call.html).toContain('₹35,000');
    });

    it('sends change order declined notification on reject', async () => {
      const result = await sendClientChangeOrderUpdateNotification({
        clientEmail: 'client@example.com',
        companyName: 'Gentek Inc',
        scopeCode: 'SCOPE-GEN-1',
        changeOrderNumber: 'CO-SCOPE-GEN-1-02',
        action: 'reject',
        addedFeatures: ['Unsupported Legacy DB Plugin'],
        removedFeatures: [],
      });

      expect(result).toBe(true);
      const call = sendMock.mock.calls[0][0];
      expect(call.subject).toContain('Change Order Update: CO-SCOPE-GEN-1-02');
      expect(call.html).toContain('CHANGE ORDER DECLINED');
      expect(call.html).toContain('cancelled with zero balance due');
    });

    it('sends change order settled & merged notification on mark_paid', async () => {
      const result = await sendClientChangeOrderUpdateNotification({
        clientEmail: 'client@example.com',
        companyName: 'Gentek Inc',
        scopeCode: 'SCOPE-GEN-1',
        changeOrderNumber: 'CO-SCOPE-GEN-1-01',
        action: 'mark_paid',
        addedFeatures: ['Advanced Security Audit'],
        priceDeltaINR: 20000,
        priceDeltaUSD: 250,
      });

      expect(result).toBe(true);
      const call = sendMock.mock.calls[0][0];
      expect(call.subject).toContain('Change Order Settled: CO-SCOPE-GEN-1-01');
      expect(call.html).toContain('SETTLED & MERGED');
      expect(call.html).toContain('officially part of your project deliverable scope');
    });
  });

  describe('sendFinalBalanceSettlementNotifications', () => {
    it('sends both admin alert and client 100% zero-balance handover clearance', async () => {
      const result = await sendFinalBalanceSettlementNotifications({
        clientEmail: 'owner@apex.org',
        clientName: 'Marcus Aurelius',
        companyName: 'Apex Innovations',
        scopeCode: 'SCOPE-APEX-99',
        invoiceNumber: 'INV-APEX-99-FINAL',
        amount: 85000,
        currency: 'INR',
        paymentId: 'pay_rzp_settle_999',
        productionUrl: 'https://apex.org',
        githubRepo: 'https://github.com/apex/web',
        figmaUrl: 'https://figma.com/file/apex',
        maintenancePlan: 'Dedicated Retainer (20h/mo)',
      });

      expect(result.adminSent).toBe(true);
      expect(result.clientSent).toBe(true);
      expect(sendMock).toHaveBeenCalledTimes(2);

      // 1. Admin Alert Call
      const adminCall = sendMock.mock.calls[0][0];
      expect(adminCall.to).toBe('prateek@test.com');
      expect(adminCall.subject).toContain('Full Balance Settled: Apex Innovations (SCOPE-APEX-99) — Handover Due');
      expect(adminCall.html).toContain('100% REVENUE CAPTURED');
      expect(adminCall.html).toContain('₹85,000');
      expect(adminCall.html).toContain('Final Handover Action Items');

      // 2. Client Clearance Receipt Call
      const clientCall = sendMock.mock.calls[1][0];
      expect(clientCall.to).toBe('owner@apex.org');
      expect(clientCall.subject).toContain('Project Fully Settled & Handover Complete — Apex Innovations (SCOPE-APEX-99)');
      expect(clientCall.html).toContain('100% PAID — ZERO-BALANCE CLEARANCE');
      expect(clientCall.html).toContain('Commercial Intellectual Property Clearance');
      expect(clientCall.html).toContain('https://apex.org');
      expect(clientCall.html).toContain('Dedicated Retainer');
    });

    it('formats USD currency correctly on balance settlement', async () => {
      const result = await sendFinalBalanceSettlementNotifications({
        clientEmail: 'owner@usclient.com',
        companyName: 'US Systems',
        scopeCode: 'SCOPE-US-01',
        invoiceNumber: 'INV-US-01-FINAL',
        amount: 2500,
        currency: 'USD',
        paymentId: 'pay_usd_12345',
      });

      expect(result.adminSent).toBe(true);
      expect(result.clientSent).toBe(true);
      const clientCall = sendMock.mock.calls[1][0];
      expect(clientCall.html).toContain('$2,500');
    });

    it('returns false for both when client is not configured', async () => {
      vi.stubEnv('RESEND_API_KEY', '');
      const result = await sendFinalBalanceSettlementNotifications({
        clientEmail: 'owner@test.com',
        companyName: 'Test',
        scopeCode: 'SCOPE-01',
        invoiceNumber: 'INV-01',
        amount: 1000,
        currency: 'INR',
      });
      expect(result.adminSent).toBe(false);
      expect(result.clientSent).toBe(false);
    });
  });

  describe('Existing notifications integrity', () => {
    it('sendAdminSignupNotification formats and sends correctly', async () => {
      const res = await sendAdminSignupNotification({
        email: 'newuser@gmail.com',
        fullName: 'Jane Doe',
        provider: 'google',
      });
      expect(res).toBe(true);
      expect(sendMock).toHaveBeenCalledTimes(1);
      expect(sendMock.mock.calls[0][0].subject).toContain('New User Sign-Up Alert: newuser@gmail.com');
    });

    it('sendAdminIntakeLeadNotification formats and sends correctly', async () => {
      const res = await sendAdminIntakeLeadNotification({
        scopeCode: 'SCOPE-LEAD-01',
        companyName: 'Lead Corp',
        contactEmail: 'lead@corp.com',
        baseEngineTitle: 'SaaS Platform',
        totalCostINR: 120000,
        totalCostUSD: 1500,
      });
      expect(res).toBe(true);
      expect(sendMock).toHaveBeenCalledTimes(1);
      expect(sendMock.mock.calls[0][0].subject).toContain('New Intake Lead: Lead Corp (SCOPE-LEAD-01)');
    });

    it('sendAdminScopeSavedNotification formats and sends correctly', async () => {
      const res = await sendAdminScopeSavedNotification({
        scopeCode: 'SCOPE-SAVED-01',
        companyName: 'Saved Corp',
        clientEmail: 'client@saved.com',
        baseEngineTitle: 'Full-Stack Web Engine',
        totalCostINR: 95000,
        totalCostUSD: 1200,
      });
      expect(res).toBe(true);
      expect(sendMock).toHaveBeenCalledTimes(1);
      expect(sendMock.mock.calls[0][0].subject).toContain('Client Scope Confirmed: Saved Corp (SCOPE-SAVED-01)');
    });

    it('sendPaymentConfirmationNotifications sends both admin and client receipts', async () => {
      const res = await sendPaymentConfirmationNotifications({
        clientEmail: 'payer@company.com',
        clientName: 'John Payer',
        projectName: 'Company Inc',
        scopeCode: 'SCOPE-PAY-01',
        amount: 45000,
        currency: 'INR',
        paymentId: 'pay_rzp_deposit_001',
      });
      expect(res).toBe(true);
      expect(sendMock).toHaveBeenCalledTimes(2);
    });

    it('sendAdminChangeOrderNotification alerts admin on client submission', async () => {
      const res = await sendAdminChangeOrderNotification({
        changeOrderNumber: 'CO-01',
        scopeCode: 'SCOPE-01',
        companyName: 'Client Co',
        clientEmail: 'client@co.com',
        addedFeatures: ['Feature A'],
        removedFeatures: [],
        priceDeltaINR: 15000,
        priceDeltaUSD: 200,
      });
      expect(res).toBe(true);
      expect(sendMock).toHaveBeenCalledTimes(1);
      expect(sendMock.mock.calls[0][0].subject).toContain('Change Order Submitted: CO-01 (Client Co)');
    });

    it('sendAdminOnboardingCompletedNotification notifies admin on 100% checklist', async () => {
      const res = await sendAdminOnboardingCompletedNotification({
        scopeCode: 'SCOPE-01',
        companyName: 'Client Co',
        clientEmail: 'client@co.com',
        checklistSummary: 'brand_assets_uploaded: true\ndomain_dns_ready: true',
      });
      expect(res).toBe(true);
      expect(sendMock).toHaveBeenCalledTimes(1);
      expect(sendMock.mock.calls[0][0].subject).toContain('Onboarding Checklist 100% Complete');
    });

    it('sendHotLeadAlertNotification sends executive alert for high-value prospect', async () => {
      const res = await sendHotLeadAlertNotification({
        sessionId: 'session_hot_123',
        scopeCode: 'SCOPE-HOT-99',
        userQuery: 'We need an enterprise SaaS with pgvector AI search and Stripe payments.',
        totalINR: 320000,
        totalUSD: 4200,
        engine: 'saas',
        featureCount: 4,
        featureLabels: ['Authentication', 'Payments', 'AI Vector Search', 'Analytics'],
        turnIndex: 2,
        visitorCountry: 'US',
        userEmail: 'cto@futurecorp.com',
      });
      expect(res).toBe(true);
      expect(sendMock).toHaveBeenCalledTimes(1);
      const call = sendMock.mock.calls[0][0];
      expect(call.to).toBe('prateek@test.com');
      expect(call.subject).toContain('HOT SCOPING LEAD: $4,200 / ₹3,20,000 [SAAS] (US)');
      expect(call.html).toContain('cto@futurecorp.com');
      expect(call.html).toContain('AI Vector Search');
      expect(call.html).toContain('enterprise SaaS with pgvector');
    });

    it('sendHotLeadAlertNotification handles physical escrow escalation subject', async () => {
      const res = await sendHotLeadAlertNotification({
        sessionId: 'session_escrow_456',
        userQuery: 'Can you come physically paint my bedroom walls?',
        totalINR: 0,
        totalUSD: 0,
        engine: 'saas',
        featureCount: 0,
        featureLabels: [],
        turnIndex: 1,
        visitorCountry: 'IN',
        isEscrow: true,
      });
      expect(res).toBe(true);
      expect(sendMock).toHaveBeenCalledTimes(1);
      const call = sendMock.mock.calls[0][0];
      expect(call.subject).toContain('ESCROW ESCALATION: Bespoke/Physical Inquiry (IN)');
      expect(call.html).toContain('Executive Escrow Escalation');
    });

    it('sendUserWelcomeNotification uses seller.json city (New Delhi) and async workspace copy', async () => {
      const res = await sendUserWelcomeNotification({
        email: 'founder@acme.com',
        fullName: 'Ada Lovelace',
      });
      expect(res).toBe(true);
      const call = sendMock.mock.calls[0][0];
      expect(call.to).toBe('founder@acme.com');
      expect(call.html).toContain('New Delhi, India');
      expect(call.html).not.toContain('Bengaluru');
      expect(call.html).not.toContain('schedule a technical walkthrough');
      expect(call.html).toContain('Project Messages');
    });

    it('dispatches file upload notifications to admin (from client) and client (from admin)', async () => {
      const adminOk = await sendProjectFileUploadedNotification({
        recipientRole: 'admin',
        uploaderEmail: 'client@acme.com',
        scopeCode: 'SCOPE-100',
        companyName: 'Acme Corp',
        fileName: 'brand-assets.zip',
        fileSizeBytes: 4096,
        contentType: 'application/zip',
      });
      expect(adminOk).toBe(true);
      expect(sendMock.mock.calls[0][0].to).toBe('prateek@test.com');
      expect(sendMock.mock.calls[0][0].subject).toBe('[Client File] SCOPE-100: brand-assets.zip');

      const clientOk = await sendProjectFileUploadedNotification({
        recipientRole: 'client',
        recipientEmail: 'client@acme.com',
        uploaderEmail: 'prateeqsharma@gmail.com',
        scopeCode: 'SCOPE-100',
        companyName: 'Acme Corp',
        fileName: 'architecture.pdf',
        fileSizeBytes: 8192,
        contentType: 'application/pdf',
      });
      expect(clientOk).toBe(true);
      expect(sendMock.mock.calls[1][0].to).toBe('client@acme.com');
      expect(sendMock.mock.calls[1][0].subject).toContain('SCOPE-100: architecture.pdf');
    });

    it('dispatches admin milestone approval and immediate client build log event notifications', async () => {
      const approvalOk = await sendAdminMilestoneApprovalNotification({
        scopeCode: 'SCOPE-200',
        companyName: 'Vertex AI',
        clientEmail: 'cto@vertex.ai',
        milestoneKey: 'staging',
        deliveryStage: 'staging',
        checklist: [{ label: 'Tested mobile', checked: true }],
        notes: 'Ready for launch.',
      });
      expect(approvalOk).toBe(true);
      expect(sendMock.mock.calls[0][0].to).toBe('prateek@test.com');
      expect(sendMock.mock.calls[0][0].subject).toContain('[Milestone Sign-Off] SCOPE-200');
      expect(sendMock.mock.calls[0][0].html).toContain('Ready for launch.');

      const eventOk = await sendClientBuildLogEventNotification({
        clientEmail: 'cto@vertex.ai',
        scopeCode: 'SCOPE-200',
        companyName: 'Vertex AI',
        eventType: 'blocker',
        title: 'Need DNS TXT verification',
        body: 'Please add the DKIM record in Cloudflare.',
      });
      expect(eventOk).toBe(true);
      expect(sendMock.mock.calls[1][0].to).toBe('cto@vertex.ai');
      expect(sendMock.mock.calls[1][0].subject).toBe('[BLOCKER] SCOPE-200: Need DNS TXT verification');
    });

    it('dispatches invoice issued, overdue reminder (day 0 vs >0), trial expiry, and admin lifecycle summary emails', async () => {
      const invOk = await sendClientInvoiceIssuedNotification({
        clientEmail: 'billing@acme.com',
        clientName: 'Acme Billing',
        invoiceNumber: 'INV-2627-0001',
        amount: 59000,
        currency: 'INR',
        milestoneName: 'Phase 1 Deposit',
        paymentUrl: 'https://rzp.io/i/test123',
        dueDate: '2026-12-20',
        taxAmount: 9000,
        lineItems: [{ description: 'Web Engineering', quantity: 1, amount: 50000 }],
      });
      expect(invOk).toBe(true);
      expect(sendMock.mock.calls[0][0].html).toContain('https://rzp.io/i/test123');
      expect(sendMock.mock.calls[0][0].html).toContain('Pay Invoice Securely');
      expect(sendMock.mock.calls[0][0].html).toContain('Applicable Tax / GST');

      const noUrlInvOk = await sendClientInvoiceIssuedNotification({
        clientEmail: 'billing@acme.com',
        invoiceNumber: 'INV-2627-0002',
        amount: 500,
        currency: 'USD',
        paymentUrl: '',
      });
      expect(noUrlInvOk).toBe(true);
      expect(sendMock.mock.calls[1][0].html).not.toContain('Pay Invoice Securely');

      const dueTodayOk = await sendOverdueInvoiceReminderNotification({
        clientEmail: 'billing@acme.com',
        invoiceNumber: 'INV-2627-0001',
        amount: 59000,
        currency: 'INR',
        dueDate: '2026-12-08',
        daysOverdue: 0,
      });
      expect(dueTodayOk).toBe(true);
      expect(sendMock.mock.calls[2][0].subject).toContain('is due today');
      expect(sendMock.mock.calls[2][0].html).toContain('is due today');

      const pastDueOk = await sendOverdueInvoiceReminderNotification({
        clientEmail: 'billing@acme.com',
        invoiceNumber: 'INV-2627-0001',
        amount: 59000,
        currency: 'INR',
        dueDate: '2026-12-01',
        daysOverdue: 7,
      });
      expect(pastDueOk).toBe(true);
      expect(sendMock.mock.calls[3][0].subject).toContain('is overdue');
      expect(sendMock.mock.calls[3][0].html).toContain('7 day(s) ago');

      const trialExpiringOk = await sendTrialExpiryReminderNotification({
        recipientEmail: 'owner@acme.com',
        tenantName: 'Acme RAG',
        tenantId: 'ten-1',
        planTier: 'starter',
        status: 'expiring',
        daysRemaining: 1,
        trialEndsAt: '2026-12-09',
      });
      expect(trialExpiringOk).toBe(true);
      expect(sendMock.mock.calls[4][0].subject).toContain('expires soon');

      const summaryOk = await sendAdminLifecycleSummaryNotification({
        expiringTrialsCount: 1,
        expiredTrialsCount: 0,
        overdueInvoicesCount: 1,
        emailsSentCount: 2,
        overdueDetails: [
          { invoiceNumber: 'INV-2627-0001', clientEmail: 'billing@acme.com', amount: 59000, currency: 'INR', dueDate: '2026-12-01' },
        ],
        trialDetails: [{ tenantName: 'Acme RAG', status: 'expiring', trialEndsAt: '2026-12-09' }],
      });
      expect(summaryOk).toBe(true);
      expect(sendMock.mock.calls[5][0].to).toBe('prateek@test.com');
      expect(sendMock.mock.calls[5][0].subject).toContain('[Lifecycle Cron]');
    });
  });
});
