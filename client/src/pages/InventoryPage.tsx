import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Boxes, Pencil, Plus, RefreshCw, Scissors, Search, SlidersHorizontal, Trash2 } from 'lucide-react';
import { api, apiErrorMessage } from '../lib/api';
import { money, qty } from '../lib/format';
import { generateSku } from '../lib/sku';
import { useAuth } from '../context/AuthContext';
import { ColorSwatch } from '../modules/fabric/colors';
import { useFabricEnabled } from '../modules/fabric/useFabric';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  Field,
  Label,
  Modal,
  Skeleton,
  TableFrame,
  Td,
  Th,
  Thead,
  cx,
} from '../components/ui';
import type { MovementType, Product } from '../types';

interface ProductForm {
  sku: string;
  name: string;
  description: string;
  categoryName: string;
  costPrice: string;
  sellPrice: string;
  tailorPrice: string;
  quantity: string;
  reorderLevel: string;
  unit: string;
}

/* Stable identity so the stats memo doesn't recompute while loading. */
const NO_PRODUCTS: Product[] = [];

const emptyForm: ProductForm = {
  sku: '',
  name: '',
  description: '',
  categoryName: '',
  costPrice: '',
  sellPrice: '',
  tailorPrice: '',
  quantity: '0',
  reorderLevel: '5',
  unit: 'pcs',
};

function stockTone(product: Product): { tone: 'jade' | 'amber' | 'red'; label: string } {
  if (product.quantity < 1) return { tone: 'red', label: 'Out of stock' };
  if (product.reorderLevel != null && product.quantity <= product.reorderLevel) {
    return { tone: 'amber', label: 'Low stock' };
  }
  return { tone: 'jade', label: 'In stock' };
}

