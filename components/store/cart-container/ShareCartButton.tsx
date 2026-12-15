'use client';

import React from 'react';
import ShareLinkButton from '@/components/common/ShareLinkButton';
import type { SharedCartLine } from '@/lib/cart/share-token';

interface ShareCartButtonProps {
  /** Cart identities only (product / variant / modifiers / qty) — prices are re-read on open. */
  lines: SharedCartLine[];
  className?: string;
  /** Compact icon-only variant for the sticky checkout bar. */
  iconOnly?: boolean;
}

/**
 * "Share cart" — thin wrapper over the shared `ShareLinkButton`, pointing at
 * `/api/cart/share` (the single cart-link encoder).
 */
export default function ShareCartButton({ lines, className = '', iconOnly = false }: ShareCartButtonProps) {
  return (
    <ShareLinkButton
      endpoint="/api/cart/share"
      payload={{ lines }}
      disabled={lines.length === 0}
      label="Share Cart"
      iconOnly={iconOnly}
      shareTitle="My cart"
      shareText="Have a look at the items I picked"
      successMessage="Cart link copied — share it anywhere"
      errorMessage="Could not share the cart. Please try again."
      className={className}
    />
  );
}
