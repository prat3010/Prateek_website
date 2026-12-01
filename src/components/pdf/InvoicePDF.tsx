import React from 'react';
import { Document, Page, Text, View, StyleSheet, Link } from '@react-pdf/renderer';
import { InvoiceEntity } from '@/lib/clientOrder';
import { SELLER_CONFIG, formatCurrencyAmount } from '@/lib/invoicing';
import { getPdfTheme, cleanPDFText, type PdfThemePreset } from './pdfTheme';
import { PdfBrandHeader } from './PdfBrandHeader';
import { PdfFooter } from './PdfFooter';

interface InvoicePDFProps {
  invoice: InvoiceEntity;
  isNoir?: boolean;
  themePreset?: PdfThemePreset;
}

export function InvoicePDF({ invoice, isNoir = false, themePreset }: InvoicePDFProps) {
  const theme = getPdfTheme(themePreset ?? isNoir);
  const currency = cleanPDFText(invoice.currency || 'INR');

  const formatPDFPrice = (amount: number, curr: string = currency) =>
    cleanPDFText(formatCurrencyAmount(Number.isFinite(amount) ? amount : 0, curr));

  const hasSellerGstin = Boolean(SELLER_CONFIG.gstin?.trim());
  const isGst = Boolean(invoice.is_gst) && hasSellerGstin;
  let lineItems = invoice.line_items || [];
  if (typeof lineItems === 'string') {
    try {
      lineItems = JSON.parse(lineItems);
    } catch {
      lineItems = [];
    }
  }
  if (!Array.isArray(lineItems)) {
    lineItems = [];
  }

  let taxBreakup = invoice.tax_breakup || { total_tax: 0, is_interstate: false };
  if (typeof taxBreakup === 'string') {
    try {
      taxBreakup = JSON.parse(taxBreakup);
    } catch {
      taxBreakup = { total_tax: 0, is_interstate: false };
    }
  }
  const billing = invoice.billing_address || {};
  const shipping = invoice.shipping_address || billing;
  const placeOfSupply = invoice.place_of_supply || shipping.state || billing.state || SELLER_CONFIG.address.state;

  const styles = StyleSheet.create({
    page: {
      backgroundColor: theme.pageBg,
      paddingTop: 28,
      paddingBottom: 40,
      paddingHorizontal: 36,
      fontFamily: theme.bodyFont,
      fontSize: 9,
      color: theme.textPrimary,
    },
    section: {
      marginBottom: 12,
    },
    flexRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 12,
    },
    colHalf: {
      width: '48%',
    },
    card: {
      backgroundColor: theme.cardBg,
      borderColor: theme.cardBorder,
      borderWidth: 1,
      borderRadius: 4,
      padding: 10,
      marginBottom: 10,
    },
    cardTitle: {
      fontFamily: theme.headlineBoldFont,
      fontSize: 10,
      color: theme.accentColor,
      marginBottom: 6,
      textTransform: 'uppercase',
    },
    metaLabel: {
      fontFamily: theme.labelBoldFont,
      color: theme.textSecondary,
      fontSize: 8,
    },
    metaValue: {
      fontFamily: theme.bodyFont,
      fontSize: 9,
      color: theme.textPrimary,
      marginBottom: 3,
    },
    badge: {
      alignSelf: 'flex-start',
      backgroundColor: invoice.payment_status === 'paid' ? '#10B981' : '#F59E0B',
      color: '#FFFFFF',
      fontSize: 8,
      fontFamily: theme.labelBoldFont,
      paddingVertical: 2,
      paddingHorizontal: 6,
      borderRadius: 3,
      marginTop: 4,
    },
    table: {
      width: '100%',
      borderWidth: 1,
      borderColor: theme.cardBorder,
      borderRadius: 4,
      overflow: 'hidden',
      marginBottom: 12,
    },
    tableHeaderRow: {
      flexDirection: 'row',
      backgroundColor: theme.headerBg,
      paddingVertical: 6,
      paddingHorizontal: 8,
    },
    tableHeaderCell: {
      fontFamily: theme.labelBoldFont,
      color: theme.headerTitle,
      fontSize: 8,
      textTransform: 'uppercase',
    },
    tableRow: {
      flexDirection: 'row',
      borderBottomWidth: 1,
      borderBottomColor: theme.cardBorder,
      paddingVertical: 6,
      paddingHorizontal: 8,
      alignItems: 'center',
    },
    tableRowAlt: {
      backgroundColor: theme.tableRowAlt,
    },
    colDesc: { width: '38%' },
    colSac: { width: '12%', textAlign: 'center' },
    colQty: { width: '8%', textAlign: 'center' },
    colRate: { width: '14%', textAlign: 'right' },
    colTax: { width: '12%', textAlign: 'right' },
    colTotal: { width: '16%', textAlign: 'right' },
    summaryContainer: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      marginBottom: 12,
    },
    summaryBox: {
      width: '45%',
      backgroundColor: theme.cardBg,
      borderColor: theme.cardBorder,
      borderWidth: 1,
      borderRadius: 4,
      padding: 10,
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: 3,
      borderBottomWidth: 0.5,
      borderBottomColor: theme.cardBorder,
    },
    summaryTotalRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingTop: 6,
      marginTop: 4,
      borderTopWidth: 1.5,
      borderTopColor: theme.accentColor,
    },
    summaryTotalText: {
      fontFamily: theme.headlineBoldFont,
      fontSize: 11,
      color: theme.accentColor,
    },
    notesTitle: {
      fontFamily: theme.labelBoldFont,
      fontSize: 9,
      color: theme.textPrimary,
      marginBottom: 3,
    },
    notesBody: {
      fontFamily: theme.bodyFont,
      fontSize: 8,
      color: theme.textSecondary,
      lineHeight: 1.3,
    },
  });

  return (
    <Document title={`Invoice ${invoice.invoice_number} - Prateeq Studio`}>
      <Page size="A4" style={styles.page}>
        <PdfBrandHeader
          theme={theme}
          title={isGst ? 'TAX INVOICE' : 'COMMERCIAL INVOICE'}
          subtitle={`Ref: ${invoice.invoice_number} | Currency: ${currency}`}
        />

        {/* Invoice Metadata & Seller Info */}
        <View style={[styles.flexRow, styles.section]}>
          <View style={[styles.colHalf, styles.card]}>
            <Text style={styles.cardTitle}>Invoice Details</Text>
            <Text style={styles.metaLabel}>Invoice Number:</Text>
            <Text style={styles.metaValue}>{cleanPDFText(invoice.invoice_number)}</Text>

            <Text style={styles.metaLabel}>Issue Date:</Text>
            <Text style={styles.metaValue}>
              {invoice.issue_date
                ? new Date(invoice.issue_date).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })
                : new Date(invoice.created_at).toLocaleDateString()}
            </Text>

            <Text style={styles.metaLabel}>Due / Expiry Date:</Text>
            <Text style={styles.metaValue}>
              {invoice.expiry_date || invoice.due_date
                ? new Date(invoice.expiry_date || invoice.due_date!).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })
                : 'Due Upon Receipt'}
            </Text>

            <View style={styles.badge}>
              <Text>{cleanPDFText((invoice.payment_status || 'PENDING').toUpperCase())}</Text>
            </View>
          </View>

          <View style={[styles.colHalf, styles.card]}>
            <Text style={styles.cardTitle}>Seller / Supplier</Text>
            <Text style={styles.metaValue}>{cleanPDFText(SELLER_CONFIG.company)}</Text>
            <Text style={styles.metaValue}>{cleanPDFText(SELLER_CONFIG.name)}</Text>
            <Text style={styles.metaValue}>
              {cleanPDFText(`${SELLER_CONFIG.address.street}, ${SELLER_CONFIG.address.city}, ${SELLER_CONFIG.address.state} - ${SELLER_CONFIG.address.pincode}`)}
            </Text>
            <Text style={styles.metaValue}>Email: {cleanPDFText(SELLER_CONFIG.email)}</Text>
            {isGst && <Text style={styles.metaValue}>GSTIN: {cleanPDFText(SELLER_CONFIG.gstin)}</Text>}
          </View>
        </View>

        {/* Customer Billing & Shipping Info */}
        <View style={[styles.flexRow, styles.section]}>
          <View style={[styles.colHalf, styles.card]}>
            <Text style={styles.cardTitle}>Billed To</Text>
            <Text style={styles.metaValue}>{cleanPDFText(invoice.customer_name || 'Valued Client')}</Text>
            <Text style={styles.metaValue}>Email: {cleanPDFText(invoice.customer_email || 'N/A')}</Text>
            {invoice.customer_phone && <Text style={styles.metaValue}>Phone: {cleanPDFText(invoice.customer_phone)}</Text>}
            {invoice.customer_gstin && <Text style={styles.metaValue}>GSTIN: {cleanPDFText(invoice.customer_gstin)}</Text>}
            {billing.street && (
              <Text style={styles.metaValue}>
                {cleanPDFText(`${billing.street}, ${billing.city}, ${billing.state} ${billing.pincode}`)}
              </Text>
            )}
          </View>

          <View style={[styles.colHalf, styles.card]}>
            <Text style={styles.cardTitle}>Place of Supply & Delivery</Text>
            <Text style={styles.metaValue}>Place of Supply: {cleanPDFText(placeOfSupply)}</Text>
            {shipping.street ? (
              <Text style={styles.metaValue}>
                Shipping: {cleanPDFText(`${shipping.street}, ${shipping.city}, ${shipping.state} ${shipping.pincode}`)}
              </Text>
            ) : (
              <Text style={styles.metaValue}>Digital Electronic Delivery (Remote Software Services)</Text>
            )}
            <Text style={styles.metaValue}>
              Tax Treatment:{' '}
              {isGst
                ? taxBreakup.is_interstate
                  ? 'IGST (Inter-State)'
                  : 'CGST + SGST (Intra-State)'
                : SELLER_CONFIG.lutArn
                  ? `Export under LUT (${cleanPDFText(SELLER_CONFIG.lutArn)}) · Zero-Rated`
                  : 'Export of Services (Zero-Rated / Exempt)'}
            </Text>
          </View>
        </View>

        {/* Itemized Line Items Table */}
        <View style={styles.table}>
          <View style={styles.tableHeaderRow}>
            <Text style={[styles.tableHeaderCell, styles.colDesc]}>Item Description</Text>
            <Text style={[styles.tableHeaderCell, styles.colSac]}>SAC / HSN</Text>
            <Text style={[styles.tableHeaderCell, styles.colQty]}>Qty</Text>
            <Text style={[styles.tableHeaderCell, styles.colRate]}>Rate ({currency})</Text>
            <Text style={[styles.tableHeaderCell, styles.colTax]}>Tax ({currency})</Text>
            <Text style={[styles.tableHeaderCell, styles.colTotal]}>Total ({currency})</Text>
          </View>

          {lineItems.map((item, idx) => (
            <View key={idx} style={[styles.tableRow, idx % 2 === 1 ? styles.tableRowAlt : {}]}>
              <View style={styles.colDesc}>
                <Text style={{ fontFamily: theme.labelBoldFont, fontSize: 9 }}>{cleanPDFText(item.name)}</Text>
                {item.description ? <Text style={{ color: theme.textSecondary, fontSize: 8 }}>{cleanPDFText(item.description)}</Text> : null}
              </View>
              <Text style={[styles.metaValue, styles.colSac]}>{cleanPDFText(item.sac_hsn || '-')}</Text>
              <Text style={[styles.metaValue, styles.colQty]}>{item.quantity}</Text>
              <Text style={[styles.metaValue, styles.colRate]}>{formatPDFPrice(item.rate)}</Text>
              <Text style={[styles.metaValue, styles.colTax]}>{formatPDFPrice(item.tax_amount)}</Text>
              <Text style={[styles.metaValue, styles.colTotal]}>{formatPDFPrice(item.total)}</Text>
            </View>
          ))}
        </View>

        {/* Summary & Tax Breakup Box */}
        <View style={styles.summaryContainer}>
          <View style={styles.summaryBox}>
            <View style={styles.summaryRow}>
              <Text style={styles.metaLabel}>Subtotal:</Text>
              <Text style={styles.metaValue}>
                {formatPDFPrice(
                  lineItems.reduce((acc, item) => acc + (item.subtotal ?? ((item.rate || 0) * (item.quantity || 1))), 0) || invoice.amount
                )}
              </Text>
            </View>

            {isGst && taxBreakup.cgst_amount ? (
              <>
                <View style={styles.summaryRow}>
                  <Text style={styles.metaLabel}>CGST ({taxBreakup.cgst_rate}%):</Text>
                  <Text style={styles.metaValue}>{formatPDFPrice(taxBreakup.cgst_amount || 0)}</Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.metaLabel}>SGST ({taxBreakup.sgst_rate}%):</Text>
                  <Text style={styles.metaValue}>{formatPDFPrice(taxBreakup.sgst_amount || 0)}</Text>
                </View>
              </>
            ) : null}

            {isGst && taxBreakup.igst_amount ? (
              <View style={styles.summaryRow}>
                <Text style={styles.metaLabel}>IGST ({taxBreakup.igst_rate}%):</Text>
                <Text style={styles.metaValue}>{formatPDFPrice(taxBreakup.igst_amount || 0)}</Text>
              </View>
            ) : null}

            <View style={styles.summaryTotalRow}>
              <Text style={styles.summaryTotalText}>Grand Total:</Text>
              <Text style={styles.summaryTotalText}>{formatPDFPrice(invoice.amount)}</Text>
            </View>
          </View>
        </View>

        {/* Domestic Payment Instructions (INR UPI / Bank Transfer + Razorpay Hosted Link) */}
        {currency === 'INR' &&
          (Boolean(SELLER_CONFIG.domesticPayment?.upiId) ||
            Boolean(SELLER_CONFIG.domesticPayment?.accountNumber) ||
            Boolean(invoice.payment_url)) && (
          <View style={[styles.card, styles.section]}>
            <Text style={styles.cardTitle}>Domestic Settlement &amp; Payment Link</Text>
            <View style={styles.flexRow}>
              <View style={styles.colHalf}>
                {SELLER_CONFIG.domesticPayment?.accountHolder && (
                  <>
                    <Text style={styles.metaLabel}>Beneficiary Name:</Text>
                    <Text style={styles.metaValue}>{cleanPDFText(SELLER_CONFIG.domesticPayment.accountHolder)}</Text>
                  </>
                )}
                {SELLER_CONFIG.domesticPayment?.bankName && (
                  <>
                    <Text style={styles.metaLabel}>Bank Name:</Text>
                    <Text style={styles.metaValue}>{cleanPDFText(SELLER_CONFIG.domesticPayment.bankName)}</Text>
                  </>
                )}
                {SELLER_CONFIG.domesticPayment?.upiId && (
                  <>
                    <Text style={styles.metaLabel}>UPI ID (Instant Settlement):</Text>
                    <Text style={styles.metaValue}>{cleanPDFText(SELLER_CONFIG.domesticPayment.upiId)}</Text>
                  </>
                )}
              </View>
              <View style={styles.colHalf}>
                {SELLER_CONFIG.domesticPayment?.accountNumber && (
                  <>
                    <Text style={styles.metaLabel}>NEFT / IMPS Account No.:</Text>
                    <Text style={styles.metaValue}>{cleanPDFText(SELLER_CONFIG.domesticPayment.accountNumber)}</Text>
                  </>
                )}
                {SELLER_CONFIG.domesticPayment?.ifsc && (
                  <>
                    <Text style={styles.metaLabel}>IFSC Code:</Text>
                    <Text style={styles.metaValue}>{cleanPDFText(SELLER_CONFIG.domesticPayment.ifsc)}</Text>
                  </>
                )}
                {invoice.payment_url && (
                  <>
                    <Text style={styles.metaLabel}>Online Card / UPI Checkout Link:</Text>
                    <Link src={invoice.payment_url} style={[styles.metaValue, { color: theme.accentColor }]}>
                      {cleanPDFText(invoice.payment_url)}
                    </Link>
                  </>
                )}
              </View>
            </View>
          </View>
        )}

        {/* International Remittance Instructions (Rendered only if authentic internationalPayment details are configured) */}
        {currency !== 'INR' && (Boolean(SELLER_CONFIG.internationalPayment?.achAccount) || Boolean(invoice.payment_url)) && (
          <View style={[styles.card, styles.section]}>
            <Text style={styles.cardTitle}>International Wire &amp; Remittance Instructions</Text>
            <View style={styles.flexRow}>
              <View style={styles.colHalf}>
                {SELLER_CONFIG.internationalPayment?.beneficiary && (
                  <>
                    <Text style={styles.metaLabel}>Beneficiary Account Name:</Text>
                    <Text style={styles.metaValue}>{cleanPDFText(SELLER_CONFIG.internationalPayment.beneficiary)}</Text>
                  </>
                )}
                {SELLER_CONFIG.internationalPayment?.bankName && (
                  <>
                    <Text style={styles.metaLabel}>Bank Name &amp; Address:</Text>
                    <Text style={styles.metaValue}>
                      {cleanPDFText(
                        `${SELLER_CONFIG.internationalPayment.bankName}${SELLER_CONFIG.internationalPayment.bankAddress ? `, ${SELLER_CONFIG.internationalPayment.bankAddress}` : ''}`
                      )}
                    </Text>
                  </>
                )}
                {invoice.payment_url && (
                  <>
                    <Text style={styles.metaLabel}>Online Payment Link:</Text>
                    <Link src={invoice.payment_url} style={[styles.metaValue, { color: theme.accentColor }]}>
                      {cleanPDFText(invoice.payment_url)}
                    </Link>
                  </>
                )}
              </View>
              <View style={styles.colHalf}>
                {SELLER_CONFIG.internationalPayment?.achRouting && (
                  <>
                    <Text style={styles.metaLabel}>USD ACH Routing Number:</Text>
                    <Text style={styles.metaValue}>{cleanPDFText(SELLER_CONFIG.internationalPayment.achRouting)}</Text>
                  </>
                )}
                {SELLER_CONFIG.internationalPayment?.achAccount && (
                  <>
                    <Text style={styles.metaLabel}>Account Number:</Text>
                    <Text style={styles.metaValue}>{cleanPDFText(SELLER_CONFIG.internationalPayment.achAccount)}</Text>
                  </>
                )}
                {SELLER_CONFIG.internationalPayment?.swiftBic && (
                  <>
                    <Text style={styles.metaLabel}>SWIFT / BIC Code:</Text>
                    <Text style={styles.metaValue}>{cleanPDFText(SELLER_CONFIG.internationalPayment.swiftBic)}</Text>
                  </>
                )}
              </View>
            </View>
            {SELLER_CONFIG.lutDisclaimer && (
              <>
                <Text style={[styles.metaLabel, { marginTop: 4 }]}>Export Tax Compliance Disclaimer:</Text>
                <Text style={[styles.metaValue, { fontSize: 7.5, color: theme.textSecondary }]}>
                  {cleanPDFText(`${SELLER_CONFIG.lutDisclaimer} ${SELLER_CONFIG.lutArn ? `(LUT ARN: ${SELLER_CONFIG.lutArn})` : ''}`)}
                </Text>
              </>
            )}
          </View>
        )}

        {/* Notes & Terms */}
        {invoice.customer_notes ? (
          <View style={[styles.card, styles.section]}>
            <Text style={styles.notesTitle}>Customer Notes</Text>
            <Text style={styles.notesBody}>{cleanPDFText(invoice.customer_notes)}</Text>
          </View>
        ) : null}

        {invoice.terms_and_conditions ? (
          <View style={[styles.card, styles.section]}>
            <Text style={styles.notesTitle}>Terms & Conditions</Text>
            <Text style={styles.notesBody}>{cleanPDFText(invoice.terms_and_conditions)}</Text>
          </View>
        ) : null}

        <PdfFooter theme={theme} leftText="GST & Commercial Invoice" />
      </Page>
    </Document>
  );
}
