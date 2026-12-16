import type { StoreSettings } from '@/lib/types';

export type StorePageTitleKey = 'cart' | 'checkout' | 'track';

export const DEFAULT_PAGE_TITLES: Record<StorePageTitleKey, string> = {
  cart: 'Cart',
  checkout: 'Checkout',
  track: 'Track Order',
};

/**
 * Single source of truth for storefront page titles (cart / checkout / tracking).
 * Titles come from the customizer (`theme_config.page_titles`) so merchants can
 * rename them per store without code changes. Always trims and falls back.
 */
export function getStorePageTitle(settings: Partial<StoreSettings> | null | undefined, key: StorePageTitleKey): string {
  const configured = settings?.theme_config?.page_titles?.[key];
  const value = typeof configured === 'string' ? configured.trim() : '';
  return value || DEFAULT_PAGE_TITLES[key];
}
