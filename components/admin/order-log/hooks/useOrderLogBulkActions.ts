'use client';

import React from 'react';
import { Order } from '@/lib/types';
import { useConfirm } from '@/components/admin/shared/AdminConfirmProvider';
import { createClient } from '@/lib/supabase/client';
import { updateOrderStatusSafe, deleteOrderSafe } from '@/lib/services/orders';
import { toast } from 'sonner';
import { invalidateOrdersCache } from '../ordersCache';
import { notifyAdminCountsChanged } from '@/lib/utils/adminCountsSync';
import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';

export function useOrderLogBulkActions(
  selectedOrderIds: string[],
  setSelectedOrderIds: (ids: string[]) => void,
  setOrders: React.Dispatch<React.SetStateAction<Order[]>>,
  setIsRefreshing: (refreshing: boolean) => void
) {
  const { confirm } = useConfirm();
  const { pendingKey, isBusy, run } = useSingleFlightAction();

  // Optimistic status update: update local state immediately, then write to DB in background.
  const optimisticUpdateStatus = async (ids: string[], newStatus: string, successMsg: string) => {
    // 1. Optimistically patch local state — zero perceived lag
    setOrders(prev => prev.map(o =>
      ids.includes(o.id) ? { ...o, status: newStatus as Order['status'] } : o
    ));
    setSelectedOrderIds([]);

    try {
      const supabase = createClient();
      // Fire all updates in parallel (no sequential loop)
      const updates = ids.map(async id => {
        const { data: currentOrder } = await supabase
          .from('orders')
          .select('status, status_logs')
          .eq('id', id)
          .single();
        const currentLogs = currentOrder?.status_logs || [];
        const newLog = {
          id: crypto.randomUUID(),
          type: 'status_change',
          message: `Order status updated to ${newStatus}`,
          notes: `Status changed from ${currentOrder?.status ?? 'unknown'} to ${newStatus}`,
          createdAt: new Date().toISOString(),
        };
        return supabase
          .from('orders')
          .update({ status: newStatus, status_logs: [...currentLogs, newLog] })
          .eq('id', id);
      });
      await Promise.all(updates);
      toast.success(successMsg);
      invalidateOrdersCache(); // Bust memory cache so next fetch reflects new data
      notifyAdminCountsChanged();
    } catch (err) {
      console.error(err);
      toast.error('Failed to update orders — please refresh');
    }
  };

  const handleBulkFulfil = async () => {
    if (selectedOrderIds.length === 0) return;
    await run('bulk-fulfil', async () => {
      await optimisticUpdateStatus(
        selectedOrderIds,
        'shipped',
        `Marked ${selectedOrderIds.length} order(s) as fulfilled`
      );
    });
  };

  const handleBulkUnfulfil = async () => {
    if (selectedOrderIds.length === 0) return;
    await run('bulk-unfulfil', async () => {
      await optimisticUpdateStatus(
        selectedOrderIds,
        'pending',
        `Marked ${selectedOrderIds.length} order(s) as unfulfilled`
      );
    });
  };

  const handleBulkCancel = async () => {
    if (selectedOrderIds.length === 0) return;
    await run('bulk-cancel', async () => {
      const confirmed = await confirm({
        title: 'Bulk Cancel Orders',
        message: `Are you sure you want to cancel these ${selectedOrderIds.length} orders?`,
        variant: 'warning',
        confirmText: 'Cancel Orders',
      });
      if (!confirmed) return;

      // Optimistic: update status locally
      setOrders(prev => prev.map(o =>
        selectedOrderIds.includes(o.id) ? { ...o, status: 'cancelled' as Order['status'] } : o
      ));
      setSelectedOrderIds([]);

      try {
        await Promise.all(selectedOrderIds.map(id => updateOrderStatusSafe(id, 'cancelled')));
        toast.success(`Cancelled ${selectedOrderIds.length} order(s)`);
        invalidateOrdersCache();
        notifyAdminCountsChanged();
      } catch (err) {
        console.error(err);
        toast.error('Some orders failed to cancel — please refresh');
      }
    });
  };

  const handleBulkDelete = async () => {
    if (selectedOrderIds.length === 0) return;
    await run('bulk-delete', async () => {
      const confirmed = await confirm({
        title: 'Bulk Delete Orders',
        message: `Are you sure you want to move ${selectedOrderIds.length} order(s) to trash?`,
        variant: 'danger',
        confirmText: 'Move to Trash',
      });
      if (!confirmed) return;

      // Optimistic: remove rows immediately — instant visual feedback
      setOrders(prev => prev.filter(o => !selectedOrderIds.includes(o.id)));
      setSelectedOrderIds([]);

      try {
        const results = await Promise.all(selectedOrderIds.map(id => deleteOrderSafe(id)));
        const failedCount = results.filter(r => !r?.success).length;
        invalidateOrdersCache();
        notifyAdminCountsChanged();
        if (failedCount > 0) {
          toast.error(`${failedCount} order(s) failed to trash — please refresh`);
        } else {
          toast.success(`Moved ${selectedOrderIds.length} order(s) to trash`);
        }
      } catch (err) {
        console.error(err);
        toast.error('Some orders failed to trash — please refresh');
      }
    });
  };

  return {
    pendingKey,
    isBusy,
    handleBulkFulfil,
    handleBulkUnfulfil,
    handleBulkCancel,
    handleBulkDelete,
  };
}
