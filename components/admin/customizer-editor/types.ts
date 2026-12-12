/** Customizer page keys — single source for every prop/state signature. */
export type CustomizerPage =
  | 'home'
  | 'shop'
  | 'product_detail'
  | 'product_card'
  | 'global'
  | 'effects'
  | 'appearance';

export const CUSTOMIZER_PAGES: ReadonlyArray<{ value: CustomizerPage; label: string }> = [
  { value: 'home', label: 'Home Page' },
  { value: 'shop', label: 'Shop Page' },
  { value: 'product_detail', label: 'Product Details' },
  { value: 'product_card', label: 'Product Cards' },
  { value: 'effects', label: 'Seasonal Effects' },
  { value: 'global', label: 'Global Settings' },
  { value: 'appearance', label: 'Appearance / Presets' },
];
