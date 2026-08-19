import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api, apiErrorMessage } from '../../lib/api';
import { money, qty } from '../../lib/format';
import { Alert, Button, Field, Label, Modal, cx } from '../../components/ui';
import { ColorPalette, ColorSwatch, FABRIC_COLORS, MULTI } from './colors';
import type { FabricDesignDetail } from '../../types';

/**
 * Adding a cloth is its own job, not a corner of the product form.
 *
 * A fabric seller doesn't think in SKUs and reorder levels — they think "this
 * is Ankara 402, it comes in three colours, a bundle is about 30 yards, and I
 * have two bundles of the red one already". This form asks for exactly that,
 * in that order, and works the rest out.
 */

interface ColourRow {
  colorName: string;
  colorHex: string;
  openingFullBundles: string;
  openingPartUsed: string;
}

interface Form {
  name: string;
  unit: string;
  customUnit: string;
  saleStep: string;
  sellPrice: string;
  tailorPrice: string;
  bundleCost: string;
  nominalPerBundle: string;
  expectedMin: string;
  expectedMax: string;
  lowBundleLevel: string;
  categoryName: string;
  colours: ColourRow[];
}

const UNITS = ['yards', 'trousers'] as const;

/** The smallest piece the shop will cut. Shown with what it lets a customer
    actually ask for, because "halves" on its own reads like a restriction. */
const CUT_SIZES: { value: string; label: string; example: string }[] = [
  { value: '1', label: 'Whole only', example: '1, 2, 3, 4 …' },
  { value: '0.5', label: 'Half', example: '1, 1½, 2, 2½, 3 …' },
  { value: '0.25', label: 'Quarter', example: '1, 1¼, 1½, 1¾, 2 …' },
];

function blankColour(): ColourRow {
  return { colorName: '', colorHex: MULTI, openingFullBundles: '0', openingPartUsed: '' };
}

function emptyForm(): Form {
  return {
    name: '',
    unit: 'yards',
    customUnit: '',
    saleStep: '0.5',
    sellPrice: '',
    tailorPrice: '',
    bundleCost: '',
    nominalPerBundle: '30',
    expectedMin: '28',
    expectedMax: '31',
    lowBundleLevel: '1',
    categoryName: 'Fabric',
    colours: [blankColour()],
  };
}

