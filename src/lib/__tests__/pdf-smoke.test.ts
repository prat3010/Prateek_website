import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToBuffer, type DocumentProps } from '@react-pdf/renderer';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ServicesAndPricingPDF } from '@/components/pdf/ServicesAndPricingPDF';
import { MiddlemanAgreementPDF } from '@/components/pdf/MiddlemanAgreementPDF';
import { ScopingBriefPDF } from '@/components/pdf/ScopingBriefPDF';
import { ProposalExecutiveBriefPDF } from '@/components/pdf/ProposalExecutiveBriefPDF';
import { DeveloperResumePDF } from '@/components/pdf/DeveloperResumePDF';
import { InvoicePDF } from '@/components/pdf/InvoicePDF';
import type { InvoiceEntity } from '@/lib/clientOrder';
import { cleanPDFText } from '@/components/pdf/pdfTheme';
import { registerPdfFontsServer } from '@/components/pdf/pdfFontsServer';

function pageCount(pdfBuffer: Buffer): number {
  const raw = pdfBuffer.toString('latin1');
  const match = raw.match(/\/Count (\d+)/);
  return match ? parseInt(match[1], 10) : 0;
}

async function renderToPdf(element: React.ReactElement<DocumentProps>): Promise<Buffer> {
  registerPdfFontsServer();
  return renderToBuffer(element);
}

