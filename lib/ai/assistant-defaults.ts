import { AssistantConfig, StoreSettings } from '@/lib/types';

export interface ResolvedAssistantConfig {
  enabled: boolean;
  use_store_appearance: boolean;
  name: string;
  avatar_url: string;
  accent_color: string;
  corner_style: 'rounded' | 'pill' | 'sharp';
  launcher_position: 'right' | 'left';
  launcher_label: string;
  launcher_offset_mobile_px: number;
  launcher_offset_desktop_px: number;
  launcher_horizontal_px: number;
  animation_style: 'smooth' | 'snappy' | 'none';
  typing_effect: boolean;
  sound_enabled: boolean;
  greeting: string;
  tone: 'auto' | 'friendly_roman_urdu' | 'urdu_script' | 'polite_english' | 'bilingual';
  allow_customer_language_switch: boolean;
  quick_buttons: string[];
  proactive_nudge_enabled: boolean;
  proactive_nudge_text: string;
  business_hours: string;
  whatsapp_handoff_message: string;
  data_sources: {
    products: boolean;
    variants_stock: boolean;
    size_charts: boolean;
    policies: boolean;
    order_tracking: boolean;
  };
  primary_provider: string;
  primary_model: string;
  fallback_provider: string;
  fallback_model: string;
  daily_message_limit: number;
  custom_instructions: string;
  spotlight_product_ids: string[];
  spotlight_category_ids: string[];
  session_ttl_minutes: number;
  allow_web_search: boolean;
}

export const DEFAULT_QUICK_BUTTONS = [
  'Best Sellers',
  'New Arrivals',
  'Sale Items',
  'Track Order',
];

export const DEFAULT_SYNONYMS: Array<{ input_text: string; output_text: string }> = [
  { input_text: 'frok, frokks, frocks', output_text: 'frock' },
  { input_text: 'hudi, hoody, hody', output_text: 'hoodie' },
  { input_text: 'jeas, jens, jeen', output_text: 'jeans' },
  { input_text: 'traksuit, traksut, suit', output_text: 'tracksuit' },
  { input_text: 'blk, blak, kala', output_text: 'black' },
  { input_text: 'beta, larka, boy', output_text: 'boys' },
  { input_text: 'beti, larki, guriya', output_text: 'girls' },
];

/**
 * Resolves the active AssistantConfig with 100% dynamic store Appearance & brand fallbacks.
 * Nothing is hardcoded to a specific store — works identically across unlimited stores of any type.
 */
export function resolveAssistantConfig(
  settings?: Partial<StoreSettings> | null,
  override?: Partial<AssistantConfig> | null
): ResolvedAssistantConfig {
  const raw = { ...(settings?.assistant_config || {}), ...(override || {}) };
  const storeName = (settings?.store_name || '').trim() || 'Shop';
  const appearancePrimary =
    settings?.theme_config?.buttons?.primaryBg ||
    settings?.theme_config?.colors?.primary ||
    '#e94560';

  const useStoreAppearance = raw.use_store_appearance !== false;

  return {
    enabled: Boolean(raw.enabled),
    use_store_appearance: useStoreAppearance,
    name: (raw.name || '').trim() || `${storeName} Assistant`,
    avatar_url: (raw.avatar_url || '').trim() || settings?.logo_url || settings?.favicon_url || '',
    accent_color: useStoreAppearance
      ? appearancePrimary
      : (raw.accent_color || '').trim() || appearancePrimary,
    corner_style:
      raw.corner_style === 'pill' || raw.corner_style === 'sharp' ? raw.corner_style : 'rounded',
    launcher_position: raw.launcher_position === 'left' ? 'left' : 'right',
    launcher_label: (raw.launcher_label || '').trim() || 'Ask AI Salesman',
    launcher_offset_mobile_px:
      typeof raw.launcher_offset_mobile_px === 'number' && Number.isFinite(raw.launcher_offset_mobile_px)
        ? Math.max(16, Math.min(320, raw.launcher_offset_mobile_px))
        : 96,
    launcher_offset_desktop_px:
      typeof raw.launcher_offset_desktop_px === 'number' && Number.isFinite(raw.launcher_offset_desktop_px)
        ? Math.max(16, Math.min(320, raw.launcher_offset_desktop_px))
        : 80,
    launcher_horizontal_px:
      typeof raw.launcher_horizontal_px === 'number' && Number.isFinite(raw.launcher_horizontal_px)
        ? Math.max(8, Math.min(120, raw.launcher_horizontal_px))
        : 16,
    animation_style:
      raw.animation_style === 'snappy' || raw.animation_style === 'none'
        ? raw.animation_style
        : 'smooth',
    typing_effect: raw.typing_effect !== false,
    sound_enabled: Boolean(raw.sound_enabled),
    greeting:
      (raw.greeting || '').trim() ||
      `Assalam-o-Alaikum! Welcome to ${storeName}. Main aapka AI Shopping Assistant hoon — kya dhoondh rahe hain aaj?`,
    tone:
      raw.tone === 'friendly_roman_urdu' ||
      raw.tone === 'urdu_script' ||
      raw.tone === 'polite_english' ||
      raw.tone === 'bilingual'
        ? raw.tone
        : 'auto',
    allow_customer_language_switch: raw.allow_customer_language_switch !== false,
    quick_buttons:
      Array.isArray(raw.quick_buttons) && raw.quick_buttons.length > 0
        ? raw.quick_buttons.filter(Boolean)
        : DEFAULT_QUICK_BUTTONS,
    proactive_nudge_enabled: Boolean(raw.proactive_nudge_enabled),
    proactive_nudge_text:
      (raw.proactive_nudge_text || '').trim() ||
      'Koi size ya article dhoondhne mein madad chahiye?',
    business_hours: (raw.business_hours || '').trim() || 'Daily 10:00 AM – 11:00 PM PKT',
    whatsapp_handoff_message:
      (raw.whatsapp_handoff_message || '').trim() ||
      'Assalam-o-Alaikum! Mujhe AI Assistant se baat kar ke aapki team se madad chahiye.',
    data_sources: {
      products: raw.data_sources?.products !== false,
      variants_stock: raw.data_sources?.variants_stock !== false,
      size_charts: raw.data_sources?.size_charts !== false,
      policies: raw.data_sources?.policies !== false,
      order_tracking: raw.data_sources?.order_tracking !== false,
    },
    primary_provider: (raw.primary_provider || '').trim() || settings?.content_provider || 'gemini',
    primary_model:
      (raw.primary_model || '').trim() || settings?.content_model || 'gemini-3.5-flash-lite',
    fallback_provider: (raw.fallback_provider || '').trim() || 'gemini',
    fallback_model: (raw.fallback_model || '').trim() || 'gemini-3.5-flash-lite',
    daily_message_limit:
      typeof raw.daily_message_limit === 'number' && raw.daily_message_limit > 0
        ? raw.daily_message_limit
        : 500,
    custom_instructions: (raw.custom_instructions || '').trim(),
    spotlight_product_ids: Array.isArray(raw.spotlight_product_ids)
      ? raw.spotlight_product_ids.map(String).filter(Boolean)
      : [],
    spotlight_category_ids: Array.isArray(raw.spotlight_category_ids)
      ? raw.spotlight_category_ids.map(String).filter(Boolean)
      : [],
    session_ttl_minutes:
      typeof raw.session_ttl_minutes === 'number' && Number.isFinite(raw.session_ttl_minutes)
        ? Math.max(0, Math.min(1440, raw.session_ttl_minutes))
        : 30,
    allow_web_search: Boolean(raw.allow_web_search),
  };
}
