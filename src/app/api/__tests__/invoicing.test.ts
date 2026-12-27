import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  buildRazorpayInvoiceLineItems,
  calculateInvoiceTotals,
  formatCurrencyAmount,
  formatNextSequentialInvoiceNumber,
  generateSequentialInvoiceNumber,
  getFinancialYearCode,
  SELLER_CONFIG,
} from '@/lib/invoicing';

const dbMocks = vi.hoisted(() => ({
  insertedInvoices: [] as Array<Record<string, unknown>>,
  updatedInvoices: [] as Array<Record<string, unknown>>,
  deletedInvoiceIds: [] as string[],
  invoiceNumbers: [] as string[],
  insertErrors: [] as Array<{ code?: string; message?: string } | null>,
  updateError: null as { message?: string } | null,
}));

vi.mock('@/data/supabase', () => {
  const makeFrom = () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const builder: any = {
      select: vi.fn(() => builder),
      eq: vi.fn(() => builder),
      ilike: vi.fn(async () => ({
        data: dbMocks.invoiceNumbers.map((invoice_number) => ({ invoice_number })),
        error: null,
      })),
      maybeSingle: vi.fn(async () => ({ data: null, error: null })),
      insert: vi.fn(async (row: Record<string, unknown>) => {
        const nextError = dbMocks.insertErrors.length > 0 ? dbMocks.insertErrors.shift()! : null;
        if (nextError) {
          if (
            nextError.code === '23505' &&
            typeof row.invoice_number === 'string' &&
            !dbMocks.invoiceNumbers.includes(row.invoice_number)
          ) {
            dbMocks.invoiceNumbers.push(row.invoice_number);
          }
          return { data: null, error: nextError };
        }
        dbMocks.insertedInvoices.push(row);
        return { data: [row], error: null };
      }),
      update: vi.fn((patch: Record<string, unknown>) => ({
        eq: vi.fn(async () => {
          if (dbMocks.updateError) return { data: null, error: dbMocks.updateError };
          dbMocks.updatedInvoices.push(patch);
          return { data: null, error: null };
        }),
      })),
      delete: vi.fn(() => ({
        eq: vi.fn(async (_col: string, val: unknown) => {
          dbMocks.deletedInvoiceIds.push(String(val));
          return { data: null, error: null };
        }),
      })),
    };
    return builder;
  };
  return {
    get supabase() {
      return { from: vi.fn(makeFrom) };
    },
  };
});

vi.mock('@/lib/sessionVerify', () => ({
  getVerifiedSessionEmail: vi.fn(async (req: Request) => {
    const token = req.headers.get('authorization') || '';
    if (!token.startsWith('Bearer ')) return null;
    if (token === 'Bearer client-token') return 'client@example.com';
    return 'prateeqsharma@gmail.com';
  }),
}));

const emailMocks = vi.hoisted(() => ({
  sendClientInvoiceIssuedNotification: vi.fn(async () => true),
}));

vi.mock('@/lib/emailNotification', () => ({
  sendClientInvoiceIssuedNotification: emailMocks.sendClientInvoiceIssuedNotification,
}));

import { POST as createInvoicePOST } from '@/app/api/client/create-razorpay-invoice/route';