export default function FabricDesignModal({
  editing,
  onClose,
}: {
  /** Null when adding a new cloth; otherwise the cloth being edited. */
  editing: FabricDesignDetail | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Form>(() =>
    editing
      ? {
          name: editing.name,
          unit: (UNITS as readonly string[]).includes(editing.unit) ? editing.unit : 'custom',
          customUnit: (UNITS as readonly string[]).includes(editing.unit) ? '' : editing.unit,
          saleStep: String(editing.saleStep),
          sellPrice: editing.colours[0]?.sellPrice ?? '',
          tailorPrice: editing.tailorPrice ?? '',
          bundleCost: '',
          nominalPerBundle: String(editing.nominalPerBundle),
          expectedMin: String(editing.expectedMin),
          expectedMax: String(editing.expectedMax),
          lowBundleLevel: String(editing.lowBundleLevel),
          categoryName: '',
          colours: [],
        }
      : emptyForm(),
  );
  const [error, setError] = useState<string | null>(null);

  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const addColour = () => setForm((f) => ({ ...f, colours: [...f.colours, blankColour()] }));
  const unit = form.unit === 'custom' ? form.customUnit.trim() || 'pieces' : form.unit;
  const nominal = Number(form.nominalPerBundle) || 0;
  // The supplier prices a bundle; the shop needs the price of one yard.
  const costPerUnit = nominal > 0 && Number(form.bundleCost) > 0 ? Number(form.bundleCost) / nominal : 0;

  function payload() {
    return {
      name: form.name.trim(),
      unit,
      saleStep: Number(form.saleStep) || 1,
      sellPrice: Number(form.sellPrice) || 0,
      // Blank means "no trade price", which is not the same as zero.
      tailorPrice: form.tailorPrice.trim() === '' ? null : Number(form.tailorPrice),
      costPrice: costPerUnit,
      nominalPerBundle: nominal,
      expectedMin: Number(form.expectedMin) || 0,
      expectedMax: Number(form.expectedMax) || 0,
      lowBundleLevel: Number(form.lowBundleLevel) || 0,
      categoryName: form.categoryName.trim() || undefined,
    };
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (editing) return (await api.put(`/fabric/designs/${editing.id}`, payload())).data;
      return (
        await api.post('/fabric/designs', {
          ...payload(),
          colours: form.colours.map((c) => ({
            colorName: c.colorName.trim(),
            colorHex: c.colorHex,
            openingFullBundles: Number(c.openingFullBundles) || 0,
            openingPartUsed: Number(c.openingPartUsed) || 0,
          })),
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['fabric-stock'] });
      // A colour used for the first time joins the shop's own palette.
      queryClient.invalidateQueries({ queryKey: ['fabric-colours'] });
      queryClient.invalidateQueries({ queryKey: ['fabric-summary'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['pos-products'] });
      onClose();
    },
    onError: (err) => setError(apiErrorMessage(err, 'Could not save this fabric')),
  });

  function submit() {
    setError(null);
    const p = payload();
    if (!p.name) return setError('Give the fabric a name.');
    if (!(p.sellPrice > 0)) return setError(`Enter what one ${unitSingular(unit)} sells for.`);
    if (p.tailorPrice != null && p.tailorPrice > p.sellPrice) {
      return setError('The tailor price cannot be more than the normal price.');
    }
    if (!(p.nominalPerBundle > 0)) return setError(`Enter how many ${unit} a bundle usually holds.`);
    if (!(p.expectedMin > 0) || !(p.expectedMax > 0)) return setError('Enter the expected range for a bundle.');
    if (p.expectedMin > p.expectedMax) return setError('The fewest per bundle cannot be more than the most.');
    if (p.nominalPerBundle < p.expectedMin || p.nominalPerBundle > p.expectedMax) {
      return setError('The usual amount per bundle has to sit inside the expected range.');
    }
    if (!editing) {
      if (form.colours.length === 0) return setError('Add at least one colour.');
      if (form.colours.some((c) => !c.colorName.trim())) return setError('Every colour needs a name.');
      const names = form.colours.map((c) => c.colorName.trim().toLowerCase());
      if (new Set(names).size !== names.length) return setError('Two colours cannot share a name.');
    }
    saveMutation.mutate();
  }

  const totalOpening = form.colours.reduce(
    (sum, c) => sum + (Number(c.openingFullBundles) || 0) * nominal + (Number(c.openingPartUsed) || 0),
    0,
  );

  return (
    <Modal
      title={editing ? `Edit ${editing.name}` : 'Add a fabric'}
      description={
        editing
          ? 'Changes apply to every colour of this cloth.'
          : 'One cloth, and the colours you stock it in.'
      }
      onClose={onClose}
      width="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saveMutation.isPending}>
            {saveMutation.isPending ? 'Saving…' : editing ? 'Save changes' : 'Add fabric'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {/* 1 — what the cloth is ------------------------------------------ */}
        <section className="grid grid-cols-2 gap-4">
          <Field
            label="Fabric name"
            className="col-span-2"
            value={form.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder="e.g. Ankara Hollandais 402"
            autoFocus
          />

          <div className="col-span-2 sm:col-span-1">
            <Label>Sold in</Label>
            <div className="flex gap-1 rounded-md bg-line-100 p-0.5">
              {[...UNITS, 'custom'].map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => set({ unit: value })}
                  className={cx(
                    'flex-1 rounded px-2 py-1.5 text-[12px] font-bold capitalize transition-colors',
                    form.unit === value ? 'bg-surface text-body shadow-raise' : 'text-muted-500 hover:text-body',
                  )}
                >
                  {value === 'custom' ? 'Other' : value}
                </button>
              ))}
            </div>
            {form.unit === 'custom' && (
              <input
                value={form.customUnit}
                onChange={(e) => set({ customUnit: e.target.value })}
                placeholder="e.g. wrappers"
                className="mt-2 h-9 w-full rounded-md border border-line-200 bg-surface px-3 text-sm text-body placeholder:text-muted-400 focus:border-jade-600 focus:outline-none focus:ring-2 focus:ring-jade-600/15"
              />
            )}
          </div>

          <Field
            label={`Price per ${unitSingular(unit)} (₦)`}
            type="number"
            step="0.01"
            className="col-span-2 sm:col-span-1"
            value={form.sellPrice}
            onChange={(e) => set({ sellPrice: e.target.value })}
            placeholder="0.00"
          />

          {/* Applies to every colour of this cloth. Blank means tailors pay
              the same as everyone else. */}
          <Field
            label={`Tailor price per ${unitSingular(unit)} (₦)`}
            type="number"
            step="0.01"
            className="col-span-2 sm:col-span-1"
            value={form.tailorPrice}
            onChange={(e) => set({ tailorPrice: e.target.value })}
            placeholder="Same as above"
            hint="Leave blank if tailors pay the normal price."
          />
        </section>

        {/* 2 — how finely it is cut --------------------------------------- */}
        <section>
          <Label>Smallest piece you will cut</Label>
          <div className="grid grid-cols-3 gap-2">
            {CUT_SIZES.map((size) => (
              <button
                key={size.value}
                type="button"
                onClick={() => set({ saleStep: size.value })}
                className={cx(
                  'rounded-md border px-3 py-2 text-center text-sm font-bold transition-colors',
                  form.saleStep === size.value
                    ? 'border-jade-600 bg-jade-50 text-jade-700'
                    : 'border-line-200 text-body hover:border-line-300',
                )}
              >
                {size.label}
              </button>
            ))}
          </div>
          {/* The bit that was missing: it is a minimum, not a restriction. */}
          <p className="mt-2 text-xs text-muted-500">
            Customers can then buy{' '}
            <span className="font-bold text-body">
              {CUT_SIZES.find((s) => s.value === form.saleStep)?.example}
            </span>{' '}
            {unit} — any amount, as long as it lands on a{' '}
            {CUT_SIZES.find((s) => s.value === form.saleStep)?.label.toLowerCase()}.
          </p>
        </section>

        {/* 3 — bundles ---------------------------------------------------- */}
        <section className="rounded-md border border-line-200 bg-paper/50 p-4">
          <h3 className="text-sm font-bold text-body">Bundles</h3>
          <p className="mt-0.5 text-xs text-muted-500">
            A bundle is rarely exactly what it is sold as. Telling us the real range is what lets the app warn you
            before a roll runs out.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-4">
            <Field
              label={`${unit} per bundle`}
              type="number"
              step="0.5"
              className="col-span-2 sm:col-span-1"
              value={form.nominalPerBundle}
              onChange={(e) => set({ nominalPerBundle: e.target.value })}
              hint="What the supplier calls a bundle."
            />
            <Field
              label="Cost per bundle (₦)"
              type="number"
              step="0.01"
              className="col-span-2 sm:col-span-1"
              value={form.bundleCost}
              onChange={(e) => set({ bundleCost: e.target.value })}
              placeholder="Optional"
              hint={costPerUnit > 0 ? `${money(costPerUnit)} per ${unitSingular(unit)}` : 'Used to value your stock.'}
            />
            <Field
              label={`Fewest ${unit}`}
              type="number"
              step="0.5"
              className="col-span-1"
              value={form.expectedMin}
              onChange={(e) => set({ expectedMin: e.target.value })}
            />
            <Field
              label={`Most ${unit}`}
              type="number"
              step="0.5"
              className="col-span-1"
              value={form.expectedMax}
              onChange={(e) => set({ expectedMax: e.target.value })}
            />
            <Field
              label="Tell me to reorder at"
              type="number"
              className="col-span-2"
              value={form.lowBundleLevel}
              onChange={(e) => set({ lowBundleLevel: e.target.value })}
              hint="Unopened bundles left, per colour."
            />
          </div>
        </section>

        {/* 4 — colours and what is on the shelf --------------------------- */}
        {editing ? (
          <p className="rounded-md bg-paper px-3.5 py-2.5 text-xs text-muted-600">
            Colours are added and removed on the fabric's own card, so nothing with stock on it can be dropped by
            accident.
          </p>
        ) : (
          <section>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-body">Colours</h3>
              <Button size="sm" variant="secondary" onClick={addColour}>
                <Plus size={14} />
                Add colour
              </Button>
            </div>

            <div className="mt-3 flex flex-col gap-3">
              {form.colours.map((colour, index) => (
                <ColourEditor
                  key={index}
                  colour={colour}
                  unit={unit}
                  nominal={nominal}
                  canRemove={form.colours.length > 1}
                  onChange={(next) =>
                    set({ colours: form.colours.map((c, i) => (i === index ? next : c)) })
                  }
                  onRemove={() => set({ colours: form.colours.filter((_, i) => i !== index) })}
                />
              ))}
            </div>

            {/* The same action again, under the list. A cloth in a dozen
                colours is a long scroll, and the place you want the next one
                is right where you just finished the last. */}
            <button
              type="button"
              onClick={addColour}
              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-line-300 py-2.5 text-[13px] font-bold text-muted-600 transition-colors hover:border-jade-600/50 hover:text-body"
            >
              <Plus size={15} />
              Add another colour
            </button>

            {totalOpening > 0 && (
              <p className="mt-3 rounded-md bg-paper px-3.5 py-2.5 text-[13px] text-muted-600">
                Starting stock: <span className="font-bold text-body">{qty(totalOpening)} {unit}</span> across{' '}
                {form.colours.length} {form.colours.length === 1 ? 'colour' : 'colours'}.
              </p>
            )}
          </section>
        )}

        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- colour */

function ColourEditor({
  colour,
  unit,
  nominal,
  canRemove,
  onChange,
  onRemove,
}: {
  colour: ColourRow;
  unit: string;
  nominal: number;
  canRemove: boolean;
  onChange: (next: ColourRow) => void;
  onRemove: () => void;
}) {
  const [paletteOpen, setPaletteOpen] = useState(!colour.colorName);
  const hasStock = Number(colour.openingFullBundles) > 0 || Number(colour.openingPartUsed) > 0;
  const [stockOpen, setStockOpen] = useState(hasStock);

  return (
    <div className="rounded-md border border-line-200 p-3.5">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => setPaletteOpen((v) => !v)}
          title="Choose the colour"
          className="rounded-full p-0.5 transition-transform hover:scale-110"
        >
          <ColorSwatch hex={colour.colorHex} size="lg" />
        </button>

        <input
          value={colour.colorName}
          onChange={(e) => onChange({ ...colour, colorName: e.target.value })}
          aria-label="Shop colour name"
          placeholder="Shop colour name — e.g. Royal Blue"
          className="h-9 min-w-0 flex-1 rounded-md border border-line-200 bg-surface px-3 text-sm font-semibold text-body placeholder:font-normal placeholder:text-muted-400 focus:border-jade-600 focus:outline-none focus:ring-2 focus:ring-jade-600/15"
        />

        {canRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label="Remove this colour"
            className="rounded-md p-2 text-muted-500 transition-colors hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>

      {paletteOpen && (
        <div className="mt-3 border-t border-line-100 pt-3">
          <ColorPalette
            value={colour.colorHex}
            onPick={(swatch) => {
              // Naming the colour is the tedious part, so picking a named
              // swatch fills it in — and typing over it still wins.
              onChange({
                ...colour,
                colorHex: swatch.hex,
                colorName: colour.colorName.trim() || swatch.name,
              });
              // A custom colour arrives unnamed and fires on every drag of the
              // picker, so the palette stays open until they settle on one.
              if (swatch.name) setPaletteOpen(false);
            }}
          />
        </div>
      )}

      {/* Opening stock is off by default: a new cloth usually has none until
          the first delivery is recorded. */}
      <div className="mt-3 border-t border-line-100 pt-3">
        <label className="flex cursor-pointer items-center gap-2.5 text-[13px]">
          <input
            type="checkbox"
            checked={stockOpen}
            onChange={(e) => {
              setStockOpen(e.target.checked);
              if (!e.target.checked) onChange({ ...colour, openingFullBundles: '0', openingPartUsed: '' });
            }}
            className="size-4 shrink-0 cursor-pointer accent-jade-600"
          />
          <span className="font-semibold text-muted-600">I already have some of this colour in the shop</span>
        </label>

        {stockOpen && (
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Field
              label="Full bundles"
              type="number"
              min={0}
              value={colour.openingFullBundles}
              onChange={(e) => onChange({ ...colour, openingFullBundles: e.target.value })}
            />
            <Field
              label={`Open roll, about (${unit})`}
              type="number"
              step="0.5"
              min={0}
              value={colour.openingPartUsed}
              onChange={(e) => onChange({ ...colour, openingPartUsed: e.target.value })}
              placeholder="0"
            />
            <p className="col-span-2 text-xs text-muted-500">
              {qty((Number(colour.openingFullBundles) || 0) * nominal + (Number(colour.openingPartUsed) || 0))} {unit}
              {Number(colour.openingPartUsed) > 0 && ' — the open roll is left out of bundle averages, since nobody knows what was cut off it before today'}
              .
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/** "yards" -> "yard", so a price reads "per yard" and not "per yards". */
export function unitSingular(unit: string): string {
  return unit.endsWith('s') ? unit.slice(0, -1) : unit;
}

export { FABRIC_COLORS };
