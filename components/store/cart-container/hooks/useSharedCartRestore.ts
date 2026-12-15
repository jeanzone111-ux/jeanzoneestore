'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { useCartStore } from '@/lib/store/cartStore';
import type { CartItem } from '@/lib/types';

interface RestoreResponse {
  success?: boolean;
  items?: CartItem[];
  skipped?: Array<{ name: string; reason: 'unavailable' | 'out_of_stock' }>;
  itemCount?: number;
  error?: string;
}

/**
 * Shared-cart links: `/cart?share=<token>`.
 *
 * Opening the link rebuilds the cart from the LIVE catalog (server re-reads
 * price + stock). An empty cart is filled straight away; if the visitor already
 * has items we ask before replacing them, so a shared link can never silently
 * wipe someone's own cart. The token is stripped from the URL afterwards.
 */
export function useSharedCartRestore() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('share') || '';
  const handledRef = useRef<string | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  useEffect(() => {
    if (!token || handledRef.current === token) return;
    handledRef.current = token;
    setIsRestoring(true);

    let cancelled = false;

    const cleanUrl = () => {
      try {
        router.replace('/cart', { scroll: false });
      } catch {
        // Navigation is best-effort — the cart is already correct.
      }
    };

    (async () => {
      try {
        const res = await fetch(`/api/cart/restore?token=${encodeURIComponent(token)}`, {
          cache: 'no-store',
        });
        const data = (await res.json()) as RestoreResponse;
        if (cancelled) return;

        const restored = Array.isArray(data.items) ? data.items : [];
        if (!res.ok || restored.length === 0) {
          toast.error(data.error || 'This cart link has no available items any more');
          cleanUrl();
          return;
        }

        const count = data.itemCount ?? restored.reduce((sum, i) => sum + i.quantity, 0);
        const skipped = data.skipped ?? [];
        const replaceItems = useCartStore.getState().replaceItems;

        if (useCartStore.getState().items.length === 0) {
          replaceItems(restored);
          toast.success(`Shared cart loaded — ${count} item${count === 1 ? '' : 's'}`);
        } else {
          toast(`Shared cart has ${count} item${count === 1 ? '' : 's'}`, {
            description: 'Replace your current cart with it?',
            duration: 12_000,
            action: {
              label: 'Replace',
              onClick: () => {
                useCartStore.getState().replaceItems(restored);
                toast.success('Shared cart loaded');
              },
            },
          });
        }

        if (skipped.length > 0) {
          const outOfStock = skipped.filter((s) => s.reason === 'out_of_stock').map((s) => s.name);
          toast.warning(
            outOfStock.length > 0
              ? `Sold out: ${outOfStock.slice(0, 3).join(', ')}${outOfStock.length > 3 ? '…' : ''}`
              : `${skipped.length} item${skipped.length === 1 ? '' : 's'} no longer available`,
            { duration: 7000 }
          );
        }

        cleanUrl();
      } catch {
        if (!cancelled) toast.error('Could not load the shared cart. Please try again.');
      } finally {
        if (!cancelled) setIsRestoring(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [token, router]);

  return { isRestoring };
}
