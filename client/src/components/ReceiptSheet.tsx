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
  const totalText = money(sale.total);
  const totalSize = totalText.length > 14 ? 'small' : totalText.length > 11 ? 'compact' : 'default';

  return (
    <div className="print-sheet mx-auto w-full max-w-[340px] rounded-lg border border-line-200 bg-white p-4 font-mono text-[12px] font-medium leading-[1.3] text-body shadow-lift">
      {/* Identity — the one place on the slip that isn't monospace, so the
          shop name reads as a name and not a code. */}
      <div className="text-center font-sans">
        <p className="text-[19px] font-extrabold leading-tight tracking-tight">{settings?.name || 'Shop receipt'}</p>
        <p className="receipt-small mt-px text-[11px] font-semibold leading-tight text-muted-500">Point of sale receipt</p>
        {settings?.phone && (
          <p className="receipt-small mt-px text-[11px] font-semibold leading-tight text-muted-500">{settings.phone}</p>
        )}
      </div>

      {voided && (
        <p className="mt-2 rounded border border-red-600 py-0.5 text-center text-xs font-extrabold uppercase tracking-[0.1em] text-red-600">
          Voided — not valid for payment
        </p>
      )}

      <Dashes />

      <dl className="receipt-small grid grid-cols-[auto_1fr] gap-x-2 gap-y-px text-[11px] font-semibold leading-[1.3] text-muted-600">
        <dt>Receipt</dt>
        <dd className="text-right font-bold text-body">#{sale.receiptNo}</dd>
        <dt>Date</dt>
        <dd className="whitespace-nowrap text-right">{dateTime(sale.createdAt)}</dd>
        <dt>Cashier</dt>
        <dd className="whitespace-nowrap text-right">{sale.cashierName}</dd>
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
      <ul className="receipt-items flex flex-col divide-y divide-line-300">
        {sale.items.map((item) => (
          <li key={item.id} className="receipt-item py-2 first:pt-0 last:pb-0">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 font-sans text-[13px] font-extrabold leading-[1.25]">
              <span className="receipt-product-name min-w-0">{item.part?.name ?? 'Item'}</span>
              <span className="receipt-line-total whitespace-nowrap text-right tabular-nums">{money(item.lineTotal)}</span>
            </div>
            {/* The customer's own record of what they were cut, so cloth
                names its unit: "1½ yards × ₦2,500". An agreed price prints
                next to the one that was being asked — the customer leaves
                holding proof of what was actually rung up. */}
            <div className="receipt-small mt-1 text-[11px] font-semibold leading-[1.3] text-muted-500">
              <span className="min-w-0">
                {Number.isInteger(item.quantity) ? item.quantity : qtyUnit(item.quantity, item.part?.unit)} ×{' '}
                {money(item.unitPrice)}
              </span>
              {Number(item.listPrice) > Number(item.unitPrice) && (
                <span className="mt-px block whitespace-nowrap">Was {money(item.listPrice)}</span>
              )}
            </div>
          </li>
        ))}
      </ul>

      <Dashes />

      <dl className="flex flex-col gap-0.5 text-[13px] font-semibold leading-[1.3]">
        <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-3">
          <dt className="text-muted-600">Subtotal</dt>
          <dd className="whitespace-nowrap text-right tabular-nums">{money(sale.subtotal)}</dd>
        </div>
        {Number(sale.negotiatedOff) > 0 && (
          <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-3">
            <dt className="text-muted-600">You saved</dt>
            <dd className="whitespace-nowrap text-right tabular-nums">{money(sale.negotiatedOff)}</dd>
          </div>
        )}
        {Number(sale.discount) > 0 && (
          <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-3">
            <dt className="text-muted-600">Discount</dt>
            <dd className="whitespace-nowrap text-right tabular-nums">−{money(sale.discount)}</dd>
          </div>
        )}
      </dl>

      <Dashes />

      {/* The total is the single most important number on the page. */}
      <div className="receipt-total grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2 font-sans">
        <span className="text-sm font-extrabold uppercase tracking-[0.05em]">Total</span>
        <span
          className="receipt-total-amount min-w-0 whitespace-nowrap text-right text-[18px] font-extrabold leading-none tabular-nums"
          data-size={totalSize}
        >
          {totalText}
        </span>
      </div>

      {/* A credit slip has to state the balance plainly — it is the customer's
          own record of what they still owe. */}
      {balance > 0 && (
        <>
          <dl className="mt-2 flex flex-col gap-0.5 text-[13px] font-semibold leading-[1.3]">
            <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-3">
              <dt className="text-muted-600">Paid</dt>
              <dd className="whitespace-nowrap text-right tabular-nums">{money(sale.amountPaid)}</dd>
            </div>
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 font-sans">
              <dt className="text-sm font-extrabold uppercase tracking-[0.05em]">Balance</dt>
              <dd className="min-w-0 whitespace-nowrap text-right text-lg font-extrabold tabular-nums">{money(balance)}</dd>
            </div>
          </dl>
          <p className="receipt-small mt-1.5 rounded border border-body py-0.5 text-center font-sans text-[11px] font-extrabold uppercase tracking-[0.08em]">
            On account — payment due
          </p>
        </>
      )}

      <Dashes />

      <p className="receipt-small text-center font-sans text-[11px] font-semibold leading-[1.35] text-muted-500">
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
      className="receipt-divider my-2 h-px bg-[repeating-linear-gradient(90deg,var(--color-line-300)_0_6px,transparent_6px_12px)]"
    />
  );
}
