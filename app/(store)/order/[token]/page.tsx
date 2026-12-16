import React from 'react';
import { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getOrderByToken } from '@/lib/services/orders';
import { getSettings } from '@/lib/services/settings';
import OrderResultCard from '@/components/store/OrderResultCard';
import StorePageHeader from '@/components/store/StorePageHeader';
import { getStorePageTitle } from '@/lib/utils/pageTitles';

// The token is the secret (like a receipt URL) — never index these pages.
export const metadata: Metadata = {
  title: 'Your Order',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ token: string }>;
}

export default async function OrderTokenPage({ params }: PageProps) {
  const { token } = await params;
  const [order, settings] = await Promise.all([
    getOrderByToken(token),
    getSettings(),
  ]);

  if (!order) notFound();

  const trackTitle = getStorePageTitle(settings, 'track');
  return (
    <div className="min-h-screen bg-white dark:bg-[#0f0f1b]">
      <StorePageHeader
        title={trackTitle}
        backHref={`/track-order`}
        backLabel="Track another order"
        breadcrumb={[
          { label: 'Home', href: '/' },
          { label: trackTitle, href: '/track-order' },
          { label: order.order_number || 'Order' },
        ]}
      />
      <div className="mx-auto max-w-2xl px-4 py-5 sm:py-8">
        <p className="mb-4 text-center text-[13px] text-gray-500 dark:text-gray-400">
          Bookmark this page to check your order status anytime.
        </p>

        <OrderResultCard order={order} currencySymbol={settings.currency_symbol || 'Rs.'} storeName={settings.store_name || undefined} />

        <p className="mt-4 text-center text-[12px] text-gray-400">
          Need help?{' '}
          <Link href="/track-order" className="font-bold text-[#EA580C] hover:underline">Track another order</Link>
        </p>
      </div>
    </div>
  );
}
