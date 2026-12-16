'use client';

import React, { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { User, Mail, Phone, LogOut, ShoppingBag, MapPin, Shield } from '@/components/common/Icons';
import { customerLogout } from '@/lib/services/customers';
import { Order } from '@/lib/types';
import { toast } from 'sonner';
import { Button } from '@/components/common/Button';
import { AccountOrdersList } from './account/AccountOrdersList';
import { AccountAddressTab } from './account/AccountAddressTab';
import { AccountSecurityCard } from './account/AccountSecurityCard';

interface AccountDashboardProps {
  profile: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
  };
  orders: Order[];
}

type AccountTab = 'orders' | 'address' | 'profile';

const TABS: { id: AccountTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'orders', label: 'Orders', icon: ShoppingBag },
  { id: 'address', label: 'Address', icon: MapPin },
  { id: 'profile', label: 'Profile', icon: Shield },
];

export default function AccountDashboard({ profile, orders }: AccountDashboardProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<AccountTab>('orders');
  const [isPending, startTransition] = useTransition();

  const handleLogout = () => {
    startTransition(async () => {
      const res = await customerLogout();
      if (res.success) {
        toast.success('Logged out successfully');
        window.dispatchEvent(new Event('customer-auth-changed'));
        router.push('/');
        router.refresh();
      } else {
        toast.error('Logout failed');
      }
    });
  };

  const initials = (profile.name || 'Customer')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#0f0f1b] pt-20 sm:pt-24 pb-16">
      {/* Compact app-like account header */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3 bg-white dark:bg-[#16162a] rounded-2xl border border-gray-100 dark:border-gray-800/80 px-4 py-3.5 shadow-sm">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary border border-primary/20 text-sm font-black">
            {initials || <User className="h-5 w-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base sm:text-lg font-black text-gray-900 dark:text-white leading-tight">
              {profile.name}
            </h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
              {profile.email && (
                <span className="inline-flex items-center gap-1 min-w-0">
                  <Mail className="h-3 w-3 shrink-0" />
                  <span className="truncate max-w-[180px] sm:max-w-none">{profile.email}</span>
                </span>
              )}
              {profile.phone && (
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-3 w-3 shrink-0" />
                  <span>{profile.phone}</span>
                </span>
              )}
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleLogout}
            isLoading={isPending}
            leftIcon={<LogOut className="h-4 w-4" />}
            className="shrink-0 !min-h-[40px] px-3 text-xs border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-red-50 dark:hover:bg-red-950/20 hover:text-red-600 dark:hover:text-red-400 hover:border-red-200"
          >
            <span className="hidden sm:inline">Logout</span>
          </Button>
        </div>

        {/* App-like segmented tabs: Orders | Address | Profile */}
        <div
          role="tablist"
          aria-label="Account sections"
          className="mt-4 grid grid-cols-3 gap-1 rounded-2xl bg-white dark:bg-[#16162a] border border-gray-100 dark:border-gray-800/80 p-1 shadow-sm"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`account-panel-${tab.id}`}
                id={`account-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-black transition-all duration-150 cursor-pointer active:scale-95 ${
                  selected
                    ? 'bg-[var(--btn-primary-bg,var(--color-primary))] text-[var(--btn-primary-text,#ffffff)] shadow-sm'
                    : 'text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{tab.label}</span>
                {tab.id === 'orders' && orders.length > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                      selected ? 'bg-white/20 text-current' : 'bg-gray-100 dark:bg-white/10 text-gray-600 dark:text-gray-300'
                    }`}
                  >
                    {orders.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-4" role="tabpanel" id={`account-panel-${activeTab}`} aria-labelledby={`account-tab-${activeTab}`}>
          {activeTab === 'orders' && <AccountOrdersList orders={orders} />}
          {activeTab === 'address' && <AccountAddressTab profile={profile} />}
          {activeTab === 'profile' && <AccountSecurityCard />}
        </div>
      </div>
    </div>
  );
}
