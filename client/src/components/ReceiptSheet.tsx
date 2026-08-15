import { money, dateTime, qtyUnit } from '../lib/format';
import type { Sale, ShopSettings } from '../types';

/**
 * The slip itself, and nothing else — no page, no fetching, no printing.
 *
 * Kept apart from both the things that show it so the paper a customer walks
 * out with is identical whether it was printed from the till, from a past
 * sale, or from its own tab.
 */
export default function ReceiptSheet({ sale, settings }: { sale: Sale; settings: ShopSettings | undefined }) {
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
        {/* Stated plainly, but without printing the retail price beside it —
            the tailor's price is their price, and showing what everyone else
            pays only starts an argument at the counter. */}
        {sale.pricedAsTailor && (
          <>
            <dt>Priced as</dt>
            <dd className="text-right font-bold text-body">Tailor</dd>
          </>
        )}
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
            {/* The customer's own record of what they were cut, so cloth
                names its unit: "1½ yards × ₦2,500". An agreed price prints
                next to the one that was being asked — the customer leaves
                holding proof of what was actually rung up. */}
            <p className="text-[11px] text-muted-500">
              {Number.isInteger(item.quantity) ? item.quantity : qtyUnit(item.quantity, item.part?.unit)} ×{' '}
              {money(item.unitPrice)}
              {Number(item.listPrice) > Number(item.unitPrice) && (
                <span className="ml-1.5">(was {money(item.listPrice)})</span>
              )}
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
        {Number(sale.negotiatedOff) > 0 && (
          <div className="flex justify-between">
            <dt className="text-muted-600">You saved</dt>
            <dd className="tabular">{money(sale.negotiatedOff)}</dd>
          </div>
        )}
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
