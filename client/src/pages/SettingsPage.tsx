import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Receipt, Store } from 'lucide-react';
import { api, apiErrorMessage } from '../lib/api';
import { Alert, Button, Field, Skeleton } from '../components/ui';
import type { ShopSettings } from '../types';

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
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
    }
  }, [settingsQuery.data]);

  const saveMutation = useMutation({
    mutationFn: async () => (await api.patch<ShopSettings>('/settings', { name, phone: phone || undefined })).data,
    onSuccess: (settings) => {
      queryClient.setQueryData(['shop-settings'], settings);
      queryClient.invalidateQueries({ queryKey: ['receipt-settings'] });
      // Repaints the sidebar, header and tab title straight away.
      queryClient.invalidateQueries({ queryKey: ['shop-name'] });
      setError(null);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    },
    onError: (err) => setError(apiErrorMessage(err, 'Could not save these details')),
  });

  const dirty = settingsQuery.data && (name !== settingsQuery.data.name || phone !== (settingsQuery.data.phone ?? ''));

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
