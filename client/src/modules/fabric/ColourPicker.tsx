import { money, qty } from '../../lib/format';
import { askingPrice } from '../../lib/pricing';
import { EmptyState, Modal, cx } from '../../components/ui';
import { ColorSwatch } from './colors';
import type { Customer, Product } from '../../types';

/**
 * Which colour? — the step between tapping a cloth and saying how much.
 *
 * Sold-out colours stay on screen rather than disappearing, because a customer
 * asking for red needs to be told it's finished, not left wondering whether
 * the shop stocks it at all.
 */
export default function ColourPicker({
  designName,
  colours,
  customer,
  onCancel,
  onPick,
}: {
  designName: string;
  colours: Product[];
  /** Decides which price is shown — a tailor sees their own. */
  customer: Customer | null;
  onCancel: () => void;
  onPick: (product: Product) => void;
}) {
  return (
    <Modal title={designName} description="Which colour?" onClose={onCancel} width="max-w-md">
      {colours.length === 0 ? (
        <EmptyState icon={<span />} title="No colours set up for this fabric" />
      ) : (
        <ul className="grid grid-cols-2 gap-2">
          {colours.map((product) => {
            const soldOut = product.quantity <= 0;
            return (
              <li key={product.id}>
                <button
                  onClick={() => !soldOut && onPick(product)}
                  disabled={soldOut}
                  className={cx(
                    'flex w-full items-center gap-2.5 rounded-lg border p-3 text-left transition-all',
                    soldOut
                      ? 'cursor-not-allowed border-line-200 opacity-55'
                      : 'border-line-200 shadow-raise hover:-translate-y-px hover:border-jade-600/40 hover:shadow-float',
                  )}
                >
                  <ColorSwatch hex={product.fabric?.colorHex ?? 'multi'} size="lg" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-bold text-body">
                      {product.fabric?.colorName ?? product.name}
                    </span>
                    <span
                      className={cx(
                        'block text-[11px] font-bold',
                        soldOut ? 'text-red-600' : product.quantity <= 5 ? 'text-amber-600' : 'text-muted-400',
                      )}
                    >
                      {soldOut ? 'Finished' : `${qty(product.quantity)} ${product.unit}`}
                    </span>
                    <span className="block text-[11px] text-muted-500">
                      {money(askingPrice(product, customer))}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
