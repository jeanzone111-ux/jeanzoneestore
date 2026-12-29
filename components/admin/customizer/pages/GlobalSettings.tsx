'use client';

import React from 'react';
import { StoreSettings } from '@/lib/types';
import MediaField from '@/components/admin/customizer/shared/MediaField';
import HeaderAnnouncementFields from '@/components/admin/shared/HeaderAnnouncementFields';
import MobileBottomNavBuilder from '@/components/admin/customizer/pages/global/MobileBottomNavBuilder';
import DesktopHeaderIconsBuilder from '@/components/admin/customizer/pages/global/DesktopHeaderIconsBuilder';
import { Sparkles, Heart, ShoppingBag } from '@/components/common/Icons';

interface GlobalSettingsProps {
  settings: StoreSettings;
  onUpdateSettings: (updates: Partial<StoreSettings>) => void;
  subTab: 'header' | 'footer' | 'branding' | 'recommendations';
  onSelectMedia: (fieldKey: string) => void;
}

export default function GlobalSettings({
  settings,
  onUpdateSettings,
  subTab,
  onSelectMedia
}: GlobalSettingsProps) {
  if (subTab === 'recommendations') {
    const cartEnabled = settings.cart_recommendations_enabled !== false;
    const wishlistEnabled = settings.wishlist_recommendations_enabled !== false;

    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-gray-800">
          <div className="min-w-0">
            <span className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest block leading-none mb-1">Editing Section</span>
            <h4 className="text-sm font-black text-gray-900 dark:text-white truncate">Pages & Recommendations</h4>
          </div>
          <span className="text-[9px] font-black text-[#e94560] bg-[#e94560]/10 px-2.5 py-1 rounded-full uppercase tracking-wider flex-shrink-0">
            Cross-Sell
          </span>
        </div>

        {/* 1. Cart Recommendations */}
        <div className="space-y-3 p-4 bg-gray-50 dark:bg-white/5 rounded-2xl border border-gray-200 dark:border-gray-800">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-purple-100 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400">
                <ShoppingBag className="h-4 w-4" />
              </div>
              <div>
                <h5 className="text-xs font-black text-gray-900 dark:text-white">Cart Recommendations</h5>
                <p className="text-[10px] text-gray-400">Cross-sell products on /cart page</p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={cartEnabled}
              onClick={() => onUpdateSettings({ cart_recommendations_enabled: !cartEnabled })}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                cartEnabled ? 'bg-purple-600' : 'bg-gray-300 dark:bg-gray-700'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out ${
                  cartEnabled ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {cartEnabled && (
            <div className="space-y-3 pt-2 border-t border-gray-200/60 dark:border-gray-800">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider block">
                  Recommendation Source
                </label>
                <select
                  value={settings.cart_recommendations_source || 'recently_viewed'}
                  onChange={(e) => onUpdateSettings({ cart_recommendations_source: e.target.value as any })}
                  className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#16162a] text-gray-900 dark:text-gray-50 cursor-pointer"
                >
                  <option value="recently_viewed">Recently Viewed (Auto-fallback to Catalog)</option>
                  <option value="best_selling">Best Selling Products</option>
                  <option value="new_arrivals">New Arrivals / Latest Products</option>
                  <option value="featured">Featured Products</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider block">
                  Section Heading Title
                </label>
                <input
                  type="text"
                  value={settings.cart_recommendations_title ?? 'You May Also Like'}
                  onChange={(e) => onUpdateSettings({ cart_recommendations_title: e.target.value })}
                  placeholder="You May Also Like"
                  className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#16162a] text-gray-900 dark:text-gray-50"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-bold text-gray-500">
                  <span>Product Display Limit</span>
                  <span className="text-purple-600 font-extrabold">{settings.cart_recommendations_limit || 4} products</span>
                </div>
                <input
                  type="range"
                  min="2"
                  max="12"
                  step="1"
                  value={settings.cart_recommendations_limit || 4}
                  onChange={(e) => onUpdateSettings({ cart_recommendations_limit: parseInt(e.target.value) })}
                  className="w-full accent-purple-600"
                />
              </div>
            </div>
          )}
        </div>

        {/* 2. Wishlist Recommendations */}
        <div className="space-y-3 p-4 bg-gray-50 dark:bg-white/5 rounded-2xl border border-gray-200 dark:border-gray-800">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400">
                <Heart className="h-4 w-4 fill-rose-500" />
              </div>
              <div>
                <h5 className="text-xs font-black text-gray-900 dark:text-white">Wishlist Recommendations</h5>
                <p className="text-[10px] text-gray-400">Cross-sell products on /wishlist page</p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={wishlistEnabled}
              onClick={() => onUpdateSettings({ wishlist_recommendations_enabled: !wishlistEnabled })}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                wishlistEnabled ? 'bg-rose-600' : 'bg-gray-300 dark:bg-gray-700'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out ${
                  wishlistEnabled ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {wishlistEnabled && (
            <div className="space-y-3 pt-2 border-t border-gray-200/60 dark:border-gray-800">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider block">
                  Recommendation Source
                </label>
                <select
                  value={settings.wishlist_recommendations_source || 'recently_viewed'}
                  onChange={(e) => onUpdateSettings({ wishlist_recommendations_source: e.target.value as any })}
                  className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#16162a] text-gray-900 dark:text-gray-50 cursor-pointer"
                >
                  <option value="recently_viewed">Recently Viewed (Auto-fallback to Catalog)</option>
                  <option value="best_selling">Best Selling Products</option>
                  <option value="new_arrivals">New Arrivals / Latest Products</option>
                  <option value="featured">Featured Products</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider block">
                  Section Heading Title
                </label>
                <input
                  type="text"
                  value={settings.wishlist_recommendations_title ?? 'Recommended for You'}
                  onChange={(e) => onUpdateSettings({ wishlist_recommendations_title: e.target.value })}
                  placeholder="Recommended for You"
                  className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#16162a] text-gray-900 dark:text-gray-50"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-bold text-gray-500">
                  <span>Product Display Limit</span>
                  <span className="text-rose-600 font-extrabold">{settings.wishlist_recommendations_limit || 4} products</span>
                </div>
                <input
                  type="range"
                  min="2"
                  max="12"
                  step="1"
                  value={settings.wishlist_recommendations_limit || 4}
                  onChange={(e) => onUpdateSettings({ wishlist_recommendations_limit: parseInt(e.target.value) })}
                  className="w-full accent-rose-600"
                />
              </div>
            </div>
          )}
        </div>

        {/* 3. Storefront Page Titles (cart / checkout / tracking) */}
        <div className="space-y-3 p-4 bg-gray-50 dark:bg-white/5 rounded-2xl border border-gray-200 dark:border-gray-800">
          <div className="flex items-center justify-between">
            <div>
              <h5 className="text-xs font-black text-gray-900 dark:text-white">Page Titles</h5>
              <p className="text-[10px] text-gray-400">Shown in the compact header on cart, checkout &amp; tracking pages (empty = default)</p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {([
              { key: 'cart', label: 'Cart', fallback: 'Cart' },
              { key: 'checkout', label: 'Checkout', fallback: 'Checkout' },
              { key: 'track', label: 'Track Order', fallback: 'Track Order' },
            ] as const).map((field) => {
              const current = settings.theme_config?.page_titles?.[field.key] ?? '';
              return (
                <div key={field.key} className="space-y-1">
                  <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider block">
                    {field.label}
                  </label>
                  <input
                    type="text"
                    value={current}
                    placeholder={field.fallback}
                    maxLength={40}
                    onChange={(e) =>
                      onUpdateSettings({
                        theme_config: {
                          ...(settings.theme_config || {}),
                          page_titles: {
                            ...(settings.theme_config?.page_titles || {}),
                            [field.key]: e.target.value,
                          },
                        } as NonNullable<StoreSettings['theme_config']>,
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#16162a] text-gray-900 dark:text-gray-50"
                  />
                </div>
              );
            })}
          </div>
        </div>

        <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/20 border border-blue-200/60 dark:border-blue-900/40 text-[11px] text-blue-700 dark:text-blue-300 space-y-1 leading-relaxed">
          <div className="font-bold flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-blue-500" />
            <span>Automatic Deduping & Fallback Engine</span>
          </div>
          <p className="text-[10px] text-blue-600/90 dark:text-blue-300/90">
            Products already added to the user&apos;s Cart or Wishlist are automatically excluded from recommendations so buyers are always shown fresh, relevant discoveries.
          </p>
        </div>
      </div>
    );
  }

  if (subTab === 'branding') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-gray-800">
          <div className="min-w-0">
            <span className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest block leading-none mb-1">Editing Section</span>
            <h4 className="text-sm font-black text-gray-900 dark:text-white truncate">Store Branding</h4>
          </div>
          <span className="text-[9px] font-black text-[#e94560] bg-[#e94560]/10 px-2.5 py-1 rounded-full uppercase tracking-wider flex-shrink-0">
            Branding
          </span>
        </div>

        {/* Favicon Selector */}
        <div className="space-y-1.5 p-3 bg-gray-50 dark:bg-white/5 rounded-xl border border-gray-100 dark:border-gray-800">
          <MediaField
            label="Favicon Icon URL"
            labelClassName="text-[11px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider"
            value={settings.favicon_url || ''}
            onChange={(v) => onUpdateSettings({ favicon_url: v })}
            onSelect={() => onSelectMedia('favicon_url')}
            placeholder="Favicon Image URL"
            hint="PNG ya ICO formats dono support hote hain. Favicon update browser cache clear karne ke baad dikhta hai."
          />
        </div>

        {/* Logo Selector */}
        <div className="space-y-1.5 p-3 bg-gray-50 dark:bg-white/5 rounded-xl border border-gray-100 dark:border-gray-800">
          <MediaField
            label="Logo Image URL"
            labelClassName="text-[11px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider"
            value={settings.logo_url || ''}
            onChange={(v) => onUpdateSettings({ logo_url: v })}
            onSelect={() => onSelectMedia('logo_url')}
            placeholder="Logo Image URL"
          />

          <div className="space-y-1 pt-2">
            <div className="flex justify-between text-[11px] font-bold text-gray-500">
              <span>Logo Display Width</span>
              <span className="text-[#e94560]">{settings.logo_width || 120}px</span>
            </div>
            <input
              type="range"
              min="30"
              max="300"
              step="10"
              value={settings.logo_width || 120}
              onChange={(e) => onUpdateSettings({ logo_width: parseInt(e.target.value) })}
              className="w-full accent-[#e94560]"
            />
          </div>
        </div>
      </div>
    );
  }

  if (subTab === 'header') {
    const currentTopBarBg = settings.header_top_bar_bg || settings.theme_config?.colors?.headerTopBarBg || settings.theme_config?.colors?.primary || '#0F2A5E';
    const currentTopBarText = settings.header_top_bar_text_color || settings.theme_config?.colors?.headerTopBarTextColor || '#ffffff';
    const currentHeaderBg = settings.header_bg || settings.theme_config?.colors?.surface || '#ffffff';
    const currentHeaderText = settings.header_text_color || settings.theme_config?.colors?.textPrimary || '#1a1a2e';

    const TOPBAR_PALETTES = [
      { label: 'Theme Navy', color: '#0F2A5E' },
      { label: 'Dark Slate', color: '#111827' },
      { label: 'Vibrant Coral', color: '#FF5A5F' },
      { label: 'Emerald', color: '#0F5132' },
      { label: 'Royal Blue', color: '#1E40AF' },
      { label: 'Pure White', color: '#FFFFFF', text: '#111827' },
    ];

    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-gray-800">
          <div className="min-w-0">
            <span className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest block leading-none mb-1">Editing Section</span>
            <h4 className="text-sm font-black text-gray-900 dark:text-white truncate">Header & Topbar</h4>
          </div>
          <span className="text-[9px] font-black text-[#e94560] bg-[#e94560]/10 px-2.5 py-1 rounded-full uppercase tracking-wider flex-shrink-0">
            Header
          </span>
        </div>

        {/* SECTION 1: Top Bar & Announcement */}
        <div className="space-y-3.5 p-3.5 bg-gray-50 dark:bg-white/5 rounded-2xl border border-gray-200/80 dark:border-gray-800">
          <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#e94560] block">
              Top Bar & Announcement Colors
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Top Bar Background */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">
                Top Bar Background
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={currentTopBarBg.startsWith('#') ? currentTopBarBg : '#0F2A5E'}
                  onChange={(e) => onUpdateSettings({ header_top_bar_bg: e.target.value })}
                  className="w-8 h-8 rounded-lg border border-gray-200 dark:border-gray-700 cursor-pointer overflow-hidden p-0 bg-transparent shrink-0"
                />
                <input
                  type="text"
                  value={settings.header_top_bar_bg || ''}
                  onChange={(e) => onUpdateSettings({ header_top_bar_bg: e.target.value })}
                  placeholder={currentTopBarBg}
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs font-mono font-semibold"
                />
              </div>
              {/* Quick Preset Colors */}
              <div className="flex items-center gap-1.5 pt-1">
                {TOPBAR_PALETTES.map((p) => (
                  <button
                    key={p.color}
                    type="button"
                    title={p.label}
                    onClick={() => {
                      onUpdateSettings({
                        header_top_bar_bg: p.color,
                        ...(p.text ? { header_top_bar_text_color: p.text } : {}),
                      });
                    }}
                    style={{ backgroundColor: p.color }}
                    className="w-5 h-5 rounded-full border border-gray-300 dark:border-gray-600 shadow-xs hover:scale-110 active:scale-95 transition-transform"
                  />
                ))}
              </div>
            </div>

            {/* Top Bar Text Color */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">
                Top Bar Text Color
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={currentTopBarText.startsWith('#') ? currentTopBarText : '#ffffff'}
                  onChange={(e) => onUpdateSettings({ header_top_bar_text_color: e.target.value })}
                  className="w-8 h-8 rounded-lg border border-gray-200 dark:border-gray-700 cursor-pointer overflow-hidden p-0 bg-transparent shrink-0"
                />
                <input
                  type="text"
                  value={settings.header_top_bar_text_color || ''}
                  onChange={(e) => onUpdateSettings({ header_top_bar_text_color: e.target.value })}
                  placeholder={currentTopBarText}
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs font-mono font-semibold"
                />
              </div>
            </div>
          </div>

          {/* Announcement & Top Bar Content Controls */}
          <div className="pt-2 border-t border-gray-200/80 dark:border-gray-800">
            <HeaderAnnouncementFields settings={settings} onUpdate={onUpdateSettings} />
          </div>
        </div>

        {/* SECTION 2: Main Header Bar & Stickiness */}
        <div className="space-y-3.5 p-3.5 bg-gray-50 dark:bg-white/5 rounded-2xl border border-gray-200/80 dark:border-gray-800">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#e94560] block">
            Main Header Settings
          </span>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Header Background</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={currentHeaderBg.startsWith('#') ? currentHeaderBg : '#ffffff'}
                  onChange={(e) => onUpdateSettings({ header_bg: e.target.value })}
                  className="w-8 h-8 rounded-lg border border-gray-200 cursor-pointer overflow-hidden p-0 bg-transparent shrink-0"
                />
                <input
                  type="text"
                  value={settings.header_bg || ''}
                  onChange={(e) => onUpdateSettings({ header_bg: e.target.value })}
                  placeholder={currentHeaderBg}
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs font-mono font-semibold"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Header Text Color</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={currentHeaderText.startsWith('#') ? currentHeaderText : '#1a1a2e'}
                  onChange={(e) => onUpdateSettings({ header_text_color: e.target.value })}
                  className="w-8 h-8 rounded-lg border border-gray-200 cursor-pointer overflow-hidden p-0 bg-transparent shrink-0"
                />
                <input
                  type="text"
                  value={settings.header_text_color || ''}
                  onChange={(e) => onUpdateSettings({ header_text_color: e.target.value })}
                  placeholder={currentHeaderText}
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs font-mono font-semibold"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Header Border Color</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={settings.header_border_color || '#e5e7eb'}
                  onChange={(e) => onUpdateSettings({ header_border_color: e.target.value })}
                  className="w-8 h-8 rounded-lg border border-gray-200 cursor-pointer overflow-hidden p-0 bg-transparent shrink-0"
                />
                <input
                  type="text"
                  value={settings.header_border_color || ''}
                  onChange={(e) => onUpdateSettings({ header_border_color: e.target.value })}
                  placeholder="#e5e7eb"
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs font-mono font-semibold"
                />
              </div>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Popular Searches (comma-separated)</label>
              <input
                type="text"
                value={settings.popular_searches || ''}
                onChange={(e) => onUpdateSettings({ popular_searches: e.target.value })}
                placeholder="e.g. Co-ord Sets, Graphic Tee, Kids"
                className="w-full px-2.5 py-1.5 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs font-semibold"
              />
              <p className="text-[10px] text-gray-400">Shown in the storefront search popup under "Popular Searches".</p>
            </div>
          </div>

          <div className="space-y-2 pt-1 border-t border-gray-200/80 dark:border-gray-800">
            <div className="flex justify-between items-center py-1">
              <span className="text-xs font-bold text-gray-700 dark:text-gray-300">Sticky Header (Desktop)</span>
              <label className="relative inline-flex items-center cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={settings.header_sticky_desktop ?? true}
                  onChange={(e) => onUpdateSettings({ header_sticky_desktop: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#e94560]" />
              </label>
            </div>

            <div className="flex justify-between items-center py-1">
              <span className="text-xs font-bold text-gray-700 dark:text-gray-300">Sticky Header (Mobile)</span>
              <label className="relative inline-flex items-center cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={settings.header_sticky_mobile ?? true}
                  onChange={(e) => onUpdateSettings({ header_sticky_mobile: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#e94560]" />
              </label>
            </div>

            {/* Desktop Header Icons Manager (Reorder, toggle, rename) */}
            <DesktopHeaderIconsBuilder settings={settings} onUpdateSettings={onUpdateSettings} />
          </div>
        </div>

        {/* SECTION 3: Mobile Bottom Navigation & Cart Bar */}
        <div className="space-y-3.5 p-3.5 bg-gray-50 dark:bg-white/5 rounded-2xl border border-gray-200/80 dark:border-gray-800">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#e94560] block">
            Mobile Navigation Bars
          </span>

          <div className="flex justify-between items-center border-b border-gray-200 dark:border-gray-800 pb-2">
            <span className="text-xs font-bold text-gray-700 dark:text-gray-300">Mobile Bottom Nav Bar</span>
            <label className="relative inline-flex items-center cursor-pointer select-none">
              <input
                type="checkbox"
                checked={settings.mobile_bottom_nav_enabled ?? true}
                onChange={(e) => onUpdateSettings({ mobile_bottom_nav_enabled: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#e94560]" />
            </label>
          </div>

          {(settings.mobile_bottom_nav_enabled ?? true) && (
            <MobileBottomNavBuilder settings={settings} onUpdateSettings={onUpdateSettings} />
          )}

          <div className="flex justify-between items-center pt-2">
            <div className="min-w-0 pr-3">
              <span className="text-xs font-bold text-gray-700 dark:text-gray-300 block">Mobile "View Bag" Cart Bar</span>
              <span className="text-[10px] text-gray-400 dark:text-gray-500">Sticky bottom cart summary (theme-colored). Shows when cart has items.</span>
            </div>
            <label className="relative inline-flex items-center cursor-pointer select-none shrink-0">
              <input
                type="checkbox"
                checked={settings.cart_bar_enabled ?? true}
                onChange={(e) => onUpdateSettings({ cart_bar_enabled: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#e94560]" />
            </label>
          </div>

          {/* Floating Side "Reviews" Tab (Appearance-attached, Live Preview) */}
          <div className="pt-3 mt-2 border-t border-gray-200/70 dark:border-gray-800 space-y-3">
            <div className="flex justify-between items-center">
              <div className="min-w-0 pr-3">
                <span className="text-xs font-bold text-gray-700 dark:text-gray-300 block">Floating Side &quot;Reviews&quot; Tab</span>
                <span className="text-[10px] text-gray-400 dark:text-gray-500">Appearance-colored quick tab linking to /reviews.</span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer select-none shrink-0">
                <input
                  type="checkbox"
                  checked={settings.theme_config?.floating_reviews_tab?.enabled !== false}
                  onChange={(e) =>
                    onUpdateSettings({
                      theme_config: {
                        ...(settings.theme_config || {}),
                        floating_reviews_tab: {
                          ...(settings.theme_config?.floating_reviews_tab || {}),
                          enabled: e.target.checked,
                        },
                      } as StoreSettings['theme_config'],
                    })
                  }
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#e94560]" />
              </label>
            </div>

            {settings.theme_config?.floating_reviews_tab?.enabled !== false && (
              <div className="space-y-2.5 pl-2.5 border-l-2 border-[#e94560]/30">
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider block">
                      Side Position
                    </label>
                    <select
                      value={settings.theme_config?.floating_reviews_tab?.position || 'right'}
                      onChange={(e) =>
                        onUpdateSettings({
                          theme_config: {
                            ...(settings.theme_config || {}),
                            floating_reviews_tab: {
                              ...(settings.theme_config?.floating_reviews_tab || {}),
                              position: e.target.value as 'right' | 'left',
                            },
                          } as StoreSettings['theme_config'],
                        })
                      }
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs font-semibold text-gray-800 dark:text-gray-200"
                    >
                      <option value="right">Right Edge</option>
                      <option value="left">Left Edge</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider block">
                      Tab Label
                    </label>
                    <input
                      type="text"
                      maxLength={14}
                      value={settings.theme_config?.floating_reviews_tab?.label ?? 'Reviews'}
                      onChange={(e) =>
                        onUpdateSettings({
                          theme_config: {
                            ...(settings.theme_config || {}),
                            floating_reviews_tab: {
                              ...(settings.theme_config?.floating_reviews_tab || {}),
                              label: e.target.value,
                            },
                          } as StoreSettings['theme_config'],
                        })
                      }
                      placeholder="Reviews"
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs font-semibold text-gray-800 dark:text-gray-200"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-gray-600 dark:text-gray-400">Show Star Icon</span>
                  <input
                    type="checkbox"
                    checked={settings.theme_config?.floating_reviews_tab?.show_star !== false}
                    onChange={(e) =>
                      onUpdateSettings({
                        theme_config: {
                          ...(settings.theme_config || {}),
                          floating_reviews_tab: {
                            ...(settings.theme_config?.floating_reviews_tab || {}),
                            show_star: e.target.checked,
                          },
                        } as StoreSettings['theme_config'],
                      })
                    }
                    className="h-4 w-4 accent-[#e94560] rounded cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-gray-600 dark:text-gray-400">Show on Mobile</span>
                  <input
                    type="checkbox"
                    checked={settings.theme_config?.floating_reviews_tab?.show_on_mobile !== false}
                    onChange={(e) =>
                      onUpdateSettings({
                        theme_config: {
                          ...(settings.theme_config || {}),
                          floating_reviews_tab: {
                            ...(settings.theme_config?.floating_reviews_tab || {}),
                            show_on_mobile: e.target.checked,
                          },
                        } as StoreSettings['theme_config'],
                      })
                    }
                    className="h-4 w-4 accent-[#e94560] rounded cursor-pointer"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-gray-800">
        <div className="min-w-0">
          <span className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest block leading-none mb-1">Editing Section</span>
          <h4 className="text-sm font-black text-gray-900 dark:text-white truncate">Footer & Social</h4>
        </div>
        <span className="text-[9px] font-black text-[#e94560] bg-[#e94560]/10 px-2.5 py-1 rounded-full uppercase tracking-wider flex-shrink-0">
          Footer
        </span>
      </div>

      {/* Footer Colors */}
      <div className="space-y-3 p-3 bg-gray-50 dark:bg-white/5 rounded-xl border border-gray-100 dark:border-gray-800">
        <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#e94560] block">
          Footer Colors
        </span>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Footer Background</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={settings.footer_bg || settings.theme_config?.colors?.footerBg || '#ffffff'}
                onChange={(e) => onUpdateSettings({ footer_bg: e.target.value })}
                className="w-7 h-7 rounded border border-gray-200 cursor-pointer overflow-hidden p-0 bg-transparent shrink-0"
              />
              <input
                type="text"
                value={settings.footer_bg || ''}
                onChange={(e) => onUpdateSettings({ footer_bg: e.target.value })}
                placeholder={settings.theme_config?.colors?.footerBg || '#FFFFFF'}
                className="w-full px-2 py-1 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs font-mono"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Footer Text Color</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={settings.footer_text_color || settings.theme_config?.colors?.footerTextColor || '#5B6B85'}
                onChange={(e) => onUpdateSettings({ footer_text_color: e.target.value })}
                className="w-7 h-7 rounded border border-gray-200 cursor-pointer overflow-hidden p-0 bg-transparent shrink-0"
              />
              <input
                type="text"
                value={settings.footer_text_color || ''}
                onChange={(e) => onUpdateSettings({ footer_text_color: e.target.value })}
                placeholder={settings.theme_config?.colors?.footerTextColor || '#5B6B85'}
                className="w-full px-2 py-1 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs font-mono"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Footer Headings</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={settings.footer_heading_color || '#111827'}
                onChange={(e) => onUpdateSettings({ footer_heading_color: e.target.value })}
                className="w-7 h-7 rounded border border-gray-200 cursor-pointer overflow-hidden p-0 bg-transparent shrink-0"
              />
              <input
                type="text"
                value={settings.footer_heading_color || ''}
                onChange={(e) => onUpdateSettings({ footer_heading_color: e.target.value })}
                placeholder="#111827"
                className="w-full px-2 py-1 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs font-mono"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Footer Links</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={settings.footer_link_color || '#5B6B85'}
                onChange={(e) => onUpdateSettings({ footer_link_color: e.target.value })}
                className="w-7 h-7 rounded border border-gray-200 cursor-pointer overflow-hidden p-0 bg-transparent shrink-0"
              />
              <input
                type="text"
                value={settings.footer_link_color || ''}
                onChange={(e) => onUpdateSettings({ footer_link_color: e.target.value })}
                placeholder="#5B6B85"
                className="w-full px-2 py-1 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs font-mono"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Footer Divider</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={settings.footer_border_color || '#e5e7eb'}
                onChange={(e) => onUpdateSettings({ footer_border_color: e.target.value })}
                className="w-7 h-7 rounded border border-gray-200 cursor-pointer overflow-hidden p-0 bg-transparent shrink-0"
              />
              <input
                type="text"
                value={settings.footer_border_color || ''}
                onChange={(e) => onUpdateSettings({ footer_border_color: e.target.value })}
                placeholder="#e5e7eb"
                className="w-full px-2 py-1 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs font-mono"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Copyright Text</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={settings.footer_copyright_color || '#5B6B85'}
                onChange={(e) => onUpdateSettings({ footer_copyright_color: e.target.value })}
                className="w-7 h-7 rounded border border-gray-200 cursor-pointer overflow-hidden p-0 bg-transparent shrink-0"
              />
              <input
                type="text"
                value={settings.footer_copyright_color || ''}
                onChange={(e) => onUpdateSettings({ footer_copyright_color: e.target.value })}
                placeholder="#5B6B85"
                className="w-full px-2 py-1 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs font-mono"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Social Icon</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={settings.footer_social_icon_color || '#5B6B85'}
                onChange={(e) => onUpdateSettings({ footer_social_icon_color: e.target.value })}
                className="w-7 h-7 rounded border border-gray-200 cursor-pointer overflow-hidden p-0 bg-transparent shrink-0"
              />
              <input
                type="text"
                value={settings.footer_social_icon_color || ''}
                onChange={(e) => onUpdateSettings({ footer_social_icon_color: e.target.value })}
                placeholder="#5B6B85"
                className="w-full px-2 py-1 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs font-mono"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Social Icon Bg</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={settings.footer_social_icon_bg || '#f1f1f1'}
                onChange={(e) => onUpdateSettings({ footer_social_icon_bg: e.target.value })}
                className="w-7 h-7 rounded border border-gray-200 cursor-pointer overflow-hidden p-0 bg-transparent shrink-0"
              />
              <input
                type="text"
                value={settings.footer_social_icon_bg || ''}
                onChange={(e) => onUpdateSettings({ footer_social_icon_bg: e.target.value })}
                placeholder="#f1f1f1"
                className="w-full px-2 py-1 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs font-mono"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Social Hover Icon</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={settings.footer_social_hover_color || '#ffffff'}
                onChange={(e) => onUpdateSettings({ footer_social_hover_color: e.target.value })}
                className="w-7 h-7 rounded border border-gray-200 cursor-pointer overflow-hidden p-0 bg-transparent shrink-0"
              />
              <input
                type="text"
                value={settings.footer_social_hover_color || ''}
                onChange={(e) => onUpdateSettings({ footer_social_hover_color: e.target.value })}
                placeholder="#ffffff"
                className="w-full px-2 py-1 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs font-mono"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Social Hover Bg</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={settings.footer_social_hover_bg || '#e94560'}
                onChange={(e) => onUpdateSettings({ footer_social_hover_bg: e.target.value })}
                className="w-7 h-7 rounded border border-gray-200 cursor-pointer overflow-hidden p-0 bg-transparent shrink-0"
              />
              <input
                type="text"
                value={settings.footer_social_hover_bg || ''}
                onChange={(e) => onUpdateSettings({ footer_social_hover_bg: e.target.value })}
                placeholder="#e94560"
                className="w-full px-2 py-1 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs font-mono"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="text-[11px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Footer Copyright text</label>
        <input
          type="text"
          value={settings.footer_bottom_text || ''}
          onChange={(e) => onUpdateSettings({ footer_bottom_text: e.target.value })}
          className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-[#0f0f1b] px-3 py-2 text-xs font-semibold focus:outline-none"
        />
      </div>

      {/* Footer Typography & Layout (shared keys with Settings -> Footer tab) */}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Heading Font</label>
          <input type="text" value={settings.footer_heading_font || ''} placeholder="theme default" onChange={(e) => onUpdateSettings({ footer_heading_font: e.target.value })} className="w-full rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#0f0f1b] px-2 py-1.5 text-xs font-semibold" />
        </div>
        <div className="space-y-1">
          <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Body Font</label>
          <input type="text" value={settings.footer_body_font || ''} placeholder="theme default" onChange={(e) => onUpdateSettings({ footer_body_font: e.target.value })} className="w-full rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#0f0f1b] px-2 py-1.5 text-xs font-semibold" />
        </div>
        <div className="space-y-1">
          <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Body Size</label>
          <input type="text" value={settings.footer_body_size || ''} placeholder="e.g. 0.875rem" onChange={(e) => onUpdateSettings({ footer_body_size: e.target.value })} className="w-full rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#0f0f1b] px-2 py-1.5 text-xs font-semibold" />
        </div>
        <div className="space-y-1">
          <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Alignment</label>
          <select value={settings.footer_align || 'left'} onChange={(e) => onUpdateSettings({ footer_align: e.target.value as 'left' | 'center' })} className="w-full rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#0f0f1b] px-2 py-1.5 text-xs font-semibold">
            <option value="left">Left</option>
            <option value="center">Center</option>
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Heading Weight</label>
          <select value={settings.footer_heading_weight || ''} onChange={(e) => onUpdateSettings({ footer_heading_weight: e.target.value })} className="w-full rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#0f0f1b] px-2 py-1.5 text-xs font-semibold">
            <option value="">Default</option>
            <option value="400">400</option>
            <option value="500">500</option>
            <option value="600">600</option>
            <option value="700">700</option>
            <option value="800">800</option>
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400 block uppercase tracking-wider">Vertical Padding</label>
          <input type="text" value={settings.footer_padding || ''} placeholder="e.g. 3rem" onChange={(e) => onUpdateSettings({ footer_padding: e.target.value })} className="w-full rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#0f0f1b] px-2 py-1.5 text-xs font-semibold" />
        </div>
      </div>

      <div className="space-y-3 p-3 bg-gray-50 dark:bg-white/5 rounded-xl border border-gray-100 dark:border-gray-800">
        <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#e94560] block mb-1">Social Accounts</span>
        
        <div className="space-y-1.5">
          <label className="text-[10px] text-gray-400 block">Instagram Link</label>
          <input
            type="text"
            value={settings.social_instagram || ''}
            onChange={(e) => onUpdateSettings({ social_instagram: e.target.value })}
            placeholder="e.g. https://instagram.com/username"
            className="w-full px-2.5 py-1.5 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] text-gray-400 block">Facebook Link</label>
          <input
            type="text"
            value={settings.social_facebook || ''}
            onChange={(e) => onUpdateSettings({ social_facebook: e.target.value })}
            className="w-full px-2.5 py-1.5 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] text-gray-400 block">TikTok Link</label>
          <input
            type="text"
            value={settings.social_tiktok || ''}
            onChange={(e) => onUpdateSettings({ social_tiktok: e.target.value })}
            placeholder="e.g. https://www.tiktok.com/@username"
            className="w-full px-2.5 py-1.5 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] text-gray-400 block">Snapchat Link</label>
          <input
            type="text"
            value={settings.social_snapchat || ''}
            onChange={(e) => onUpdateSettings({ social_snapchat: e.target.value })}
            placeholder="e.g. https://snapchat.com/add/username"
            className="w-full px-2.5 py-1.5 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] text-gray-400 block">Twitter (X) Link</label>
          <input
            type="text"
            value={settings.social_twitter || ''}
            onChange={(e) => onUpdateSettings({ social_twitter: e.target.value })}
            placeholder="e.g. https://twitter.com/username"
            className="w-full px-2.5 py-1.5 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] text-gray-400 block">YouTube Link</label>
          <input
            type="text"
            value={settings.social_youtube || ''}
            onChange={(e) => onUpdateSettings({ social_youtube: e.target.value })}
            placeholder="e.g. https://youtube.com/@channel"
            className="w-full px-2.5 py-1.5 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] text-gray-400 block">WhatsApp Contact Number</label>
          <input
            type="text"
            value={settings.social_whatsapp || ''}
            onChange={(e) => onUpdateSettings({ social_whatsapp: e.target.value })}
            placeholder="e.g. 923001234567"
            className="w-full px-2.5 py-1.5 bg-white dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-800 rounded-lg text-xs"
          />
          <p className="text-[9px] text-gray-400 leading-normal">
            Format: 923001234567 (no spaces or +).
          </p>
        </div>
      </div>
    </div>
  );
}