export default function InventoryPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const fabricEnabled = useFabricEnabled();

  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [stockTarget, setStockTarget] = useState<Product | null>(null);

  const productsQuery = useQuery({
    queryKey: ['products', search, lowStockOnly],
    queryFn: async () =>
      (
        await api.get<Product[]>('/parts', {
          params: { search: search || undefined, lowStock: lowStockOnly || undefined },
        })
      ).data,
  });

  const deactivateMutation = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/parts/${id}`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['products'] }),
  });

  const products = productsQuery.data ?? NO_PRODUCTS;

  const stats = useMemo(() => {
    const low = products.filter((p) => p.reorderLevel != null && p.quantity <= p.reorderLevel).length;
    const retail = products.reduce((sum, p) => sum + Number(p.sellPrice) * p.quantity, 0);
    return { count: products.length, low, retail };
  }, [products]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted-500">
            <span className="font-bold text-body">{stats.count}</span> products
            {isAdmin && (
              <>
                {' '}
                · <span className="font-bold text-body">{money(stats.retail)}</span> retail value
              </>
            )}
            {stats.low > 0 && (
              <>
                {' '}
                · <span className="font-bold text-amber-600">{stats.low} need restocking</span>
              </>
            )}
          </p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            {/* Cloth is added on its own page, where the form asks about
                bundles and colours instead of a single opening quantity. */}
            {fabricEnabled && (
              <Button variant="secondary" onClick={() => navigate('/fabric')}>
                <Scissors size={16} />
                Add fabric
              </Button>
            )}
            <Button
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus size={16} strokeWidth={2.5} />
              Add product
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or SKU…"
            className="h-10 w-full rounded-md border border-line-200 bg-surface pl-9 pr-3 text-sm text-body placeholder:text-muted-400 focus:border-jade-600 focus:outline-none focus:ring-2 focus:ring-jade-600/15"
          />
        </div>
        <button
          onClick={() => setLowStockOnly((v) => !v)}
          className={cx(
            'inline-flex h-10 items-center gap-2 rounded-md border px-3.5 text-[13px] font-bold transition-colors',
            lowStockOnly
              ? 'border-amber-600/30 bg-amber-50 text-amber-700'
              : 'border-line-200 bg-surface text-muted-600 hover:border-line-300 hover:text-body',
          )}
        >
          <SlidersHorizontal size={15} />
          Low stock only
        </button>
      </div>

      {productsQuery.isLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="rounded-card border border-line-200 bg-surface">
          <EmptyState
            icon={<Boxes size={20} />}
            title={search || lowStockOnly ? 'Nothing matches these filters' : 'No products yet'}
            hint={
              search || lowStockOnly
                ? 'Try a different search, or clear the low-stock filter.'
                : isAdmin
                  ? 'Add your first product to start selling.'
                  : 'Ask your shop owner to add products.'
            }
          />
        </div>
      ) : (
        <TableFrame>
          <Thead>
            <tr>
              <Th>Product</Th>
              <Th>Category</Th>
              {isAdmin && <Th className="text-right">Cost</Th>}
              <Th className="text-right">Price</Th>
              <Th className="text-right">Stock</Th>
              <Th>Status</Th>
              {isAdmin && <Th className="text-right">Actions</Th>}
            </tr>
          </Thead>
          <tbody className="divide-y divide-line-100">
            {products.map((product) => {
              const status = stockTone(product);
              return (
                <tr key={product.id} className="transition-colors hover:bg-paper/60">
                  <Td>
                    <div className="flex items-center gap-2">
                      {product.fabric && (
                        <ColorSwatch hex={product.fabric.colorHex} title={product.fabric.colorName} />
                      )}
                      <div className="min-w-0">
                        <p className="font-bold text-body">{product.name}</p>
                        <p className="font-mono text-[11px] text-muted-400">{product.sku}</p>
                      </div>
                    </div>
                  </Td>
                  <Td className="text-muted-500">{product.category?.name ?? '—'}</Td>
                  {isAdmin && (
                    <Td className="text-right text-muted-500 tabular">
                      {product.costPrice ? money(product.costPrice) : '—'}
                    </Td>
                  )}
                  <Td className="text-right font-bold tabular">{money(product.sellPrice)}</Td>
                  <Td className="text-right tabular">
                    <span className="font-bold">{qty(product.quantity)}</span>
                    <span className="text-muted-400"> {product.unit}</span>
                  </Td>
                  <Td>
                    <div className="flex items-center gap-1.5">
                      <Badge tone={status.tone}>{status.label}</Badge>
                      {product.fabric && <Badge tone="neutral">Fabric</Badge>}
                    </div>
                  </Td>
                  {isAdmin && (
                    <Td>
                      <div className="flex items-center justify-end gap-1">
                        {/* A fabric's stock lives on its bundles, so it is
                            corrected there and not by editing the total. */}
                        {product.fabric ? (
                          <Link
                            to="/fabric"
                            title="Manage bundles"
                            className="rounded-md p-2 text-muted-500 transition-colors hover:bg-line-100 hover:text-body"
                          >
                            <Scissors size={15} />
                          </Link>
                        ) : (
                          <button
                            onClick={() => setStockTarget(product)}
                            title="Adjust stock"
                            className="rounded-md p-2 text-muted-500 transition-colors hover:bg-line-100 hover:text-body"
                          >
                            <RefreshCw size={15} />
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setEditing(product);
                            setFormOpen(true);
                          }}
                          title="Edit product"
                          className="rounded-md p-2 text-muted-500 transition-colors hover:bg-line-100 hover:text-body"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          onClick={() => {
                            if (confirm(`Remove ${product.name} from the catalogue?`)) {
                              deactivateMutation.mutate(product.id);
                            }
                          }}
                          title="Remove product"
                          className="rounded-md p-2 text-muted-500 transition-colors hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </Td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </TableFrame>
      )}

      {formOpen && (
        <ProductFormModal
          editing={editing}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
        />
      )}

      {stockTarget && <StockModal product={stockTarget} onClose={() => setStockTarget(null)} />}
    </div>
  );
}

/* --------------------------------------------------------- Product form */

function ProductFormModal({ editing, onClose }: { editing: Product | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<ProductForm>(() =>
    editing
      ? {
          sku: editing.sku,
          name: editing.name,
          description: editing.description ?? '',
          categoryName: editing.category?.name ?? '',
          costPrice: editing.costPrice ?? '',
          sellPrice: editing.sellPrice,
          tailorPrice: editing.tailorPrice ?? '',
          quantity: String(editing.quantity),
          reorderLevel: String(editing.reorderLevel ?? 5),
          unit: editing.unit,
        }
      : emptyForm,
  );
  // Once the cashier edits the SKU by hand we stop overwriting their choice.
  const [skuTouched, setSkuTouched] = useState(!!editing);
  const [error, setError] = useState<string | null>(null);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const costPrice = Number(form.costPrice);
      const sellPrice = Number(form.sellPrice);
      // Blank means "no trade price", which is not the same as zero.
      const tailorPrice = form.tailorPrice.trim() === '' ? null : Number(form.tailorPrice);
      if (editing) {
        return (
          await api.patch<Product>(`/parts/${editing.id}`, {
            name: form.name,
            description: form.description || undefined,
            categoryName: form.categoryName || undefined,
            costPrice: Number.isNaN(costPrice) ? undefined : costPrice,
            sellPrice,
            tailorPrice,
            reorderLevel: Number(form.reorderLevel) || 0,
            unit: form.unit || 'pcs',
          })
        ).data;
      }
      return (
        await api.post<Product>('/parts', {
          sku: form.sku,
          name: form.name,
          description: form.description || undefined,
          categoryName: form.categoryName || undefined,
          costPrice: Number.isNaN(costPrice) ? 0 : costPrice,
          sellPrice,
          tailorPrice,
          quantity: Number(form.quantity) || 0,
          reorderLevel: Number(form.reorderLevel) || 5,
          unit: form.unit || 'pcs',
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['pos-products'] });
      queryClient.invalidateQueries({ queryKey: ['fabric-stock'] });
      onClose();
    },
    onError: (err) => setError(apiErrorMessage(err, 'Could not save product')),
  });

  function onNameChange(name: string) {
    setForm((f) => ({
      ...f,
      name,
      // The SKU writes itself from the name — adding a product stays one job.
      sku: skuTouched ? f.sku : name.trim() ? generateSku(name, f.categoryName) : '',
    }));
  }

  function submit() {
    setError(null);
    if (!form.name.trim()) return setError('Give the product a name.');
    if (!editing && !form.sku.trim()) return setError('The product needs a SKU.');
    const sellPrice = Number(form.sellPrice);
    if (!form.sellPrice || Number.isNaN(sellPrice) || sellPrice < 0) {
      return setError('Enter a valid selling price.');
    }
    if (form.tailorPrice.trim() !== '' && Number(form.tailorPrice) > sellPrice) {
      return setError('The tailor price cannot be more than the selling price.');
    }
    saveMutation.mutate();
  }

  return (
    <Modal
      title={editing ? 'Edit product' : 'Add product'}
      description={editing ? form.name : 'The SKU fills itself in from the name — change it if you prefer your own.'}
      onClose={onClose}
      width="max-w-xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saveMutation.isPending}>
            {saveMutation.isPending ? 'Saving…' : editing ? 'Save changes' : 'Add product'}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Field
          label="Product name"
          className="col-span-2"
          value={form.name}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder="e.g. Peak Milk Powder 400g"
          autoFocus
        />

        <div className="col-span-2 sm:col-span-1">
          <Label htmlFor="sku">SKU</Label>
          <div className="flex gap-2">
            <input
              id="sku"
              value={form.sku}
              disabled={!!editing}
              onChange={(e) => {
                setSkuTouched(true);
                setForm({ ...form, sku: e.target.value.toUpperCase() });
              }}
              placeholder="Fills in automatically"
              className="h-10 w-full rounded-md border border-line-200 bg-surface px-3 font-mono text-sm text-body placeholder:font-sans placeholder:text-muted-400 focus:border-jade-600 focus:outline-none focus:ring-2 focus:ring-jade-600/15 disabled:bg-line-100 disabled:text-muted-500"
            />
            {!editing && (
              <button
                type="button"
                onClick={() => {
                  setSkuTouched(false);
                  setForm((f) => ({ ...f, sku: generateSku(f.name, f.categoryName) }));
                }}
                disabled={!form.name.trim()}
                title="Generate a new SKU"
                className="flex size-10 shrink-0 items-center justify-center rounded-md border border-line-200 text-muted-500 transition-colors hover:border-line-300 hover:text-body disabled:opacity-40"
              >
                <RefreshCw size={15} />
              </button>
            )}
          </div>
        </div>

        <Field
          label="Category"
          className="col-span-2 sm:col-span-1"
          value={form.categoryName}
          onChange={(e) => setForm({ ...form, categoryName: e.target.value })}
          placeholder="e.g. Provisions"
        />

        <Field
          label="Cost price (₦)"
          type="number"
          step="0.01"
          className="col-span-1"
          value={form.costPrice}
          onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
          placeholder="0.00"
        />
        <Field
          label="Selling price (₦)"
          type="number"
          step="0.01"
          className="col-span-1"
          value={form.sellPrice}
          onChange={(e) => setForm({ ...form, sellPrice: e.target.value })}
          placeholder="0.00"
        />

        {/* Only used for customers marked as tailors. Left blank — which is
            the default — they simply pay the ordinary price, so a shop with no
            trade customers can ignore this field entirely. */}
        <Field
          label="Tailor price (₦)"
          type="number"
          step="0.01"
          className="col-span-2 sm:col-span-1"
          value={form.tailorPrice}
          onChange={(e) => setForm({ ...form, tailorPrice: e.target.value })}
          placeholder="Same as selling price"
          hint="What tailors pay. Leave blank if there is no separate price."
        />

        {!editing && (
          <Field
            label="Opening stock"
            type="number"
            className="col-span-1"
            value={form.quantity}
            onChange={(e) => setForm({ ...form, quantity: e.target.value })}
          />
        )}
        <Field
          label="Restock at"
          type="number"
          className="col-span-1"
          value={form.reorderLevel}
          onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })}
          hint="Warn when stock drops to this."
        />
        <Field
          label="Unit"
          className="col-span-1"
          value={form.unit}
          onChange={(e) => setForm({ ...form, unit: e.target.value })}
          placeholder="pcs, carton, kg…"
        />

        <Field
          label="Description"
          className="col-span-2"
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          placeholder="Optional"
        />

        {error && <div className="col-span-2">{<Alert>{error}</Alert>}</div>}
      </div>
    </Modal>
  );
}

/* --------------------------------------------------------- Stock adjust */

function StockModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'in' | 'out'>('in');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const stockMutation = useMutation({
    mutationFn: async () => {
      const magnitude = Math.abs(Number(amount));
      const type: MovementType = mode === 'in' ? 'RESTOCK' : 'ADJUSTMENT';
      return (
        await api.post(`/parts/${product.id}/stock`, {
          type,
          quantityChange: mode === 'in' ? magnitude : -magnitude,
          note: note || undefined,
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['pos-products'] });
      onClose();
    },
    onError: (err) => setError(apiErrorMessage(err, 'Could not adjust stock')),
  });

  const magnitude = Math.abs(Number(amount) || 0);
  const resulting = mode === 'in' ? product.quantity + magnitude : product.quantity - magnitude;

  return (
    <Modal
      title="Adjust stock"
      description={product.name}
      onClose={onClose}
      width="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              setError(null);
              if (!magnitude) return setError('Enter how many units to move.');
              if (resulting < 0) {
                return setError(`Only ${qty(product.quantity)} in stock — you can't remove ${qty(magnitude)}.`);
              }
              stockMutation.mutate();
            }}
            disabled={stockMutation.isPending}
          >
            {stockMutation.isPending ? 'Saving…' : 'Apply'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ['in', 'Stock in', 'Received from supplier'],
              ['out', 'Stock out', 'Damaged, lost or returned'],
            ] as const
          ).map(([value, label, hint]) => (
            <button
              key={value}
              onClick={() => setMode(value)}
              className={cx(
                'rounded-md border px-3 py-2.5 text-left transition-colors',
                mode === value
                  ? value === 'in'
                    ? 'border-jade-600 bg-jade-50'
                    : 'border-amber-600 bg-amber-50'
                  : 'border-line-200 hover:border-line-300',
              )}
            >
              <span
                className={cx(
                  'block text-sm font-bold',
                  mode === value ? (value === 'in' ? 'text-jade-700' : 'text-amber-700') : 'text-body',
                )}
              >
                {label}
              </span>
              <span className="mt-0.5 block text-[11px] text-muted-500">{hint}</span>
            </button>
          ))}
        </div>

        <Field
          label="Quantity"
          type="number"
          min={1}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          autoFocus
          placeholder="0"
        />

        <div className="flex items-center justify-between rounded-md bg-paper px-3.5 py-2.5 text-sm">
          <span className="text-muted-500">
            Now <span className="font-bold text-body tabular">{qty(product.quantity)}</span>
          </span>
          <span className="text-muted-400">→</span>
          <span className="text-muted-500">
            After{' '}
            <span className={cx('font-bold tabular', resulting < 0 ? 'text-red-600' : 'text-body')}>
              {qty(resulting)}
            </span>{' '}
            {product.unit}
          </span>
        </div>

        <Field
          label="Note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Optional — e.g. delivery from Kano"
        />

        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}
