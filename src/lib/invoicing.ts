import sellerData from '@/data/seller.json';
import { InvoiceLineItem, TaxBreakup, AddressDetails } from './clientOrder';
import { INDIAN_STATES_AND_UTS, normalizeIndianState } from './indianStates';

export { INDIAN_STATES_AND_UTS, normalizeIndianState };

const rawDomestic = ((sellerData as Record<string, unknown>)?.domesticPayment as {
  upiId?: string;
  accountHolder?: string;
  bankName?: string;
  accountNumber?: string;
  ifsc?: string;
} | undefined) || {};

export const SELLER_CONFIG = {
  name: sellerData?.name || process.env.NEXT_PUBLIC_SELLER_NAME || 'Prateek Sharma',
  company: sellerData?.company || process.env.NEXT_PUBLIC_SELLER_COMPANY || 'Prateeq Studio',
  email: sellerData?.email || process.env.NEXT_PUBLIC_SELLER_EMAIL || process.env.CONTACT_EMAIL_TO || 'prateeqsharma@gmail.com',
  phone: sellerData?.phone || process.env.NEXT_PUBLIC_SELLER_PHONE || '+91 9050433260',
  gstin: sellerData?.gstin || process.env.NEXT_PUBLIC_SELLER_GSTIN || '',
  address: {
    street: sellerData?.street || process.env.NEXT_PUBLIC_SELLER_STREET || 'Developer Studio, CP',
    city: sellerData?.city || process.env.NEXT_PUBLIC_SELLER_CITY || 'New Delhi',
    state: sellerData?.state || process.env.NEXT_PUBLIC_SELLER_STATE || 'Delhi',
    pincode: sellerData?.pincode || process.env.NEXT_PUBLIC_SELLER_PINCODE || '110001',
    country: sellerData?.country || process.env.NEXT_PUBLIC_SELLER_COUNTRY || 'India',
  },
  defaultSacCode: sellerData?.defaultSacCode || process.env.NEXT_PUBLIC_DEFAULT_SAC_CODE || '998314', // Information Technology Software Consulting & Development Services
  lutArn: ((sellerData as Record<string, unknown>)?.lutArn as string) || process.env.SELLER_LUT_ARN || '',
  lutDisclaimer: ((sellerData as Record<string, unknown>)?.lutDisclaimer as string) || 'Export of services without payment of integrated tax under Letter of Undertaking (LUT) in terms of Section 16 of the IGST Act, 2017.',
  domesticPayment: {
    upiId: process.env.SELLER_UPI_ID || rawDomestic.upiId || '',
    accountHolder: process.env.SELLER_ACCOUNT_HOLDER || rawDomestic.accountHolder || '',
    bankName: process.env.SELLER_BANK_NAME || rawDomestic.bankName || '',
    accountNumber: process.env.SELLER_BANK_ACCOUNT || rawDomestic.accountNumber || '',
    ifsc: process.env.SELLER_BANK_IFSC || rawDomestic.ifsc || '',
  },
  internationalPayment: ((sellerData as Record<string, unknown>)?.internationalPayment as {
    provider?: string;
    beneficiary?: string;
    achRouting?: string;
    achAccount?: string;
    swiftBic?: string;
    bankName?: string;
    bankAddress?: string;
    notes?: string;
  } | undefined) || null,
};

