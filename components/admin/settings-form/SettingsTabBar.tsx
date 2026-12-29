'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import {
  Settings,
  Layout,
  Navigation,
  Package,
  Zap,
  MessageCircle,
  Globe,
  ShoppingBag,
  CreditCard,
  HelpCircle,
  Mail,
  User,
  Truck,
  Sparkles,
} from '@/components/common/Icons';

import { HorizontalScrollTabs } from '@/components/admin/shared/HorizontalScrollTabs';

export const TABS = [
  // --- Store & Design ---
  { id: 'general', label: 'General', icon: Settings, href: '/admin/settings?tab=general', group: 'store' },
  { id: 'header', label: 'Header', icon: Layout, href: '/admin/settings?tab=header', group: 'store' },
  { id: 'footer', label: 'Footer & Social', icon: Globe, href: '/admin/settings?tab=footer', group: 'store' },
  { id: 'navigation', label: 'Navigation', icon: Navigation, href: '/admin/settings?tab=navigation', group: 'store' },
  { id: 'products', label: 'Products', icon: Package, href: '/admin/settings?tab=products', group: 'store' },
  { id: 'trust', label: 'Trust & Badges', icon: Zap, href: '/admin/settings?tab=trust', group: 'store' },
  // --- Sales & Delivery ---
  { id: 'shipping', label: 'Shipping & Pay', icon: ShoppingBag, href: '/admin/settings?tab=shipping', group: 'sales' },
  { id: 'courier', label: 'Courier Manager', icon: Truck, href: '/admin/settings/courier', group: 'sales' },
  { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle, href: '/admin/settings?tab=whatsapp', group: 'sales' },
  { id: 'coupons', label: 'Coupons', icon: CreditCard, href: '/admin/settings?tab=coupons', group: 'sales' },
  { id: 'policies', label: 'Policies & FAQ', icon: HelpCircle, href: '/admin/settings?tab=policies', group: 'sales' },
  // --- AI & Growth ---
  { id: 'ai_assistant', label: 'AI Assistant', icon: Sparkles, href: '/admin/settings?tab=ai_assistant', group: 'ai' },
  { id: 'ai_settings', label: 'AI Settings', icon: Zap, href: '/admin/settings?tab=ai_settings', group: 'ai' },
  { id: 'premium', label: 'Premium Features', icon: Zap, href: '/admin/settings?tab=premium', group: 'ai' },
  { id: 'pixels', label: 'Pixels & SEO', icon: Globe, href: '/admin/settings?tab=pixels', group: 'ai' },
  { id: 'meta_sync', label: 'Meta Sync', icon: Globe, href: '/admin/settings?tab=meta_sync', group: 'ai' },
  // --- System & Sync ---
  { id: 'pos-sync', label: 'POS Sync', icon: Truck, href: '/admin/settings?tab=pos-sync', group: 'system' },
  { id: 'email', label: 'Email & SMTP', icon: Mail, href: '/admin/settings?tab=email', group: 'system' },
  { id: 'profile', label: 'Profile & Account', icon: User, href: '/admin/settings/profile', group: 'system' },
  // --- Visual Storefront Editor (Pinned at the end) ---
  { id: 'customizer', label: 'Customizer', icon: Layout, href: '/admin/settings/customizer', group: 'visual', isSpecial: true },
] as const;

export type TabId = (typeof TABS)[number]['id'];

const CATEGORIES = [
  { key: 'store', label: 'Store & Design', icon: Layout },
  { key: 'sales', label: 'Sales & Delivery', icon: Truck },
  { key: 'ai', label: 'AI & Growth', icon: Sparkles },
  { key: 'system', label: 'System & Sync', icon: Settings },
] as const;

type CategoryKey = (typeof CATEGORIES)[number]['key'];

interface SettingsTabBarProps {
  activeTab: string;
  setActiveTab?: (tab: TabId) => void;
  metaSyncEnabled?: boolean;
}

