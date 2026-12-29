import React from 'react';
import { StoreSettings } from '@/lib/types';
import { THEME_PRESETS, ThemePreset } from '@/lib/theme-presets';

interface ThemeStyleRegistryProps {
  settings: StoreSettings;
}

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

function parseCssColor(raw?: string): RgbColor | null {
  const value = (raw || '').trim();
  const hex = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(value);
  if (hex) {
    const h = hex[1];
    if (h.length === 3) {
      return {
        r: parseInt(h[0] + h[0], 16),
        g: parseInt(h[1] + h[1], 16),
        b: parseInt(h[2] + h[2], 16),
      };
    }
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
    };
  }
  const rgb = /^rgba?\((\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(value);
  if (rgb) {
    return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]) };
  }
  return null;
}

function relativeLuminance(c: RgbColor): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

function contrastRatio(a: RgbColor, b: RgbColor): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Contrast-safe mobile bottom-nav tokens. The active tab ink is picked from the
 * brand palette only when it actually clears 4.5:1 against the nav surface;
 * otherwise we fall back to the theme's text ink (or pure white/black) so the
 * active icon/label is visible on every light or dark theme.
 */
function resolveMobileNavTheme(colors: {
  primary?: string;
  secondary?: string;
  accent?: string;
  background?: string;
  surface?: string;
  textPrimary?: string;
  textSecondary?: string;
}): { bg: string; activeBg: string; activeInk: string } {
  const fallbackSurface = '#ffffff';
  const surfaceHex = (colors.surface || colors.background || fallbackSurface).trim();
  const surfaceRgb = parseCssColor(surfaceHex) ?? { r: 255, g: 255, b: 255 };
  const bgRgb = parseCssColor(colors.background) ?? surfaceRgb;
  const isDark = relativeLuminance(bgRgb) < 0.35;

  const candidates: string[] = [
    colors.primary,
    colors.textPrimary,
    colors.accent,
    isDark ? '#f8fafc' : '#0f172a',
    isDark ? '#0f172a' : '#ffffff',
  ].filter((c): c is string => Boolean(c && parseCssColor(c)));

  let activeInk = isDark ? '#f8fafc' : '#0f172a';
  let bestContrast = 0;
  for (const candidate of candidates) {
    const rgb = parseCssColor(candidate);
    if (!rgb) continue;
    const ratio = contrastRatio(rgb, surfaceRgb);
    // Prefer the brand primary the moment it is genuinely readable.
    if (candidate === colors.primary && ratio >= 4.5) {
      activeInk = candidate;
      bestContrast = ratio;
      break;
    }
    if (ratio > bestContrast) {
      bestContrast = ratio;
      activeInk = candidate;
    }
  }

  const mixPercent = isDark ? 22 : 12;
  return {
    bg: surfaceHex,
    activeBg: `color-mix(in srgb, ${activeInk} ${mixPercent}%, ${surfaceHex})`,
    activeInk,
  };
}

