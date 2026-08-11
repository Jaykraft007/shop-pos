import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';

/**
 * The shop's own name, used as this app's name everywhere — sidebar, sign-in
 * screen, browser tab and receipts.
 *
 * Reads the public endpoint rather than /settings, so the sign-in screen can
 * show it before anyone has signed in. Falls back to a neutral name while
 * loading so the UI never flashes an empty header.
 */
export function useShopName(): string {
  const { data } = useQuery({
    queryKey: ['shop-name'],
    queryFn: async () => (await api.get<{ name: string }>('/settings/public')).data,
    staleTime: 5 * 60_000,
  });

  return data?.name?.trim() || 'Shop POS';
}

/** Keeps the browser tab title in step with the shop name. */
export function useShopTitle(suffix?: string) {
  const shopName = useShopName();
  useEffect(() => {
    document.title = suffix ? `${suffix} · ${shopName}` : shopName;
  }, [shopName, suffix]);
  return shopName;
}
