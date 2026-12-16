'use client';

import { useEffect, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  claimOrderNotification,
  ensureAudioUnlocked,
  isRealNewOrderPayload,
  OrderRealtimeCandidate,
  playOrderChime,
  verifyRealOrderExists,
} from '@/lib/utils/orderChime';

export function useOrderNotification() {
  const playedOrderIds = useRef<Set<string>>(new Set());
  const channelRef = useRef<RealtimeChannel | null>(null);

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      (window.location.pathname.startsWith('/admin/login') ||
        window.location.pathname.startsWith('/admin/forgot-password') ||
        window.location.pathname.startsWith('/admin/reset-password'))
    ) {
      return;
    }

    const supabase = createClient();
    ensureAudioUnlocked();

    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
    }

    let mounted = true;

    const init = async () => {
      // Seed the latest 200 order IDs via same-origin server endpoint so existing
      // orders never chime on reconnect and mobile networks never hit supabase.co QUIC blocks.
      try {
        const res = await fetch('/api/admin/counts?includeOrderIds=1', {
          cache: 'no-store',
          credentials: 'same-origin',
        });
        if (res.ok) {
          const body = await res.json();
          const ids: string[] = Array.isArray(body?.recentOrderIds) ? body.recentOrderIds : [];
          if (mounted) {
            ids.forEach((id) => playedOrderIds.current.add(id));
          }
        }
      } catch {}

      if (!mounted) return;

      const channel = supabase
        .channel('admin-new-orders')
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'orders' },
          async (payload) => {
            const candidate = (payload.new || null) as OrderRealtimeCandidate | null;
            const orderId = candidate?.id || undefined;
            const orderNumber = candidate?.order_number || undefined;

            if (!orderId || playedOrderIds.current.has(orderId)) return;
            if (!isRealNewOrderPayload(candidate)) return;

            // Claim cross-tab & cross-hook before async check to prevent duplicate rings
            if (!claimOrderNotification(orderId)) return;
            playedOrderIds.current.add(orderId);

            // Confirm the order still exists in DB (filters ephemeral test / rolled-back rows)
            const stillExists = await verifyRealOrderExists(supabase, orderId);
            if (!mounted || !stillExists) return;

            playOrderChime();

            if (
              typeof window !== 'undefined' &&
              'Notification' in window &&
              Notification.permission === 'granted'
            ) {
              try {
                const suffix = orderNumber ? ` #${orderNumber}` : '';
                const title = 'New Order';
                const opts: NotificationOptions & { renotify?: boolean } = {
                  body: `A new order has been received${suffix}`,
                  icon: '/icons/icon-192x192.png',
                  badge: '/icons/icon-192x192.png',
                  tag: `order-${orderId}`,
                  renotify: false,
                };
                if ('serviceWorker' in navigator) {
                  const reg = await navigator.serviceWorker.ready;
                  try {
                    await reg.showNotification(title, opts);
                  } catch {
                    new Notification(title, opts);
                  }
                } else {
                  new Notification(title, opts);
                }
              } catch {}
            }
          }
        )
        .subscribe();

      if (mounted) channelRef.current = channel;
    };

    init();

    return () => {
      mounted = false;
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, []);
}
