import React from 'react';
import { pdf, type DocumentProps } from '@react-pdf/renderer';
import type { ResumeData } from '../data/resume';
import type { Persona } from '../lib/skills';
import type { Currency, PaymentStructure, PromoDiscountInfo } from '@/lib/pricing';
import { ScopingBriefPDF } from '@/components/pdf/ScopingBriefPDF';
import { ProposalExecutiveBriefPDF } from '@/components/pdf/ProposalExecutiveBriefPDF';
import { DeveloperResumePDF } from '@/components/pdf/DeveloperResumePDF';
import { ServicesAndPricingPDF } from '@/components/pdf/ServicesAndPricingPDF';
import { InvoicePDF } from '@/components/pdf/InvoicePDF';
import type { PdfThemePreset } from '@/components/pdf/pdfTheme';
import type { DiscoveryBrief, InvoiceEntity } from '@/lib/clientOrder';
import { registerPdfFontsClient } from '@/components/pdf/pdfFontsClient';

let fontsRegistered = false;

function ensurePdfFonts() {
  if (!fontsRegistered) {
    registerPdfFontsClient();
    fontsRegistered = true;
  }
}

export interface QuestionnaireData {
  companyName?: string;
  contactEmail?: string;
  contactPhone?: string;
  projectGoal?: string;
  businessKPI?: string;
  targetAudience?: string;
  projectCategory?: string;
  projectStartType?: string;
  designReadiness?: string;
  hostingOwnership?: string;
  taxInvoicingPreference?: string;
  features?: string[];
  assetsStatus?: string;
  inspirationLinks?: string;
  timeline?: string;
  budgetRange?: string;
  maintenancePlan?: string;
  maintenanceCostINR?: number;
  maintenanceCostUSD?: number;
  paymentStructure?: PaymentStructure | string;
  totalBuildCostINR?: number;
  totalBuildCostUSD?: number;
  grossTotalINR?: number;
  grossTotalUSD?: number;
  bundleDiscountPercent?: number;
  bundleDiscountAmountINR?: number;
  bundleDiscountAmountUSD?: number;
  promoCode?: PromoDiscountInfo | null;
  promoDiscountAmountINR?: number;
  promoDiscountAmountUSD?: number;
  additionalNotes?: string;
  discovery?: DiscoveryBrief;
}

function triggerDownloadFallback(blobUrl: string, fileName: string) {
  if (typeof document === 'undefined') return;
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

async function renderAndOpenPDF(element: React.ReactElement<DocumentProps>, fileName: string) {
  // Synchronously open a new blank tab during the user gesture to avoid popup blockers
  const newWindow = typeof window !== 'undefined' ? window.open('about:blank', '_blank') : null;

  try {
    const blob = await pdf(element).toBlob();
    const blobUrl = URL.createObjectURL(blob);

    if (newWindow && !newWindow.closed) {
      try {
        newWindow.location.href = blobUrl;
      } catch {
        // If updating the opened tab fails (e.g. cross-origin/iframe security), fallback to direct download
        try {
          if (!newWindow.closed) newWindow.close();
        } catch {}
        triggerDownloadFallback(blobUrl, fileName);
      }
    } else {
      // Fallback if popup blocker prevented synchronous opening or tab was closed
      triggerDownloadFallback(blobUrl, fileName);
    }
  } catch (err) {
    if (newWindow && !newWindow.closed) {
      try {
        newWindow.close();
      } catch {}
    }
    console.error('Failed to open React-PDF preview:', err);
    throw err;
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      // Strip the `data:<mime>;base64,` prefix, keep only the base64 payload
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(new Error('Failed to read PDF blob.'));
    reader.readAsDataURL(blob);
  });
}

export async function generateQuestionnairePDFBase64(
  resumeData?: ResumeData | null,
  data?: QuestionnaireData,
  isNoir = false,
  currency: Currency = 'INR'
): Promise<{ fileName: string; base64: string }> {
  ensurePdfFonts();
  const fileName = `${(data?.companyName || 'Client').replace(/\s+/g, '_')}_Scoping_Brief_Agreement.pdf`;
  const element = React.createElement(ScopingBriefPDF, { resumeData, data, isNoir, currency }) as unknown as React.ReactElement<DocumentProps>;
  const blob = await pdf(element).toBlob();
  const base64 = await blobToBase64(blob);
  return { fileName, base64 };
}

export async function generateResumePDF(activePersona: Persona, resumeData?: ResumeData | null, isNoir = false) {
  ensurePdfFonts();
  const themeTag = isNoir ? 'noir' : 'azure';
  const fileName = `Prateek_Sharma_Resume_${activePersona}_${themeTag}.pdf`;
  const element = React.createElement(DeveloperResumePDF, { activePersona, resumeData, isNoir }) as unknown as React.ReactElement<DocumentProps>;
  await renderAndOpenPDF(element, fileName);
}

export async function generateQuestionnairePDF(resumeData?: ResumeData | null, data?: QuestionnaireData, isNoir = false, currency: Currency = 'INR') {
  ensurePdfFonts();
  const fileName = `${(data?.companyName || 'Client').replace(/\s+/g, '_')}_Scoping_Brief_Agreement.pdf`;
  const element = React.createElement(ScopingBriefPDF, { resumeData, data, isNoir, currency }) as unknown as React.ReactElement<DocumentProps>;
  await renderAndOpenPDF(element, fileName);
}

export async function generateExecutiveBriefPDF(resumeData?: ResumeData | null, data?: QuestionnaireData, isNoir = false, currency: Currency = 'INR') {
  ensurePdfFonts();
  const fileName = `${(data?.companyName || 'Client').replace(/\s+/g, '_')}_Executive_Pitch_Brief.pdf`;
  const element = React.createElement(ProposalExecutiveBriefPDF, { resumeData, data, isNoir, currency }) as unknown as React.ReactElement<DocumentProps>;
  await renderAndOpenPDF(element, fileName);
}

export async function generateServicesAndPricingPDF(resumeData?: ResumeData | null, isNoir = false) {
  ensurePdfFonts();
  const fileName = `Prateeq_Sharma_Services_And_Pricing_Guide.pdf`;
  const element = React.createElement(ServicesAndPricingPDF, { resumeData, isNoir }) as unknown as React.ReactElement<DocumentProps>;
  await renderAndOpenPDF(element, fileName);
}

export async function generateInvoicePDF(
  invoice: InvoiceEntity,
  isNoir = false,
  themePreset?: PdfThemePreset
) {
  ensurePdfFonts();
  const fileName = `Invoice_${invoice.invoice_number}${themePreset === 'corporate' ? '_Print' : ''}.pdf`;
  const element = React.createElement(InvoicePDF, {
    invoice,
    isNoir,
    themePreset,
  }) as unknown as React.ReactElement<DocumentProps>;
  await renderAndOpenPDF(element, fileName);
}
