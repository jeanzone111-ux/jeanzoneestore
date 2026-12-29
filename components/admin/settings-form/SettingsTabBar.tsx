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
    <div className="w-full bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-800 rounded-2xl p-2 shadow-xs mb-6 space-y-1.5">
      {/* Row 1: 4 Clear Categories + Pinned Visual Customizer (with moving arrows + native touch swipe) */}
      <div className="pb-1 border-b border-gray-100 dark:border-gray-800">
        <HorizontalScrollTabs id="settings-cat-bar" className="py-0.5" activeTrigger={selectedCategory}>
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const isCatActive = selectedCategory === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => handleCategoryClick(cat.key)}
                className={`snap-start inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap transition-all shrink-0 min-h-[38px] cursor-pointer ${
                  isCatActive
                    ? 'bg-gray-900 dark:bg-white text-white dark:text-gray-900 shadow-xs'
                    : 'text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-white/5 hover:bg-gray-100 dark:hover:bg-white/10 hover:text-gray-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{cat.label}</span>
              </button>
            );
          })}

          <button
            id="tab-btn-customizer"
            type="button"
            onClick={() => handleTabClick(customizerTab)}
            className={`snap-start ml-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap transition-all shrink-0 min-h-[38px] border shadow-xs cursor-pointer ${
              activeTab === 'customizer'
                ? 'bg-gradient-to-r from-[#e94560] to-orange-500 text-white border-transparent shadow-md'
                : 'bg-gradient-to-r from-[#e94560]/10 via-purple-500/10 to-amber-500/15 hover:from-[#e94560]/20 hover:to-amber-500/25 text-[#e94560] dark:text-amber-400 border-[#e94560]/35'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-500 shrink-0" />
            <span>Customizer</span>
            <span className="text-[9px] uppercase tracking-wider font-extrabold px-1.5 py-0.5 rounded-full bg-[#e94560]/20 text-[#e94560] dark:text-white dark:bg-white/20">
              Visual
            </span>
          </button>
        </HorizontalScrollTabs>
      </div>

      {/* Row 2: Sub-tabs for Selected Category (with moving arrows + native mobile touch swipe) */}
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
              style={isActive ? { backgroundColor: 'var(--color-primary, #e94560)' } : undefined}
              className={`snap-start inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all duration-150 cursor-pointer shrink-0 min-h-[40px] sm:min-h-[36px] ${
                isActive
                  ? 'text-white shadow-xs font-black'
                  : 'text-gray-600 dark:text-gray-400 bg-gray-50/80 dark:bg-white/5 hover:bg-gray-100 dark:hover:bg-white/10 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </HorizontalScrollTabs>
    </div>
  );
}
