import { useMemo, useState } from 'react';
import { Delete } from 'lucide-react';
import { money, qty, qtyUnit } from '../../lib/format';
import { Alert, Button, Modal, cx } from '../../components/ui';
import type { Product } from '../../types';

/**
 * "How much?" — the till's answer to a customer asking for one and a half.
 *
 * A cashier at a fabric counter thinks in halves, not decimals, so the common
 * amounts are one tap and the keypad is there for the rest. It is only ever
 * shown for products sold in fractions; everything counted in pieces keeps
 * the plain tap-to-add-one behaviour it has always had.
 */
export default function QuantityPad({
  product,
  initial,
  onCancel,
  onConfirm,
}: {
  product: Product;
  /** What's already on this line, when the cashier is amending it. */
  initial?: number;
  onCancel: () => void;
  onConfirm: (quantity: number) => void;
}) {
  const step = product.saleStep && product.saleStep > 0 ? product.saleStep : 1;
  const [entry, setEntry] = useState(initial ? String(initial) : '');

  const value = Number(entry) || 0;
  const available = product.quantity;

  // The amounts a fabric counter actually calls out, built from this cloth's
  // own step so a quarter-yard shop gets quarters and a half-yard shop halves.
  const chips = useMemo(() => {
    const wanted = step <= 0.25 ? [0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3] : [0.5, 1, 1.5, 2, 2.5, 3, 4, 5];
    return wanted.filter((n) => n >= step && Math.abs((n / step) % 1) < 1e-9);
  }, [step]);

  const offStep = value > 0 && Math.abs((value / step) % 1) > 1e-9;
  const tooMuch = value > available;
  const error = tooMuch
    ? `Only ${qtyUnit(available, product.unit)} left.`
    : offStep
      ? `Sold in steps of ${qty(step)} ${product.unit}.`
      : null;
  const canConfirm = value > 0 && !error;

  function press(key: string) {
    setEntry((current) => {
      if (key === 'del') return current.slice(0, -1);
      if (key === '.') return current.includes('.') ? current : `${current || '0'}.`;
      return current === '0' ? key : current + key;
    });
  }

  return (
    <Modal
      title={product.name}
      description={`${money(product.sellPrice)} per ${product.unit} · ${qtyUnit(available, product.unit)} left`}
      onClose={onCancel}
      width="max-w-xs"
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button onClick={() => canConfirm && onConfirm(value)} disabled={!canConfirm}>
            Add {value > 0 ? qty(value) : ''}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3.5">
        {/* What they're about to add, in the words they'd use out loud. */}
        <div className="rounded-lg border border-line-200 bg-paper px-4 py-3 text-center">
          <p className="text-[32px] font-extrabold leading-none tracking-tight text-body tabular">
            {value > 0 ? qty(value) : '—'}
          </p>
          <p className="mt-1 text-[11px] font-bold uppercase tracking-[0.07em] text-muted-500">{product.unit}</p>
          {value > 0 && !error && (
            <p className="mt-2 border-t border-line-200 pt-2 text-sm font-bold text-body tabular">
              {money(Number(product.sellPrice) * value)}
            </p>
          )}
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {chips.map((n) => (
            <button
              key={n}
              onClick={() => setEntry(String(n))}
              disabled={n > available}
              className={cx(
                'rounded-md border py-2 text-sm font-extrabold transition-colors',
                Math.abs(value - n) < 1e-9
                  ? 'border-jade-600 bg-jade-50 text-jade-700'
                  : 'border-line-200 text-body hover:border-line-300 disabled:opacity-35 disabled:hover:border-line-200',
              )}
            >
              {qty(n)}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'].map((key) => (
            <button
              key={key}
              onClick={() => press(key)}
              aria-label={key === 'del' ? 'Delete last digit' : key}
              className="flex h-11 items-center justify-center rounded-md border border-line-200 text-[15px] font-bold text-body transition-colors hover:border-line-300 hover:bg-line-100/60 active:bg-line-100"
            >
              {key === 'del' ? <Delete size={16} /> : key}
            </button>
          ))}
        </div>

        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}
