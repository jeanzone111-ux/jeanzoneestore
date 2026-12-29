'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { StoreSettings } from '@/lib/types';
import { updateSettingsSafe } from '@/lib/services/settings/mutations';
import { getCategories } from '@/lib/services/categories';
import { getProductsPickerAdminAction } from '@/lib/services/products/actions';
import { getShippingMethods } from '@/lib/services/shipping';
import { getPaymentMethods } from '@/lib/services/paymentMethods';
import { getCoupons } from '@/lib/services/coupons';
import { useAdminTab } from '@/lib/hooks/useAdminTab';
import { toast } from 'sonner';
import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';
import { extractErrorMessage } from '@/lib/utils/dbErrorHandler';
import { cleanWhatsAppPhone } from '@/lib/utils/whatsapp';
import { TabId } from '../index';

import { useSettingsShippingPayment } from './useSettingsShippingPayment';
import { useSettingsCoupons } from './useSettingsCoupons';
import { useSettingsNavigation } from './useSettingsNavigation';
import { useSettingsSocialFeed } from './useSettingsSocialFeed';
import { useSettingsMediaUploads } from './useSettingsMediaUploads';
import { useSettingsAIAndEmails } from './useSettingsAIAndEmails';
import { useSettingsHeaderFooter } from './useSettingsHeaderFooter';
import { useSettingsPopupsAndPixels } from './useSettingsPopupsAndPixels';
import { useSettingsTrustAndProducts } from './useSettingsTrustAndProducts';
import { buildSettingsPayload } from './buildSettingsPayload';

interface UseSettingsFormStateProps {
  initialSettings: StoreSettings;
}

