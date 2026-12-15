'use client';

import React from 'react';
import ShareLinkButton from '@/components/common/ShareLinkButton';

interface WishlistShareButtonProps {
  /** Product ids only — the shared page re-reads names/prices/stock from the DB. */
  ids: string[];
  className?: string;
  iconOnly?: boolean;
}

/** "Share wishlist" — thin wrapper over the shared `ShareLinkButton`. */
export default function WishlistShareButton({ ids, className = '', iconOnly = false }: WishlistShareButtonProps) {
  return (
    <ShareLinkButton
      endpoint="/api/wishlist/share"
      payload={{ ids }}
      disabled={ids.length === 0}
      label="Share Wishlist"
      iconOnly={iconOnly}
      shareTitle="My wishlist"
      shareText="These are the pieces I saved — have a look"
      successMessage="Wishlist link copied — share it anywhere"
      errorMessage="Could not share the wishlist. Please try again."
      className={className}
    />
  );
}
