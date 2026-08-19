import { useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Printer, X } from 'lucide-react';
import { api } from '../lib/api';
import { installReceiptPageSizing } from '../lib/receiptPrint';
import { Skeleton } from '../components/ui';
import ReceiptSheet from '../components/ReceiptSheet';
import type { Sale, ShopSettings } from '../types';

/**
 * A standalone page — no nav, no chrome — sized for a 58mm thermal receipt
 * roll (see the print rules in index.css).
 *
 * Not how the till prints any more: opening a tab meant loading the whole app
 * again, which took about a second and a half to show a slip the till already
 * had. Checkout and the sales list now print in place. This page stays for
 * anyone who reaches a receipt by its own address.
 */
export default function ReceiptPrintPage() {
  const { saleId } = useParams<{ saleId: string }>();
  const hasAutoPrinted = useRef(false);

  const saleQuery = useQuery({
    queryKey: ['receipt', saleId],
    queryFn: async () => (await api.get<Sale>(`/sales/${saleId}`)).data,
    enabled: !!saleId,
  });

  const settingsQuery = useQuery({
    queryKey: ['receipt-settings'],
    queryFn: async () => (await api.get<ShopSettings>('/settings')).data,
    staleTime: 5 * 60_000,
  });

  // Print after the receipt and shop settings are ready. The print stylesheet
  // uses a native Windows font, so one frame is enough to finish DOM layout.
  useEffect(() => {
    if (!saleQuery.data || settingsQuery.isLoading || hasAutoPrinted.current) return;
    hasAutoPrinted.current = true;
    let cancelled = false;
    const removePageSizing = installReceiptPageSizing('.receipt-print-page .print-sheet');
    const printFrame = window.requestAnimationFrame(() => {
      if (!cancelled) window.print();
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(printFrame);
      removePageSizing();
    };
  }, [saleQuery.data, settingsQuery.isLoading]);

  return (
    <div className="receipt-print-page min-h-screen bg-ink-950/[0.03] py-8">
      <div className="no-print mx-auto mb-4 flex w-full max-w-[340px] items-center justify-between px-1">
        <button
          onClick={() => window.close()}
          className="inline-flex items-center gap-1.5 text-[13px] font-bold text-muted-500 transition-colors hover:text-body"
        >
          <X size={15} />
          Close
        </button>
        <button
          onClick={() => window.print()}
          disabled={!saleQuery.data}
          className="inline-flex items-center gap-1.5 rounded-md bg-jade-600 px-3 py-1.5 text-[13px] font-bold text-white transition-colors hover:bg-jade-700 disabled:opacity-50"
        >
          <Printer size={14} />
          Print
        </button>
      </div>

      {saleQuery.isLoading && (
        <div className="print-sheet mx-auto flex w-full max-w-[340px] flex-col gap-2 rounded-lg border border-line-200 bg-white p-6 shadow-lift">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="mt-3 h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="mt-4 h-24 w-full" />
        </div>
      )}

      {saleQuery.isError && (
        <div className="no-print mx-auto w-full max-w-[340px] rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          Couldn't load this receipt. It may not exist, or you may not have permission to view it.
        </div>
      )}

      {saleQuery.data && <ReceiptSheet sale={saleQuery.data} settings={settingsQuery.data} />}
    </div>
  );
}
