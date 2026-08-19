import { useState } from 'react';
import { money, qty } from '../lib/format';
import { askingPrice, isTailorSale, priceFloor } from '../lib/pricing';
import { Alert, Button, Modal, cx } from '../components/ui';
import type { Customer, Product } from '../types';

/**
 * Agreeing a price on one item.
 *
 * Haggling is normal — a watch marked ₦30,000 goes for ₦25,000, cloth marked
 * ₦12,500 a trouser goes for ₦11,500 — and it belongs on the line, not spread
 * across the bill as a discount. Recorded per item, the shop can still see
 * what each product really earns.
 *
 * The lowest allowed price is worked out by the server and sent with the
 * product, so the till shows the same limit the checkout will enforce.
 */
export default function NegotiatePrice({
  product,
  quantity,
  customer,
  current,
  onCancel,
  onAgree,
}: {
  product: Product;
  quantity: number;
  /** A tailor haggles down from their own price, not from retail. */
  customer: Customer | null;
  /** The price on the line now — the asking price until it has been changed. */
  current: number;
  onCancel: () => void;
  /** Null clears the negotiation and puts the line back to the asking price. */
  onAgree: (price: number | null) => void;
}) {
  const list = askingPrice(product, customer);
  const floor = priceFloor(product, customer);
  const onTailorPrice = isTailorSale(customer) && product.tailorPrice != null;
  const [entry, setEntry] = useState(current === list ? '' : String(current));

  const agreed = entry === '' ? list : Number(entry);
  const valid = Number.isFinite(agreed) && agreed >= 0;
  const tooHigh = valid && agreed > list;
  const tooLow = valid && agreed < floor;

  const error = !valid
    ? 'Enter a price.'
    : tooHigh
      ? `Cannot be more than the ${onTailorPrice ? 'tailor price' : 'asking price'} of ${money(list)}.`
      : tooLow
        ? `Cannot go below ${money(floor)}. The owner has to approve a lower price.`
        : null;

  const lineTotal = agreed * quantity;
  const givingAway = (list - agreed) * quantity;

  /** The round numbers a seller actually lands on when haggling. */
  const steps = [500, 1000, 2000].filter((step) => list - step >= floor);

  return (
    <Modal
      title={product.name}
      description={`${onTailorPrice ? 'Tailor price' : 'Asking'} ${money(list)} per ${product.unit} · ${qty(
        quantity,
      )} ${product.unit}`}
      onClose={onCancel}
      width="max-w-sm"
      footer={
        <>
          {/* Only offered once a price has actually been agreed, so it never
              sits there inviting a cashier to undo nothing. */}
          {current !== list && (
            <Button variant="ghost" onClick={() => onAgree(null)}>
              Back to asking price
            </Button>
          )}
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button onClick={() => !error && onAgree(agreed === list ? null : agreed)} disabled={!!error}>
            Agree
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3.5">
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.07em] text-muted-500">
            Agreed price per {product.unit}
          </span>
          <div className="flex items-center gap-2 rounded-md border border-line-200 bg-surface px-3 focus-within:border-jade-600 focus-within:ring-2 focus-within:ring-jade-600/15">
            <span className="text-muted-400">₦</span>
            <input
              type="number"
              step="0.01"
              min={0}
              value={entry}
              onChange={(e) => setEntry(e.target.value)}
              placeholder={String(list)}
              autoFocus
              className="h-11 min-w-0 flex-1 bg-transparent text-lg font-extrabold text-body tabular focus:outline-none"
            />
          </div>
        </label>

        {steps.length > 0 && (
          <div className="flex gap-1.5">
            {steps.map((step) => (
              <button
                key={step}
                type="button"
                onClick={() => setEntry(String(list - step))}
                className="flex-1 rounded-md border border-line-200 py-1.5 text-[13px] font-bold text-body transition-colors hover:border-line-300 hover:bg-line-100/60"
              >
                −{money(step).replace(/\.00$/, '')}
              </button>
            ))}
          </div>
        )}

        {/* The two numbers that matter: what the customer pays, and what the
            shop just gave up. The second is deliberately not hidden. */}
        <dl className="flex flex-col gap-1.5 rounded-md bg-paper px-3.5 py-3 text-[13px]">
          <div className="flex justify-between">
            <dt className="text-muted-500">
              {qty(quantity)} × {money(valid ? agreed : list)}
            </dt>
            <dd className="font-extrabold text-body tabular">{money(error ? 0 : lineTotal)}</dd>
          </div>
          <div className="flex justify-between border-t border-line-200 pt-1.5">
            <dt className="text-muted-500">Giving away</dt>
            <dd className={cx('font-bold tabular', givingAway > 0 ? 'text-amber-700' : 'text-muted-400')}>
              {money(error || givingAway < 0 ? 0 : givingAway)}
            </dd>
          </div>
        </dl>

        {floor > 0 && !error && (
          <p className="text-xs text-muted-500">
            You can go as low as <span className="font-bold text-body">{money(floor)}</span>.
          </p>
        )}

        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}