export function useSettingsFormState({ initialSettings }: UseSettingsFormStateProps) {
  const router = useRouter();

  // Sub-hooks
  const shippingPayment = useSettingsShippingPayment();
  const couponsHook = useSettingsCoupons();
  const navigation = useSettingsNavigation({ initialNavigationMenu: initialSettings.navigation_menu ?? [] });
  const socialFeed = useSettingsSocialFeed({
    initialItems: Array.isArray(initialSettings.social_feeds_items)
      ? initialSettings.social_feeds_items
      : typeof initialSettings.social_feeds_items === 'string'
      ? JSON.parse(initialSettings.social_feeds_items)
      : [],
  });
  const mediaUploads = useSettingsMediaUploads({
    initialLogoUrl: initialSettings.logo_url || '',
    initialFaviconUrl: initialSettings.favicon_url || '',
    initialBannerUrl: initialSettings.banner_url || '',
    initialExitIntentImageUrl: initialSettings.exit_intent_image_url || '',
  });
  const aiEmails = useSettingsAIAndEmails({ initialSettings });
  const headerFooter = useSettingsHeaderFooter({ initialSettings });
  const popupsPixels = useSettingsPopupsAndPixels({ initialSettings });
  const trustProducts = useSettingsTrustAndProducts({ initialSettings });

  // Core General States
  const [storeName, setStoreName] = useState(initialSettings.store_name);
  const [storeUrl, setStoreUrl] = useState(initialSettings.store_url || '');
  const [whatsappNumber, setWhatsappNumber] = useState(initialSettings.whatsapp_number);
  const [currency, setCurrency] = useState(initialSettings.currency);
  const [currencySymbol, setCurrencySymbol] = useState(initialSettings.currency_symbol);
  const [orderPrefix, setOrderPrefix] = useState(initialSettings.order_prefix);
  const [nextOrderSequence, setNextOrderSequence] = useState(initialSettings.next_order_sequence ?? 1);
  const [nextOrderSequenceDirty, setNextOrderSequenceDirty] = useState(false);
  const [logoWidth, setLogoWidth] = useState(initialSettings.logo_width ?? 120);
  const [tagline, setTagline] = useState(initialSettings.tagline || '');
  const [address, setAddress] = useState(initialSettings.address || '');

  const [showStock, setShowStock] = useState(initialSettings.show_stock);
  const [showComparePrice, setShowComparePrice] = useState(initialSettings.show_compare_price);
  const [enableSearch, setEnableSearch] = useState(initialSettings.enable_search);
  const [enableCategoryFilter, setEnableCategoryFilter] = useState(initialSettings.enable_category_filter);
  const [popularSearches, setPopularSearches] = useState(
    initialSettings.popular_searches ?? 'Co-ord Sets, Sonic, Graphic Tee, T-shirt, Kids'
  );

  const [whatsappGreeting, setWhatsappGreeting] = useState(initialSettings.whatsapp_greeting);
  const [whatsappFooter, setWhatsappFooter] = useState(initialSettings.whatsapp_footer);
  const [enableWhatsappRedirect, setEnableWhatsappRedirect] = useState(initialSettings.enable_whatsapp_redirect ?? true);

  // Footer & Social States
  const [footerText, setFooterText] = useState(initialSettings.footer_text || '');
  const [socialFacebook, setSocialFacebook] = useState(initialSettings.social_facebook || '');
  const [socialInstagram, setSocialInstagram] = useState(initialSettings.social_instagram || '');
  const [socialWhatsapp, setSocialWhatsapp] = useState(initialSettings.social_whatsapp || '');
  const [socialYoutube, setSocialYoutube] = useState(initialSettings.social_youtube || '');
  const { pendingKey, isBusy, isPending, run } = useSingleFlightAction();
  const isSubmitting = isPending('settings-save');
  const isPurging = isPending('purge-cache');

  const [loadingLists, setLoadingLists] = useState(true);

  useEffect(() => {
    async function loadLists() {
      try {
        const [shipList, payList, catList, prodList, couponList] = await Promise.all([
          getShippingMethods(),
          getPaymentMethods(),
          getCategories(),
          getProductsPickerAdminAction(),
          getCoupons(),
        ]);
        shippingPayment.setShippingMethods(shipList);
        shippingPayment.setPaymentMethods(payList);
        navigation.setCategoriesList(catList || []);
        navigation.setProductsList(prodList || []);
        couponsHook.setCoupons(couponList || []);
      } catch (err) {
        console.error('Failed to load settings lists:', err);
        toast.error('Failed to load shipping, payment, categories, products, or coupons lists');
      } finally {
        setLoadingLists(false);
        couponsHook.setLoadingCoupons(false);
      }
    }
    loadLists();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeName.trim()) return toast.error('Store Name is required');
    if (!whatsappNumber.trim()) return toast.error('WhatsApp Number is required');

    const cleanPhone = cleanWhatsAppPhone(whatsappNumber);

    await run('settings-save', async () => {
    try {
      const payload = buildSettingsPayload({
        storeName,
        storeUrl,
        orderPrefix,
        nextOrderSequenceDirty,
        nextOrderSequence,
        cleanPhone,
        currency,
        currencySymbol,
        logoUrl: mediaUploads.logoUrl,
        logoWidth: Number(logoWidth),
        bannerUrl: mediaUploads.bannerUrl,
        faviconUrl: mediaUploads.faviconUrl,
        tagline,
        address,
        showStock,
        showComparePrice,
        enableSearch,
        enableCategoryFilter,
        whatsappGreeting,
        whatsappFooter,
        enableWhatsappRedirect,
        popularSearches,
        footerText,
        socialFacebook,
        socialInstagram,
        socialWhatsapp,
        socialYoutube,
        trustProducts,
        headerFooter,
        navigation,
        popupsPixels,
        mediaUploads,
        socialFeed,
        aiEmails,
      });

      // Auto-commit any open inline Shipping / Payment method edits so clicking "Save Settings" never drops QR/account changes
      if (shippingPayment.editingPayId) {
        await shippingPayment.handleSavePaymentEdit(shippingPayment.editingPayId);
      }
      if (shippingPayment.editingShipId) {
        await shippingPayment.handleSaveShippingEdit(shippingPayment.editingShipId);
      }

      const result = await updateSettingsSafe(payload);
      if (result && 'error' in result) {
        toast.error(`Save failed: ${extractErrorMessage(result.error, 'Failed to save settings')}`);
        return;
      }
      toast.success('Settings saved successfully!');
      setNextOrderSequenceDirty(false);
      router.refresh();
    } catch (err: unknown) {
      console.error(err);
      toast.error(`Save failed: ${extractErrorMessage(err, 'Unknown error')}`);
    }
    });
  };

  const handlePurgeCache = async () => {
    await run('purge-cache', async () => {
      try {
        const res = await fetch('/api/revalidate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tag: 'settings' }),
        });
        if (res.ok) {
          toast.success('Cache purged successfully!');
          router.refresh();
        } else {
          toast.error('Failed to purge cache');
        }
      } catch {
        toast.error('Error purging cache');
      }
    });
  };

  const [activeTab, setActiveTab] = useAdminTab<TabId>('general');

  return {
    activeTab,
    setActiveTab,
    isSubmitting,
    isPurging,
    handlePurgeCache,
    loadingLists,
    storeName,
    setStoreName,
    storeUrl,
    setStoreUrl,
    whatsappNumber,
    setWhatsappNumber,
    currency,
    setCurrency,
    currencySymbol,
    setCurrencySymbol,
    orderPrefix,
    setOrderPrefix,
    nextOrderSequence,
    setNextOrderSequence,
    setNextOrderSequenceDirty,
    logoWidth,
    setLogoWidth,
    tagline,
    setTagline,
    address,
    setAddress,
    showStock,
    setShowStock,
    showComparePrice,
    setShowComparePrice,
    enableSearch,
    setEnableSearch,
    enableCategoryFilter,
    setEnableCategoryFilter,
    popularSearches,
    setPopularSearches,
    whatsappGreeting,
    setWhatsappGreeting,
    whatsappFooter,
    setWhatsappFooter,
    enableWhatsappRedirect,
    setEnableWhatsappRedirect,
    footerText,
    setFooterText,
    socialFacebook,
    setSocialFacebook,
    socialInstagram,
    setSocialInstagram,
    socialWhatsapp,
    setSocialWhatsapp,
    socialYoutube,
    setSocialYoutube,
    // Trust and Products states
    ...trustProducts,
    // Shipping Payment states
    ...shippingPayment,
    // Coupons states
    ...couponsHook,
    // Navigation states
    ...navigation,
    // Social feed states
    ...socialFeed,
    // Media upload states
    ...mediaUploads,
    // AI and Emails states
    ...aiEmails,
    // Header Footer states
    ...headerFooter,
    // Popups Pixels states
    ...popupsPixels,
    initialSettings,
    handleSubmit,
    handleRemoveImage: mediaUploads.handleRemoveImage,
    pendingKey,
    isBusy,
    isPending,
    shippingPendingKey: shippingPayment.pendingKey,
    shippingIsBusy: shippingPayment.isBusy,
    shippingIsPending: shippingPayment.isPending,
    couponPendingKey: couponsHook.pendingKey,
    couponIsBusy: couponsHook.isBusy,
    couponIsPending: couponsHook.isPending,
  };
}
