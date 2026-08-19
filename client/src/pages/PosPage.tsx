import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Loader2,
  Minus,
  PackageSearch,
  Plus,
  Scissors,
  Search,
  ShoppingCart,
  Trash2,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react';
import { api, apiErrorMessage } from '../lib/api';
import { lineQuantityLabel, money, qty, qtyUnit } from '../lib/format';
import { Alert, Badge, Button, EmptyState, Field, Modal, Skeleton, cx } from '../components/ui';
import NegotiatePrice from '../components/NegotiatePrice';
import ReceiptPrinter from '../components/ReceiptPrinter';
import { useNegotiationEnabled } from '../lib/useShopSettings';
import { askingPrice, hasTailorPrice, isTailorSale } from '../lib/pricing';
import QuantityPad from '../modules/fabric/QuantityPad';
import ColourPicker from '../modules/fabric/ColourPicker';
import { ColorSwatch } from '../modules/fabric/colors';
import { sellsInFractions } from '../modules/fabric/useFabric';
import type { Customer, CustomerAccount, PaymentMethod, Product, Sale } from '../types';

/**
 * A checkout tile. Ordinary products get one each; a cloth gets one tile for
 * the whole design, holding every colour of it, so a wall of forty colours
 * doesn't bury the groceries.
 */
type Tile =
  | { kind: 'product'; key: string; product: Product }
  | { kind: 'design'; key: string; designId: string; designName: string; colours: Product[] };

function buildTiles(products: Product[]): Tile[] {
  const tiles: Tile[] = [];
  const designIndex = new Map<string, number>();

  for (const product of products) {
    const design = product.fabric;
    if (!design?.designId) {
      tiles.push({ kind: 'product', key: product.id, product });
      continue;
    }
    const existing = designIndex.get(design.designId);
    if (existing === undefined) {
      designIndex.set(design.designId, tiles.length);
      tiles.push({
        kind: 'design',
        key: design.designId,
        designId: design.designId,
        designName: design.designName ?? product.name,
        colours: [product],
      });
    } else {
      (tiles[existing] as { colours: Product[] }).colours.push(product);
    }
  }
  return tiles;
}

interface CartLine {
  product: Product;
  quantity: number;
  /** Set only when haggled down; otherwise the asking price stands. */
  agreedPrice?: number;
}

/** What this line is being sold at — a hand-agreed price if there is one,
    otherwise whatever this customer is being asked. */
function linePrice(line: CartLine, customer: Customer | null): number {
  return line.agreedPrice ?? askingPrice(line.product, customer);
}

/* A stable identity, so the memos below don't recompute on every render
   while the query is still loading. */
const NO_PRODUCTS: Product[] = [];