export function SettingsTabBar({ activeTab, setActiveTab }: SettingsTabBarProps) {
  const router = useRouter();
  const pathname = usePathname();

  const derivedCategory: CategoryKey = useMemo(() => {
    const found = TABS.find((t) => t.id === activeTab);
    if (found && found.group !== 'visual') return found.group;
    return 'store';
  }, [activeTab]);

  const [selectedCategory, setSelectedCategory] = useState<CategoryKey>(derivedCategory);

  useEffect(() => {
    setSelectedCategory(derivedCategory);
  }, [derivedCategory]);

  // Smoothly scroll active pill into view on mobile
  useEffect(() => {
    const activeBtn = document.getElementById(`tab-btn-${activeTab}`);
    if (activeBtn) {
      activeBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }, [activeTab, selectedCategory]);

  const handleTabClick = (tab: (typeof TABS)[number]) => {
    if (tab.href.startsWith('/admin/settings?tab=') && pathname === '/admin/settings' && setActiveTab) {
      setActiveTab(tab.id);
    } else {
      router.push(tab.href);
    }
  };

  const handleCategoryClick = (catKey: CategoryKey) => {
    setSelectedCategory(catKey);
    const firstTab = TABS.find((t) => t.group === catKey);
    if (firstTab && firstTab.id !== activeTab) {
      handleTabClick(firstTab);
    }
  };

  const visibleTabs = useMemo(
    () => TABS.filter((t) => t.group === selectedCategory),
    [selectedCategory]
  );

  const customizerTab = TABS.find((t) => t.id === 'customizer')!;

  return (
    <div className="w-full bg-white dark:bg-[#16162a] border border-gray-200/90 dark:border-gray-800 rounded-2xl shadow-xs mb-6 overflow-hidden">
      {/* Row 1: Main Category Bar — Elevated Segmented Primary Tabs + Pinned Visual Customizer */}
      <div className="bg-gray-100/85 dark:bg-white/[0.04] px-2.5 py-2 border-b border-gray-200/80 dark:border-gray-800">
        <HorizontalScrollTabs id="settings-cat-bar" className="py-0.5" activeTrigger={selectedCategory}>
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const isCatActive = selectedCategory === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => handleCategoryClick(cat.key)}
                className={`snap-start inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl text-[12px] sm:text-[13px] whitespace-nowrap transition-all duration-150 shrink-0 min-h-[40px] cursor-pointer touch-manipulation active:scale-[0.97] ${
                  isCatActive
                    ? 'bg-gray-900 dark:bg-white text-white dark:text-gray-900 font-extrabold shadow-sm ring-1 ring-black/10 dark:ring-white/20'
                    : 'text-gray-600 dark:text-gray-400 bg-transparent hover:bg-white/80 dark:hover:bg-white/10 hover:text-gray-900 dark:hover:text-white font-bold'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${isCatActive ? 'opacity-100' : 'opacity-70'}`} />
                <span>{cat.label}</span>
              </button>
            );
          })}

          <button
            id="tab-btn-customizer"
            type="button"
            onClick={() => handleTabClick(customizerTab)}
            className={`snap-start ml-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap transition-all shrink-0 min-h-[40px] border shadow-xs cursor-pointer touch-manipulation active:scale-[0.97] ${
              activeTab === 'customizer'
                ? 'bg-gradient-to-r from-[#e94560] to-orange-500 text-white border-transparent shadow-md'
                : 'bg-white dark:bg-[#1e1e36] hover:bg-orange-50/70 dark:hover:bg-white/10 text-[#e94560] dark:text-amber-400 border-[#e94560]/30'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-500 shrink-0" />
            <span>Customizer</span>
            <span className="text-[9px] uppercase tracking-wider font-extrabold px-1.5 py-0.5 rounded-full bg-[#e94560]/15 text-[#e94560] dark:text-white dark:bg-white/20">
              Visual
            </span>
          </button>
        </HorizontalScrollTabs>
      </div>

      {/* Row 2: Sub-Tabs — Lighter Secondary Soft-Tinted & Underlined Navigation */}
      <div className="px-2.5 py-2 bg-white dark:bg-[#16162a]">
        <HorizontalScrollTabs id="settings-tab-bar" className="py-0.5" activeTrigger={activeTab}>
          {visibleTabs.map((tab) => {
            const { id, label, icon: Icon } = tab;
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                id={`tab-btn-${id}`}
                type="button"
                onClick={() => handleTabClick(tab)}
                style={
                  isActive
                    ? {
                        backgroundColor: 'color-mix(in srgb, var(--color-primary, #e94560) 11%, transparent)',
                        color: 'var(--color-primary, #e94560)',
                        borderColor: 'color-mix(in srgb, var(--color-primary, #e94560) 32%, transparent)',
                      }
                    : undefined
                }
                className={`relative snap-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11.5px] sm:text-xs whitespace-nowrap transition-all duration-150 cursor-pointer touch-manipulation active:scale-[0.97] shrink-0 min-h-[36px] sm:min-h-[34px] border ${
                  isActive
                    ? 'font-extrabold shadow-2xs'
                    : 'font-semibold text-gray-500 dark:text-gray-400 bg-transparent border-transparent hover:bg-gray-100/80 dark:hover:bg-white/5 hover:text-gray-900 dark:hover:text-white'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 shrink-0 ${isActive ? 'opacity-100' : 'opacity-70'}`} />
                <span>{label}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: 'var(--color-primary, #e94560)' }}
                    className="absolute left-2.5 right-2.5 -bottom-[1px] h-[2.5px] rounded-full"
                  />
                )}
              </button>
            );
          })}
        </HorizontalScrollTabs>
      </div>
    </div>
  );
}
