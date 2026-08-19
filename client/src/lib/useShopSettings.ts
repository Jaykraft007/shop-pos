import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import type { ShopSettings } from '../types';

/**
 * The shop's own settings, including which optional features are switched on.
 *
 * Every caller shares one query key, so the whole app asks for this once and
 * a switch flipped in Settings lights up everywhere at the same moment.
 */
export function useShopSettings() {
  return useQuery({
    queryKey: ['shop-settings'],
    queryFn: async () => (await api.get<ShopSettings>('/settings')).data,
    staleTime: 5 * 60_000,
  });
}

/** May staff agree a lower price on an item? Off for a fixed-price shop. */
export function useNegotiationEnabled(): boolean {
  return useShopSettings().data?.negotiationEnabled ?? false;
}
