'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';

interface RestoreResponse {
  success?: boolean;
  ids?: string[];
  skipped?: number;
  itemCount?: number;
  error?: string;
}

const WISHLIST_KEY = 'wishlist';

function readWishlist(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(WISHLIST_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function writeWishlist(ids: string[]) {
  try {
    localStorage.setItem(WISHLIST_KEY, JSON.stringify(ids));
    window.dispatchEvent(new Event('wishlist-updated'));
  } catch {
    // Storage can be unavailable (private mode) — nothing to persist.
  }
}

/**
 * Shared-wishlist links: `/wishlist?share=<token>`.
 *
 * A wishlist is additive, so restored items are **merged** (never replaced) —
 * unlike the cart, nothing of the visitor's own list can be lost. Only products
 * that are still sellable are merged; the rest are reported once. The token is
 * stripped from the URL afterwards so refreshes don't re-apply it.
 */
export function useSharedWishlistRestore() {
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
        router.replace('/wishlist', { scroll: false });
      } catch {
        // Navigation is best-effort — the wishlist is already correct.
      }
    };

    (async () => {
      try {
        const res = await fetch(`/api/wishlist/restore?token=${encodeURIComponent(token)}`, {
          cache: 'no-store',
        });
        const data = (await res.json()) as RestoreResponse;
        if (cancelled) return;

        const incoming = Array.isArray(data.ids) ? data.ids : [];
        if (!res.ok || incoming.length === 0) {
          toast.error(data.error || 'This wishlist link has no available items any more');
          cleanUrl();
          return;
        }

        const current = readWishlist();
        const merged = Array.from(new Set([...current, ...incoming]));
        const added = merged.length - current.length;
        writeWishlist(merged);

        if (added > 0) {
          toast.success(
            `${added} item${added === 1 ? '' : 's'} added to your wishlist`
          );
        } else {
          toast.success('Those items are already in your wishlist');
        }

        if (data.skipped) {
          toast.warning(
            `${data.skipped} item${data.skipped === 1 ? '' : 's'} no longer available`,
            { duration: 6000 }
          );
        }

        cleanUrl();
      } catch {
        if (!cancelled) toast.error('Could not load the shared wishlist. Please try again.');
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
