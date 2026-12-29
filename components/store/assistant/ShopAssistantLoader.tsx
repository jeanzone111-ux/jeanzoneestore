'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { StoreSettings } from '@/lib/types';

const ShopAssistantWidget = dynamic(() => import('./ShopAssistantWidget'), {
  ssr: false,
  loading: () => null,
});

interface ShopAssistantLoaderProps {
  settings: StoreSettings;
}

/**
 * Zero-cost opt-in gate:
 * - When AI Assistant is OFF (default), loads 0KB of widget JS and adds 0ms to storefront.
 * - When ON, dynamically lazy-loads ShopAssistantWidget strictly client-side (ssr: false).
 */
export default function ShopAssistantLoader({ settings }: ShopAssistantLoaderProps) {
  if (settings?.assistant_config?.enabled !== true) {
    return null;
  }
  return <ShopAssistantWidget settings={settings} />;
}
