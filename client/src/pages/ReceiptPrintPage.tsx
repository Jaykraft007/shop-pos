import { useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Printer, X } from 'lucide-react';
import { api } from '../lib/api';
import { money, dateTime } from '../lib/format';
import { Skeleton } from '../components/ui';
import type { Sale, ShopSettings } from '../types';

/**
 * A standalone page — no nav, no chrome — sized for an 80mm thermal
 * receipt roll (see the print rules in index.css). Opened in its own tab
 * from checkout or the sales list, so "close" is safe to offer.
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

  // Go straight to the print dialog once the receipt — and the shop's own
  // name for it — are both ready. That's the whole reason this tab was
  // opened, and printing before the name loads would ship a blank header.
  useEffect(() => {
    if (saleQuery.data && !settingsQuery.isLoading && !hasAutoPrinted.current) {
      hasAutoPrinted.current = true;
      const t = setTimeout(() => window.print(), 200);
      return () => clearTimeout(t);
    }
  }, [saleQuery.data, settingsQuery.isLoading]);

  return (
    <div className="min-h-screen bg-ink-950/[0.03] py-8">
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

function ReceiptSheet({ sale, settings }: { sale: Sale; settings: ShopSettings | undefined }) {
  const voided = sale.status === 'VOID';
  const balance = Number(sale.total) - Number(sale.amountPaid);

  return (
    <div className="print-sheet mx-auto w-full max-w-[340px] rounded-lg border border-line-200 bg-white p-6 font-mono text-body shadow-lift">
      {/* Identity — the one place on the slip that isn't monospace, so the
          shop name reads as a name and not a code. */}
      <div className="text-center font-sans">
        <p className="text-lg font-extrabold tracking-tight">{settings?.name || 'Shop receipt'}</p>
        <p className="mt-0.5 text-[11px] text-muted-500">Point of sale receipt</p>
        {settings?.phone && <p className="mt-0.5 text-[11px] text-muted-500">{settings.phone}</p>}
      </div>

      {voided && (
        <p className="mt-3 rounded border border-red-600 py-1 text-center text-xs font-bold uppercase tracking-[0.1em] text-red-600">
          Voided — not valid for payment
        </p>
      )}

      <Dashes />

      <dl className="grid grid-cols-2 gap-y-0.5 text-[11px] text-muted-600">
        <dt>Receipt</dt>
        <dd className="text-right font-bold text-body">#{sale.receiptNo}</dd>
        <dt>Date</dt>
        <dd className="text-right">{dateTime(sale.createdAt)}</dd>
        <dt>Served by</dt>
        <dd className="text-right">{sale.cashierName}</dd>
        {(sale.customer?.name ?? sale.customerName) && (
          <>
            <dt>Customer</dt>
            <dd className="text-right">{sale.customer?.name ?? sale.customerName}</dd>
          </>
        )}
      </dl>

      <Dashes />

      {/* Items carry the hierarchy: the product is the largest, boldest
          text on the slip — everything else is support detail around it. */}
      <ul className="flex flex-col gap-2.5">
        {sale.items.map((item) => (
          <li key={item.id}>
            <div className="flex items-baseline justify-between gap-2 font-sans text-[13px] font-bold leading-snug">
              <span className="min-w-0">{item.part?.name ?? 'Item'}</span>
              <span className="shrink-0 tabular">{money(item.lineTotal)}</span>
            </div>
            <p className="text-[11px] text-muted-500">
              {item.quantity} × {money(item.unitPrice)}
              {item.part?.sku && <span className="ml-1.5 text-muted-400">{item.part.sku}</span>}
            </p>
          </li>
        ))}
      </ul>

      <Dashes />

      <dl className="flex flex-col gap-1 text-[13px]">
        <div className="flex justify-between">
          <dt className="text-muted-600">Subtotal</dt>
          <dd className="tabular">{money(sale.subtotal)}</dd>
        </div>
        {Number(sale.discount) > 0 && (
          <div className="flex justify-between">
            <dt className="text-muted-600">Discount</dt>
            <dd className="tabular">−{money(sale.discount)}</dd>
          </div>
        )}
      </dl>

      <Dashes />

      {/* The total is the single most important number on the page. */}
      <div className="flex items-baseline justify-between font-sans">
        <span className="text-sm font-extrabold uppercase tracking-[0.05em]">Total</span>
        <span className="text-2xl font-extrabold tabular">{money(sale.total)}</span>
      </div>

      {/* A credit slip has to state the balance plainly — it is the customer's
          own record of what they still owe. */}
      {balance > 0 && (
        <>
          <dl className="mt-3 flex flex-col gap-1 text-[13px]">
            <div className="flex justify-between">
              <dt className="text-muted-600">Paid</dt>
              <dd className="tabular">{money(sale.amountPaid)}</dd>
            </div>
            <div className="flex items-baseline justify-between font-sans">
              <dt className="text-sm font-extrabold uppercase tracking-[0.05em]">Balance</dt>
              <dd className="text-lg font-extrabold tabular">{money(balance)}</dd>
            </div>
          </dl>
          <p className="mt-2 rounded border border-body py-1 text-center font-sans text-[11px] font-bold uppercase tracking-[0.08em]">
            On account — payment due
          </p>
        </>
      )}

      <Dashes />

      <p className="text-center font-sans text-[11px] leading-relaxed text-muted-500">
        Thank you for your purchase.
        <br />
        Please come again.
      </p>
    </div>
  );
}

function Dashes() {
  return (
    <div
      aria-hidden="true"
      className="my-3 h-px bg-[repeating-linear-gradient(90deg,var(--color-line-300)_0_6px,transparent_6px_12px)]"
    />
  );
}
