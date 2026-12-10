import { StoreSettings } from '@/lib/types';
import { THEME_PRESETS, ThemePreset } from '@/lib/theme-presets/presets';

export interface EmailThemeTokens {
  presetId: string;
  isDark: boolean;
  colorScheme: string;
  primary: string;
  secondary: string;
  accent: string;
  price: string;
  sale: string;
  pageBg: string;
  surfaceBg: string;
  subtleBg: string;
  softAccentBg: string;
  borderColor: string;
  headerTopBarBg: string;
  headerTopBarText: string;
  textPrimary: string;
  textHeading: string;
  textSecondary: string;
  buttonBg: string;
  buttonText: string;
  buttonRadius: string;
  cardRadius: string;
  footerBg: string;
  footerText: string;
}

function normalizeHex(input: string | undefined, fallback: string): string {
  const raw = (input || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw;
  if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`;
  }
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHex(hex, '#ffffff').slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')
  );
}

/** Mixes `foregroundHex` into `backgroundHex` at `weight` (0..1) for email-safe translucent tints. */
export function tintHex(foregroundHex: string, backgroundHex: string, weight: number): string {
  const [fr, fg, fb] = hexToRgb(foregroundHex);
  const [br, bg, bb] = hexToRgb(backgroundHex);
  return rgbToHex(
    br + (fr - br) * weight,
    bg + (fg - bg) * weight,
    bb + (fb - bb) * weight
  );
}

function getLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => c / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Single source of truth resolving active Theme Customizer settings into
 * mobile + desktop email-client-safe tokens across all store emails.
 */
export function resolveEmailTheme(settings: Partial<StoreSettings>): EmailThemeTokens {
  const presetId = (settings.theme_preset || 'classic_white').trim();
  const preset = THEME_PRESETS.find((p: ThemePreset) => p.id === presetId) || THEME_PRESETS[0];
  const cfgColors = settings.theme_config?.colors;
  const presetColors = preset?.config?.colors;
  const cfgButtons = settings.theme_config?.buttons;
  const presetButtons = preset?.config?.buttons;
  const cfgCards = settings.theme_config?.cards;
  const presetCards = preset?.config?.cards;

  const primary = normalizeHex(cfgColors?.primary || presetColors?.primary, '#0f172a');
  const secondary = normalizeHex(cfgColors?.secondary || presetColors?.secondary, primary);
  const accent = normalizeHex(cfgColors?.accent || cfgColors?.sale || presetColors?.accent, primary);
  const surfaceBg = normalizeHex(cfgColors?.surface || presetColors?.surface, '#ffffff');
  const rawPageBg = normalizeHex(cfgColors?.background || presetColors?.background, '#f8fafc');
  const isDark = getLuminance(surfaceBg) < 0.35;

  // Avoid white-on-white blending when a theme uses #FFFFFF as both page bg and card surface
  const pageBg = !isDark && rawPageBg.toUpperCase() === surfaceBg.toUpperCase()
    ? tintHex(primary, '#ffffff', 0.05)
    : rawPageBg;

  const subtleBg = isDark ? tintHex('#ffffff', surfaceBg, 0.05) : tintHex(primary, surfaceBg, 0.045);
  const softAccentBg = isDark ? tintHex(accent, surfaceBg, 0.16) : tintHex(accent, surfaceBg, 0.09);
  const borderColor = normalizeHex(
    cfgColors?.border || presetColors?.border,
    isDark ? '#333333' : tintHex(primary, '#e2e8f0', 0.18)
  );

  const headerTopBarBg = normalizeHex(
    settings.header_top_bar_bg || cfgColors?.headerTopBarBg || preset?.header_top_bar_bg,
    primary
  );
  const headerTopBarText = normalizeHex(
    settings.header_top_bar_text_color || cfgColors?.headerTopBarTextColor || preset?.header_top_bar_text_color,
    '#ffffff'
  );

  const textPrimary = normalizeHex(
    cfgColors?.textPrimary || presetColors?.textPrimary,
    isDark ? '#f8fafc' : '#1e293b'
  );
  const textHeading = normalizeHex(
    cfgColors?.textHeading || presetColors?.textHeading,
    isDark ? primary : primary
  );
  const textSecondary = normalizeHex(
    cfgColors?.textSecondary || presetColors?.textSecondary,
    isDark ? '#a1a1aa' : '#64748b'
  );

  const price = normalizeHex(cfgColors?.price || presetColors?.price, primary);
  const sale = normalizeHex(cfgColors?.sale || presetColors?.sale, accent);

  const buttonBg = normalizeHex(cfgButtons?.primaryBg || presetButtons?.primaryBg, primary);
  const buttonText = normalizeHex(cfgButtons?.primaryText || presetButtons?.primaryText, '#ffffff');

  const rawBtnRadius = Number(cfgButtons?.borderRadius ?? presetButtons?.borderRadius ?? 10);
  const safeBtnRadius = Number.isFinite(rawBtnRadius) ? Math.min(Math.max(rawBtnRadius, 6), 24) : 10;
  const rawCardRadius = Number(cfgCards?.borderRadius ?? presetCards?.borderRadius ?? 16);
  const safeCardRadius = Number.isFinite(rawCardRadius) ? Math.min(Math.max(rawCardRadius, 8), 22) : 16;

  const footerBg = isDark ? tintHex('#ffffff', surfaceBg, 0.03) : tintHex(primary, surfaceBg, 0.035);
  const footerText = textSecondary;

  return {
    presetId,
    isDark,
    colorScheme: isDark ? 'dark' : 'light only',
    primary,
    secondary,
    accent,
    price,
    sale,
    pageBg,
    surfaceBg,
    subtleBg,
    softAccentBg,
    borderColor,
    headerTopBarBg,
    headerTopBarText,
    textPrimary,
    textHeading,
    textSecondary,
    buttonBg,
    buttonText,
    buttonRadius: `${safeBtnRadius}px`,
    cardRadius: `${safeCardRadius}px`,
    footerBg,
    footerText,
  };
}

export function toAbsoluteEmailUrl(url: string | null | undefined, siteUrl: string): string {
  const clean = (url || '').trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  const base = (siteUrl || '').replace(/\/+$/, '');
  if (!base) return clean;
  return clean.startsWith('/') ? `${base}${clean}` : `${base}/${clean}`;
}

export function escapeEmailHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Renders an email-client-safe, strictly single-line product title (`...`)
 * inside a `table-layout: fixed` wrapper so long titles never wrap into
 * narrow vertical columns across Apple Mail, Gmail, or Outlook.
 */
export function buildEmailSingleLineTitleHtml(opts: {
  name: string;
  url?: string;
  color: string;
  fontSize?: string;
  fontWeight?: string;
  marginBottom?: string;
}): string {
  const safeName = escapeEmailHtml((opts.name || 'Product').trim());
  const fontSize = opts.fontSize || '13.5px';
  const fontWeight = opts.fontWeight || '700';
  const marginBottom = opts.marginBottom || '0';
  const linkStyle = `display: block; width: 100%; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: ${opts.color}; text-decoration: none; font-weight: ${fontWeight}; font-size: ${fontSize}; line-height: 1.35;`;
  const inner = opts.url
    ? `<a href="${escapeEmailHtml(opts.url)}" target="_blank" title="${safeName}" class="email-product-title" style="${linkStyle}">${safeName}</a>`
    : `<span title="${safeName}" class="email-product-title" style="${linkStyle}">${safeName}</span>`;

  return `<table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="width: 100%; table-layout: fixed; border-collapse: collapse; margin-bottom: ${marginBottom};"><tr><td style="padding: 0; min-width: 0; max-width: 100%; overflow: hidden;">${inner}</td></tr></table>`;
}

function shortStableHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Routes email store logos through `/api/email-logo` so Gmail/Apple Mail receive
 * a trimmed transparent PNG without WebP black-box artifacts, except when
 * dispatching real emails from a non-routable localhost origin.
 */
export function resolveEmailLogoUrl(
  rawLogoUrl: string | null | undefined,
  siteUrl: string,
  surfaceBgHex: string,
  allowLocalProxy = false
): string {
  const abs = toAbsoluteEmailUrl(rawLogoUrl, siteUrl);
  if (!abs) return '';
  const cleanSite = (siteUrl || '').replace(/\/+$/, '');
  if (!cleanSite || !/^https?:\/\//i.test(cleanSite)) return abs;

  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(cleanSite);
  if (isLocal && !allowLocalProxy) {
    return abs;
  }

  const cleanBg = normalizeHex(surfaceBgHex, '#ffffff').slice(1);
  return `${cleanSite}/api/email-logo?v=${shortStableHash(abs)}&bg=${cleanBg}`;
}