export const SUPPORTED_CURRENCIES = [
  { code: 'INR', symbol: '₹', name: 'Indian Rupee (GST Supported)' },
  { code: 'USD', symbol: '$', name: 'US Dollar (Non-GST)' },
  { code: 'EUR', symbol: '€', name: 'Euro (Non-GST)' },
  { code: 'GBP', symbol: '£', name: 'British Pound (Non-GST)' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar (Non-GST)' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar (Non-GST)' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar (Non-GST)' },
];

export interface LineItemInput {
  name: string;
  description?: string;
  sac_hsn?: string;
  rate: number;
  quantity: number;
  tax_rate?: number;
  tax_type?: 'inclusive' | 'exclusive';
}

export interface CalculateInvoiceInput {
  currency: string;
  place_of_supply?: string;
  billing_state?: string;
  billing_address?: AddressDetails;
  line_items: LineItemInput[];
}

export interface InvoiceCalculationResult {
  is_gst: boolean;
  currency: string;
  line_items: InvoiceLineItem[];
  subtotal: number;
  tax_breakup: TaxBreakup;
  grand_total: number;
}

/**
 * Determines whether a place of supply or state matches the seller state for Intra-State GST.
 */
function isIntraState(placeOfSupply?: string): boolean {
  if (!placeOfSupply) return true;
  const sellerState = (
    normalizeIndianState(SELLER_CONFIG.address.state) || SELLER_CONFIG.address.state.trim()
  ).toLowerCase();
  const clientState = (
    normalizeIndianState(placeOfSupply) || placeOfSupply.trim()
  ).toLowerCase();
  return sellerState === clientState;
}

/**
 * Resolves a GST place of supply from the first valid candidate (billing
 * state name, address object with `.state`, or explicit place of supply),
 * falling back to the seller's registered state when none is available.
 */
export function resolveGstPlaceOfSupply(...candidates: unknown[]): string {
  for (const candidate of candidates) {
    if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
      const normalized = normalizeIndianState(
        (candidate as { state?: unknown; billing_state?: unknown }).state ??
          (candidate as { billing_state?: unknown }).billing_state
      );
      if (normalized) return normalized;
      continue;
    }
    const normalized = normalizeIndianState(candidate);
    if (normalized) return normalized;
  }
  return normalizeIndianState(SELLER_CONFIG.address.state) || SELLER_CONFIG.address.state || 'Delhi';
}

/**
 * Calculates itemized totals, subtotal, CGST/SGST/IGST tax breakup, and grand total.
 */
