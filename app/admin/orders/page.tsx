import React from 'react';
import OrderLog from '@/components/admin/OrderLog';
import { getOrdersForLog, getFailedOrderAttempts } from '@/lib/services/orders';
import { getSettings } from '@/lib/services/settings';

export const revalidate = 0; // Dynamic server rendering

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ timeRange?: string; tab?: string }>;
}) {
  const sp = await searchParams;
  const [{ orders, totalCount, timeRange }, settings, failedAttempts] = await Promise.all([
    getOrdersForLog({ timeRange: sp?.timeRange, limit: 50, tab: 'all' }),
    getSettings(),
    getFailedOrderAttempts(),
  ]);

  return (
    <React.Suspense fallback={null}>
      <OrderLog
        initialOrders={orders}
        initialTotalRows={totalCount}
        initialDateFilter={timeRange}
        initialTab="all"
        settings={settings}
        initialFailedAttempts={failedAttempts}
      />
    </React.Suspense>
  );
}
