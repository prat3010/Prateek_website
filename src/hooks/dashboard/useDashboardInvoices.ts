'use client';

import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import type { InvoiceEntity } from '@/lib/clientOrder';
import type { PdfThemePreset } from '@/components/pdf/pdfTheme';
import { generateInvoicePDF } from '@/utils/pdfGenerator';

interface UseDashboardInvoicesProps {
  userEmail?: string | null;
  getAccessToken: () => Promise<string | null>;
  isNoir?: boolean;
}

export function useDashboardInvoices({
  userEmail,
  getAccessToken,
  isNoir = false,
}: UseDashboardInvoicesProps) {
  const [invoices, setInvoices] = useState<InvoiceEntity[]>([]);
  const [isInvoiceLoading, setIsInvoiceLoading] = useState(false);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);

  useEffect(() => {
    let isMounted = true;
    if (userEmail) {
      Promise.resolve().then(async () => {
        if (!isMounted) return;
        setIsInvoiceLoading(true);
        const accessToken = await getAccessToken();
        if (!accessToken || !isMounted) {
          if (isMounted) setIsInvoiceLoading(false);
          return;
        }
        try {
          const res = await fetch('/api/client/get-invoices', {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          const data = await res.json();
          if (data?.invoices && isMounted) {
            setInvoices(data.invoices);
          }
        } catch (err) {
          console.warn('Failed to load invoices:', err);
        } finally {
          if (isMounted) setIsInvoiceLoading(false);
        }
      });
    }
    return () => {
      isMounted = false;
    };
  }, [userEmail, getAccessToken]);

  const loadInvoices = async (): Promise<InvoiceEntity[] | null> => {
    if (!userEmail) return null;
    setIsInvoiceLoading(true);
    const accessToken = await getAccessToken();
    if (!accessToken) {
      setIsInvoiceLoading(false);
      return null;
    }
    try {
      const res = await fetch('/api/client/get-invoices', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = await res.json();
      if (data?.invoices) {
        setInvoices(data.invoices);
        return data.invoices as InvoiceEntity[];
      }
      return null;
    } catch (err) {
      console.warn('Failed to load invoices:', err);
      return null;
    } finally {
      setIsInvoiceLoading(false);
    }
  };

  const handleDownloadInvoicePdf = async (inv: InvoiceEntity, themePreset?: PdfThemePreset) => {
    try {
      await generateInvoicePDF(inv, isNoir, themePreset);
      toast.success(`Downloaded Invoice #${inv.invoice_number}`);
    } catch (err) {
      console.error('Invoice PDF download error:', err);
      toast.error('Failed to generate Invoice PDF.');
    }
  };

  const handleInvoiceCreated = (newInvoice: InvoiceEntity) => {
    setInvoices((prev) => [newInvoice, ...prev]);
  };

  return {
    invoices,
    setInvoices,
    isInvoiceLoading,
    showInvoiceModal,
    setShowInvoiceModal,
    loadInvoices,
    handleDownloadInvoicePdf,
    handleInvoiceCreated,
  };
}