export function calculateInvoiceTotals(input: CalculateInvoiceInput): InvoiceCalculationResult {
  const currency = (input.currency || 'INR').toUpperCase();
  const isINR = currency === 'INR';
  const declaredRawState =
    input.billing_state || input.place_of_supply || input.billing_address?.state;
  const normalizedDeclaredState =
    normalizeIndianState(input.billing_state) ||
    normalizeIndianState(input.place_of_supply) ||
    normalizeIndianState(input.billing_address?.state);
  const placeOfSupply = normalizedDeclaredState || declaredRawState || SELLER_CONFIG.address.state;
  const intraState = isIntraState(placeOfSupply);

  // International currencies do not support GST tax rates as per Razorpay spec
  const is_gst = isINR && Boolean(normalizedDeclaredState || declaredRawState);

  let aggregateSubtotal = 0;
  let aggregateTax = 0;

  const computedLineItems: InvoiceLineItem[] = input.line_items.map((item, index) => {
    const qty = Math.max(1, Number(item.quantity) || 1);
    const rate = Math.max(0, Number(item.rate) || 0);
    // If not GST (e.g. USD), tax rate is strictly 0
    const rawTaxRate = is_gst ? (Number(item.tax_rate) || 0) : 0;
    const taxType = item.tax_type || 'exclusive';

    let itemSubtotal = 0;
    let itemTaxAmount = 0;
    let itemTotal = 0;

    if (taxType === 'inclusive' && rawTaxRate > 0) {
      itemTotal = rate * qty;
      itemSubtotal = itemTotal / (1 + rawTaxRate / 100);
      itemTaxAmount = itemTotal - itemSubtotal;
    } else {
      itemSubtotal = rate * qty;
      itemTaxAmount = itemSubtotal * (rawTaxRate / 100);
      itemTotal = itemSubtotal + itemTaxAmount;
    }

    // Rounding for precision
    itemSubtotal = Math.round(itemSubtotal * 100) / 100;
    itemTaxAmount = Math.round(itemTaxAmount * 100) / 100;
    itemTotal = Math.round(itemTotal * 100) / 100;

    aggregateSubtotal += itemSubtotal;
    aggregateTax += itemTaxAmount;

    return {
      id: `item_${index + 1}`,
      name: item.name,
      description: item.description || '',
      sac_hsn: item.sac_hsn || (is_gst ? SELLER_CONFIG.defaultSacCode : ''),
      rate,
      quantity: qty,
      tax_rate: rawTaxRate,
      tax_type: taxType,
      subtotal: itemSubtotal,
      tax_amount: itemTaxAmount,
      total: itemTotal,
    };
  });

  aggregateSubtotal = Math.round(aggregateSubtotal * 100) / 100;
  aggregateTax = Math.round(aggregateTax * 100) / 100;
  const grand_total = Math.round((aggregateSubtotal + aggregateTax) * 100) / 100;

  // Build Tax Breakup
  let tax_breakup: TaxBreakup;

  // Check if all line items share the exact same tax rate or calculate weighted effective rate
  const distinctTaxRates = Array.from(new Set(computedLineItems.map((item) => item.tax_rate)));
  const effectiveTaxRate =
    distinctTaxRates.length === 1
      ? (distinctTaxRates[0] ?? 18)
      : aggregateSubtotal > 0
        ? Math.round(((aggregateTax / aggregateSubtotal) * 100) * 100) / 100
        : 0;

  if (!is_gst || aggregateTax === 0) {
    tax_breakup = {
      cgst_rate: 0,
      cgst_amount: 0,
      sgst_rate: 0,
      sgst_amount: 0,
      igst_rate: 0,
      igst_amount: 0,
      total_tax: 0,
      is_interstate: !intraState,
    };
  } else if (intraState) {
    // Intra-state split: 50% CGST + 50% SGST
    const halfTax = Math.round((aggregateTax / 2) * 100) / 100;
    tax_breakup = {
      cgst_rate: Math.round((effectiveTaxRate / 2) * 100) / 100,
      cgst_amount: halfTax,
      sgst_rate: Math.round((effectiveTaxRate / 2) * 100) / 100,
      sgst_amount: halfTax,
      igst_rate: 0,
      igst_amount: 0,
      total_tax: aggregateTax,
      is_interstate: false,
    };
  } else {
    // Inter-state: IGST
    tax_breakup = {
      cgst_rate: 0,
      cgst_amount: 0,
      sgst_rate: 0,
      sgst_amount: 0,
      igst_rate: effectiveTaxRate,
      igst_amount: aggregateTax,
      total_tax: aggregateTax,
      is_interstate: true,
    };
  }

  return {
    is_gst,
    currency,
    line_items: computedLineItems,
    subtotal: aggregateSubtotal,
    tax_breakup,
    grand_total,
  };
}

/**
 * Format numeric value into human readable currency string with currency symbol.
 */
export function formatCurrencyAmount(amount: number, currency: string = 'INR'): string {
  const curr = SUPPORTED_CURRENCIES.find((c) => c.code === currency.toUpperCase()) || SUPPORTED_CURRENCIES[0];
  if (curr.code === 'INR') {
    return `${curr.symbol}${Math.round(amount).toLocaleString('en-IN')}`;
  }
  return `${curr.symbol}${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Computes Indian Financial Year code (Apr–Mar), e.g., Apr 2026 -> "2627".
 */
export function getFinancialYearCode(date = new Date()): string {
  const month = date.getMonth(); // 0-indexed: 3 = April
  const year = date.getFullYear();
  const startYear = month >= 3 ? year : year - 1;
  const endYear = startYear + 1;
  return `${String(startYear % 100).padStart(2, '0')}${String(endYear % 100).padStart(2, '0')}`;
}

/**
 * Given existing invoice numbers matching `<PREFIX>-<FY>-NNNN`, returns the next zero-padded sequence.
 */
export function formatNextSequentialInvoiceNumber(
  existingNumbers: string[],
  prefix = 'INV',
  fyCode = getFinancialYearCode()
): string {
  const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^${escapedPrefix}-${fyCode}-(\\d+)$`, 'i');
  let maxSeq = 0;

  for (const num of existingNumbers) {
    const match = pattern.exec((num || '').trim());
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }

  return `${prefix}-${fyCode}-${String(maxSeq + 1).padStart(4, '0')}`;
}

