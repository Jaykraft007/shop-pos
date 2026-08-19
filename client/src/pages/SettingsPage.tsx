import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Handshake, Receipt, Scissors, Store } from 'lucide-react';
import { api, apiErrorMessage } from '../lib/api';
import { Alert, Button, Field, Skeleton } from '../components/ui';
import type { ShopSettings } from '../types';

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [fabricEnabled, setFabricEnabled] = useState(false);
  const [negotiationEnabled, setNegotiationEnabled] = useState(false);
  const [maxNegotiationPercent, setMaxNegotiationPercent] = useState('10');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const settingsQuery = useQuery({
    queryKey: ['shop-settings'],
    queryFn: async () => (await api.get<ShopSettings>('/settings')).data,
  });

  // Fill the form once, when the saved settings first arrive — not on every
  // refetch, or the admin's in-progress edit would get overwritten under them.
  useEffect(() => {
    if (settingsQuery.data) {
      setName(settingsQuery.data.name);
      setPhone(settingsQuery.data.phone ?? '');
      setFabricEnabled(settingsQuery.data.fabricEnabled);
      setNegotiationEnabled(settingsQuery.data.negotiationEnabled);
      setMaxNegotiationPercent(String(Number(settingsQuery.data.maxNegotiationPercent)));
    }
  }, [settingsQuery.data]);

  const saveMutation = useMutation({
    mutationFn: async () =>
      (
        await api.patch<ShopSettings>('/settings', {
          name,
          phone: phone || undefined,
          fabricEnabled,
          negotiationEnabled,
          maxNegotiationPercent: Number(maxNegotiationPercent) || 0,
        })
      ).data,
    onSuccess: (settings) => {
      queryClient.setQueryData(['shop-settings'], settings);
      queryClient.invalidateQueries({ queryKey: ['receipt-settings'] });
      // Repaints the sidebar, header and tab title straight away.
      queryClient.invalidateQueries({ queryKey: ['shop-name'] });
      // Fabric products appear in or disappear from the till on this switch.
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['pos-products'] });
      setError(null);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    },
    onError: (err) => setError(apiErrorMessage(err, 'Could not save these details')),
  });

  const settings = settingsQuery.data;
  const dirty =
    settings &&
    (name !== settings.name ||
      phone !== (settings.phone ?? '') ||
      fabricEnabled !== settings.fabricEnabled ||
      negotiationEnabled !== settings.negotiationEnabled ||
      Number(maxNegotiationPercent) !== Number(settings.maxNegotiationPercent));
  // Only worth warning about when there is something real to hide.
  const fabricCount = settings?.fabricProductCount ?? 0;
  const switchingOff = settings?.fabricEnabled === true && !fabricEnabled && fabricCount > 0;

  return (
    <div className="flex flex-col gap-5">
      <p className="max-w-lg text-sm text-muted-500">
        Your shop's name is used throughout the app — in the sidebar, on the sign-in screen, in the browser tab, and
        printed at the top of every receipt. Change it here and it changes everywhere.
      </p>

      <div className="max-w-md rounded-card border border-line-200 bg-surface shadow-raise">
        <div className="flex items-center gap-2 border-b border-line-100 px-5 py-3.5">
          <Store size={16} className="text-muted-500" />
          <h2 className="text-sm font-bold text-body">Shop details</h2>
        </div>

        <div className="p-5">
          {settingsQuery.isLoading ? (
            <div className="flex flex-col gap-4">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-4">
                <Field
                  label="Shop name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Mama Ngozi Stores"
                />
                <Field
                  label="Phone number"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Optional — e.g. 0803 123 4567"
                  hint="Printed under the shop name so customers can reach you about a purchase."
                />
              </div>

              {error && (
                <div className="mt-4">
                  <Alert>{error}</Alert>
                </div>
              )}

              <div className="mt-5 flex items-center gap-3">
                <Button
                  onClick={() => name.trim() && saveMutation.mutate()}
                  disabled={!name.trim() || !dirty || saveMutation.isPending}
                >
                  {saveMutation.isPending ? 'Saving…' : 'Save changes'}
                </Button>
                {saved && (
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-jade-600">
                    <Check size={15} />
                    Saved
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Optional modules. Off by default: an ordinary shop upgrades to this
          version and its screens do not change by a single pixel. */}
      <div className="max-w-md rounded-card border border-line-200 bg-surface shadow-raise">
        <div className="flex items-center gap-2 border-b border-line-100 px-5 py-3.5">
          <Scissors size={16} className="text-muted-500" />
          <h2 className="text-sm font-bold text-body">Selling fabric</h2>
        </div>

        <div className="p-5">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={fabricEnabled}
              onChange={(e) => setFabricEnabled(e.target.checked)}
              className="mt-0.5 size-4 shrink-0 cursor-pointer accent-jade-600"
            />
            <span>
              <span className="block text-sm font-bold text-body">Sell cloth by the yard, from bundles</span>
              <span className="mt-1 block text-xs leading-relaxed text-muted-500">
                Turn this on if you sell fabric. Products can then be cut to order — a customer buys 1 or 1½ yards —
                and stock is counted bundle by bundle, so you can see when one is about to run out. Everything else
                about the app stays exactly as it is.
              </span>
            </span>
          </label>

          {switchingOff && (
            <div className="mt-4">
              <Alert tone="amber">
                You have {fabricCount} fabric {fabricCount === 1 ? 'product' : 'products'}. Turning this off hides the
                Fabric page and takes them off the till — nothing is deleted, and turning it back on restores
                everything exactly as it was.
              </Alert>
            </div>
          )}

          {fabricEnabled && settingsQuery.data?.fabricEnabled && fabricCount === 0 && (
            <p className="mt-4 rounded-md bg-paper px-3.5 py-2.5 text-xs text-muted-600">
              Next: open <span className="font-bold text-body">Products</span>, edit a cloth, and tick
              &ldquo;Sold by length, from bundles&rdquo;.
            </p>
          )}
        </div>
      </div>

      <div className="max-w-md rounded-card border border-line-200 bg-surface shadow-raise">
        <div className="flex items-center gap-2 border-b border-line-100 px-5 py-3.5">
          <Handshake size={16} className="text-muted-500" />
          <h2 className="text-sm font-bold text-body">Agreeing prices</h2>
        </div>

        <div className="p-5">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={negotiationEnabled}
              onChange={(e) => setNegotiationEnabled(e.target.checked)}
              className="mt-0.5 size-4 shrink-0 cursor-pointer accent-jade-600"
            />
            <span>
              <span className="block text-sm font-bold text-body">Staff can agree a lower price</span>
              <span className="mt-1 block text-xs leading-relaxed text-muted-500">
                For shops where customers haggle. A watch marked ₦30,000 can go for ₦25,000, and it is recorded
                against that item — not spread across the bill — so you can still see what each product really
                earns. Every agreed price shows on the receipt and in Sales.
              </span>
            </span>
          </label>

          {negotiationEnabled && (
            <div className="mt-4 border-t border-line-100 pt-4">
              <Field
                label="Staff may go down by at most"
                type="number"
                min={0}
                max={90}
                value={maxNegotiationPercent}
                onChange={(e) => setMaxNegotiationPercent(e.target.value)}
                adornment={<span className="pr-2 text-sm text-muted-400">%</span>}
                hint="Below that, only you can approve the price. Nobody can sell under what the item cost you, and nobody can charge above the marked price."
              />
            </div>
          )}
        </div>
      </div>

      {/* A live preview so the effect of a change is obvious before it's
          on paper in a customer's hand. */}
      <div className="max-w-md rounded-card border border-line-200 bg-surface shadow-raise">
        <div className="flex items-center gap-2 border-b border-line-100 px-5 py-3.5">
          <Receipt size={16} className="text-muted-500" />
          <h2 className="text-sm font-bold text-body">Preview</h2>
        </div>
        <div className="p-6">
          <div className="rounded-lg border border-line-200 bg-white p-6 text-center font-mono shadow-raise">
            <p className="font-sans text-lg font-extrabold tracking-tight text-body">{name || 'Your shop name'}</p>
            <p className="mt-0.5 font-sans text-[11px] text-muted-500">Point of sale receipt</p>
            {phone && <p className="mt-1 font-sans text-[11px] text-muted-500">{phone}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