export default function PosPage() {
  const queryClient = useQueryClient();
  const searchRef = useRef<HTMLInputElement>(null);
  const negotiationOn = useNegotiationEnabled();

  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState('');
  const [customerOpen, setCustomerOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  // Only ever consulted when a customer is attached. With no customer the
  // sale is cash by definition and none of this is shown or sent.
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [paidNow, setPaidNow] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Sale | null>(null);
  // Set only for the instant it takes to put the print dialog up.
  const [printing, setPrinting] = useState<Sale | null>(null);
  // Set only while asking "how much?" for something sold by length.
  const [measuring, setMeasuring] = useState<Product | null>(null);
  // Set only between tapping a cloth and choosing which colour of it.
  const [choosingColour, setChoosingColour] = useState<Tile | null>(null);
  // Set only while agreeing a price on one line.
  const [haggling, setHaggling] = useState<CartLine | null>(null);
  // Says out loud that the cart just re-priced, rather than letting the
  // numbers change under the cashier's hand with no explanation.
  const [repriceNotice, setRepriceNotice] = useState<string | null>(null);

  const productsQuery = useQuery({
    queryKey: ['pos-products', search],
    queryFn: async () => (await api.get<Product[]>('/parts', { params: { search: search || undefined } })).data,
  });

  const checkoutMutation = useMutation({
    mutationFn: async () => {
      const payload: Record<string, unknown> = {
        items: cart.map((line) => ({
          partId: line.product.id,
          quantity: line.quantity,
          // Omitted entirely unless haggled, so an ordinary sale sends exactly
          // the request it always did.
          ...(line.agreedPrice === undefined ? {} : { agreedPrice: line.agreedPrice }),
        })),
        discount: Number(discount) || 0,
      };
      // A walk-in cash sale sends exactly what it always did — no customer,
      // no payment fields. Credit is only ever added on top of a customer.
      if (selectedCustomer) {
        payload.customerId = selectedCustomer.id;
        if (paymentMethod === 'CREDIT') {
          payload.paymentMethod = 'CREDIT';
          payload.amountPaid = depositValue;
        }
      }
      return (await api.post<Sale>('/sales', payload)).data;
    },
    onSuccess: (sale) => {
      setConfirmOpen(false);
      setReceipt(sale);
      setCart([]);
      setDiscount('');
      setSelectedCustomer(null);
      setPaymentMethod('CASH');
      setPaidNow('');
      setCheckoutError(null);
      queryClient.invalidateQueries({ queryKey: ['pos-products'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['customer-account'] });
      searchRef.current?.focus();
    },
    // Stays open on failure — the cashier can see what went wrong and retry
    // without re-building the sale.
    onError: (err) => setCheckoutError(apiErrorMessage(err, 'Checkout failed')),
  });

  // "/" jumps back to search — a cashier keeps both hands moving.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const products = productsQuery.data ?? NO_PRODUCTS;

  const categories = useMemo(() => {
    const names = new Set<string>();
    products.forEach((p) => p.category?.name && names.add(p.category.name));
    return ['all', ...Array.from(names).sort()];
  }, [products]);

  const visibleTiles = useMemo(
    () =>
      buildTiles(
        activeCategory === 'all' ? products : products.filter((p) => p.category?.name === activeCategory),
      ),
    [products, activeCategory],
  );

  const subtotal = useMemo(
    () => cart.reduce((sum, line) => sum + linePrice(line, selectedCustomer) * line.quantity, 0),
    [cart, selectedCustomer],
  );
  // Shown for information only — it is already inside the subtotal above, and
  // counting it again would take it off the customer's bill twice. Measured
  // from what this customer was asked, so a tailor's own price is their
  // starting point rather than something they appear to have haggled off.
  const negotiatedOff = useMemo(
    () =>
      cart.reduce(
        (sum, line) =>
          sum + (askingPrice(line.product, selectedCustomer) - linePrice(line, selectedCustomer)) * line.quantity,
        0,
      ),
    [cart, selectedCustomer],
  );
  const discountValue = Math.min(Number(discount) || 0, subtotal);
  const total = subtotal - discountValue;
  const itemCount = cart.reduce((n, line) => n + line.quantity, 0);

  const tailorPricing = isTailorSale(selectedCustomer);
  // Credit is impossible without a customer, so it collapses back to a plain
  // cash sale the moment one is removed.
  const onCredit = !!selectedCustomer && paymentMethod === 'CREDIT';
  const depositValue = Math.min(Number(paidNow) || 0, total);
  const goesOnAccount = onCredit ? total - depositValue : 0;

  function addToCart(product: Product) {
    setCheckoutError(null);
    // Cloth has to be measured before it can be added — "one" is not an
    // answer to how much fabric somebody wants. Everything counted in pieces
    // keeps going straight in at one tap.
    if (sellsInFractions(product)) {
      setMeasuring(product);
      return;
    }
    setCart((prev) => {
      const existing = prev.find((line) => line.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.quantity) return prev;
        return prev.map((line) =>
          line.product.id === product.id ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      if (product.quantity < 1) return prev;
      return [...prev, { product, quantity: 1 }];
    });
  }

  /**
   * Attaching or removing a customer re-prices the whole cart.
   *
   * Any hand-agreed prices are cleared, because they were agreed against the
   * old asking price and silently keeping them would leave a cart where some
   * lines followed the customer and some did not — with nothing on screen to
   * say which. Predictable beats clever at a counter.
   */
  function changeCustomer(next: Customer | null) {
    const wasTailorPricing = isTailorSale(selectedCustomer);
    const nowTailorPricing = isTailorSale(next);
    setSelectedCustomer(next);

    if (wasTailorPricing !== nowTailorPricing) {
      const hadAgreed = cart.some((line) => line.agreedPrice !== undefined);
      setCart((prev) => prev.map((line) => ({ ...line, agreedPrice: undefined })));
      setRepriceNotice(
        nowTailorPricing
          ? `Switched to tailor prices${hadAgreed ? ' — agreed prices were cleared' : ''}.`
          : `Back to normal prices${hadAgreed ? ' — agreed prices were cleared' : ''}.`,
      );
    }
  }

  /** Replaces a measured line outright — the pad already knows the total. */
  function setLineQuantity(product: Product, quantity: number) {
    setCheckoutError(null);
    setCart((prev) => {
      const capped = Math.min(quantity, product.quantity);
      if (capped <= 0) return prev.filter((line) => line.product.id !== product.id);
      if (prev.some((line) => line.product.id === product.id)) {
        return prev.map((line) => (line.product.id === product.id ? { ...line, quantity: capped } : line));
      }
      return [...prev, { product, quantity: capped }];
    });
  }

  function step(productId: string, delta: number) {
    setCart((prev) =>
      prev.flatMap((line) => {
        if (line.product.id !== productId) return [line];
        // A half-yard cloth steps by half a yard; a carton steps by one.
        const size = line.product.saleStep && line.product.saleStep > 0 ? line.product.saleStep : 1;
        const next = Number((line.quantity + delta * size).toFixed(3));
        if (next < size) return [];
        return [{ ...line, quantity: Math.min(next, line.product.quantity) }];
      }),
    );
  }

  return (
    <div className="flex flex-col gap-5 lg:h-[calc(100vh-8.5rem)] lg:flex-row">
      {/* Product surface ------------------------------------------------ */}
      <section className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="relative">
          <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-400" />
          <input
            ref={searchRef}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
            placeholder="Search products by name or SKU…"
            className="h-12 w-full rounded-lg border border-line-200 bg-surface pl-11 pr-16 text-[15px] font-medium text-body shadow-raise placeholder:font-normal placeholder:text-muted-400 focus:border-jade-600 focus:outline-none focus:ring-2 focus:ring-jade-600/15"
          />
          {search ? (
            <button
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-muted-400 hover:text-body"
            >
              <X size={16} />
            </button>
          ) : (
            <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-line-200 bg-paper px-1.5 py-0.5 font-mono text-[11px] text-muted-400 sm:block">
              /
            </kbd>
          )}
        </div>

        {categories.length > 2 && (
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
            {categories.map((name) => (
              <button
                key={name}
                onClick={() => setActiveCategory(name)}
                className={cx(
                  'shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-bold transition-colors',
                  activeCategory === name
                    ? 'bg-ink-900 text-white'
                    : 'border border-line-200 bg-surface text-muted-600 hover:border-line-300 hover:text-body',
                )}
              >
                {name === 'all' ? 'All' : name}
              </button>
            ))}
          </div>
        )}

        <div className="min-h-0 flex-1 lg:overflow-y-auto">
          {productsQuery.isLoading ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-[104px]" />
              ))}
            </div>
          ) : visibleTiles.length === 0 ? (
            <div className="rounded-card border border-line-200 bg-surface">
              <EmptyState
                icon={<PackageSearch size={20} />}
                title={search ? 'No products match that search' : 'No products yet'}
                hint={search ? 'Check the spelling, or search by SKU instead.' : 'Add products under Products first.'}
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
              {visibleTiles.map((tile) => {
                if (tile.kind === 'design') {
                  const onHand = tile.colours.reduce((n, c) => n + c.quantity, 0);
                  const inCart = cart
                    .filter((l) => l.product.fabric?.designId === tile.designId)
                    .reduce((n, l) => n + l.quantity, 0);
                  const soldOut = onHand <= 0;
                  const unit = tile.colours[0]?.unit ?? '';

                  return (
                    <button
                      key={tile.key}
                      onClick={() => setChoosingColour(tile)}
                      disabled={soldOut}
                      className={cx(
                        'group relative flex h-[104px] flex-col justify-between rounded-lg border bg-surface p-3 text-left transition-all',
                        'focus-visible:ring-2 focus-visible:ring-jade-600/25',
                        soldOut
                          ? 'cursor-not-allowed border-line-200 opacity-55'
                          : 'border-line-200 shadow-raise hover:-translate-y-px hover:border-jade-600/40 hover:shadow-float active:translate-y-0',
                      )}
                    >
                      {inCart > 0 && (
                        <span className="absolute right-2 top-2 flex min-w-5 items-center justify-center rounded-full bg-jade-600 px-1 py-0.5 text-[11px] font-extrabold text-white">
                          {qty(inCart)}
                        </span>
                      )}
                      <div className="min-w-0 pr-6">
                        <p className="line-clamp-2 text-[13px] font-bold leading-snug text-body">{tile.designName}</p>
                        {/* The colours are how a cloth is recognised across
                            a counter — faster to read than any name. */}
                        <span className="mt-1 flex -space-x-1">
                          {tile.colours.slice(0, 6).map((c) => (
                            <ColorSwatch
                              key={c.id}
                              hex={c.fabric?.colorHex ?? 'multi'}
                              size="sm"
                              className="ring-2 ring-surface"
                            />
                          ))}
                          {tile.colours.length > 6 && (
                            <span className="pl-2 text-[10px] font-bold text-muted-400">
                              +{tile.colours.length - 6}
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="flex items-end justify-between gap-2">
                        <span
                          className={cx(
                            'text-[15px] font-extrabold tracking-tight',
                            tailorPricing && tile.colours[0] && hasTailorPrice(tile.colours[0])
                              ? 'text-jade-700'
                              : 'text-body',
                          )}
                        >
                          {money(tile.colours[0] ? askingPrice(tile.colours[0], selectedCustomer) : 0)}
                        </span>
                        <span
                          className={cx(
                            'text-[11px] font-bold',
                            soldOut ? 'text-red-600' : onHand <= 5 ? 'text-amber-600' : 'text-muted-400',
                          )}
                        >
                          {soldOut ? 'Finished' : `${qty(onHand)} ${unit}`}
                        </span>
                      </div>
                    </button>
                  );
                }

                const product = tile.product;
                const inCart = cart.find((l) => l.product.id === product.id)?.quantity ?? 0;
                const soldOut = product.quantity < 1;
                const maxed = inCart >= product.quantity;

                return (
                  <button
                    key={tile.key}
                    onClick={() => addToCart(product)}
                    disabled={soldOut || maxed}
                    className={cx(
                      'group relative flex h-[104px] flex-col justify-between rounded-lg border bg-surface p-3 text-left transition-all',
                      'focus-visible:ring-2 focus-visible:ring-jade-600/25',
                      soldOut || maxed
                        ? 'cursor-not-allowed border-line-200 opacity-55'
                        : 'border-line-200 shadow-raise hover:-translate-y-px hover:border-jade-600/40 hover:shadow-float active:translate-y-0',
                    )}
                  >
                    {inCart > 0 && (
                      <span className="absolute right-2 top-2 flex min-w-5 items-center justify-center rounded-full bg-jade-600 px-1 py-0.5 text-[11px] font-extrabold text-white">
                        {qty(inCart)}
                      </span>
                    )}
                    <div className="min-w-0 pr-6">
                      <p className="line-clamp-2 text-[13px] font-bold leading-snug text-body">{product.name}</p>
                      <p className="mt-0.5 font-mono text-[10px] text-muted-400">{product.sku}</p>
                    </div>
                    <div className="flex items-end justify-between gap-2">
                      {/* Green when this customer is getting the trade price,
                          so the cashier can see it applied without checking. */}
                      <span
                        className={cx(
                          'text-[15px] font-extrabold tracking-tight',
                          tailorPricing && hasTailorPrice(product) ? 'text-jade-700' : 'text-body',
                        )}
                      >
                        {money(askingPrice(product, selectedCustomer))}
                      </span>
                      <span
                        className={cx(
                          'text-[11px] font-bold',
                          soldOut ? 'text-red-600' : product.quantity <= 5 ? 'text-amber-600' : 'text-muted-400',
                        )}
                      >
                        {soldOut ? 'Sold out' : `${qty(product.quantity)} left`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Cart ------------------------------------------------------------ */}
      <aside className="flex w-full shrink-0 flex-col rounded-card border border-line-200 bg-surface shadow-raise lg:w-[352px]">
        <div className="flex items-center justify-between border-b border-line-100 px-4 py-3">
          <div className="flex items-center gap-2">
            <ShoppingCart size={16} className="text-muted-500" />
            <h2 className="text-sm font-bold text-body">Current sale</h2>
            {itemCount > 0 && <Badge tone="jade">{itemCount}</Badge>}
          </div>
          {cart.length > 0 && (
            <button
              onClick={() => setCart([])}
              className="text-[13px] font-bold text-muted-500 transition-colors hover:text-red-600"
            >
              Clear
            </button>
          )}
        </div>

        <div className="min-h-[120px] flex-1 overflow-y-auto lg:min-h-0">
          {cart.length === 0 ? (
            <EmptyState
              icon={<ShoppingCart size={20} />}
              title="No items yet"
              hint="Tap a product to add it to this sale."
            />
          ) : (
            <ul className="divide-y divide-line-100">
              {cart.map((line) => (
                <li key={line.product.id} className="flex items-center gap-2.5 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-bold text-body">{line.product.name}</p>
                    {/* Tapping the price is how a price gets agreed. Only
                        offered once the shop has switched haggling on. */}
                    <button
                      onClick={() => negotiationOn && setHaggling(line)}
                      disabled={!negotiationOn}
                      className={cx(
                        'text-left text-[11px] text-muted-500',
                        negotiationOn && 'underline decoration-dotted underline-offset-2 hover:text-body',
                      )}
                    >
                      {line.agreedPrice !== undefined && (
                        <span className="mr-1 text-muted-400 line-through">
                          {money(askingPrice(line.product, selectedCustomer))}
                        </span>
                      )}
                      <span className={cx(line.agreedPrice !== undefined && 'font-bold text-amber-700')}>
                        {money(linePrice(line, selectedCustomer))}
                      </span>{' '}
                      {sellsInFractions(line.product) ? `per ${line.product.unit}` : 'each'}
                    </button>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5 rounded-md border border-line-200 p-0.5">
                    <button
                      onClick={() => step(line.product.id, -1)}
                      aria-label="Reduce quantity"
                      className="flex size-6 items-center justify-center rounded text-muted-600 transition-colors hover:bg-line-100 hover:text-body"
                    >
                      {line.quantity <= (line.product.saleStep ?? 1) ? <Trash2 size={13} /> : <Minus size={13} />}
                    </button>
                    {/* Tapping the amount reopens the pad — the fastest way to
                        correct "make that two and a half instead". */}
                    <button
                      onClick={() => sellsInFractions(line.product) && setMeasuring(line.product)}
                      disabled={!sellsInFractions(line.product)}
                      className="w-8 text-center text-[13px] font-extrabold text-body tabular disabled:cursor-default"
                    >
                      {qty(line.quantity)}
                    </button>
                    <button
                      onClick={() => step(line.product.id, 1)}
                      disabled={line.quantity >= line.product.quantity}
                      aria-label="Increase quantity"
                      className="flex size-6 items-center justify-center rounded text-muted-600 transition-colors hover:bg-line-100 hover:text-body disabled:opacity-35 disabled:hover:bg-transparent"
                    >
                      <Plus size={13} />
                    </button>
                  </div>

                  <span className="w-[68px] shrink-0 text-right text-[13px] font-extrabold text-body tabular">
                    {money(linePrice(line, selectedCustomer) * line.quantity)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t border-line-100 p-4">
          {/* Trade pricing is never a silent state. A cashier must be able to
              see at a glance that this whole sale is at tailor prices. */}
          {tailorPricing && (
            <div className="mb-2 flex items-center gap-2 rounded-md bg-jade-50 px-3 py-2">
              <Scissors size={14} className="shrink-0 text-jade-700" />
              <span className="min-w-0 flex-1 text-[12px] font-bold text-jade-700">
                Tailor prices · {selectedCustomer?.name}
              </span>
            </div>
          )}

          {repriceNotice && (
            <div className="mb-2 flex items-start gap-2 rounded-md bg-paper px-3 py-2">
              <span className="min-w-0 flex-1 text-[11px] leading-snug text-muted-600">{repriceNotice}</span>
              <button
                onClick={() => setRepriceNotice(null)}
                aria-label="Dismiss"
                className="shrink-0 text-muted-400 hover:text-body"
              >
                <X size={13} />
              </button>
            </div>
          )}

          <button
            onClick={() => setCustomerOpen(true)}
            className="flex w-full items-center gap-2 rounded-md border border-dashed border-line-300 px-3 py-2 text-[13px] font-bold text-muted-600 transition-colors hover:border-jade-600/50 hover:text-body"
          >
            {selectedCustomer ? <UserRound size={15} /> : <UserPlus size={15} />}
            <span className="flex-1 truncate text-left">{selectedCustomer ? selectedCustomer.name : 'Add customer'}</span>
            {selectedCustomer && (
              <X
                size={14}
                onClick={(e) => {
                  e.stopPropagation();
                  changeCustomer(null);
                  // Back to a plain cash sale — no stale credit state.
                  setPaymentMethod('CASH');
                  setPaidNow('');
                }}
                className="text-muted-400 hover:text-red-600"
              />
            )}
          </button>

          {/* Everything below appears only once a customer is attached. A
              walk-in cash sale never sees it and never loses a keystroke. */}
          {selectedCustomer && (
            <div className="mt-2 rounded-md border border-line-200 bg-paper/60 p-2.5">
              <div className="flex gap-1 rounded-md bg-line-100 p-0.5">
                {(['CASH', 'CREDIT'] as const).map((method) => (
                  <button
                    key={method}
                    onClick={() => {
                      setPaymentMethod(method);
                      if (method === 'CASH') setPaidNow('');
                    }}
                    className={cx(
                      'flex-1 rounded px-2 py-1.5 text-[12px] font-bold transition-colors',
                      paymentMethod === method
                        ? 'bg-surface text-body shadow-raise'
                        : 'text-muted-500 hover:text-body',
                    )}
                  >
                    {method === 'CASH' ? 'Paying now' : 'On credit'}
                  </button>
                ))}
              </div>

              {onCredit && (
                <div className="mt-2.5 flex flex-col gap-2">
                  <label className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="font-bold text-muted-600">Paid now</span>
                    <span className="flex items-center gap-1">
                      <span className="text-muted-400">₦</span>
                      <input
                        type="number"
                        min={0}
                        max={total}
                        step="0.01"
                        value={paidNow}
                        onChange={(e) => setPaidNow(e.target.value)}
                        placeholder="0"
                        className="w-24 rounded border border-line-200 bg-surface px-2 py-1 text-right text-[13px] font-bold text-body tabular focus:border-jade-600 focus:outline-none focus:ring-2 focus:ring-jade-600/15"
                      />
                    </span>
                  </label>
                  <p className="text-[11px] leading-snug text-muted-500">
                    Leave blank if they are taking the goods and paying later.
                  </p>
                  <div className="flex items-center justify-between border-t border-line-200 pt-2 text-[12px]">
                    <span className="font-bold text-muted-600">Goes on account</span>
                    <span className="font-extrabold text-amber-700 tabular">{money(goesOnAccount)}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          <dl className="mt-3 flex flex-col gap-1.5 text-[13px]">
            <div className="flex items-center justify-between">
              <dt className="text-muted-500">Subtotal</dt>
              <dd className="font-bold text-body tabular">{money(subtotal)}</dd>
            </div>
            {/* Already inside the subtotal — shown so the cashier can see what
                the haggling came to, not deducted a second time. */}
            {negotiatedOff > 0 && (
              <div className="flex items-center justify-between">
                <dt className="text-muted-500">Negotiated off</dt>
                <dd className="font-bold text-amber-700 tabular">−{money(negotiatedOff)}</dd>
              </div>
            )}
            <div className="flex items-center justify-between">
              <dt className="text-muted-500">Discount</dt>
              <dd className="flex items-center gap-1">
                <span className="text-muted-400">₦</span>
                <input
                  type="number"
                  min={0}
                  max={subtotal}
                  step="0.01"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  placeholder="0"
                  className="w-20 rounded border border-line-200 px-2 py-1 text-right text-[13px] font-bold text-body tabular focus:border-jade-600 focus:outline-none focus:ring-2 focus:ring-jade-600/15"
                />
              </dd>
            </div>
          </dl>

          <div className="mt-3 flex items-baseline justify-between border-t border-line-100 pt-3">
            <span className="text-sm font-bold text-body">Total</span>
            <span className="text-[26px] font-extrabold leading-none tracking-tight text-body tabular">
              {money(total)}
            </span>
          </div>

          {checkoutError && (
            <div className="mt-3">
              <Alert>{checkoutError}</Alert>
            </div>
          )}

          <Button
            size="lg"
            onClick={() => {
              setCheckoutError(null);
              setConfirmOpen(true);
            }}
            disabled={cart.length === 0}
            className="mt-3 w-full text-base"
          >
            {/* Says what to actually collect, which on credit is not the total. */}
            {!onCredit
              ? `Charge ${money(total)}`
              : depositValue > 0
                ? `Collect ${money(depositValue)}`
                : 'Put on account'}
          </Button>
        </div>
      </aside>

      {haggling && (
        <NegotiatePrice
          product={haggling.product}
          quantity={haggling.quantity}
          customer={selectedCustomer}
          current={linePrice(haggling, selectedCustomer)}
          onCancel={() => setHaggling(null)}
          onAgree={(price) => {
            setCart((prev) =>
              prev.map((line) =>
                line.product.id === haggling.product.id
                  ? { ...line, agreedPrice: price ?? undefined }
                  : line,
              ),
            );
            setHaggling(null);
          }}
        />
      )}

      {choosingColour?.kind === 'design' && (
        <ColourPicker
          designName={choosingColour.designName}
          colours={choosingColour.colours}
          customer={selectedCustomer}
          onCancel={() => setChoosingColour(null)}
          onPick={(product) => {
            setChoosingColour(null);
            // Straight on to "how much?" — picking a colour is never the end
            // of what the cashier was doing.
            if (sellsInFractions(product)) setMeasuring(product);
            else addToCart(product);
          }}
        />
      )}

      {measuring && (
        <QuantityPad
          product={measuring}
          initial={cart.find((line) => line.product.id === measuring.id)?.quantity}
          onCancel={() => setMeasuring(null)}
          onConfirm={(quantity) => {
            setLineQuantity(measuring, quantity);
            setMeasuring(null);
          }}
        />
      )}

      {customerOpen && (
        <CustomerPicker
          onClose={() => setCustomerOpen(false)}
          onPick={(customer) => {
            changeCustomer(customer);
            setCustomerOpen(false);
          }}
        />
      )}

      {confirmOpen && (
        <ConfirmModal
          cart={cart}
          subtotal={subtotal}
          negotiatedOff={negotiatedOff}
          discountValue={discountValue}
          total={total}
          customer={selectedCustomer}
          onCredit={onCredit}
          depositValue={depositValue}
          goesOnAccount={goesOnAccount}
          error={checkoutError}
          pending={checkoutMutation.isPending}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => checkoutMutation.mutate()}
        />
      )}

      {receipt && (
        <ReceiptModal sale={receipt} onPrint={() => setPrinting(receipt)} onClose={() => setReceipt(null)} />
      )}

      {/* Prints from here rather than opening the slip in its own tab, which
          made the browser load the whole app again just to show it. */}
      <ReceiptPrinter sale={printing} onDone={() => setPrinting(null)} />
    </div>
  );
}

/* ------------------------------------------------------------- Customer */

function CustomerPicker({ onClose, onPick }: { onClose: () => void; onPick: (c: Customer) => void }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [isTailor, setIsTailor] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const customersQuery = useQuery({
    queryKey: ['customers', 'picker', search],
    queryFn: async () =>
      (await api.get<CustomerAccount[]>('/customers', { params: { search: search || undefined } })).data,
  });

  const createMutation = useMutation({
    mutationFn: async () =>
      (await api.post<Customer>('/customers', { name, phone: phone || undefined, isTailor })).data,
    onSuccess: (customer) => {
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      onPick(customer);
    },
    onError: (err) => setError(apiErrorMessage(err, 'Could not add customer')),
  });

  return (
    <Modal title="Attach a customer" description="Optional — for receipts and repeat-buyer history." onClose={onClose}>
      <div className="flex flex-col gap-4">
        <Field
          label="Find existing"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or phone…"
          autoFocus
        />

        <div className="max-h-44 overflow-y-auto rounded-md border border-line-200">
          {customersQuery.isLoading ? (
            <p className="px-3 py-4 text-center text-sm text-muted-500">Loading…</p>
          ) : (customersQuery.data ?? []).length === 0 ? (
            <p className="px-3 py-4 text-center text-sm text-muted-500">No customers found.</p>
          ) : (
            <ul className="divide-y divide-line-100">
              {(customersQuery.data ?? []).map((c) => {
                const owes = Number(c.owed) > 0;
                return (
                  <li key={c.id}>
                    <button
                      onClick={() => onPick(c)}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-paper"
                    >
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-body">{c.name}</span>
                          {c.isTailor && <Badge tone="jade">Tailor</Badge>}
                        </span>
                        {c.phone && <span className="block font-mono text-xs text-muted-500">{c.phone}</span>}
                      </span>
                      {/* Seen before agreeing to more credit, not after. */}
                      {owes && (
                        <span className="shrink-0 text-right">
                          <span className="block text-[10px] font-bold uppercase tracking-wide text-amber-700/70">Owes</span>
                          <span className="block text-[13px] font-extrabold text-amber-700 tabular">{money(c.owed)}</span>
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center gap-3">
          <span className="h-px flex-1 bg-line-200" />
          <span className="text-[11px] font-bold uppercase tracking-[0.07em] text-muted-400">or add new</span>
          <span className="h-px flex-1 bg-line-200" />
        </div>

        <div className="flex gap-3">
          <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} className="flex-1" />
          <Field label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="flex-1" />
        </div>

        {/* Open to whoever is at the till — a tailor turning up while the
            owner is out should not be sent away. Each one granted is its own
            entry in Activity, under the name of whoever granted it. */}
        <label className="flex cursor-pointer items-start gap-2.5">
          <input
            type="checkbox"
            checked={isTailor}
            onChange={(e) => setIsTailor(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 cursor-pointer accent-jade-600"
          />
          <span>
            <span className="block text-[13px] font-bold text-body">This is a tailor</span>
            <span className="block text-xs text-muted-500">They buy at tailor prices from now on.</span>
          </span>
        </label>

        {error && <Alert>{error}</Alert>}

        <Button
          onClick={() => name.trim() && createMutation.mutate()}
          disabled={!name.trim() || createMutation.isPending}
        >
          Add and attach
        </Button>
      </div>
    </Modal>
  );
}

/* --------------------------------------------------------------- Confirm */

function ConfirmModal({
  cart,
  subtotal,
  negotiatedOff,
  discountValue,
  total,
  customer,
  onCredit,
  depositValue,
  goesOnAccount,
  error,
  pending,
  onCancel,
  onConfirm,
}: {
  cart: CartLine[];
  subtotal: number;
  negotiatedOff: number;
  discountValue: number;
  total: number;
  customer: Customer | null;
  onCredit: boolean;
  depositValue: number;
  goesOnAccount: number;
  error: string | null;
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const itemCount = cart.reduce((n, line) => n + line.quantity, 0);

  return (
    <Modal
      title="Confirm this sale"
      description={`${qty(itemCount)} item${itemCount === 1 ? '' : 's'}${customer ? ` · ${customer.name}` : ''}${
        isTailorSale(customer) ? ' · tailor prices' : ''
      }`}
      onClose={pending ? () => {} : onCancel}
      width="max-w-sm"
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={pending}>
            Back to cart
          </Button>
          <Button onClick={onConfirm} disabled={pending} autoFocus>
            {pending ? (
              <>
                <Loader2 size={16} className="animate-spin" /> Charging
              </>
            ) : onCredit ? (
              `Confirm · ${money(depositValue)} now`
            ) : (
              `Confirm · ${money(total)}`
            )}
          </Button>
        </>
      }
    >
      <ul className="flex max-h-52 flex-col gap-2 overflow-y-auto">
        {cart.map((line) => (
          <li key={line.product.id} className="flex justify-between gap-3 text-sm">
            <span className="min-w-0 text-body">
              {/* Cloth reads as "1½ yards ·", pieces keep the plain "3×". */}
              <span className="font-bold">
                {sellsInFractions(line.product) ? `${qtyUnit(line.quantity, line.product.unit)} ·` : `${qty(line.quantity)}×`}
              </span>{' '}
              {line.product.name}
              {/* Named on the confirmation screen, because agreeing a price
                  is the last thing that should pass unnoticed. */}
              {line.agreedPrice !== undefined && (
                <span className="ml-1.5 text-[11px] font-bold text-amber-700">
                  at {money(line.agreedPrice)}
                </span>
              )}
            </span>
            <span className="shrink-0 font-bold text-body tabular">
              {money(linePrice(line, customer) * line.quantity)}
            </span>
          </li>
        ))}
      </ul>

      <dl className="mt-3 flex flex-col gap-1.5 border-t border-line-100 pt-3 text-sm">
        <div className="flex justify-between">
          <dt className="text-muted-500">Subtotal</dt>
          <dd className="text-body tabular">{money(subtotal)}</dd>
        </div>
        {negotiatedOff > 0 && (
          <div className="flex justify-between">
            <dt className="text-muted-500">Negotiated off</dt>
            <dd className="text-amber-700 tabular">−{money(negotiatedOff)}</dd>
          </div>
        )}
        {discountValue > 0 && (
          <div className="flex justify-between">
            <dt className="text-muted-500">Discount</dt>
            <dd className="text-body tabular">−{money(discountValue)}</dd>
          </div>
        )}
        <div className="mt-1 flex justify-between border-t border-line-100 pt-2">
          <dt className="font-bold text-body">Total due</dt>
          <dd className="text-lg font-extrabold text-body tabular">{money(total)}</dd>
        </div>
      </dl>

      {/* The last thing seen before committing a debt: exactly how much is
          being collected now and how much this adds to their account. */}
      {onCredit && customer && (
        <div className="mt-3 rounded-md bg-amber-50 px-3.5 py-3">
          <dl className="flex flex-col gap-1 text-[13px]">
            <div className="flex justify-between">
              <dt className="text-amber-800/70">Collecting now</dt>
              <dd className="font-bold text-amber-900 tabular">{money(depositValue)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-amber-800/70">{customer.name} will owe</dt>
              <dd className="font-extrabold text-amber-900 tabular">{money(goesOnAccount)}</dd>
            </div>
          </dl>
        </div>
      )}

      {error && (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      )}
    </Modal>
  );
}

/* -------------------------------------------------------------- Receipt */

function ReceiptModal({ sale, onPrint, onClose }: { sale: Sale; onPrint: () => void; onClose: () => void }) {
  const onAccount = Number(sale.total) - Number(sale.amountPaid);

  return (
    <Modal
      title={`Sale #${sale.receiptNo} complete`}
      onClose={onClose}
      width="max-w-sm"
      footer={
        <>
          <Button variant="secondary" onClick={onPrint}>
            Print receipt
          </Button>
          <Button onClick={onClose}>New sale</Button>
        </>
      }
    >
      {/* A credit sale must not claim the money came in — the balance did. */}
      {onAccount > 0 ? (
        <div className="mb-4 flex items-center gap-3 rounded-md bg-amber-50 px-3.5 py-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-amber-600 text-white">
            <UserRound size={17} strokeWidth={2.5} />
          </span>
          <div>
            <p className="text-sm font-bold text-amber-800">
              {money(onAccount)} added to {sale.customer?.name ?? sale.customerName ?? 'the customer'}'s account
            </p>
            <p className="text-xs text-amber-800/70">Stock has been updated.</p>
          </div>
        </div>
      ) : (
        <div className="mb-4 flex items-center gap-3 rounded-md bg-jade-50 px-3.5 py-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-jade-600 text-white">
            <Check size={17} strokeWidth={3} />
          </span>
          <div>
            <p className="text-sm font-bold text-jade-700">Payment recorded</p>
            <p className="text-xs text-jade-700/70">Stock has been updated.</p>
          </div>
        </div>
      )}

      <ul className="flex flex-col gap-2">
        {sale.items.map((item) => (
          <li key={item.id} className="flex justify-between gap-3 text-sm">
            <span className="min-w-0 text-body">
              <span className="font-bold">{lineQuantityLabel(item.quantity, item.part?.unit)}</span>{' '}
              {item.part?.name ?? 'Item'}
            </span>
            <span className="shrink-0 font-bold text-body tabular">{money(item.lineTotal)}</span>
          </li>
        ))}
      </ul>

      <dl className="mt-3 flex flex-col gap-1.5 border-t border-line-100 pt-3 text-sm">
        <div className="flex justify-between">
          <dt className="text-muted-500">Subtotal</dt>
          <dd className="text-body tabular">{money(sale.subtotal)}</dd>
        </div>
        {Number(sale.discount) > 0 && (
          <div className="flex justify-between">
            <dt className="text-muted-500">Discount</dt>
            <dd className="text-body tabular">−{money(sale.discount)}</dd>
          </div>
        )}
        <div className="mt-1 flex justify-between border-t border-line-100 pt-2">
          <dt className="font-bold text-body">Total</dt>
          <dd className="text-lg font-extrabold text-body tabular">{money(sale.total)}</dd>
        </div>
        {onAccount > 0 && (
          <>
            <div className="flex justify-between">
              <dt className="text-muted-500">Paid now</dt>
              <dd className="text-body tabular">{money(sale.amountPaid)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="font-bold text-amber-700">Balance owing</dt>
              <dd className="font-extrabold text-amber-700 tabular">{money(onAccount)}</dd>
            </div>
          </>
        )}
      </dl>
    </Modal>
  );
}