export interface RazorpayInvoiceLineItemPayload {
  name: string;
  description: string;
  amount: number;
  quantity: number;
  hsn_code: string;
  sac_code: string;
}

/**
 * M10: Maps calculated invoice line items to Razorpay's paise-denominated
 * line-item payload using tax-inclusive per-unit amounts so the hosted
 * Razorpay invoice total matches local `grand_total`. Any sub-paise rounding
 * drift from per-unit division is reconciled with an explicit adjustment line.
 */
export function buildRazorpayInvoiceLineItems(
  lineItems: InvoiceLineItem[],
  grandTotal: number
): RazorpayInvoiceLineItemPayload[] {
  const mapped: RazorpayInvoiceLineItemPayload[] = lineItems.map((item) => {
    const qty = Math.max(1, Number(item.quantity) || 1);
    const lineTotal = Number.isFinite(Number(item.total))
      ? Number(item.total)
      : (Number(item.rate) || 0) * qty;
    const unitAmountPaise = Math.max(0, Math.floor((lineTotal * 100) / qty + 1e-6));
    return {
      name: item.name,
      description: item.description || '',
      amount: unitAmountPaise,
      quantity: qty,
      hsn_code: item.sac_hsn || '',
      sac_code: item.sac_hsn || '',
    };
  });

  const targetPaise = Math.round((Number(grandTotal) || 0) * 100);
  const currentTotalPaise = () =>
    mapped.reduce((sum, item) => sum + item.amount * item.quantity, 0);
  let drift = targetPaise - currentTotalPaise();

  if (drift < 0 && mapped.length > 0) {
    // Floor division can only undershoot, but guard against floating or
    // caller-supplied totals by reducing the last line's unit amount.
    const last = mapped[mapped.length - 1];
    const reduceBy = Math.min(last.amount, Math.ceil(-drift / Math.max(1, last.quantity)));
    last.amount -= reduceBy;
    drift = targetPaise - currentTotalPaise();
  }

  if (drift > 0) {
    mapped.push({
      name: 'Tax rounding adjustment',
      description: 'Invoice total rounding adjustment',
      amount: drift,
      quantity: 1,
      hsn_code: '',
      sac_code: '',
    });
  }

  return mapped;
}

/**
 * Generates an FY-scoped sequential invoice number (`INV-2627-0001`),
 * querying Supabase when available and falling back to 0001 cleanly.
 */
export async function generateSequentialInvoiceNumber(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseClient?: { from: (table: string) => any } | null,
  prefix = 'INV',
  date = new Date()
): Promise<string> {
  const fyCode = getFinancialYearCode(date);

  if (supabaseClient) {
    try {
      const query = supabaseClient
        .from('invoices')
        .select('invoice_number')
        .ilike('invoice_number', `${prefix}-${fyCode}-%`);
      const res = await query;
      const rows = Array.isArray(res?.data) ? (res.data as Array<{ invoice_number?: string }>) : [];
      const existingNumbers = rows
        .map((r) => r?.invoice_number || '')
        .filter((s): s is string => typeof s === 'string' && s.length > 0);
      return formatNextSequentialInvoiceNumber(existingNumbers, prefix, fyCode);
    } catch {
      // Fallback to sequential 0001 if DB query builder lacks .ilike (e.g. unit mocks)
    }
  }

  return formatNextSequentialInvoiceNumber([], prefix, fyCode);
}