export default function ThemeStyleRegistry({ settings }: ThemeStyleRegistryProps) {
  // Get active preset configuration or fallback to classic_white
  const activePresetId = settings.theme_preset || 'classic_white';
  const defaultPreset = THEME_PRESETS.find((p: ThemePreset) => p.id === activePresetId) || THEME_PRESETS[0];

  // Merge database values with default preset values
  const themeConfig = settings.theme_config || defaultPreset.config;

  const colors = themeConfig.colors || defaultPreset.config.colors;
  const fonts = themeConfig.fonts || defaultPreset.config.fonts;
  const typography = themeConfig.typography || defaultPreset.config.typography;
  const buttons = themeConfig.buttons || defaultPreset.config.buttons;
  const cards = themeConfig.cards || defaultPreset.config.cards;

  const headingFont = fonts.heading || defaultPreset.config.fonts.heading;
  const bodyFont = fonts.body || defaultPreset.config.fonts.body;
  const mobileNav = resolveMobileNavTheme(colors);

  // Build the Google Fonts url
  const fontImportUrl = headingFont === bodyFont
    ? `https://fonts.googleapis.com/css2?family=${encodeURIComponent(headingFont)}:ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;0,900;1,300;1,400;1,500;1,600;1,700;1,800;1,900&display=swap`
    : `https://fonts.googleapis.com/css2?family=${encodeURIComponent(headingFont)}:ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;0,900;1,300;1,400;1,500;1,600;1,700;1,800;1,900&family=${encodeURIComponent(bodyFont)}:ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;0,900;1,300;1,400;1,500;1,600;1,700;1,800;1,900&display=swap`;

  const css = `
    :root, html, body {
      /* Base Theme System CSS Variables */
      --color-primary: ${colors.primary} !important;
      --color-secondary: ${colors.secondary} !important;
      --color-accent: ${colors.accent} !important;
      --color-background: ${colors.background} !important;
      --color-surface: ${colors.surface} !important;
      --color-text-primary: ${colors.textPrimary} !important;
      --color-text-secondary: ${colors.textSecondary} !important;
      --color-text-heading: ${colors.textHeading || colors.textPrimary || colors.primary} !important;
      --color-text-accent: ${colors.textAccent || colors.accent} !important;
      --color-price: ${colors.price || colors.accent || '#e94560'} !important;
      --color-sale: ${colors.sale || '#e94560'} !important;
      --color-success: ${colors.success || '#10b981'} !important;
      --color-warning: ${colors.warning || '#f59e0b'} !important;
      --color-link: ${colors.link || colors.accent || '#e94560'} !important;
      --color-border: ${colors.border} !important;
      --mobile-nav-bg: ${mobileNav.bg} !important;
      --mobile-nav-active-bg: ${mobileNav.activeBg} !important;
      --mobile-nav-active-ink: ${mobileNav.activeInk} !important;
      --swatch-border-unselected: color-mix(in srgb, ${colors.textPrimary || '#111827'} 28%, transparent) !important;
      --header-top-bar-bg: ${settings.header_top_bar_bg || colors.headerTopBarBg || colors.primary} !important;
      --header-top-bar-text: ${settings.header_top_bar_text_color || colors.headerTopBarTextColor || '#ffffff'} !important;
      --header-bg: ${settings.header_bg || colors.surface || '#ffffff'} !important;
      --header-text: ${settings.header_text_color || colors.textPrimary || '#1a1a2e'} !important;
      --footer-bg: ${settings.footer_bg || colors.footerBg || (colors.background === '#0E0E10' || colors.background === '#0B1120' || colors.background === '#121212' ? colors.surface : '#FFFFFF')} !important;
      --footer-text: ${settings.footer_text_color || colors.footerTextColor || colors.textSecondary} !important;
      --footer-heading: ${settings.footer_heading_color || settings.footer_text_color || colors.footerTextColor || colors.textHeading || colors.primary} !important;
      --footer-link: ${settings.footer_link_color || settings.footer_text_color || colors.footerTextColor || colors.accent} !important;
      --footer-divider: ${settings.footer_border_color || colors.border || '#e5e7eb'} !important;
      --footer-copyright: ${settings.footer_copyright_color || settings.footer_text_color || colors.textSecondary} !important;
      --footer-heading-font: ${settings.footer_heading_font ? `"${settings.footer_heading_font}", sans-serif` : 'var(--font-heading)'} !important;
      --footer-body-font: ${settings.footer_body_font ? `"${settings.footer_body_font}", sans-serif` : 'var(--font-body)'} !important;

      --font-heading: "${headingFont}", sans-serif !important;
      --font-body: "${bodyFont}", sans-serif !important;
      --font-size-base: ${typography.fontSizeBase || 16}px !important;

      --border-radius-btn: ${buttons.borderRadius ?? 12}px !important;
      --border-radius-card: ${Math.min(cards.borderRadius ?? 16, 28)}px !important;

      --btn-primary-bg: ${buttons.primaryBg || colors.primary} !important;
      --btn-primary-text: ${buttons.primaryText || '#ffffff'} !important;
      --btn-primary-hover: ${buttons.primaryHover || colors.secondary} !important;

      /* Map system variables to active theme variables for compatibility */
      --primary: ${colors.primary} !important;
      --primary-hover: ${buttons.primaryHover} !important;
      --secondary: ${colors.secondary} !important;
      --accent: ${colors.accent} !important;
      --surface: ${colors.surface} !important;
      --text: ${colors.textPrimary} !important;
      --text-muted: ${colors.textSecondary} !important;
      --border: ${colors.border} !important;
      --radius-btn: ${buttons.borderRadius ?? 12}px !important;
      --radius-card: ${Math.min(cards.borderRadius ?? 16, 28)}px !important;
      --radius-modal: ${Math.min(cards.borderRadius ?? 16, 24)}px !important;
    }

    /* Apply base font size & body text styles */
    html {
      font-size: ${typography.fontSizeBase || 16}px !important;
    }

    body:not(.admin-shell) {
      font-family: var(--font-body) !important;
      background-color: var(--color-background) !important;
      color: var(--color-text-primary) !important;
    }

    /* Class-based page backgrounds & text overrides (Storefront only) */
    body:not(.admin-shell) .bg-gray-50, body:not(.admin-shell).dark .bg-gray-50, 
    body:not(.admin-shell) .bg-gray-50\/50, body:not(.admin-shell).dark .bg-gray-50\/50, 
    body:not(.admin-shell) [class*="bg-gray-50"] {
      background-color: var(--color-background) !important;
      color: var(--color-text-primary) !important;
    }

    /* Surface, white backgrounds & card overrides (Storefront only - NEVER override header/footer) */
    body:not(.admin-shell) .bg-white:not(footer):not(header), body:not(.admin-shell).dark .bg-white:not(footer):not(header), 
    body:not(.admin-shell) .bg-surface:not(footer):not(header), body:not(.admin-shell) .bg-surface-2:not(footer):not(header), body:not(.admin-shell) .bg-surface-3:not(footer):not(header), 
    body:not(.admin-shell) [class*="bg-surface"]:not(footer):not(header) {
      background-color: var(--color-surface) !important;
      color: var(--color-text-primary) !important;
    }

    /* Footer Customizer Colors: Merchant settings have absolute priority over default theme colors (Storefront only) */
    body:not(.admin-shell):not(:has(.admin-shell)) footer:not([data-admin-footer]):not(.admin-footer),
    footer.site-footer {
      background-color: var(--footer-bg) !important;
      color: var(--footer-text) !important;
      border-color: var(--footer-divider) !important;
    }
    body:not(.admin-shell):not(:has(.admin-shell)) footer:not([data-admin-footer]):not(.admin-footer) :is(h1, h2, h3, h4, h5, h6),
    footer.site-footer :is(h1, h2, h3, h4, h5, h6) {
      color: var(--footer-heading) !important;
      font-family: var(--footer-heading-font) !important;
    }
    body:not(.admin-shell):not(:has(.admin-shell)) footer:not([data-admin-footer]):not(.admin-footer) a,
    footer.site-footer a {
      color: var(--footer-link) !important;
    }
    body:not(.admin-shell):not(:has(.admin-shell)) footer:not([data-admin-footer]):not(.admin-footer) p,
    footer.site-footer p {
      color: var(--footer-text) !important;
      font-family: var(--footer-body-font) !important;
    }
    body:not(.admin-shell):not(:has(.admin-shell)) footer:not([data-admin-footer]):not(.admin-footer) .footer-copyright,
    footer.site-footer .footer-copyright {
      color: var(--footer-copyright) !important;
    }

    /* Header Customizer Colors: Merchant settings have absolute priority for Storefront (never override admin/customizer headers) */
    body:not(.admin-shell):not(:has(.admin-shell)) header:not([data-admin-header]):not(.customizer-topbar):not(.admin-header),
    header.site-header {
      background-color: var(--header-bg) !important;
      color: var(--header-text) !important;
    }

    /* Remap hardcoded dark-theme hex colors to active theme variables (Storefront only - protect admin-shell) */
    body:not(.admin-shell) [class*="bg-[#16162a]"]:not(.admin-shell *),
    body:not(.admin-shell).dark [class*="bg-[#16162a]"]:not(.admin-shell *) {
      background-color: var(--color-surface) !important;
    }
    body:not(.admin-shell) [class*="bg-[#0f0f1b]"]:not(.admin-shell *),
    body:not(.admin-shell).dark [class*="bg-[#0f0f1b]"]:not(.admin-shell *) {
      background-color: var(--color-background) !important;
    }
    /* bg-white/80 opacity variants → use surface with opacity */
    body:not(.admin-shell) [class^="bg-white/"]:not([class*="hover:"]), body:not(.admin-shell) [class*=" bg-white/"]:not([class*="hover:"]) {
      background-color: color-mix(in srgb, var(--color-surface) 80%, transparent) !important;
    }
    /* Navbar sticky bar: bg-white/80 dark:bg-[#0f0f1b]/85 */
    body:not(.admin-shell) [class^="bg-[#0f0f1b]/"]:not([class*="hover:"]), body:not(.admin-shell) [class*=" bg-[#0f0f1b]/"]:not([class*="hover:"]) {
      background-color: color-mix(in srgb, var(--color-background) 85%, transparent) !important;
    }
    body:not(.admin-shell) [class^="bg-[#16162a]/"]:not([class*="hover:"]), body:not(.admin-shell) [class*=" bg-[#16162a]/"]:not([class*="hover:"]) {
      background-color: color-mix(in srgb, var(--color-surface) 80%, transparent) !important;
    }
    body:not(.admin-shell) [class*="from-[#16162a]"] {
      --tw-gradient-from: var(--color-surface) !important;
    }
    body:not(.admin-shell) [class*="from-[#0f0f1b]"] {
      --tw-gradient-from: var(--color-background) !important;
    }
    /* Explicit white text stays crisp white on dark containers and badges */
    body:not(.admin-shell) .text-white:not(body):not(html), body:not(.admin-shell) [class~="text-white"]:not(body):not(html) {
      color: #ffffff !important;
    }

    /* Typography Overrides (Storefront only - protect header, footer, and hero banners) */
    body:not(.admin-shell) :is(p, span, a, input, select, textarea, button, td, th, li, div, .font-body):not(footer *):not(header *):not(.hero-banner *):not([class*="hero-banner"] *) {
      font-family: var(--font-body) !important;
    }
    body:not(.admin-shell) :is(h1, h2, h3, h4, h5, h6, .font-heading, [class*="font-heading"]):not(footer *):not(header *):not(.hero-banner *):not([class*="hero-banner"] *):not(.product-title-clean) {
      font-family: var(--font-heading) !important;
      color: var(--color-text-heading) !important;
    }
    body:not(.admin-shell) .product-title-clean {
      font-family: var(--font-body) !important;
      color: var(--color-text-heading) !important;
      text-transform: none !important;
    }
    html.dark body:not(.admin-shell) .product-title-clean {
      color: #ffffff !important;
    }

    /* Button and CTA corner-radius overrides (Storefront only - Admin is protected) */
    body:not(.admin-shell) :is(button:not(.rounded-full):not(.swatch-btn):not([class*="rounded-full"]), .btn, [role="button"]:not(.rounded-full):not(.swatch-btn):not([class*="rounded-full"]), .btn-primary, [class*="btn-primary"], [data-theme-btn]) {
      border-radius: var(--border-radius-btn) !important;
    }

    /* Product cards & explicit theme card corner-radius overrides (Storefront only - Admin is protected) */
    body:not(.admin-shell) :is(.product-card, [data-product-card], article.product-card, .theme-card) {
      border-radius: var(--border-radius-card) !important;
    }

    /* Hardcoded color codes replacements to support saved preset styles */
    
    /* Backgrounds hardcoded to secondary navy (protect hero-banner and headers) */
    .bg-\\[\\#1a1a2e\\]:not(.hero-banner):not([class*="hero-banner"]),
    .dark .bg-\\[\\#1a1a2e\\]:not(.hero-banner):not([class*="hero-banner"]), 
    [class~="bg-[#1a1a2e]"]:not(.hero-banner):not([class*="hero-banner"]):not([class*="dark:"]):not([class*="bg-[#1a1a2e]/"]):not([class*="hover:"]),
    [class^="bg-[#1a1a2e]"]:not(.hero-banner):not([class*="hero-banner"]):not([class*="dark:"]):not([class*="bg-[#1a1a2e]/"]):not([class*="hover:"]),
    [class*=" bg-[#1a1a2e]"]:not(.hero-banner):not([class*="hero-banner"]):not([class*="dark:"]):not([class*="bg-[#1a1a2e]/"]):not([class*="hover:"]),
    .bg-secondary, .dark .bg-secondary,
    .btn-primary, [class*="btn-primary"] {
      background-color: var(--btn-primary-bg) !important;
      color: var(--btn-primary-text, #ffffff) !important;
    }
    .bg-\\[\\#1a1a2e\\]:not(.hero-banner):not([class*="hero-banner"]) *:not(.badge):not([class*="bg-"]):not(:hover),
    [class~="bg-[#1a1a2e]"]:not(.hero-banner):not([class*="hero-banner"]) *:not(.badge):not([class*="bg-"]):not(:hover),
    .bg-secondary *:not(:hover), .dark .bg-secondary *:not(:hover),
    .btn-primary *:not(:hover), [class*="btn-primary"] *:not(:hover) {
      color: var(--btn-primary-text, #ffffff) !important;
    }
    
    /* Transparent / opacity classes mapped to theme colors using color-mix */
    .bg-\\[\\#1a1a2e\\]\\/5, [class^="bg-[#1a1a2e]/5"], [class*=" bg-[#1a1a2e]/5"] {
      background-color: color-mix(in srgb, var(--btn-primary-bg) 5%, transparent) !important;
    }
    .bg-\\[\\#1a1a2e\\]\\/10, [class^="bg-[#1a1a2e]/10"], [class*=" bg-[#1a1a2e]/10"] {
      background-color: color-mix(in srgb, var(--btn-primary-bg) 10%, transparent) !important;
    }
    .bg-\\[\\#e94560\\]\\/10, [class^="bg-[#e94560]/10"], [class*=" bg-[#e94560]/10"] {
      background-color: color-mix(in srgb, var(--color-accent) 10%, transparent) !important;
    }
    .bg-\\[\\#e94560\\]\\/20, [class^="bg-[#e94560]/20"], [class*=" bg-[#e94560]/20"] {
      background-color: color-mix(in srgb, var(--color-accent) 20%, transparent) !important;
    }
    
    /* Backgrounds hardcoded to hovers */
    .hover\\:bg-\\[\\#e94560\\]:hover, [class*="hover:bg-[#e94560]"]:hover,
    .hover\\:bg-\\[\\#c73652\\]:hover, [class*="hover:bg-[#c73652]"]:hover,
    .hover\\:bg-primary-hover:hover {
      background-color: var(--btn-primary-hover) !important;
    }

    /* Primary buttons & Action CTAs linked to theme button tokens */
    button.bg-\\[\\#e94560\\],
    a.bg-\\[\\#e94560\\],
    .btn-primary,
    .btn-theme-primary,
    [data-theme-btn="primary"],
    button[class*="bg-[#e94560]"]:not([class*="bg-[#e94560]/"]):not([class*="hover:"]),
    a[class*="bg-[#e94560]"]:not([class*="bg-[#e94560]/"]):not([class*="hover:"]) {
      background-color: var(--btn-primary-bg, var(--color-primary)) !important;
      color: var(--btn-primary-text, #ffffff) !important;
    }

    button.bg-\\[\\#e94560\\]:hover,
    a.bg-\\[\\#e94560\\]:hover,
    button[class*="hover:bg-[#d8344f]"]:hover,
    a[class*="hover:bg-[#d8344f]"]:hover {
      background-color: var(--btn-primary-hover, var(--color-secondary)) !important;
    }

    /* Backgrounds hardcoded to accent red/coral */
    span.bg-\\[\\#e94560\\], div.bg-\\[\\#e94560\\], 
    [class*="bg-[#e94560]"]:not(button):not(a):not([class*="bg-[#e94560]/"]):not([class*="hover:"]):not([class*="peer-checked:"]):not(.nav-count-badge),
    .bg-accent, .dark .bg-accent {
      background-color: var(--color-accent) !important;
      color: #ffffff !important;
    }

    /* Header & bottom navigation numeric count badges (round pills only) linked to primary theme color */
    .nav-count-badge {
      background-color: var(--color-primary, #0f172a) !important;
      color: #ffffff !important;
    }

    /* Mobile bottom navigation labels stay background-free; the active tab's
       soft tint + contrast-safe ink come from the --mobile-nav-* CSS variables. */
    [aria-label="Mobile Bottom Navigation"] a > span:not(.nav-count-badge),
    #mobile-bottom-cart-icon > span:not(.nav-count-badge),
    #mobile-bottom-wishlist-icon > span:not(.nav-count-badge) {
      background-color: transparent !important;
    }
    
    /* Text color hardcoded overrides */
    .text-\\[\\#e94560\\], 
    [class~="text-[#e94560]"],
    [class*="text-[#e94560]"]:not([class*="hover:text-[#e94560]"]):not([class*="group-hover:text-[#e94560]"]):not([class*="focus:text-[#e94560]"]),
    .text-accent, .dark .text-accent {
      color: var(--color-text-accent) !important;
    }

    /* Hover text color overrides */
    .hover\\:text-\\[\\#e94560\\]:hover,
    [class*="hover:text-[#e94560]"]:hover {
      color: var(--color-primary, var(--color-text-accent)) !important;
    }
    .text-\\[\\#1a1a2e\\], [class*="text-[#1a1a2e]"],
    .text-secondary, .dark .text-secondary {
      color: var(--color-text-primary) !important;
    }

    /* Price color override */
    .product-price {
      color: var(--color-price) !important;
    }

    /* Product title color & refined weight bound to appearance textPrimary token & hover to primary */
    .product-card-title {
      color: var(--color-text-primary) !important;
      font-weight: 600;
      letter-spacing: -0.012em;
    }
    .group:hover .product-card-title {
      color: var(--color-primary) !important;
    }

    /* Borders hardcoded overrides */
    .border-\\[\\#e94560\\], [class*="border-[#e94560]"] {
      border-color: var(--color-accent) !important;
    }
    .border-\\[\\#1a1a2e\\], [class*="border-[#1a1a2e]"] {
      border-color: var(--btn-primary-bg) !important;
    }

    /* Success / in-stock / verified green bound to --color-success token */
    .bg-\\[\\#10b981\\], .dark .bg-\\[\\#10b981\\],
    [class*="bg-[#10b981]"]:not([class*="bg-[#10b981]/"]):not([class*="hover:"]) {
      background-color: var(--color-success) !important;
    }
    .hover\\:bg-\\[\\#059669\\]:hover, [class*="hover:bg-[#059669]"]:hover,
    .hover\\:bg-\\[\\#10b981\\]:hover, [class*="hover:bg-[#10b981]"]:hover {
      background-color: color-mix(in srgb, var(--color-success) 88%, black) !important;
    }
    .bg-\\[\\#10b981\\]\\/10, [class^="bg-[#10b981]/10"], [class*=" bg-[#10b981]/10"] {
      background-color: color-mix(in srgb, var(--color-success) 10%, transparent) !important;
    }
    .bg-\\[\\#10b981\\]\\/15, [class^="bg-[#10b981]/15"], [class*=" bg-[#10b981]/15"] {
      background-color: color-mix(in srgb, var(--color-success) 15%, transparent) !important;
    }
    .text-\\[\\#10b981\\], [class*="text-[#10b981]"] {
      color: var(--color-success) !important;
    }
    .border-\\[\\#10b981\\], [class*="border-[#10b981]"] {
      border-color: var(--color-success) !important;
    }

    /* Standard Tailwind color scales overrides - Excluded inside dark containers, footer, header, and heading elements to protect readability */
    .text-gray-900:not(h1):not(h2):not(h3):not(h4):not(h5):not(h6):not(.font-heading):not([class*="font-heading"]):not([class*="bg-[#1a1a2e]"] *):not(.bg-secondary *):not([class*="bg-[#e94560]"] *):not(.bg-accent *):not([class*="dark:bg-"] *):not([class*="bg-gray-9"] *):not([class*="bg-black"] *):not(footer *):not(header *),
    .dark .text-gray-900:not(h1):not(h2):not(h3):not(h4):not(h5):not(h6):not(.font-heading):not([class*="font-heading"]):not([class*="bg-[#1a1a2e]"] *):not(.bg-secondary *):not([class*="bg-[#e94560]"] *):not(.bg-accent *):not([class*="dark:bg-"] *):not([class*="bg-gray-9"] *):not([class*="bg-black"] *):not(footer *):not(header *), 
    .text-gray-955:not(h1):not(h2):not(h3):not(h4):not(h5):not(h6):not(.font-heading):not([class*="font-heading"]):not([class*="bg-[#1a1a2e]"] *):not(.bg-secondary *):not([class*="bg-[#e94560]"] *):not(.bg-accent *):not([class*="dark:bg-"] *):not([class*="bg-gray-9"] *):not([class*="bg-black"] *):not(footer *):not(header *),
    .text-gray-950:not(h1):not(h2):not(h3):not(h4):not(h5):not(h6):not(.font-heading):not([class*="font-heading"]):not([class*="bg-[#1a1a2e]"] *):not(.bg-secondary *):not([class*="bg-[#e94560]"] *):not(.bg-accent *):not([class*="dark:bg-"] *):not([class*="bg-gray-9"] *):not([class*="bg-black"] *):not(footer *):not(header *),
    .dark .text-gray-955:not(h1):not(h2):not(h3):not(h4):not(h5):not(h6):not(.font-heading):not([class*="font-heading"]):not([class*="bg-[#1a1a2e]"] *):not(.bg-secondary *):not([class*="bg-[#e94560]"] *):not(.bg-accent *):not([class*="dark:bg-"] *):not([class*="bg-gray-9"] *):not([class*="bg-black"] *):not(footer *):not(header *),
    .text-gray-800:not(h1):not(h2):not(h3):not(h4):not(h5):not(h6):not(.font-heading):not([class*="font-heading"]):not([class*="bg-[#1a1a2e]"] *):not(.bg-secondary *):not([class*="bg-[#e94560]"] *):not(.bg-accent *):not([class*="dark:bg-"] *):not([class*="bg-gray-9"] *):not([class*="bg-black"] *):not(footer *):not(header *),
    .dark .text-gray-800:not(h1):not(h2):not(h3):not(h4):not(h5):not(h6):not(.font-heading):not([class*="font-heading"]):not([class*="bg-[#1a1a2e]"] *):not(.bg-secondary *):not([class*="bg-[#e94560]"] *):not(.bg-accent *):not([class*="dark:bg-"] *):not([class*="bg-gray-9"] *):not([class*="bg-black"] *):not(footer *):not(header *) {
      color: var(--color-text-primary) !important;
    }
    
    .text-gray-700:not(h1):not(h2):not(h3):not(h4):not(h5):not(h6):not(.font-heading):not([class*="font-heading"]):not([class*="bg-[#1a1a2e]"] *):not(.bg-secondary *):not([class*="bg-[#e94560]"] *):not(.bg-accent *):not([class*="dark:bg-"] *):not([class*="bg-gray-9"] *):not([class*="bg-black"] *):not(footer *):not(header *),
    .dark .text-gray-700:not(h1):not(h2):not(h3):not(h4):not(h5):not(h6):not(.font-heading):not([class*="font-heading"]):not([class*="bg-[#1a1a2e]"] *):not(.bg-secondary *):not([class*="bg-[#e94560]"] *):not(.bg-accent *):not([class*="dark:bg-"] *):not([class*="bg-gray-9"] *):not([class*="bg-black"] *):not(footer *):not(header *), 
    .text-gray-600:not(h1):not(h2):not(h3):not(h4):not(h5):not(h6):not(.font-heading):not([class*="font-heading"]):not([class*="bg-[#1a1a2e]"] *):not(.bg-secondary *):not([class*="bg-[#e94560]"] *):not(.bg-accent *):not([class*="dark:bg-"] *):not([class*="bg-gray-9"] *):not([class*="bg-black"] *):not(footer *):not(header *),
    .dark .text-gray-600:not(h1):not(h2):not(h3):not(h4):not(h5):not(h6):not(.font-heading):not([class*="font-heading"]):not([class*="bg-[#1a1a2e]"] *):not(.bg-secondary *):not([class*="bg-[#e94560]"] *):not(.bg-accent *):not([class*="dark:bg-"] *):not([class*="bg-gray-9"] *):not([class*="bg-black"] *):not(footer *):not(header *), 
    .text-gray-500:not(h1):not(h2):not(h3):not(h4):not(h5):not(h6):not(.font-heading):not([class*="font-heading"]):not([class*="bg-[#1a1a2e]"] *):not(.bg-secondary *):not([class*="bg-[#e94560]"] *):not(.bg-accent *):not([class*="dark:bg-"] *):not([class*="bg-gray-9"] *):not([class*="bg-black"] *):not(footer *):not(header *),
    .dark .text-gray-500:not(h1):not(h2):not(h3):not(h4):not(h5):not(h6):not(.font-heading):not([class*="font-heading"]):not([class*="bg-[#1a1a2e]"] *):not(.bg-secondary *):not([class*="bg-[#e94560]"] *):not(.bg-accent *):not([class*="dark:bg-"] *):not([class*="bg-gray-9"] *):not([class*="bg-black"] *):not(footer *):not(header *), 
    .text-gray-400:not(h1):not(h2):not(h3):not(h4):not(h5):not(h6):not(.font-heading):not([class*="font-heading"]):not([class*="bg-[#1a1a2e]"] *):not(.bg-secondary *):not([class*="bg-[#e94560]"] *):not(.bg-accent *):not([class*="dark:bg-"] *):not([class*="bg-gray-9"] *):not([class*="bg-black"] *):not(footer *):not(header *),
    .dark .text-gray-400:not(h1):not(h2):not(h3):not(h4):not(h5):not(h6):not(.font-heading):not([class*="font-heading"]):not([class*="bg-[#1a1a2e]"] *):not(.bg-secondary *):not([class*="bg-[#e94560]"] *):not(.bg-accent *):not([class*="dark:bg-"] *):not([class*="bg-gray-9"] *):not([class*="bg-black"] *):not(footer *):not(header *) {
      color: var(--color-text-secondary) !important;
    }
    
    .border-gray-200:not([class*="bg-[#1a1a2e]"] *):not(.bg-secondary *):not([class*="bg-[#e94560]"] *):not(.bg-accent *):not([class*="dark:bg-"] *):not([class*="bg-gray-9"] *):not([class*="bg-black"] *),
    .dark .border-gray-200:not([class*="bg-[#1a1a2e]"] *):not(.bg-secondary *):not([class*="bg-[#e94560]"] *):not(.bg-accent *):not([class*="dark:bg-"] *):not([class*="bg-gray-9"] *):not([class*="bg-black"] *), 
    .border-gray-100:not([class*="bg-[#1a1a2e]"] *):not(.bg-secondary *):not([class*="bg-[#e94560]"] *):not(.bg-accent *):not([class*="dark:bg-"] *):not([class*="bg-gray-9"] *):not([class*="bg-black"] *),
    .dark .border-gray-100:not([class*="bg-[#1a1a2e]"] *):not(.bg-secondary *):not([class*="bg-[#e94560]"] *):not(.bg-accent *):not([class*="dark:bg-"] *):not([class*="bg-gray-9"] *):not([class*="bg-black"] *) {
      border-color: var(--color-border) !important;
    }
  `;

  return (
    <>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link rel="stylesheet" href={fontImportUrl} />
      <style
        id="theme-style-registry"
        dangerouslySetInnerHTML={{ __html: css }}
      />
    </>
  );
}