beforeEach(() => {
  dbMocks.insertedInvoices.length = 0;
  dbMocks.updatedInvoices.length = 0;
  dbMocks.deletedInvoiceIds.length = 0;
  dbMocks.invoiceNumbers.length = 0;
  dbMocks.insertErrors.length = 0;
  dbMocks.updateError = null;
  emailMocks.sendClientInvoiceIssuedNotification.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('Invoice Tax & Currency Calculations', () => {
  it('correctly calculates Intra-State CGST + SGST for Delhi place of supply', () => {
    const result = calculateInvoiceTotals({
      currency: 'INR',
      place_of_supply: 'Delhi',
      line_items: [
        {
          name: 'Software Engineering',
          sac_hsn: '998314',
          rate: 100000,
          quantity: 1,
          tax_rate: 18,
          tax_type: 'exclusive',
        },
      ],
    });

    expect(result.is_gst).toBe(true);
    expect(result.subtotal).toBe(100000);
    expect(result.tax_breakup.is_interstate).toBe(false);
    expect(result.tax_breakup.cgst_rate).toBe(9);
    expect(result.tax_breakup.cgst_amount).toBe(9000);
    expect(result.tax_breakup.sgst_rate).toBe(9);
    expect(result.tax_breakup.sgst_amount).toBe(9000);
    expect(result.grand_total).toBe(118000);
  });

  it('correctly calculates Inter-State IGST for Karnataka place of supply', () => {
    const result = calculateInvoiceTotals({
      currency: 'INR',
      place_of_supply: 'Karnataka',
      line_items: [
        {
          name: 'Software Engineering',
          sac_hsn: '998314',
          rate: 100000,
          quantity: 1,
          tax_rate: 18,
          tax_type: 'exclusive',
        },
      ],
    });

    expect(result.is_gst).toBe(true);
    expect(result.subtotal).toBe(100000);
    expect(result.tax_breakup.is_interstate).toBe(true);
    expect(result.tax_breakup.igst_rate).toBe(18);
    expect(result.tax_breakup.igst_amount).toBe(18000);
    expect(result.grand_total).toBe(118000);
  });

  it('resets tax rates to 0% for international currencies (USD)', () => {
    const result = calculateInvoiceTotals({
      currency: 'USD',
      place_of_supply: 'Outside India',
      line_items: [
        {
          name: 'Global Consulting',
          sac_hsn: '998314',
          rate: 2500,
          quantity: 1,
          tax_rate: 18, // Should be overridden to 0 for non-INR
          tax_type: 'exclusive',
        },
      ],
    });

    expect(result.is_gst).toBe(false);
    expect(result.subtotal).toBe(2500);
    expect(result.tax_breakup.total_tax).toBe(0);
    expect(result.grand_total).toBe(2500);
  });

  it('correctly calculates mixed-rate line items without assuming line item 0 tax rate', () => {
    const result = calculateInvoiceTotals({
      currency: 'INR',
      place_of_supply: 'Delhi',
      line_items: [
        {
          name: 'Exempt Technical Architecture Audit',
          rate: 50000,
          quantity: 1,
          tax_rate: 0,
          tax_type: 'exclusive',
        },
        {
          name: 'Taxable Custom Implementation',
          rate: 100000,
          quantity: 1,
          tax_rate: 18,
          tax_type: 'exclusive',
        },
      ],
    });

    expect(result.is_gst).toBe(true);
    expect(result.subtotal).toBe(150000);
    expect(result.tax_breakup.total_tax).toBe(18000);
    expect(result.tax_breakup.cgst_amount).toBe(9000);
    expect(result.tax_breakup.sgst_amount).toBe(9000);
    // Effective tax rate: 18000 / 150000 = 12% total, split 6% CGST + 6% SGST
    expect(result.tax_breakup.cgst_rate).toBe(6);
    expect(result.tax_breakup.sgst_rate).toBe(6);
    expect(result.grand_total).toBe(168000);
  });

  it('builds tax-inclusive Razorpay line items whose total equals grand_total', () => {
    const calc = calculateInvoiceTotals({
      currency: 'INR',
      place_of_supply: 'Delhi',
      line_items: [
        {
          name: 'Exclusive Tax Service',
          rate: 999.99,
          quantity: 3,
          tax_rate: 18,
          tax_type: 'exclusive',
        },
      ],
    });
    const rzpItems = buildRazorpayInvoiceLineItems(calc.line_items, calc.grand_total);
    const totalPaise = rzpItems.reduce((sum, item) => sum + item.amount * item.quantity, 0);
    expect(totalPaise).toBe(Math.round(calc.grand_total * 100));
    expect(rzpItems[0].amount).toBeGreaterThan(99999);
  });

  it('formats currency strings properly', () => {
    expect(formatCurrencyAmount(118000, 'INR')).toContain('₹');
    expect(formatCurrencyAmount(2500, 'USD')).toContain('$');
  });
});

describe('POST /api/client/create-razorpay-invoice', () => {
  const authorizedHeaders = { Authorization: 'Bearer valid-token' };

  it('returns 401 without valid session token', async () => {
    const req = new Request('http://localhost/api/client/create-razorpay-invoice', {
      method: 'POST',
      body: JSON.stringify({ customer_name: 'Test', customer_email: 'test@example.com' }),
    });
    const res = await createInvoicePOST(req);
    expect(res.status).toBe(401);
  });

  it('returns 403 when called by a non-admin client account', async () => {
    const req = new Request('http://localhost/api/client/create-razorpay-invoice', {
      method: 'POST',
      headers: { Authorization: 'Bearer client-token' },
      body: JSON.stringify({ customer_name: 'Test', customer_email: 'client@example.com' }),
    });
    const res = await createInvoicePOST(req);
    expect(res.status).toBe(403);
  });

  it('returns 400 if required fields are missing', async () => {
    const req = new Request('http://localhost/api/client/create-razorpay-invoice', {
      method: 'POST',
      headers: authorizedHeaders,
      body: JSON.stringify({ customer_name: '' }),
    });
    const res = await createInvoicePOST(req);
    expect(res.status).toBe(400);
  });

  it('successfully creates and returns issued invoice', async () => {
    vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_123');
    vi.stubEnv('RAZORPAY_KEY_ID', 'rzp_test_123');
    vi.stubEnv('RAZORPAY_KEY_SECRET', 'test_secret_mock_key');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 'inv_rzp_123', short_url: 'https://rzp.io/i/rzp_123' }), { status: 200 })
    );

    const req = new Request('http://localhost/api/client/create-razorpay-invoice', {
      method: 'POST',
      headers: authorizedHeaders,
      body: JSON.stringify({
        customer_name: 'Acme Corp',
        customer_email: 'client@example.com',
        place_of_supply: 'Delhi',
        currency: 'INR',
        line_items: [
          {
            name: 'Web Engineering',
            sac_hsn: '998314',
            rate: 50000,
            quantity: 1,
            tax_rate: 18,
          },
        ],
      }),
    });

    const res = await createInvoicePOST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.invoice.invoice_number).toContain('INV-');
    expect(json.invoice.amount).toBe(59000);
    const rzpBody = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body || '{}'));
    expect(rzpBody.email_notify).toBe(0);
    expect(rzpBody.notes.invoice_id).toBe(json.invoice.id);
    expect(rzpBody.notes.invoice_number).toBe(json.invoice.invoice_number);
    expect(
      rzpBody.line_items.reduce(
        (sum: number, item: { amount: number; quantity: number }) =>
          sum + item.amount * item.quantity,
        0
      )
    ).toBe(5900000);
    expect(rzpBody.line_items[0].amount).toBe(5900000);
    expect(dbMocks.insertedInvoices[0]).toMatchObject({
      id: json.invoice.id,
      invoice_number: json.invoice.invoice_number,
      payment_status: 'issued',
    });
    expect(dbMocks.updatedInvoices[0]).toMatchObject({
      razorpay_invoice_id: 'inv_rzp_123',
      payment_url: 'https://rzp.io/i/rzp_123',
      payment_status: 'issued',
    });
    expect(emailMocks.sendClientInvoiceIssuedNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        clientEmail: 'client@example.com',
        invoiceNumber: json.invoice.invoice_number,
        amount: 59000,
        paymentUrl: 'https://rzp.io/i/rzp_123',
      })
    );

    fetchSpy.mockRestore();
    vi.unstubAllEnvs();
  });

  it('retries invoice numbering on unique violations and uses the next available number', async () => {
    vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_123');
    vi.stubEnv('RAZORPAY_KEY_SECRET', 'test_secret_mock_key');
    dbMocks.insertErrors.push({ code: '23505', message: 'duplicate key value violates unique constraint' });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 'inv_rzp_retry', short_url: 'https://rzp.io/i/retry' }), { status: 200 })
    );

    const req = new Request('http://localhost/api/client/create-razorpay-invoice', {
      method: 'POST',
      headers: authorizedHeaders,
      body: JSON.stringify({
        customer_name: 'Retry Corp',
        customer_email: 'client@example.com',
        place_of_supply: 'Delhi',
        currency: 'INR',
        line_items: [{ name: 'Service', rate: 1000, quantity: 1, tax_rate: 18 }],
      }),
    });

    const res = await createInvoicePOST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    const fy = getFinancialYearCode();
    expect(json.invoice.invoice_number).toBe(`INV-${fy}-0002`);
    expect(dbMocks.insertedInvoices).toHaveLength(1);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('returns 500 when the local invoice ledger insert fails and does not call Razorpay or email', async () => {
    vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_123');
    vi.stubEnv('RAZORPAY_KEY_SECRET', 'test_secret_mock_key');
    dbMocks.insertErrors.push({ code: 'XX000', message: 'insert failed' });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const req = new Request('http://localhost/api/client/create-razorpay-invoice', {
      method: 'POST',
      headers: authorizedHeaders,
      body: JSON.stringify({
        customer_name: 'Insert Fail Corp',
        customer_email: 'client@example.com',
        place_of_supply: 'Delhi',
        currency: 'INR',
        line_items: [{ name: 'Service', rate: 1000, quantity: 1, tax_rate: 18 }],
      }),
    });

    const res = await createInvoicePOST(req);
    expect(res.status).toBe(500);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(emailMocks.sendClientInvoiceIssuedNotification).not.toHaveBeenCalled();
  });

  it('computes Indian FY code and FY-scoped sequential invoice numbers accurately', async () => {
    expect(getFinancialYearCode(new Date('2026-04-02T10:00:00Z'))).toBe('2627');
    expect(getFinancialYearCode(new Date('2027-02-15T10:00:00Z'))).toBe('2627');
    expect(getFinancialYearCode(new Date('2025-11-20T10:00:00Z'))).toBe('2526');

    expect(formatNextSequentialInvoiceNumber([], 'INV', '2627')).toBe('INV-2627-0001');
    expect(
      formatNextSequentialInvoiceNumber(
        ['INV-2627-0001', 'INV-2627-0009', 'INV-2526-0099'],
        'INV',
        '2627'
      )
    ).toBe('INV-2627-0010');

    const mockDb = {
      from: () => ({
        select: () => ({
          ilike: async () => ({
            data: [{ invoice_number: 'INV-2627-0004' }, { invoice_number: 'INV-2627-0007' }],
            error: null,
          }),
        }),
      }),
    };
    const nextNum = await generateSequentialInvoiceNumber(mockDb, 'INV', new Date('2026-12-01T10:00:00Z'));
    expect(nextNum).toBe('INV-2627-0008');
    expect(SELLER_CONFIG.domesticPayment).toBeDefined();
  });
});
