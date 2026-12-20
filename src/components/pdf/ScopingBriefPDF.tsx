import React from 'react';
import { Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer';
import type {
  BaseEngineItem,
  BrandAssetOption,
  FeatureItem,
  MaintenancePlanOption,
  ResumeData,
} from '@/data/resume';
import type { QuestionnaireData } from '@/utils/pdfGenerator';
import {
  calcQuote,
  calculateMilestoneBreakdown,
  formatPricePair,
  normalizePaymentStructure,
  ESTIMATE_DISCLAIMER,
  type Currency,
} from '@/lib/pricing';
import questionnaireDefaults from '@/data/intakeQuestionnaireDefaults.json';
import { getPdfTheme, cleanPDFText, type PDFThemeConfig } from './pdfTheme';
import { PdfBrandHeader } from './PdfBrandHeader';
import { PdfFooter } from './PdfFooter';

function createStyles(theme: PDFThemeConfig) {
  return StyleSheet.create({
    page: {
      paddingTop: 24,
      paddingBottom: 32,
      paddingLeft: 28,
      paddingRight: 28,
      fontFamily: theme.bodyFont,
      backgroundColor: theme.pageBg,
      fontSize: 8.5,
      color: theme.textPrimary,
    },
    docHeader: {
      borderBottomWidth: 1,
      borderBottomColor: theme.cardBorder,
      paddingBottom: 5,
      marginBottom: 10,
    },
    docTitle: {
      fontSize: 11,
      fontFamily: theme.headlineBoldFont,
      color: theme.textPrimary,
      textTransform: 'uppercase',
      letterSpacing: 0.04,
    },
    docMeta: {
      fontSize: 7,
      fontFamily: theme.labelFont,
      color: theme.textSecondary,
      marginTop: 2,
      letterSpacing: 0.05,
    },
    metadataCard: {
      backgroundColor: theme.cardBg,
      borderColor: theme.cardBorder,
      borderWidth: 1,
      borderRadius: 4,
      padding: 8,
      marginBottom: 12,
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    metaCol: {
      width: '50%',
      marginBottom: 3,
    },
    metaLabel: {
      fontFamily: theme.labelBoldFont,
      color: theme.textSecondary,
      fontSize: 6.5,
      letterSpacing: 0.05,
    },
    metaVal: {
      color: theme.textPrimary,
      fontSize: 8,
    },
    sectionHeader: {
      fontSize: 8,
      fontFamily: theme.labelBoldFont,
      color: theme.chipText,
      backgroundColor: theme.chipBg,
      borderColor: theme.chipBorder,
      borderWidth: 1,
      padding: '3 6',
      borderRadius: 3,
      marginBottom: 8,
      marginTop: 8,
      borderLeftWidth: 3,
      borderLeftColor: theme.accentColor,
      letterSpacing: 0.05,
    },
    paragraph: {
      fontSize: 8,
      lineHeight: 1.5,
      color: theme.textSecondary,
      marginTop: 8,
      marginBottom: 8,
    },
    table: {
      width: '100%',
      borderColor: theme.cardBorder,
      borderWidth: 1,
      borderRadius: 4,
      overflow: 'hidden',
      marginBottom: 12,
    },
    tableHeader: {
      flexDirection: 'row',
      backgroundColor: theme.tableRowAlt,
      borderBottomWidth: 1,
      borderBottomColor: theme.cardBorder,
      padding: '6 5',
    },
    tableHeaderCell: {
      fontFamily: theme.labelBoldFont,
      fontSize: 6.5,
      color: theme.textPrimary,
      letterSpacing: 0.05,
    },
    tableRow: {
      flexDirection: 'row',
      borderBottomWidth: 1,
      borderBottomColor: theme.tableRowAlt,
      padding: '7 5',
      alignItems: 'center',
    },
    tableRowHighlight: {
      backgroundColor: theme.tableRowAlt,
    },
    tableTotalRow: {
      flexDirection: 'row',
      backgroundColor: theme.headerBg,
      padding: '7 6',
      alignItems: 'center',
    },
    colModule: {
      width: '62%',
      borderRightWidth: 1,
      borderRightColor: theme.cardBorder,
      paddingRight: 6,
    },
    colPrice: {
      width: '38%',
      textAlign: 'right',
      paddingLeft: 6,
    },
    moduleTitle: {
      fontFamily: theme.labelBoldFont,
      fontSize: 7,
      color: theme.textPrimary,
      letterSpacing: 0.02,
      marginBottom: 2,
    },
    moduleDesc: {
      fontSize: 7,
      color: theme.textSecondary,
      marginTop: 3,
      lineHeight: 1.5,
    },
    priceVal: {
      fontFamily: theme.labelBoldFont,
      fontSize: 7.5,
      color: theme.accentColor,
    },
    totalTitle: {
      fontFamily: theme.labelBoldFont,
      fontSize: 7.5,
      color: theme.headerTitle,
      letterSpacing: 0.04,
    },
    totalVal: {
      fontFamily: theme.labelBoldFont,
      fontSize: 9,
      color: theme.accentColor,
      textAlign: 'right',
    },
    fieldRow: {
      marginBottom: 5,
      flexDirection: 'row',
    },
    fieldLabel: {
      fontFamily: theme.labelBoldFont,
      width: '30%',
      color: theme.textSecondary,
      fontSize: 7,
      letterSpacing: 0.03,
    },
    fieldVal: {
      width: '70%',
      color: theme.textPrimary,
      fontSize: 8,
      lineHeight: 1.5,
    },
    termItem: {
      marginBottom: 8,
      fontSize: 7.5,
      color: theme.textSecondary,
      lineHeight: 1.5,
    },
    valueBlurb: {
      borderLeftWidth: 3,
      borderLeftColor: theme.accentColor,
      paddingLeft: 8,
      marginBottom: 12,
    },
    valueBlurbText: {
      fontSize: 8,
      lineHeight: 1.65,
      color: theme.textSecondary,
    },
    sigContainer: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 10,
    },
    sigBox: {
      width: '48%',
      borderColor: theme.cardBorder,
      borderWidth: 1,
      borderRadius: 4,
      padding: 7,
      height: 52,
      backgroundColor: theme.cardBg,
    },
    sigTitle: {
      fontFamily: theme.labelBoldFont,
      fontSize: 6.5,
      color: theme.textSecondary,
      marginBottom: 10,
      letterSpacing: 0.05,
    },
    sigText: {
      fontSize: 7.5,
      color: theme.textPrimary,
      marginTop: 2,
    },
  });
}

interface ScopingBriefPDFProps {
  resumeData?: ResumeData | null;
  data?: QuestionnaireData;
  isNoir?: boolean;
  currency?: Currency;
}

export function ScopingBriefPDF({ resumeData, data, isNoir, currency = 'INR' }: ScopingBriefPDFProps) {
  const theme = getPdfTheme(!!isNoir);
  const styles = createStyles(theme);
  const intakeConfig = resumeData?.intake;

  const engines: BaseEngineItem[] = intakeConfig?.engines?.length
    ? intakeConfig.engines
    : (questionnaireDefaults.engines as BaseEngineItem[]);
  const features: FeatureItem[] = intakeConfig?.features?.length
    ? intakeConfig.features
    : (questionnaireDefaults.features as FeatureItem[]);
  const brandAssets: BrandAssetOption[] = intakeConfig?.brandAssets?.length
    ? intakeConfig.brandAssets
    : (questionnaireDefaults.brandAssets as BrandAssetOption[]);
  const maintenancePlans: MaintenancePlanOption[] = intakeConfig?.maintenancePlans?.length
    ? intakeConfig.maintenancePlans
    : (questionnaireDefaults.maintenancePlans as MaintenancePlanOption[]);

  // Fallbacks derive from the same pricing config as the Scoping Lab wizard,
  // so the quoted total can never drift from the live rate card.
  const defaultQuote = calcQuote(
    engines,
    features,
    brandAssets,
    maintenancePlans,
    {
      engineId: engines.find((e) => e.id === 'multipage')?.id ?? engines[0]?.id ?? '',
      featureIds: ['email'].filter((id) => features.some((f) => f.id === id)),
      brandAssetId: '',
      maintenancePlanId:
        maintenancePlans.find((m) => m.id === 'standard')?.id ??
        maintenancePlans.find((m) => m.priceINR > 0)?.id ??
        '',
    },
    'INR',
  );

  const totalINR = data?.totalBuildCostINR ?? defaultQuote.totalINR;
  const totalUSD = data?.totalBuildCostUSD ?? defaultQuote.totalUSD;
  const bundlePercent = data?.bundleDiscountPercent ?? 0;
  const bundleINR = data?.bundleDiscountAmountINR ?? 0;
  const bundleUSD = data?.bundleDiscountAmountUSD ?? 0;
  const promoObj = data?.promoCode ?? null;
  const promoINR = data?.promoDiscountAmountINR ?? 0;
  const promoUSD = data?.promoDiscountAmountUSD ?? 0;
  const grossINR = data?.grossTotalINR ?? totalINR + bundleINR + promoINR;
  const grossUSD = data?.grossTotalUSD ?? totalUSD + bundleUSD + promoUSD;
  const hasDiscounts = bundleINR > 0 || bundleUSD > 0 || promoINR > 0 || promoUSD > 0 || Boolean(promoObj?.code);
  const maintenanceINR = data?.maintenanceCostINR ?? defaultQuote.maintenancePriceINR;
  const maintenanceUSD = data?.maintenanceCostUSD ?? defaultQuote.maintenancePriceUSD;
  const paymentStructure = normalizePaymentStructure(data?.paymentStructure);
  const milestoneBreakdown = calculateMilestoneBreakdown(totalINR, totalUSD, currency, paymentStructure);

  // Resolve the quoted care plan from the same config so the printed scope/SLA
  // never drifts from the live rate card (fallback: standard paid plan).
  const activeMaintenancePlan =
    maintenancePlans.find((p) => p.name === data?.maintenancePlan) ??
    maintenancePlans.find((p) => p.id === 'standard') ??
    maintenancePlans.find((p) => p.priceINR > 0);
  const maintenanceScope = activeMaintenancePlan
    ? `SLA: ${activeMaintenancePlan.responseTime ?? 'Standard response SLA'} · ${activeMaintenancePlan.includedHours ?? 'Dedicated monthly support hours'}`
    : 'Hosting support, daily DB backups, security updates, and monthly developer hours.';

  const defaultTerms = [
    paymentStructure === '40/30/30'
      ? `1. Payment Milestone Structure (40/30/30): 40% Upfront Deposit (${formatPricePair(milestoneBreakdown.depositINR, milestoneBreakdown.depositUSD, currency)}) to start architecture & sprint, 30% Staging Beta QA (${formatPricePair(milestoneBreakdown.betaINR, milestoneBreakdown.betaUSD, currency)}), and 30% Final Balance (${formatPricePair(milestoneBreakdown.balanceINR, milestoneBreakdown.balanceUSD, currency)}) prior to live launch.`
      : `1. Payment Milestone Structure (50/50): 50% Upfront Deposit (${formatPricePair(milestoneBreakdown.depositINR, milestoneBreakdown.depositUSD, currency)}) required to initiate development & architecture setup. 50% Final Balance (${formatPricePair(milestoneBreakdown.balanceINR, milestoneBreakdown.balanceUSD, currency)}) prior to domain mapping & production handover.`,
    "2. Scope Creep & Change Orders: Any feature, page, or integration requested after signing that is not listed in Section 2 will be classified as a 'Change Order' and quoted separately under a Phase 2 add-on contract.",
    "3. Revision Policy: Includes up to 2 rounds of comprehensive design/layout revisions. Revision requests must be provided in writing within 5 business days of draft delivery.",
    "4. Client Dependencies: Timeline countdown begins ONLY after receiving all required client assets (text, logo, media, API credentials). Client delays in asset delivery will extend final delivery date accordingly.",
    "5. Intellectual Property (IP) Ownership: 100% Intellectual Property and code ownership transfer to Client upon receipt of final payment.",
    "6. Infrastructure & Hosting: Hosting (Vercel), Database (Supabase), Domain Registration, and API costs (OpenAI/Resend) are billed directly to client-owned accounts. Developer is not liable for third-party outages.",
    "7. Maintenance Retainer & SLA: Selected Care Plan is billed monthly post-launch. Includes defined SLA response times, automated backups, and dedicated monthly development hours.",
  ];
  const terms = intakeConfig?.termsAndConditions?.length
    ? [defaultTerms[0], ...intakeConfig.termsAndConditions.slice(1)]
    : defaultTerms;

  const companyName = cleanPDFText(data?.companyName) || 'Client Company';
  const projectGoal = cleanPDFText(data?.projectGoal) || 'Lead Generation & Direct Sales';
  const targetAudience = cleanPDFText(data?.targetAudience) || 'Tech Founders, SMB Owners, B2B Clients';
  const projectCategory = cleanPDFText(data?.projectCategory) || 'Multi-Page Web App Engine';
  const assetsStatus = cleanPDFText(data?.assetsStatus) || 'All Brand Assets Ready';

  if (data?.discovery?.mode === 'fde') {
    const d = data.discovery;
    const clipPdfText = (value: string | undefined, maxChars: number): string => {
      const cleaned = cleanPDFText(value);
      if (cleaned.length <= maxChars) return cleaned;
      return `${cleaned.slice(0, maxChars - 3).trimEnd()}...`;
    };
    const feeText = cleanPDFText(formatPricePair(totalINR, totalUSD, currency));
    const shownSystems = d.systems.slice(0, 8);
    const remainingSystems = Math.max(0, d.systems.length - shownSystems.length);
    const shownMetrics = d.success_metrics.slice(0, 5);
    const remainingMetrics = Math.max(0, d.success_metrics.length - shownMetrics.length);
    const shownEvidenceLinks = (d.evidence_links || []).slice(0, 5).map((u) => clipPdfText(u, 90));
    const fdeTerms = [
      `1. Free Fit Review & Fee Terms: No charge until the 24-hour fit review confirms a good fit. Once the 48-hour diagnosis begins, the flat fee (${feeText}) is 100% upfront and non-refundable (you keep all findings even if we recommend "do not build").`,
      '2. 30-Day Pilot Credit: 100% of the diagnostic fee is credited toward any fixed-scope pilot approved within 30 calendar days of diagnosis delivery.',
      '3. Data Hygiene: Do not share raw passwords, API keys, or DB connection strings. Access is coordinated via collaborator invites or 1Password/Doppler links.',
      '4. Clean Exit: If we recommend "do not build" or you pause after diagnosis, there is zero obligation to proceed to a pilot.',
    ];
    return (
      <Document title={`${companyName.replace(/\s+/g, '_')}_Problem_Diagnosis_Brief`}>
        {/* PAGE 1: PROBLEM BRIEF & FEE SUMMARY */}
        <Page size="A4" style={styles.page}>
          <PdfBrandHeader
            theme={theme}
            title="PRATEEQ.IN"
            subtitle="PROBLEM-FIRST DIAGNOSIS // DIAGNOSE -> PILOT -> EXPAND"
          />
          <View style={styles.docHeader}>
            <Text style={styles.docTitle}>48-HOUR PROBLEM DIAGNOSIS BRIEF</Text>
            <Text style={styles.docMeta}>Prateeq Sharma | Problem-First Engineering | REF: PRTQ-DIAG-2026</Text>
          </View>
          <View style={styles.metadataCard}>
            <View style={styles.metaCol}>
              <Text style={styles.metaLabel}>DATE</Text>
              <Text style={styles.metaVal}>{new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</Text>
            </View>
            <View style={styles.metaCol}>
              <Text style={styles.metaLabel}>CLIENT / TEAM</Text>
              <Text style={styles.metaVal}>{companyName}</Text>
            </View>
            <View style={styles.metaCol}>
              <Text style={styles.metaLabel}>CONTACT EMAIL</Text>
              <Text style={styles.metaVal}>{cleanPDFText(data?.contactEmail) || '___________________________'}</Text>
            </View>
            <View style={styles.metaCol}>
              <Text style={styles.metaLabel}>PHASE / STATUS</Text>
              <Text style={styles.metaVal}>{cleanPDFText(`${d.phase} / ${d.status}`)}</Text>
            </View>
          </View>
          <Text style={styles.sectionHeader}>1. SUBMITTED SYMPTOM BRIEF</Text>
          <View style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>What is stuck:</Text>
            <Text style={styles.fieldVal}>{clipPdfText(d.problem_statement, 650) || 'Pending intake'}</Text>
          </View>
          <View style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>Current workflow:</Text>
            <Text style={styles.fieldVal}>{clipPdfText(d.current_workflow, 800) || 'Pending intake'}</Text>
          </View>
          {d.desired_outcome ? (
            <View style={styles.fieldRow}>
              <Text style={styles.fieldLabel}>Desired outcome:</Text>
              <Text style={styles.fieldVal}>{clipPdfText(d.desired_outcome, 300)}</Text>
            </View>
          ) : null}
          {shownEvidenceLinks.length ? (
            <View style={styles.fieldRow}>
              <Text style={styles.fieldLabel}>Evidence links:</Text>
              <Text style={styles.fieldVal}>{clipPdfText(shownEvidenceLinks.join(' | '), 260)}</Text>
            </View>
          ) : null}
          <Text style={styles.sectionHeader}>2. FLAT DIAGNOSTIC FEE SUMMARY</Text>
          <View style={styles.table}>
            <View style={styles.tableTotalRow} wrap={false}>
              <View style={styles.colModule}>
                <Text style={styles.totalTitle}>48-HOUR PROBLEM DIAGNOSIS (100% UPFRONT AFTER FIT REVIEW)</Text>
                <Text style={styles.moduleDesc}>Credited 100% toward any pilot scope approved within 30 calendar days.</Text>
              </View>
              <View style={styles.colPrice}>
                <Text style={styles.totalVal}>{feeText}</Text>
              </View>
            </View>
          </View>
          <PdfFooter theme={theme} leftText="CONFIDENTIAL PROBLEM DIAGNOSIS BRIEF // GENERATED BY PRATEEQ.IN" />
        </Page>

        {/* PAGE 2: DIAGNOSIS, SYSTEMS & METRICS */}
        <Page size="A4" style={styles.page}>
          <View style={styles.docHeader}>
            <Text style={styles.docTitle}>DIAGNOSIS FINDINGS, SYSTEMS &amp; PILOT RECOMMENDATION</Text>
            <Text style={styles.docMeta}>Prateeq Sharma | Problem-First Engineering | Section 3 &amp; 4</Text>
          </View>
          <Text style={styles.sectionHeader}>3. DIAGNOSIS &amp; ROOT CAUSE</Text>
          <Text style={styles.paragraph}>{clipPdfText(d.diagnosis_summary, 900) || 'Pending 48-hour diagnosis review.'}</Text>
          {d.root_cause ? (
            <View style={styles.fieldRow}>
              <Text style={styles.fieldLabel}>Root cause:</Text>
              <Text style={styles.fieldVal}>{clipPdfText(d.root_cause, 450)}</Text>
            </View>
          ) : null}
          <Text style={styles.sectionHeader}>4. SYSTEMS, METRICS &amp; PILOT RECOMMENDATION</Text>
          {shownSystems.length > 0 ? shownSystems.map((sys, idx) => (
            <Text key={idx} style={styles.termItem}>{clipPdfText(`- ${sys.name} (${sys.kind}) | ${sys.access_status} | ${sys.integration}`, 140)}</Text>
          )) : <Text style={styles.paragraph}>Systems and access requirements are mapped during diagnosis.</Text>}
          {remainingSystems > 0 ? (
            <Text style={styles.termItem}>{`+ ${remainingSystems} more system(s) in the client workspace / Markdown export.`}</Text>
          ) : null}
          {shownMetrics.length > 0 ? shownMetrics.map((m, idx) => (
            <Text key={idx} style={styles.termItem}>{clipPdfText(`Metric: ${m.metric} (${m.baseline} -> ${m.target})`, 140)}</Text>
          )) : null}
          {remainingMetrics > 0 ? (
            <Text style={styles.termItem}>{`+ ${remainingMetrics} more metric(s) in the client workspace / Markdown export.`}</Text>
          ) : null}
          {d.pilot_recommendation ? (
            <View style={styles.valueBlurb}>
              <Text style={styles.valueBlurbText}>{clipPdfText(`[${d.pilot_recommendation.decision}] ${d.pilot_recommendation.summary}`, 500)}</Text>
            </View>
          ) : null}
          <PdfFooter theme={theme} leftText="CONFIDENTIAL PROBLEM DIAGNOSIS BRIEF // GENERATED BY PRATEEQ.IN" />
        </Page>

        {/* PAGE 3: TERMS & SIGN-OFF */}
        <Page size="A4" style={styles.page}>
          <View style={styles.docHeader}>
            <Text style={styles.docTitle}>DIAGNOSTIC ENGAGEMENT TERMS &amp; SIGN-OFF</Text>
            <Text style={styles.docMeta}>Prateeq Sharma | Problem-First Engineering | Section 5 &amp; 6</Text>
          </View>
          <Text style={styles.sectionHeader}>5. DIAGNOSTIC TERMS</Text>
          {fdeTerms.map((term, idx) => (
            <Text key={idx} style={styles.termItem}>{cleanPDFText(term)}</Text>
          ))}
          <Text style={styles.sectionHeader}>6. ACKNOWLEDGEMENT</Text>
          <View style={styles.sigContainer}>
            <View style={styles.sigBox}>
              <Text style={styles.sigTitle}>CLIENT</Text>
              <Text style={styles.sigText}>NAME: {companyName}</Text>
              <Text style={styles.sigText}>DATE: _______________</Text>
            </View>
            <View style={styles.sigBox}>
              <Text style={styles.sigTitle}>PRINCIPAL ENGINEER</Text>
              <Text style={styles.sigText}>NAME: Prateeq Sharma</Text>
              <Text style={styles.sigText}>DATE: {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</Text>
            </View>
          </View>
          <PdfFooter theme={theme} leftText="CONFIDENTIAL PROBLEM DIAGNOSIS BRIEF // GENERATED BY PRATEEQ.IN" />
        </Page>
      </Document>
    );
  }

  return (
    <Document title={`${companyName.replace(/\s+/g, '_')}_Itemized_Scoping_Proposal`}>
      {/* ================= PAGE 1 ================= */}
      <Page size="A4" style={styles.page}>
        <PdfBrandHeader
          theme={theme}
          title="PRATEEQ.IN"
          subtitle="FULL-STACK & AI ARCHITECTURE // SCOPING & QUOTATION"
        />

        <View style={styles.docHeader}>
          <Text style={styles.docTitle}>EXECUTIVE COMMERCIAL PROPOSAL & SCOPING SPECIFICATION</Text>
          <Text style={styles.docMeta}>Prateeq Sharma | Engineering & Custom Web Builds | REF: PRTQ-QUOTE-2026</Text>
        </View>

        <View style={styles.metadataCard}>
          <View style={styles.metaCol}>
            <Text style={styles.metaLabel}>PROPOSAL DATE</Text>
            <Text style={styles.metaVal}>{new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</Text>
          </View>
          <View style={styles.metaCol}>
            <Text style={styles.metaLabel}>CLIENT / COMPANY</Text>
            <Text style={styles.metaVal}>{companyName}</Text>
          </View>
          <View style={styles.metaCol}>
            <Text style={styles.metaLabel}>CONTACT EMAIL</Text>
            <Text style={styles.metaVal}>{cleanPDFText(data?.contactEmail) || '___________________________'}</Text>
          </View>
          <View style={styles.metaCol}>
            <Text style={styles.metaLabel}>PHONE / WHATSAPP</Text>
            <Text style={styles.metaVal}>{cleanPDFText(data?.contactPhone) || '___________________________'}</Text>
          </View>
          <View style={styles.metaCol}>
            <Text style={styles.metaLabel}>TARGET LAUNCH SPRINT</Text>
            <Text style={styles.metaVal}>{cleanPDFText(data?.timeline) || 'Standard Turnaround (2–4 Weeks)'}</Text>
          </View>
        </View>

        <View style={styles.valueBlurb}>
          <Text style={styles.valueBlurbText}>
            {'This proposal has been prepared exclusively for '}
            <Text style={{ fontFamily: theme.labelBoldFont, color: theme.textPrimary }}>{companyName}</Text>
            {'. Every line item below reflects a handcrafted engineering engagement — not a template, not a page builder, not a tool with a monthly lock-in. You receive full codebase ownership, live production infrastructure, and direct engineering access throughout the build. The same quality of work that powers prateeq.in, built specifically for your business.'}
          </Text>
        </View>

        <Text style={styles.sectionHeader}>1. BUSINESS OBJECTIVES & AUDIENCE PERSONA</Text>
        <View style={styles.fieldRow}>
          <Text style={styles.fieldLabel}>Primary Business Goal:</Text>
          <Text style={styles.fieldVal}>{projectGoal}</Text>
        </View>
        {data?.businessKPI ? (
          <View style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>Target Business KPI:</Text>
            <Text style={styles.fieldVal}>{cleanPDFText(data.businessKPI)}</Text>
          </View>
        ) : null}
        <View style={styles.fieldRow}>
          <Text style={styles.fieldLabel}>Target Audience Persona:</Text>
          <Text style={styles.fieldVal}>{targetAudience}</Text>
        </View>

        <Text style={styles.sectionHeader}>2. ITEMIZED COMMERCIAL INVESTMENT SUMMARY</Text>
        <View style={styles.table}>
          <View style={styles.tableHeader}>
            <Text style={[styles.tableHeaderCell, styles.colModule]}>ARCHITECTURE ENGINE & MODULE LINE ITEMS</Text>
            <Text style={[styles.tableHeaderCell, styles.colPrice]}>COMMERCIAL VALUE</Text>
          </View>

          <View style={[styles.tableRow, styles.tableRowHighlight]} wrap={false}>
            <View style={styles.colModule}>
              <Text style={styles.moduleTitle}>Base Architecture Engine ({projectCategory})</Text>
              <Text style={styles.moduleDesc}>Next.js 16 App Router, Responsive Motion UI, Telemetry, SEO Schema, Vercel Setup</Text>
            </View>
            <View style={styles.colPrice}>
              <Text style={styles.priceVal}>Base Included</Text>
            </View>
          </View>

          {data?.features?.map((feat, idx) => (
            <View key={idx} style={styles.tableRow} wrap={false}>
              <View style={styles.colModule}>
                <Text style={styles.moduleTitle}>{cleanPDFText(feat)}</Text>
                <Text style={styles.moduleDesc}>Production-grade module integration & automated testing</Text>
              </View>
              <View style={styles.colPrice}>
                <Text style={styles.priceVal}>Included in Scope</Text>
              </View>
            </View>
          ))}

          <View style={styles.tableRow} wrap={false}>
            <View style={styles.colModule}>
              <Text style={styles.moduleTitle}>Brand Identity & Copywriting Readiness</Text>
              <Text style={styles.moduleDesc}>{assetsStatus}</Text>
            </View>
            <View style={styles.colPrice}>
              <Text style={styles.priceVal}>Included</Text>
            </View>
          </View>

          {hasDiscounts ? (
            <View style={[styles.tableRow, { paddingTop: 4, paddingBottom: 4 }]} wrap={false}>
              <View style={styles.colModule}>
                <Text style={styles.moduleDesc}>
                  {cleanPDFText(
                    `Gross Subtotal: ${formatPricePair(grossINR, grossUSD, currency)}` +
                      (bundlePercent > 0 ? ` | Volume Bundle (-${bundlePercent}%): -${formatPricePair(bundleINR, bundleUSD, currency)}` : '') +
                      (promoObj?.code || promoINR > 0 || promoUSD > 0
                        ? ` | ${promoObj?.discountType === 'fixed_price' ? 'Fixed Total' : 'Promo'} (${promoObj?.code || 'APPLIED'}): -${formatPricePair(promoINR, promoUSD, currency)}`
                        : '')
                  )}
                </Text>
              </View>
              <View style={styles.colPrice}>
                <Text style={styles.priceVal}>Verified</Text>
              </View>
            </View>
          ) : null}

          <View style={styles.tableTotalRow} wrap={false}>
            <View style={styles.colModule}>
              <Text style={styles.totalTitle}>ESTIMATED TOTAL BUILD INVESTMENT ({paymentStructure})</Text>
              <Text style={styles.moduleDesc}>
                {paymentStructure === '40/30/30'
                  ? cleanPDFText(
                      `40% Kickoff: ${formatPricePair(milestoneBreakdown.depositINR, milestoneBreakdown.depositUSD, currency)} | 30% Staging: ${formatPricePair(milestoneBreakdown.betaINR, milestoneBreakdown.betaUSD, currency)} | 30% Live: ${formatPricePair(milestoneBreakdown.balanceINR, milestoneBreakdown.balanceUSD, currency)}`
                    )
                  : cleanPDFText(
                      `50% Kickoff: ${formatPricePair(milestoneBreakdown.depositINR, milestoneBreakdown.depositUSD, currency)} | 50% Live Launch: ${formatPricePair(milestoneBreakdown.balanceINR, milestoneBreakdown.balanceUSD, currency)}`
                    )}
              </Text>
            </View>
            <View style={styles.colPrice}>
              <Text style={styles.totalVal}>{cleanPDFText(formatPricePair(totalINR, totalUSD, currency))}</Text>
            </View>
          </View>
        </View>

        <Text style={[styles.paragraph, { fontSize: 6.5, marginBottom: 0 }]}>
          {cleanPDFText(ESTIMATE_DISCLAIMER)}
        </Text>

        <PdfFooter theme={theme} leftText="CONFIDENTIAL SCOPING BRIEF & QUOTATION // GENERATED BY PRATEEQ.IN SCOPING LAB" />
      </Page>

      {/* ================= PAGE 2 ================= */}
      <Page size="A4" style={styles.page}>
        <View style={styles.docHeader}>
          <Text style={styles.docTitle}>MONTHLY MAINTENANCE & INFRASTRUCTURE CARE</Text>
          <Text style={styles.docMeta}>Prateeq Sharma | Engineering & Custom Web Builds | Section 3 & 4</Text>
        </View>

        <Text style={styles.sectionHeader}>3. MONTHLY MAINTENANCE RETAINER & SLA PLAN</Text>
        <View style={styles.table}>
          <View style={styles.tableHeader}>
            <Text style={[styles.tableHeaderCell, { width: '60%', borderRightWidth: 1, borderRightColor: theme.cardBorder, paddingRight: 6 }]}>SELECTED CARE PLAN & SCOPE</Text>
            <Text style={[styles.tableHeaderCell, { width: '40%', textAlign: 'right', paddingLeft: 6 }]}>MONTHLY RETAINER</Text>
          </View>
          <View style={[styles.tableRow, styles.tableRowHighlight]} wrap={false}>
            <View style={{ width: '60%', borderRightWidth: 1, borderRightColor: theme.cardBorder, paddingRight: 6 }}>
              <Text style={styles.moduleTitle}>{cleanPDFText(data?.maintenancePlan) || 'Standard Care Plan'}</Text>
              <Text style={styles.moduleDesc}>{cleanPDFText(maintenanceScope)}</Text>
            </View>
            <View style={{ width: '40%', textAlign: 'right', paddingLeft: 6 }}>
              <Text style={styles.priceVal}>{maintenanceINR > 0 ? `${cleanPDFText(formatPricePair(maintenanceINR, maintenanceUSD, currency))}/mo` : 'Complimentary 30-Day Warranty'}</Text>
            </View>
          </View>
        </View>

        <Text style={styles.sectionHeader}>4. BRAND ASSETS & EXCLUSION BOUNDARIES</Text>
        <View style={styles.fieldRow}>
          <Text style={styles.fieldLabel}>Brand Assets Status:</Text>
          <Text style={styles.fieldVal}>{assetsStatus}</Text>
        </View>
        <View style={styles.fieldRow}>
          <Text style={styles.fieldLabel}>Standard Exclusions:</Text>
          <Text style={styles.fieldVal}>Copywriting, third-party API licensing, custom 3D renders, and non-scoped integrations.</Text>
        </View>
        <View style={styles.fieldRow}>
          <Text style={styles.fieldLabel}>Visual & Competitor Inspo:</Text>
          <Text style={styles.fieldVal}>{cleanPDFText(data?.inspirationLinks) || 'None provided'}</Text>
        </View>
        <View style={styles.fieldRow}>
          <Text style={styles.fieldLabel}>Additional Scope Notes:</Text>
          <Text style={styles.fieldVal}>{cleanPDFText(data?.additionalNotes) || 'None specified'}</Text>
        </View>

        <Text style={styles.sectionHeader}>4B. DIRECT CLIENT-OWNED INFRASTRUCTURE &amp; AI TCO ESTIMATE (PASS-THROUGH)</Text>
        <View style={styles.table}>
          <View style={styles.tableHeader}>
            <Text style={[styles.tableHeaderCell, { width: '35%', borderRightWidth: 1, borderRightColor: theme.cardBorder, paddingRight: 6 }]}>CLOUD / AI LAYER (CLIENT ACCOUNT)</Text>
            <Text style={[styles.tableHeaderCell, { width: '40%', borderRightWidth: 1, borderRightColor: theme.cardBorder, paddingLeft: 6, paddingRight: 6 }]}>TYPICAL PROVIDER TIER</Text>
            <Text style={[styles.tableHeaderCell, { width: '25%', textAlign: 'right', paddingLeft: 6 }]}>EST. MONTHLY TCO</Text>
          </View>
          <View style={styles.tableRow} wrap={false}>
            <Text style={[styles.moduleTitle, { width: '35%', borderRightWidth: 1, borderRightColor: theme.cardBorder, paddingRight: 6 }]}>App Hosting & Edge CDN</Text>
            <Text style={[styles.moduleDesc, { width: '40%', borderRightWidth: 1, borderRightColor: theme.cardBorder, paddingLeft: 6, paddingRight: 6 }]}>Vercel Hobby / Pro (billed directly to client)</Text>
            <Text style={[styles.priceVal, { width: '25%', textAlign: 'right', paddingLeft: 6 }]}>{currency === 'USD' ? '$0 - $20/mo' : 'INR 0 - 1,700/mo'}</Text>
          </View>
          <View style={[styles.tableRow, styles.tableRowHighlight]} wrap={false}>
            <Text style={[styles.moduleTitle, { width: '35%', borderRightWidth: 1, borderRightColor: theme.cardBorder, paddingRight: 6 }]}>PostgreSQL & Vector Storage</Text>
            <Text style={[styles.moduleDesc, { width: '40%', borderRightWidth: 1, borderRightColor: theme.cardBorder, paddingLeft: 6, paddingRight: 6 }]}>Supabase Free / Pro Managed DB & Auth</Text>
            <Text style={[styles.priceVal, { width: '25%', textAlign: 'right', paddingLeft: 6 }]}>{currency === 'USD' ? '$0 - $25/mo' : 'INR 0 - 2,150/mo'}</Text>
          </View>
          <View style={styles.tableRow} wrap={false}>
            <Text style={[styles.moduleTitle, { width: '35%', borderRightWidth: 1, borderRightColor: theme.cardBorder, paddingRight: 6 }]}>LLM, Embeddings & Transactional Email</Text>
            <Text style={[styles.moduleDesc, { width: '40%', borderRightWidth: 1, borderRightColor: theme.cardBorder, paddingLeft: 6, paddingRight: 6 }]}>Gemini / OpenAI / Resend usage-metered</Text>
            <Text style={[styles.priceVal, { width: '25%', textAlign: 'right', paddingLeft: 6 }]}>{currency === 'USD' ? '$5 - $40/mo' : 'INR 450 - 3,400/mo'}</Text>
          </View>
        </View>
        <Text style={[styles.paragraph, { fontSize: 6.5, marginBottom: 0 }]}>
          Zero studio markup: all third-party cloud accounts, API keys, and billing cards remain 100% under direct client ownership.
        </Text>

        <PdfFooter theme={theme} leftText="CONFIDENTIAL SCOPING BRIEF & QUOTATION // GENERATED BY PRATEEQ.IN SCOPING LAB" />
      </Page>

      {/* ================= PAGE 3 ================= */}
      <Page size="A4" style={styles.page}>
        <View style={styles.docHeader}>
          <Text style={styles.docTitle}>STANDARD ENGAGEMENT TERMS & SIGN-OFF</Text>
          <Text style={styles.docMeta}>Prateeq Sharma | Engineering & Custom Web Builds | Section 5 & 6</Text>
        </View>

        <Text style={styles.sectionHeader}>5. STANDARD COMMERCIAL TERMS & CONDITIONS (T&C)</Text>
        <View style={{ marginBottom: 10 }}>
          {terms.map((term, idx) => (
            <Text key={idx} style={styles.termItem}>{cleanPDFText(term)}</Text>
          ))}
        </View>

        <Text style={styles.sectionHeader}>6. SIGNATURE & ACCEPTANCE SIGN-OFF</Text>
        <View style={styles.sigContainer}>
          <View style={styles.sigBox}>
            <Text style={styles.sigTitle}>CLIENT AUTHORIZED SIGNATURE</Text>
            <Text style={styles.sigText}>NAME: {companyName}</Text>
            <Text style={styles.sigText}>DATE: _______________</Text>
          </View>
          <View style={styles.sigBox}>
            <Text style={styles.sigTitle}>DEVELOPER AUTHORIZED SIGNATURE</Text>
            <Text style={styles.sigText}>NAME: Prateeq Sharma</Text>
            <Text style={styles.sigText}>TITLE: Principal Engineer & Lead Architect</Text>
            <Text style={styles.sigText}>DATE: {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</Text>
          </View>
        </View>

        <PdfFooter theme={theme} leftText="CONFIDENTIAL SCOPING BRIEF & QUOTATION // GENERATED BY PRATEEQ.IN SCOPING LAB" />
      </Page>
    </Document>
  );
}
