import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  PackagePlus,
  Pencil,
  Plus,
  Scissors,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { api, apiErrorMessage } from '../../lib/api';
import { dateTime, money, qty, qtyUnit } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Field, Modal, Skeleton, cx } from '../../components/ui';
import { ColorPalette, ColorSwatch, MULTI } from './colors';
import FabricDesignModal, { unitSingular } from './FabricDesignModal';
import type {
  FabricBundle,
  FabricBundlesResponse,
  FabricColour,
  FabricDashboardSummary,
  FabricDesignDetail,
} from '../../types';

/**
 * Every cloth in the shop, grouped the way a fabric seller thinks of it: one
 * design, several colours, each colour with its own bundles.
 *
 * The two questions this page answers are kept apart on purpose, because they
 * have different answers and different remedies: "is the roll on the counter
 * about to run out?" and "have I got spare bundles behind it?"
 */
export default function FabricPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<FabricDesignDetail | null>(null);
  const [addingColourTo, setAddingColourTo] = useState<FabricDesignDetail | null>(null);
  const [bundlesFor, setBundlesFor] = useState<string | null>(null);
  const [attentionOpen, setAttentionOpen] = useState(false);

  const stockQuery = useQuery({
    queryKey: ['fabric-stock'],
    queryFn: async () => (await api.get<FabricDesignDetail[]>('/fabric/stock')).data,
  });

  const designs = stockQuery.data ?? [];
  const attention = designs.flatMap((design) =>
    design.colours
      .filter((c) => c.summary.lowOnBundles || c.summary.openBundleFinishing)
      .map((c) => ({ design, colour: c })),
  );

  if (stockQuery.isLoading) {
    return (
      <div className="flex flex-col gap-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-32" />
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-500">
          <span className="font-bold text-body">{designs.length}</span>{' '}
          {designs.length === 1 ? 'fabric' : 'fabrics'} ·{' '}
          <span className="font-bold text-body">{designs.reduce((n, d) => n + d.colourCount, 0)}</span> colours
        </p>
        {isAdmin && (
          <Button onClick={() => setAdding(true)}>
            <Plus size={16} strokeWidth={2.5} />
            Add fabric
          </Button>
        )}
      </div>

      {attention.length > 0 && (
        <div className="rounded-card border border-amber-600/25 bg-amber-50 px-4 py-3">
          <button
            type="button"
            onClick={() => setAttentionOpen((open) => !open)}
            aria-expanded={attentionOpen}
            className="flex w-full items-center gap-2 text-left text-sm font-bold text-amber-800"
          >
            <AlertTriangle size={16} />
            <span className="flex-1">
              {attention.length} {attention.length === 1 ? 'colour needs' : 'colours need'} attention
            </span>
            <ChevronDown size={16} className={cx('transition-transform', attentionOpen && 'rotate-180')} />
          </button>
          {attentionOpen && (
            <ul className="mt-1.5 flex flex-col gap-0.5 text-[13px] text-amber-800/80">
              {attention.map(({ design, colour }) => (
                <li key={colour.partId} className="flex items-center gap-1.5">
                  <ColorSwatch hex={colour.colorHex} size="sm" />
                  <span className="font-bold">
                    {design.name} · {colour.colorName}
                  </span>
                  {colour.summary.openBundleFinishing && <span>— the open bundle is nearly done</span>}
                  {colour.summary.lowOnBundles && (
                    <span>
                      {colour.summary.openBundleFinishing && ','}{' '}
                      {colour.summary.sealedCount === 0
                        ? 'no unopened bundles left'
                        : `only ${colour.summary.sealedCount} unopened left`}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {designs.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Scissors size={20} />}
            title="No fabrics yet"
            hint={isAdmin ? 'Add your first cloth and the colours you stock it in.' : 'Ask your shop owner to add the fabrics.'}
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {designs.map((design) => (
            <DesignCard
              key={design.id}
              design={design}
              isAdmin={isAdmin}
              onEdit={() => setEditing(design)}
              onAddColour={() => setAddingColourTo(design)}
              onOpenBundles={setBundlesFor}
            />
          ))}
        </div>
      )}

      {(adding || editing) && (
        <FabricDesignModal
          editing={editing}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
        />
      )}

      {addingColourTo && <AddColourModal design={addingColourTo} onClose={() => setAddingColourTo(null)} />}
      {bundlesFor && <BundlesModal partId={bundlesFor} isAdmin={isAdmin} onClose={() => setBundlesFor(null)} />}
    </div>
  );
}

/* ------------------------------------------------------------ one cloth */

function DesignCard({
  design,
  isAdmin,
  onEdit,
  onAddColour,
  onOpenBundles,
}: {
  design: FabricDesignDetail;
  isAdmin: boolean;
  onEdit: () => void;
  onAddColour: () => void;
  onOpenBundles: (partId: string) => void;
}) {
  const [open, setOpen] = useState(design.needsAttentionCount > 0);

  return (
    <Card>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 px-5 py-3.5 text-left transition-colors hover:bg-paper/60"
      >
        {open ? (
          <ChevronDown size={16} className="shrink-0 text-muted-400" />
        ) : (
          <ChevronRight size={16} className="shrink-0 text-muted-400" />
        )}

        {/* The colours themselves are the fastest way to recognise a cloth. */}
        <span className="flex shrink-0 -space-x-1.5">
          {design.colours.slice(0, 5).map((c) => (
            <ColorSwatch key={c.partId} hex={c.colorHex} className="ring-2 ring-surface" />
          ))}
        </span>

        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-body">{design.name}</span>
          <span className="block text-[11px] text-muted-500">
            {design.colourCount} {design.colourCount === 1 ? 'colour' : 'colours'} · bundle of ~
            {qty(design.nominalPerBundle)} {design.unit} · cut in {cutLabel(design.saleStep)}
          </span>
        </span>

        <span className="shrink-0 text-right">
          <span className="block text-[15px] font-extrabold tracking-tight text-body tabular">
            {qty(design.onHand)}
          </span>
          <span className="block text-[11px] text-muted-500">{design.unit}</span>
        </span>

        {design.needsAttentionCount > 0 && <Badge tone="amber">{design.needsAttentionCount}</Badge>}
      </button>

      {open && (
        <div className="border-t border-line-100">
          <ul className="divide-y divide-line-100">
            {design.colours.map((colour) => (
              <ColourRow
                key={colour.partId}
                colour={colour}
                unit={design.unit}
                onOpenBundles={() => onOpenBundles(colour.partId)}
              />
            ))}
          </ul>

          {isAdmin && (
            <div className="flex flex-wrap gap-2 border-t border-line-100 px-5 py-3">
              <Button size="sm" variant="secondary" onClick={onAddColour}>
                <Plus size={14} />
                Another colour
              </Button>
              <Button size="sm" variant="ghost" onClick={onEdit}>
                <Pencil size={14} />
                Edit fabric
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function ColourRow({
  colour,
  unit,
  onOpenBundles,
}: {
  colour: FabricColour;
  unit: string;
  onOpenBundles: () => void;
}) {
  const s = colour.summary;
  const open = s.openBundle;
  const progress = open ? Math.min(100, (open.dispensed / Math.max(open.expectedMax, 1)) * 100) : 0;

  return (
    <li>
      <button
        onClick={onOpenBundles}
        className="flex w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-paper/60"
      >
        <ColorSwatch hex={colour.colorHex} title={colour.colorName} />

        <span className="w-28 shrink-0">
          <span className="block truncate text-[13px] font-bold text-body">{colour.colorName}</span>
          <span className="block font-mono text-[10px] text-muted-400">{colour.sku}</span>
        </span>

        <span className="min-w-0 flex-1">
          {open ? (
            <>
              <span className="flex items-center justify-between text-[11px] font-bold text-muted-500">
                <span>Bundle {open.code} open</span>
                <span className={cx(s.openBundleFinishing && 'text-amber-700')}>
                  about {qty(open.leastLikelyLeft)}–{qty(Math.max(open.expectedMax - open.dispensed, 0))} left
                </span>
              </span>
              <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-line-100">
                <span
                  className={cx('block h-full rounded-full', s.openBundleFinishing ? 'bg-amber-600' : 'bg-jade-600')}
                  style={{ width: `${Math.max(3, progress)}%` }}
                />
              </span>
            </>
          ) : (
            <span className="text-[11px] font-bold text-muted-400">No bundle open</span>
          )}
        </span>

        <span className="w-20 shrink-0 text-right">
          <span className="block text-sm font-extrabold text-body tabular">{qty(s.onHand)}</span>
          <span className="block text-[10px] text-muted-400">{unit}</span>
        </span>

        <Badge tone={s.sealedCount === 0 ? 'red' : s.lowOnBundles ? 'amber' : 'neutral'}>
          {s.sealedCount} spare
        </Badge>
      </button>
    </li>
  );
}

function cutLabel(step: number): string {
  if (step >= 1) return 'whole';
  if (step === 0.5) return 'halves';
  if (step === 0.25) return 'quarters';
  return `${qty(step)}s`;
}

/* --------------------------------------------------------- add a colour */

function AddColourModal({ design, onClose }: { design: FabricDesignDetail; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [colorName, setColorName] = useState('');
  const [colorHex, setColorHex] = useState(MULTI);
  const [fullBundles, setFullBundles] = useState('0');
  const [partUsed, setPartUsed] = useState('');
  const [error, setError] = useState<string | null>(null);

  const saveMutation = useMutation({
    mutationFn: async () =>
      (
        await api.post(`/fabric/designs/${design.id}/colours`, {
          colorName: colorName.trim(),
          colorHex,
          openingFullBundles: Number(fullBundles) || 0,
          openingPartUsed: Number(partUsed) || 0,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['fabric-stock'] });
      // A colour used for the first time joins the shop's own palette.
      queryClient.invalidateQueries({ queryKey: ['fabric-colours'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['pos-products'] });
      onClose();
    },
    onError: (err) => setError(apiErrorMessage(err, 'Could not add that colour')),
  });

  const opening = (Number(fullBundles) || 0) * design.nominalPerBundle + (Number(partUsed) || 0);

  return (
    <Modal
      title={`Another colour of ${design.name}`}
      description="It inherits the cloth's price, bundle size and cut."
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
              if (!colorName.trim()) return setError('Give the colour a name.');
              saveMutation.mutate();
            }}
            disabled={saveMutation.isPending}
          >
            {saveMutation.isPending ? 'Saving…' : 'Add colour'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2.5">
          <ColorSwatch hex={colorHex} size="lg" />
          <input
            value={colorName}
            onChange={(e) => setColorName(e.target.value)}
            aria-label="Shop colour name"
            placeholder="Shop colour name — e.g. Royal Blue"
            autoFocus
            className="h-10 min-w-0 flex-1 rounded-md border border-line-200 bg-surface px-3 text-sm font-semibold text-body placeholder:font-normal placeholder:text-muted-400 focus:border-jade-600 focus:outline-none focus:ring-2 focus:ring-jade-600/15"
          />
        </div>

        <ColorPalette
          value={colorHex}
          onPick={(swatch) => {
            setColorHex(swatch.hex);
            // A custom colour arrives unnamed; the name field is left as it is.
            if (!colorName.trim() && swatch.name) setColorName(swatch.name);
          }}
        />

        <div className="grid grid-cols-2 gap-3 border-t border-line-100 pt-4">
          <Field
            label="Full bundles now"
            type="number"
            min={0}
            value={fullBundles}
            onChange={(e) => setFullBundles(e.target.value)}
          />
          <Field
            label={`Open roll (${design.unit})`}
            type="number"
            step="0.5"
            min={0}
            value={partUsed}
            onChange={(e) => setPartUsed(e.target.value)}
            placeholder="0"
          />
          <p className="col-span-2 text-xs text-muted-500">
            Leave both at zero if none has arrived yet — {opening > 0 ? `starts with ${qtyUnit(opening, design.unit)}` : 'you can record a delivery later'}.
          </p>
        </div>

        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- bundles */

function BundlesModal({ partId, isAdmin, onClose }: { partId: string; isAdmin: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [receiving, setReceiving] = useState(false);
  const [adjusting, setAdjusting] = useState<FabricBundle | null>(null);
  const [error, setError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['fabric-bundles', partId],
    queryFn: async () => (await api.get<FabricBundlesResponse>(`/fabric/parts/${partId}/bundles`)).data,
  });

  function refresh() {
    queryClient.invalidateQueries({ queryKey: ['fabric-bundles', partId] });
    queryClient.invalidateQueries({ queryKey: ['fabric-stock'] });
    // A colour used for the first time joins the shop's own palette.
    queryClient.invalidateQueries({ queryKey: ['fabric-colours'] });
    queryClient.invalidateQueries({ queryKey: ['fabric-summary'] });
    queryClient.invalidateQueries({ queryKey: ['products'] });
    queryClient.invalidateQueries({ queryKey: ['pos-products'] });
  }

  const finishMutation = useMutation({
    mutationFn: async (bundleId: string) =>
      (await api.post<{ message: string }>(`/fabric/bundles/${bundleId}/finish`)).data,
    onSuccess: () => {
      setError(null);
      refresh();
    },
    onError: (err) => setError(apiErrorMessage(err, 'Could not close that bundle')),
  });

  const removeMutation = useMutation({
    mutationFn: async () => (await api.delete(`/fabric/colours/${partId}`)).data,
    onSuccess: () => {
      refresh();
      onClose();
    },
    onError: (err) => setError(apiErrorMessage(err, 'Could not remove that colour')),
  });

  const data = query.data;
  const unit = data?.design.unit ?? 'yards';

  return (
    <Modal
      title={data ? `${data.part.name}` : 'Bundles'}
      description={data ? `${qtyUnit(data.summary.onHand, unit)} in the shop` : undefined}
      onClose={onClose}
      width="max-w-2xl"
      footer={
        isAdmin ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
            <Button onClick={() => setReceiving(true)}>
              <PackagePlus size={16} />
              Receive bundles
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      {query.isLoading || !data ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {data.summary.averageYield !== null && (
            <p className="rounded-md bg-paper px-3.5 py-2.5 text-[13px] text-muted-600">
              The last {data.summary.yieldSampleSize}{' '}
              {data.summary.yieldSampleSize === 1 ? 'bundle held' : 'bundles averaged'}{' '}
              <span className="font-bold text-body">{qtyUnit(data.summary.averageYield, unit)}</span>, against the{' '}
              {qty(data.design.nominalPerBundle)} they are sold as.
            </p>
          )}

          {error && <Alert>{error}</Alert>}

          {data.bundles.length === 0 ? (
            <EmptyState
              icon={<PackagePlus size={20} />}
              title="No bundles recorded yet"
              hint={isAdmin ? 'Record a delivery to start counting.' : 'Ask your shop owner to record a delivery.'}
            />
          ) : (
            <ul className="flex flex-col gap-1.5">
              {data.bundles.map((bundle) => (
                <BundleRow
                  key={bundle.id}
                  bundle={bundle}
                  unit={unit}
                  isAdmin={isAdmin}
                  busy={finishMutation.isPending}
                  onFinish={() => finishMutation.mutate(bundle.id)}
                  onAdjust={() => setAdjusting(bundle)}
                />
              ))}
            </ul>
          )}

          {isAdmin && data.summary.onHand <= 0 && (
            <button
              onClick={() => {
                if (confirm(`Remove ${data.part.colorName} from ${data.part.name.split(' · ')[0]}?`)) {
                  removeMutation.mutate();
                }
              }}
              className="inline-flex items-center gap-1.5 self-start text-[13px] font-bold text-muted-500 transition-colors hover:text-red-600"
            >
              <Trash2 size={14} />
              Stop stocking this colour
            </button>
          )}
        </div>
      )}

      {receiving && data && (
        <ReceiveModal
          partId={partId}
          unit={unit}
          design={data.design}
          onClose={() => setReceiving(false)}
          onSaved={() => {
            setReceiving(false);
            refresh();
          }}
        />
      )}

      {adjusting && (
        <AdjustModal
          bundle={adjusting}
          unit={unit}
          onClose={() => setAdjusting(null)}
          onSaved={() => {
            setAdjusting(null);
            refresh();
          }}
        />
      )}
    </Modal>
  );
}

function BundleRow({
  bundle,
  unit,
  isAdmin,
  busy,
  onFinish,
  onAdjust,
}: {
  bundle: FabricBundle;
  unit: string;
  isAdmin: boolean;
  busy: boolean;
  onFinish: () => void;
  onAdjust: () => void;
}) {
  const finished = bundle.status === 'FINISHED';
  const tone = finished ? 'neutral' : bundle.status === 'OPEN' ? 'jade' : 'amber';
  const label = finished ? 'Finished' : bundle.status === 'OPEN' ? 'Open' : 'Unopened';
  const shortfall = finished ? bundle.nominalUnits - bundle.dispensed : 0;

  return (
    <li className="flex flex-wrap items-center gap-3 rounded-md border border-line-200 px-3.5 py-2.5">
      <span className="w-12 shrink-0 text-sm font-extrabold text-body">#{bundle.code}</span>
      <Badge tone={tone}>{label}</Badge>
      {bundle.openingStock && <Badge tone="neutral">Was already open</Badge>}

      <span className="min-w-0 flex-1 text-[13px] text-muted-600">
        {finished ? (
          <>
            held <span className="font-bold text-body">{qtyUnit(bundle.dispensed, unit)}</span>
            {!bundle.openingStock && Math.abs(shortfall) > 0.001 && (
              <span className={cx('ml-1.5 font-bold', shortfall > 0 ? 'text-amber-700' : 'text-jade-700')}>
                ({shortfall > 0 ? `${qty(shortfall)} short` : `${qty(-shortfall)} over`})
              </span>
            )}
          </>
        ) : (
          <>
            <span className="font-bold text-body">{qtyUnit(bundle.remaining, unit)}</span> left of{' '}
            {qty(bundle.nominalUnits)}
          </>
        )}
        <span className="ml-2 text-[11px] text-muted-400">{dateTime(bundle.receivedAt)}</span>
      </span>

      {!finished && (
        <div className="flex shrink-0 items-center gap-1.5">
          {isAdmin && (
            <button
              onClick={onAdjust}
              title="Correct this bundle"
              className="rounded-md p-1.5 text-muted-500 transition-colors hover:bg-line-100 hover:text-body"
            >
              <SlidersHorizontal size={14} />
            </button>
          )}
          {/* Open to cashiers too: whoever is holding the empty roll is the
              one who knows, and their name goes on the correction either way. */}
          <Button size="sm" variant="secondary" onClick={onFinish} disabled={busy}>
            It's finished
          </Button>
        </div>
      )}
    </li>
  );
}

/* --------------------------------------------------------------- receive */

function ReceiveModal({
  partId,
  unit,
  design,
  onClose,
  onSaved,
}: {
  partId: string;
  unit: string;
  design: FabricBundlesResponse['design'];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [count, setCount] = useState('1');
  const [nominalUnits, setNominalUnits] = useState(String(design.nominalPerBundle));
  const [expectedMin, setExpectedMin] = useState(String(design.expectedMin));
  const [expectedMax, setExpectedMax] = useState(String(design.expectedMax));
  const [bundleCost, setBundleCost] = useState('');
  const [supplier, setSupplier] = useState('');
  const [error, setError] = useState<string | null>(null);

  const nominal = Number(nominalUnits) || 0;
  const bundles = Number(count) || 0;
  const costPerUnit = nominal > 0 && Number(bundleCost) > 0 ? Number(bundleCost) / nominal : undefined;

  const saveMutation = useMutation({
    mutationFn: async () =>
      (
        await api.post(`/fabric/parts/${partId}/bundles`, {
          count: bundles,
          nominalUnits: nominal,
          expectedMin: Number(expectedMin),
          expectedMax: Number(expectedMax),
          costPerUnit,
          supplier: supplier || undefined,
        })
      ).data,
    onSuccess: onSaved,
    onError: (err) => setError(apiErrorMessage(err, 'Could not record the delivery')),
  });

  return (
    <Modal
      title="Receive bundles"
      description="A delivery of this colour, on the same day."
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
              if (bundles < 1) return setError('How many bundles arrived?');
              if (nominal <= 0) return setError(`How many ${unit} is each bundle sold as?`);
              if (Number(expectedMin) > Number(expectedMax)) {
                return setError('The fewest per bundle cannot be more than the most.');
              }
              saveMutation.mutate();
            }}
            disabled={saveMutation.isPending}
          >
            {saveMutation.isPending ? 'Saving…' : 'Record delivery'}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Field
          label="How many bundles"
          type="number"
          min={1}
          value={count}
          onChange={(e) => setCount(e.target.value)}
          autoFocus
        />
        <Field
          label={`${unit} per bundle`}
          type="number"
          step="0.5"
          value={nominalUnits}
          onChange={(e) => setNominalUnits(e.target.value)}
        />
        <Field
          label="Fewest expected"
          type="number"
          step="0.5"
          value={expectedMin}
          onChange={(e) => setExpectedMin(e.target.value)}
        />
        <Field
          label="Most expected"
          type="number"
          step="0.5"
          value={expectedMax}
          onChange={(e) => setExpectedMax(e.target.value)}
        />
        <Field
          label="Cost per bundle (₦)"
          type="number"
          step="0.01"
          value={bundleCost}
          onChange={(e) => setBundleCost(e.target.value)}
          placeholder="Optional"
          hint={costPerUnit ? `${money(costPerUnit)} per ${unitSingular(unit)}` : undefined}
        />
        <Field label="Supplier" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Optional" />

        <div className="col-span-2 rounded-md bg-paper px-3.5 py-2.5 text-[13px] text-muted-600">
          Adds <span className="font-bold text-body">{qtyUnit(bundles * nominal, unit)}</span> to stock.
        </div>

        {error && <div className="col-span-2">{<Alert>{error}</Alert>}</div>}
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- adjust */

function AdjustModal({
  bundle,
  unit,
  onClose,
  onSaved,
}: {
  bundle: FabricBundle;
  unit: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [mode, setMode] = useState<'less' | 'more'>('less');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const magnitude = Math.abs(Number(amount) || 0);
  const delta = mode === 'less' ? -magnitude : magnitude;
  const resulting = bundle.remaining + delta;

  const saveMutation = useMutation({
    mutationFn: async () => (await api.post(`/fabric/bundles/${bundle.id}/adjust`, { delta, reason })).data,
    onSuccess: onSaved,
    onError: (err) => setError(apiErrorMessage(err, 'Could not correct that bundle')),
  });

  return (
    <Modal
      title={`Correct bundle ${bundle.code}`}
      description={`${qtyUnit(bundle.remaining, unit)} on the books right now.`}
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
              if (!magnitude) return setError(`Enter how many ${unit}.`);
              if (resulting < 0) return setError(`That bundle only has ${qtyUnit(bundle.remaining, unit)} on it.`);
              if (!reason.trim()) return setError('Say what happened — this is a stock correction.');
              saveMutation.mutate();
            }}
            disabled={saveMutation.isPending}
          >
            {saveMutation.isPending ? 'Saving…' : 'Apply'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ['less', 'Less than we thought', 'Damaged, stained or lost'],
              ['more', 'More than we thought', 'The bundle is still going'],
            ] as const
          ).map(([value, label, hint]) => (
            <button
              key={value}
              onClick={() => setMode(value)}
              className={cx(
                'rounded-md border px-3 py-2.5 text-left transition-colors',
                mode === value
                  ? value === 'more'
                    ? 'border-jade-600 bg-jade-50'
                    : 'border-amber-600 bg-amber-50'
                  : 'border-line-200 hover:border-line-300',
              )}
            >
              <span
                className={cx(
                  'block text-sm font-bold',
                  mode === value ? (value === 'more' ? 'text-jade-700' : 'text-amber-700') : 'text-body',
                )}
              >
                {label}
              </span>
              <span className="mt-0.5 block text-[11px] text-muted-500">{hint}</span>
            </button>
          ))}
        </div>

        <Field
          label={`How many ${unit}`}
          type="number"
          step="0.25"
          min={0}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          autoFocus
          placeholder="0"
        />

        <div className="flex items-center justify-between rounded-md bg-paper px-3.5 py-2.5 text-sm">
          <span className="text-muted-500">
            Now <span className="font-bold text-body tabular">{qty(bundle.remaining)}</span>
          </span>
          <span className="text-muted-400">→</span>
          <span className="text-muted-500">
            After{' '}
            <span className={cx('font-bold tabular', resulting < 0 ? 'text-red-600' : 'text-body')}>
              {qty(resulting)}
            </span>{' '}
            {unit}
          </span>
        </div>

        <Field
          label="What happened"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. two yards stained by rain"
        />

        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------- dashboard entry point */

/** The fabric card on the owner's dashboard. Renders nothing when there is
    nothing to decide, so a quiet day stays quiet. */
export function FabricDashboardCard() {
  const query = useQuery({
    queryKey: ['fabric-summary'],
    queryFn: async () => (await api.get<FabricDashboardSummary>('/fabric/summary')).data,
  });

  const data = query.data;
  if (!data || data.colourCount === 0 || data.needsAttention.length === 0) return null;

  return (
    <Card>
      <CardHeader
        title="Fabric running low"
        action={
          <Link
            to="/fabric"
            className="inline-flex items-center gap-1 text-[13px] font-bold text-jade-600 transition-colors hover:text-jade-700"
          >
            Open fabric
            <ChevronRight size={14} />
          </Link>
        }
      />
      <ul className="divide-y divide-line-100">
        {data.needsAttention.map((row) => (
          <li key={row.partId} className="flex items-center gap-3 px-5 py-3">
            <ColorSwatch hex={row.colorHex} title={row.colorName} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-body">
                {row.designName} · {row.colorName}
              </p>
              <p className="text-[11px] text-muted-500">
                {qtyUnit(row.onHand, row.unit)} left · {row.sealedCount} unopened
              </p>
            </div>
            <Badge tone={row.sealedCount === 0 ? 'red' : 'amber'}>
              {row.sealedCount === 0 ? 'Last bundle' : 'Reorder'}
            </Badge>
          </li>
        ))}
      </ul>
    </Card>
  );
}
