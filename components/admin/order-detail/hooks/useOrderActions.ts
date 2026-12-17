'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Order, StatusLogItem } from '@/lib/types';
import { updateOrderDetailsSafe, deleteOrderSafe, setPaymentStatusSafe, setFulfillmentStatusSafe } from '@/lib/services/orders';
import { useConfirm } from '@/components/admin/shared/AdminConfirmProvider';
import { toast } from 'sonner';
import { invalidateOrdersCache } from '@/components/admin/order-log/ordersCache';
import { notifyAdminCountsChanged } from '@/lib/utils/adminCountsSync';
import type { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';

type SingleFlightRun = ReturnType<typeof useSingleFlightAction>['run'];

export function useOrderActions(
  order: Order,
  setOrder: React.Dispatch<React.SetStateAction<Order>>,
  run: SingleFlightRun
) {
  const router = useRouter();
  const { confirm } = useConfirm();

  const [staffNoteInput, setStaffNoteInput] = useState(order.staff_notes || '');
  const [isEditingTracking, setIsEditingTracking] = useState(false);
  const [trackingNumber, setTrackingNumber] = useState(order.tracking_number || '');
  const [courierName, setCourierName] = useState(order.courier_name || '');
  const [trackingUrl, setTrackingUrl] = useState(order.tracking_url || '');

  useEffect(() => {
    setStaffNoteInput(order.staff_notes || '');
    setTrackingNumber(order.tracking_number || '');
    setCourierName(order.courier_name || '');
    setTrackingUrl(order.tracking_url || '');
    setIsEditingTracking(false);
    setEditingCommentId(null);
  }, [order.id, order.staff_notes, order.tracking_number, order.courier_name, order.tracking_url]);

  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');

  const handleStatusChange = async (newStatus: Order['status']) => {
    await run(`status:${newStatus}`, async () => {
      try {
        const newLog: StatusLogItem = {
          id: crypto.randomUUID(),
          type: 'status_change',
          message: `Order status updated to ${newStatus}`,
          notes: `Status changed from ${order.status} to ${newStatus}`,
          created_at: new Date().toISOString(),
        };
        const newLogs = [...(order.status_logs || []), newLog];
        const result = await updateOrderDetailsSafe(order.id, {
          status: newStatus,
          statusLogs: newLogs,
        });
        if (!result.success) throw new Error(result.error);
        setOrder(result.data);
        invalidateOrdersCache();
        notifyAdminCountsChanged();
        toast.success(`Order status updated to ${newStatus}`);
      } catch (error) {
        console.error(error);
        toast.error('Failed to update status');
      }
    });
  };

  const handleSetPayment = async (paymentStatus: 'unpaid' | 'paid' | 'refunded') => {
    await run(`payment:${paymentStatus}`, async () => {
      try {
        const result = await setPaymentStatusSafe(order.id, paymentStatus);
        if (!result.success) throw new Error(result.error);
        setOrder(result.data);
        invalidateOrdersCache();
        notifyAdminCountsChanged();
        toast.success(`Payment marked ${paymentStatus}`);
      } catch (error) {
        console.error(error);
        toast.error('Failed to update payment status');
      }
    });
  };

  const handleSetFulfillment = async (fulfillmentStatus: 'unfulfilled' | 'fulfilled') => {
    await run(`fulfillment:${fulfillmentStatus}`, async () => {
      try {
        const result = await setFulfillmentStatusSafe(order.id, fulfillmentStatus);
        if (!result.success) throw new Error(result.error);
        setOrder(result.data);
        invalidateOrdersCache();
        notifyAdminCountsChanged();
        toast.success(`Order marked ${fulfillmentStatus}`);
      } catch (error) {
        console.error(error);
        toast.error('Failed to update fulfillment status');
      }
    });
  };

  const handleMoveToTrash = async () => {
    await run('trash', async () => {
      const confirmed = await confirm({
        title: 'Move to Trash',
        message: 'Are you sure you want to move this order to trash?',
        variant: 'danger',
        confirmText: 'Move to Trash',
      });
      if (!confirmed) return;
      try {
        const result = await deleteOrderSafe(order.id);
        if (!result.success) throw new Error(result.error);
        invalidateOrdersCache();
        notifyAdminCountsChanged();
        toast.success('Order moved to trash');
        router.push('/admin/orders');
      } catch (error) {
        console.error(error);
        toast.error('Failed to delete order');
      }
    });
  };

  const handleCancelShipment = async () => {
    const tn = order.tracking_number;
    if (!tn) return;
    await run('cancel-shipment', async () => {
      const confirmed = await confirm({
        title: 'Cancel Shipment',
        message: `Are you sure you want to cancel shipment ${tn} on PostEx and revert order to Pending?`,
        variant: 'danger',
        confirmText: 'Cancel Shipment',
      });
      if (!confirmed) return;
      try {
        const res = await fetch('/api/courier/postex/cancel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: order.id }),
        });
        const data = await res.json();
        if (data.success) {
          const cancelLog: StatusLogItem = {
            id: Math.random().toString(36).substring(7),
            type: 'status_change',
            message: `Shipment cancelled with PostEx`,
            notes: `Tracking ${tn} cancelled, order reverted to Pending`,
            created_at: new Date().toISOString(),
          };
          const updatedLogs = [...(order.status_logs || []), cancelLog];
          const result = await updateOrderDetailsSafe(order.id, {
            status: 'pending',
            trackingNumber: '',
            courierName: '',
            trackingUrl: '',
            statusLogs: updatedLogs,
          });
          if (!result.success) throw new Error(result.error);
          setOrder(result.data);
          invalidateOrdersCache();
          notifyAdminCountsChanged();
          toast.success(`Shipment cancelled: ${data.message}`);
        } else {
          toast.error(data.error || 'Failed to cancel shipment');
        }
      } catch (err) {
        toast.error('Failed to cancel shipment');
      }
    });
  };

  const handleSaveStaffNote = async () => {
    if (!staffNoteInput.trim()) return;
    await run('comment-add', async () => {
      try {
        const newLog = {
          id: Math.random().toString(36).substring(7),
          type: 'staff_note' as const,
          message: 'Admin commented',
          notes: staffNoteInput,
          created_at: new Date().toISOString(),
        };
        const updatedLogs = [...(order.status_logs || []), newLog];

        const result = await updateOrderDetailsSafe(order.id, {
          statusLogs: updatedLogs,
          staffNotes: staffNoteInput,
        });

        if (!result.success) throw new Error(result.error);
        setOrder(result.data);
        invalidateOrdersCache();
        setStaffNoteInput('');
        toast.success('Comment added to timeline');
      } catch (error) {
        console.error(error);
        toast.error('Failed to add comment');
      }
    });
  };

  const handleUpdateTracking = async () => {
    await run('tracking-save', async () => {
      try {
        const result = await updateOrderDetailsSafe(order.id, {
          trackingNumber,
          courierName,
          trackingUrl,
        });
        if (!result.success) throw new Error(result.error);
        setOrder(result.data);
        invalidateOrdersCache();
        setIsEditingTracking(false);
        toast.success('Tracking details updated');
      } catch (error) {
        console.error(error);
        toast.error('Failed to update tracking');
      }
    });
  };

  const handleDeleteTimelineComment = async (logId: string) => {
    if (!order.status_logs) return;
    await run(`comment-delete:${logId}`, async () => {
      const confirmed = await confirm({
        title: 'Delete Comment',
        message: 'Delete this comment?',
        variant: 'danger',
        confirmText: 'Delete',
      });
      if (!confirmed) return;
      const newLogs = (order.status_logs || []).filter((l) => l.id !== logId);
      try {
        const result = await updateOrderDetailsSafe(order.id, { statusLogs: newLogs });
        if (!result.success) throw new Error(result.error);
        setOrder(result.data);
        toast.success('Comment deleted');
      } catch (e) {
        toast.error('Failed to delete comment');
      }
    });
  };

  const handleUpdateTimelineComment = async (logId: string) => {
    if (!order.status_logs) return;
    const newLogs = order.status_logs.map((l) =>
      l.id === logId ? { ...l, notes: editingCommentText } : l
    );
    await run(`comment-update:${logId}`, async () => {
      try {
        const result = await updateOrderDetailsSafe(order.id, { statusLogs: newLogs });
        if (!result.success) throw new Error(result.error);
        setOrder(result.data);
        setEditingCommentId(null);
        toast.success('Comment updated');
      } catch (e) {
        toast.error('Failed to update comment');
      }
    });
  };

  return {
    staffNoteInput,
    setStaffNoteInput,
    isEditingTracking,
    setIsEditingTracking,
    trackingNumber,
    setTrackingNumber,
    courierName,
    setCourierName,
    trackingUrl,
    setTrackingUrl,
    editingCommentId,
    setEditingCommentId,
    editingCommentText,
    setEditingCommentText,
    handleStatusChange,
    handleSetPayment,
    handleSetFulfillment,
    handleMoveToTrash,
    handleCancelShipment,
    handleSaveStaffNote,
    handleUpdateTracking,
    handleDeleteTimelineComment,
    handleUpdateTimelineComment,
  };
}
