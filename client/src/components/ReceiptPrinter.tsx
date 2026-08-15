import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useShopSettings } from '../lib/useShopSettings';
import ReceiptSheet from './ReceiptSheet';
import type { Sale } from '../types';

/**
 * Prints a receipt from the page the cashier is already on.
 *
 * Opening the slip in its own tab meant the browser booted the whole app a
 * second time — a second and a half of loading to show a piece of paper the
 * till already had in memory. Fetching the sale took 26ms of that; the rest
 * was the tab.
 *
 * So nothing is opened. The slip is rendered beside the app, the print rules
 * hide everything else, and the dialog comes up straight away.
 */
export default function ReceiptPrinter({ sale, onDone }: { sale: Sale | null; onDone: () => void }) {
  // Already loaded and cached by the app around it, so this costs nothing.
  const { data: settings } = useShopSettings();

  useEffect(() => {
    if (!sale) return;
    let cancelled = false;

    // Waiting on the fonts rather than guessing at a delay: they are already
    // loaded on a running till, so this resolves on the spot — but a receipt
    // printed in a fallback face would come out the wrong width.
    let finished = false;
    let fallback: number | undefined;

    // Taking the slip away too early would print a blank page. Chromium blocks
    // inside print() until the dialog closes, but that is not guaranteed
    // everywhere, so the slip stays mounted until afterprint says the job is
    // done — with a timer behind it for anything that never fires the event.
    const done = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(fallback);
      window.removeEventListener('afterprint', done);
      document.body.classList.remove('is-printing');
      onDone();
    };

    document.fonts.ready.then(() => {
      if (cancelled) return;
      document.body.classList.add('is-printing');
      window.addEventListener('afterprint', done);
      window.print();
      fallback = window.setTimeout(done, 1000);
    });

    return () => {
      cancelled = true;
      window.clearTimeout(fallback);
      window.removeEventListener('afterprint', done);
      document.body.classList.remove('is-printing');
    };
  }, [sale, onDone]);

  if (!sale) return null;

  // A portal on <body> rather than inside the app: the print rules then have
  // one simple job — hide the app, show this — instead of having to reach
  // through whatever layout, modal or scroll container it was called from.
  return createPortal(
    <div className="receipt-print-portal">
      <ReceiptSheet sale={sale} settings={settings} />
    </div>,
    document.body,
  );
}