describe('commercial PDF render smoke tests', () => {
  it.each([
    ['azure', false],
    ['noir', true],
  ] as const)('ServicesAndPricingPDF renders a valid 6-page PDF in %s theme', async (_theme, isNoir) => {
    const pdf = await renderToPdf(
      React.createElement(ServicesAndPricingPDF, { isNoir }) as React.ReactElement<DocumentProps>,
    );
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount(pdf)).toBe(6);

    const tmp = path.join(os.tmpdir(), `pricing_${isNoir ? 'noir' : 'azure'}_${Date.now()}.pdf`);
    fs.writeFileSync(tmp, pdf);
    process.env.__PRICING_PDF_PATH__ = tmp;
  }, 60000);

  it.each([
    ['azure', false],
    ['noir', true],
  ] as const)('ScopingBriefPDF renders a valid 3-page PDF with config-derived fallback totals in %s theme', async (_theme, isNoir) => {
    const pdf = await renderToPdf(
      React.createElement(ScopingBriefPDF, { isNoir }) as React.ReactElement<DocumentProps>,
    );
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount(pdf)).toBe(3);

    const tmp = path.join(os.tmpdir(), `scoping_${isNoir ? 'noir' : 'azure'}_${Date.now()}.pdf`);
    fs.writeFileSync(tmp, pdf);
    process.env.__SCOPING_PDF_PATH__ = tmp;
  }, 60000);

  it.each([
    ['azure', false],
    ['noir', true],
  ] as const)('ProposalExecutiveBriefPDF renders a valid 1-page PDF in %s theme', async (_theme, isNoir) => {
    const pdf = await renderToPdf(
      React.createElement(ProposalExecutiveBriefPDF, { isNoir }) as React.ReactElement<DocumentProps>,
    );
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount(pdf)).toBe(1);

    const tmp = path.join(os.tmpdir(), `executive_${isNoir ? 'noir' : 'azure'}_${Date.now()}.pdf`);
    fs.writeFileSync(tmp, pdf);
    process.env.__EXECUTIVE_PDF_PATH__ = tmp;
  }, 60000);

  it.each([
    ['azure', false],
    ['noir', true],
  ] as const)('MiddlemanAgreementPDF renders a valid 3-page PDF in %s theme', async (_theme, isNoir) => {
    const pdf = await renderToPdf(
      React.createElement(MiddlemanAgreementPDF, { isNoir }) as React.ReactElement<DocumentProps>,
    );
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount(pdf)).toBe(3);

    const tmp = path.join(os.tmpdir(), `middleman_${isNoir ? 'noir' : 'azure'}_${Date.now()}.pdf`);
    fs.writeFileSync(tmp, pdf);
    process.env.__MIDDLEMAN_PDF_PATH__ = tmp;
  }, 60000);

  it.each([
    ['azure', false],
    ['noir', true],
  ] as const)('DeveloperResumePDF renders a valid PDF in %s theme', async (_theme, isNoir) => {
    const pdf = await renderToPdf(
      React.createElement(DeveloperResumePDF, { activePersona: 'ai', isNoir }) as React.ReactElement<DocumentProps>,
    );
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount(pdf)).toBeGreaterThanOrEqual(1);

    const tmp = path.join(os.tmpdir(), `resume_${isNoir ? 'noir' : 'azure'}_${Date.now()}.pdf`);
    fs.writeFileSync(tmp, pdf);
    process.env.__RESUME_PDF_PATH__ = tmp;
  }, 60000);

  it.each([
    ['azure', false],
    ['noir', true],
  ] as const)('InvoicePDF renders a valid PDF in %s theme with sanitized INR amounts', async (_theme, isNoir) => {
    const sampleInvoice: InvoiceEntity = {
      id: 'inv-test-123',
      invoice_number: 'INV-2026-TEST',
      customer_name: 'Test Client Corp',
      customer_email: 'client@example.com',
      milestone_name: 'Phase 1 MVP Architecture',
      amount: 118000,
      currency: 'INR',
      payment_status: 'pending',
      created_at: new Date().toISOString(),
      is_gst: true,
      place_of_supply: 'Delhi',
      customer_notes: 'Payment includes ₹18,000 GST deposit 🚀',
      terms_and_conditions: 'Standard commercial contract terms • ₹ INR currency basis',
      line_items: [
        {
          name: 'Next.js 16 Web Application ⚡',
          description: 'Custom SaaS platform build with ₹1,00,000 milestone value',
          sac_hsn: '998314',
          rate: 100000,
          quantity: 1,
          tax_rate: 18,
          tax_amount: 18000,
          total: 118000,
          subtotal: 100000,
        },
      ],
      tax_breakup: {
        cgst_rate: 9,
        cgst_amount: 9000,
        sgst_rate: 9,
        sgst_amount: 9000,
        total_tax: 18000,
        is_interstate: false,
      },
    };

    const pdf = await renderToPdf(
      React.createElement(InvoicePDF, { invoice: sampleInvoice, isNoir }) as React.ReactElement<DocumentProps>,
    );
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount(pdf)).toBeGreaterThanOrEqual(1);
  }, 60000);

  it('cleanPDFText converts rupee symbol and strips emojis cleanly', () => {
    expect(cleanPDFText('₹1,18,000')).toBe('INR 1,18,000');
    expect(cleanPDFText('₹ 50,000')).toBe('INR 50,000');
    expect(cleanPDFText('Deposit: ₹25,000 🚀')).toBe('Deposit: INR 25,000');
    expect(cleanPDFText('Phase 1 ⚡ MVP Build')).toBe('Phase 1 MVP Build');
    expect(cleanPDFText(null)).toBe('');
    expect(cleanPDFText(undefined)).toBe('');
    expect(cleanPDFText('   multiple   spaces   ')).toBe('multiple spaces');
  });

  it('InvoicePDF renders cleanly in corporate B&W print preset with Razorpay link', async () => {
    const sampleInvoice: InvoiceEntity = {
      id: 'inv-corp-123',
      invoice_number: 'INV-2627-0001',
      customer_name: 'Corporate Client Pvt Ltd',
      customer_email: 'finance@client.in',
      milestone_name: '30% Staging Beta Milestone',
      amount: 75000,
      currency: 'INR',
      payment_status: 'issued',
      payment_url: 'https://rzp.io/i/sample-link',
      created_at: new Date().toISOString(),
      is_gst: false,
      line_items: [
        {
          name: 'Staging Beta QA Milestone',
          description: '30% milestone installment',
          sac_hsn: '998314',
          rate: 75000,
          quantity: 1,
          tax_rate: 0,
          tax_amount: 0,
          total: 75000,
          subtotal: 75000,
        },
      ],
      tax_breakup: { total_tax: 0, is_interstate: false },
    };

    const pdf = await renderToPdf(
      React.createElement(InvoicePDF, {
        invoice: sampleInvoice,
        themePreset: 'corporate',
      }) as React.ReactElement<DocumentProps>
    );
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount(pdf)).toBe(1);
  }, 60000);

  it('ScopingBriefPDF renders 3 pages with 40/30/30 milestone split and TCO block', async () => {
    const pdf = await renderToPdf(
      React.createElement(ScopingBriefPDF, {
        isNoir: false,
        currency: 'INR',
        data: {
          companyName: 'Acme AI Labs',
          projectGoal: 'AI SaaS Platform',
          projectCategory: 'Full-Stack SaaS MVP Core',
          features: ['User Auth & Client Portal', 'AI Token & Credit Usage Metering Ledger'],
          paymentStructure: '40/30/30',
          totalBuildCostINR: 200000,
          totalBuildCostUSD: 2500,
          maintenancePlan: 'Standard Care Plan',
          maintenanceCostINR: 10000,
          maintenanceCostUSD: 140,
        },
      }) as React.ReactElement<DocumentProps>
    );
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount(pdf)).toBe(3);
  }, 60000);

  it.each([
    ['azure', false],
    ['noir', true],
  ] as const)('ScopingBriefPDF keeps exact 3 pages with bundle + fixed_price promo breakdown in %s theme', async (_theme, isNoir) => {
    const pdf = await renderToPdf(
      React.createElement(ScopingBriefPDF, {
        isNoir,
        currency: 'INR',
        data: {
          companyName: 'Promo Brief Co',
          projectGoal: 'AI SaaS Platform',
          projectCategory: 'Full-Stack SaaS MVP Core',
          features: [
            'User Auth & Client Portal',
            'AI Token & Credit Usage Metering Ledger',
            'Stripe & Razorpay Subscriptions',
          ],
          paymentStructure: '50/50',
          grossTotalINR: 200000,
          grossTotalUSD: 2500,
          bundleDiscountPercent: 10,
          bundleDiscountAmountINR: 15000,
          bundleDiscountAmountUSD: 200,
          promoCode: {
            code: 'TESTFIVE',
            discountType: 'fixed_price',
            discountValue: 5,
            discountAmountINR: 184995,
            discountAmountUSD: 0,
            promoCurrency: 'INR',
          },
          promoDiscountAmountINR: 184995,
          promoDiscountAmountUSD: 0,
          totalBuildCostINR: 5,
          totalBuildCostUSD: 2300,
          maintenancePlan: 'Standard Care Plan',
          maintenanceCostINR: 10000,
          maintenanceCostUSD: 140,
        },
      }) as React.ReactElement<DocumentProps>
    );
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount(pdf)).toBe(3);
  }, 60000);

  it.each([
    ['azure', false],
    ['noir', true],
  ] as const)('ProposalExecutiveBriefPDF keeps exact 1 page with bundle + fixed_price promo breakdown in %s theme', async (_theme, isNoir) => {
    const pdf = await renderToPdf(
      React.createElement(ProposalExecutiveBriefPDF, {
        isNoir,
        currency: 'INR',
        data: {
          companyName: 'Promo Exec Co',
          projectGoal: 'AI SaaS Platform',
          projectCategory: 'Full-Stack SaaS MVP Core',
          features: ['User Auth & Client Portal', 'AI Token & Credit Usage Metering Ledger'],
          paymentStructure: '50/50',
          grossTotalINR: 180000,
          grossTotalUSD: 2200,
          bundleDiscountPercent: 10,
          bundleDiscountAmountINR: 12000,
          bundleDiscountAmountUSD: 150,
          promoCode: {
            code: 'TESTFIVE',
            discountType: 'fixed_price',
            discountValue: 5,
            discountAmountINR: 167995,
            discountAmountUSD: 0,
            promoCurrency: 'INR',
          },
          promoDiscountAmountINR: 167995,
          promoDiscountAmountUSD: 0,
          totalBuildCostINR: 5,
          totalBuildCostUSD: 2050,
          maintenancePlan: 'Self-Managed',
          maintenanceCostINR: 0,
          maintenanceCostUSD: 0,
        },
      }) as React.ReactElement<DocumentProps>
    );
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount(pdf)).toBe(1);
  }, 60000);

  it.each([
    ['azure', false],
    ['noir', true],
  ] as const)('ScopingBriefPDF FDE diagnosis branch renders exact 3 pages in %s theme', async (_theme, isNoir) => {
    const pdf = await renderToPdf(
      React.createElement(ScopingBriefPDF, {
        isNoir,
        currency: 'USD',
        data: {
          companyName: 'Acme Ops',
          contactEmail: 'ops@acme.com',
          projectGoal: '48-Hour Problem Diagnosis',
          totalBuildCostINR: 20000,
          totalBuildCostUSD: 300,
          discovery: {
            mode: 'fde',
            phase: 'diagnosis',
            status: 'ready_for_review',
            problem_statement: 'Sales spends two days rebuilding quotes manually across email threads and spreadsheets.',
            current_workflow: 'AE gathers requirements via email, copies into Google Sheets, and manually drafts a Word quote.',
            desired_outcome: 'Generate a reliable first draft in under an hour without chasing the sales lead.',
            evidence_links: ['https://loom.com/share/example-quote-walkthrough'],
            diagnosis_summary: 'The bottleneck is undocumented pricing rules and unstructured deal intake, not document formatting.',
            root_cause: 'Missing typed SKU pricing table and manual discount approvals.',
            systems: [
              { name: 'HubSpot', kind: 'system_of_record', owner: 'Sales Ops', access_status: 'requested', integration: 'REST API' },
              { name: 'Pricing Sheet', kind: 'data_source', owner: 'Finance', access_status: 'blocked', integration: 'CSV export' },
            ],
            stakeholders: [{ name: 'Priya', role: 'VP Sales', authority: 'owner' }],
            success_metrics: [{ metric: 'Quote turnaround time', baseline: '2 days', target: '< 2 hours' }],
            pilot_recommendation: {
              decision: 'pilot',
              summary: 'Build a structured intake and rule-checked draft PDF generator for the top 20 SKUs.',
            },
            unknowns: ['HubSpot sandbox availability'],
            assumptions: ['Read-only access suffices for the pilot'],
            out_of_scope: ['Replacing HubSpot'],
          },
        },
      }) as React.ReactElement<DocumentProps>
    );
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount(pdf)).toBe(3);
  }, 60000);

  it('ScopingBriefPDF FDE diagnosis branch stays at 3 pages with long problem/workflow text and many systems/metrics', async () => {
    const longText = 'Operational handoffs across email, spreadsheets, and legacy ERPs cause multi-day quoting delays and margin errors. '.repeat(22);
    const pdf = await renderToPdf(
      React.createElement(ScopingBriefPDF, {
        isNoir: false,
        currency: 'INR',
        data: {
          companyName: 'Stress Test Ops Pvt Ltd',
          contactEmail: 'ops@stresstest.in',
          projectGoal: '48-Hour Problem Diagnosis',
          totalBuildCostINR: 20000,
          totalBuildCostUSD: 300,
          discovery: {
            mode: 'fde',
            phase: 'diagnosis',
            status: 'confirmed',
            problem_statement: longText.slice(0, 2000),
            current_workflow: longText.repeat(2).slice(0, 4000),
            desired_outcome: 'Cut turnaround under 2 hours with zero unapproved margin overrides.',
            evidence_links: Array.from({ length: 5 }, (_, i) => `https://loom.com/share/walkthrough-${i + 1}`),
            diagnosis_summary: longText.slice(0, 2000),
            root_cause: longText.slice(0, 1000),
            systems: Array.from({ length: 12 }, (_, i) => ({
              name: `System ${i + 1}`,
              kind: 'data_source' as const,
              owner: 'Ops Team',
              access_status: 'requested' as const,
              integration: 'REST API',
            })),
            stakeholders: [],
            success_metrics: Array.from({ length: 6 }, (_, i) => ({
              metric: `KPI ${i + 1}`,
              baseline: '2 days',
              target: '< 2 hours',
            })),
            pilot_recommendation: {
              decision: 'pilot',
              summary: 'Build a structured single-workflow pilot targeting the top 20 SKUs first.',
            },
            unknowns: [],
            assumptions: [],
            out_of_scope: [],
          },
        },
      }) as React.ReactElement<DocumentProps>
    );
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pageCount(pdf)).toBe(3);
  }, 60000);
});
