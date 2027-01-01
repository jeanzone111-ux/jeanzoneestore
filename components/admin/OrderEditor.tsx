'use client';

import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Product, CartItem, ProductVariant, StoreSettings, Order, StatusLogItem } from '@/lib/types';
import { Package, Check, ArrowLeft } from '@/components/common/Icons';
import { updateOrderDetailsSafe } from '@/lib/services/orders';
import { getShippingMethods } from '@/lib/services/shipping';
import { toast } from 'sonner';
import { OrderItemCard, OrderProductSearch, OrderFinancialSummary } from './order-editor';
import type { CustomProductDraft } from './order-editor/OrderProductSearch';
import ImagePreviewModal from '@/components/admin/ImagePreviewModal';

type EditableOrderItem = CartItem & {
  _isNew?: boolean;
  _isCustom?: boolean;
  _adjustMode?: 'discount' | 'extra';
};

interface OrderEditorProps {
  order: Order;
  settings: StoreSettings;
  products: Product[];
  onSave: (updatedOrder: Order) => void;
  onCancel: () => void;
}

export default function OrderEditor({ order: initialOrder, settings, products, onSave, onCancel }: OrderEditorProps) {
  const [items, setItems] = useState<EditableOrderItem[]>(initialOrder.items || []);
  const initRawDiscount = Number(initialOrder.discount_amount || 0);
  const [discountAmount, setDiscountAmount] = useState<number>(initRawDiscount > 0 ? initRawDiscount : 0);
  const [extraAmount, setExtraAmount] = useState<number>(initRawDiscount < 0 ? Math.abs(initRawDiscount) : 0);
  const [shippingAmount, setShippingAmount] = useState<number>(initialOrder.shipping_amount || 0);
  const [discountCode, setDiscountCode] = useState<string>(initialOrder.discount_code || '');
  
  const [discountType, setDiscountType] = useState<'fixed' | 'percentage'>('fixed');
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  
  const [searchQuery, setSearchQuery] = useState('');
  const { isBusy: isSaving, run: runOrderSave } = useSingleFlightAction();
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  // Free shipping threshold & standard shipping cost auto-calculation
  const freeShippingThreshold = Number(settings?.free_shipping_threshold) || 0;
  const isManualShippingRef = useRef(false);
  const prevSubtotalRef = useRef<number | null>(null);

  const [standardShippingCost, setStandardShippingCost] = useState<number>(() => {
    if (initialOrder.shipping_amount && initialOrder.shipping_amount > 0) {
      return initialOrder.shipping_amount;
    }
    return 250;
  });

  useEffect(() => {
    getShippingMethods(true).then((methods) => {
      if (methods && methods.length > 0) {
        const active = methods[0];
        if (active && typeof active.cost === 'number' && active.cost > 0) {
          setStandardShippingCost(active.cost);
        }
      }
    }).catch(() => {});
  }, []);

  // Financials (includes per-item - Discount and + Extra Amount!)
  const subtotal = useMemo(() => {
    return items.reduce((sum, item) => {
      const lineTotal = typeof item.total === 'number' ? item.total : (item.unit_price * item.quantity);
      return sum + lineTotal;
    }, 0);
  }, [items]);

  // Automatically recalculate delivery charges based on free shipping limit
  useEffect(() => {
    if (freeShippingThreshold <= 0) return;
    const prevSub = prevSubtotalRef.current;
    prevSubtotalRef.current = subtotal;

    // Subtotal >= threshold -> Free delivery
    if (subtotal >= freeShippingThreshold) {
      if (shippingAmount > 0) {
        setShippingAmount(0);
      }
    } else {
      // Subtotal < threshold:
      // If shipping is 0 (was free) or subtotal dropped below threshold, restore standard DC
      if (shippingAmount === 0 || (prevSub !== null && prevSub >= freeShippingThreshold)) {
        if (!isManualShippingRef.current || shippingAmount === 0) {
          const dc = standardShippingCost > 0 ? standardShippingCost : 250;
          setShippingAmount(dc);
        }
      }
    }
  }, [subtotal, freeShippingThreshold, shippingAmount, standardShippingCost]);

  const effectiveDiscountAmount = useMemo(() => {
    return discountType === 'percentage'
      ? (subtotal * discountPercent / 100)
      : discountAmount;
  }, [discountType, discountPercent, discountAmount, subtotal]);

  const netDiscountAmount = useMemo(() => {
    return effectiveDiscountAmount - extraAmount;
  }, [effectiveDiscountAmount, extraAmount]);

  const total = useMemo(() => {
    return Math.max(0, subtotal + shippingAmount + extraAmount - effectiveDiscountAmount);
  }, [subtotal, shippingAmount, extraAmount, effectiveDiscountAmount]);

  const updateItemTotal = (item: EditableOrderItem) => {
    const baseTotal = item.unit_price * item.quantity;
    const rawMag = Math.abs(item.discount_value || 0);
    const mag = item.discount_type === 'percent' ? (baseTotal * rawMag / 100) : rawMag;
    const mode = item._adjustMode || ((item.discount_amount || 0) < 0 ? 'extra' : 'discount');
    item._adjustMode = mode;
    item.discount_amount = mode === 'extra' ? -mag : mag;
    item.total = Math.max(0, baseTotal - item.discount_amount);
  };

  const handleItemDiscountChange = (
    idx: number,
    type: 'fixed' | 'percent',
    value: number,
    mode: 'discount' | 'extra' = 'discount'
  ) => {
    const newItems = [...items];
    newItems[idx].discount_type = type;
    newItems[idx].discount_value = Math.max(0, value);
    newItems[idx]._adjustMode = mode;
    updateItemTotal(newItems[idx]);
    setItems(newItems);
  };

  const handleAddCustomProduct = (draft: CustomProductDraft) => {
    const nowIso = new Date().toISOString();
    const customId = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const hasVarInfo = Boolean(draft.size || draft.color || draft.material || draft.custom_value);
    const customVariant: ProductVariant | undefined = hasVarInfo
      ? {
          id: `${customId}-var`,
          product_id: customId,
          size: draft.size || undefined,
          color: draft.color || undefined,
          color_hex: draft.color_hex || undefined,
          material: draft.material || undefined,
          custom_option: draft.custom_option || undefined,
          custom_value: draft.custom_value || undefined,
          sku: draft.sku || undefined,
          price: draft.price,
          stock: 999,
          active: true,
          sort_order: 0,
        }
      : undefined;

    const customProd: Product = {
      id: customId,
      name: draft.name,
      slug: '',
      description: 'Custom manual order item',
      price: draft.price,
      images: [],
      category_id: '',
      stock: 999,
      is_active: true,
      is_featured: false,
      enable_swatches: false,
      show_swatches_on_archive: false,
      has_variants: false,
      variants: customVariant ? [customVariant] : [],
      modifiers: [],
      tags: ['custom'],
      is_service: true,
      sku: draft.sku || undefined,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const newItem: EditableOrderItem = {
      id: Math.random().toString(36).substring(7),
      product: customProd,
      selected_variant: customVariant,
      selected_modifiers: [],
      quantity: draft.quantity,
      unit_price: draft.price,
      total: draft.price * draft.quantity,
      _isNew: true,
      _isCustom: true,
    };
    setItems((prev) => [...prev, newItem]);
  };

  const handleQuantityChange = (idx: number, qty: number) => {
    const newItems = [...items];
    if (qty < 1) {
      newItems.splice(idx, 1);
    } else {
      newItems[idx].quantity = qty;
      updateItemTotal(newItems[idx]);
    }
    setItems(newItems);
  };

  const handleRemoveItem = (idx: number) => {
    const newItems = [...items];
    newItems.splice(idx, 1);
    setItems(newItems);
  };

  const handleAddProduct = (product: Product, variant?: ProductVariant) => {
    const defaultVariant = variant || (product.has_variants && product.variants?.length > 0 ? product.variants[0] : undefined);
    const unitPrice = defaultVariant?.price || product.price || 0;
    
    const existingIdx = items.findIndex(item => 
      item.product.id === product.id && 
      item.selected_variant?.id === defaultVariant?.id
    );

    if (existingIdx >= 0) {
      handleQuantityChange(existingIdx, items[existingIdx].quantity + 1);
    } else {
      const newItem: CartItem & { _isNew?: boolean } = {
        id: Math.random().toString(36).substring(7),
        product,
        selected_variant: defaultVariant,
        selected_modifiers: [],
        quantity: 1,
        unit_price: unitPrice,
        total: unitPrice,
        _isNew: true
      };
      updateItemTotal(newItem);
      setItems([...items, newItem]);
    }
    setSearchQuery('');
  };

  const handleSelectOption = (idx: number, type: 'color' | 'size' | 'material' | 'customValue', value: string) => {
    const item = items[idx];
    const catalogProd = products.find(p => p.id === item.product.id);
    const activeVariants = (catalogProd?.variants?.length ? catalogProd.variants : item.product.variants) || [];
    
    const colors = Array.from(new Set(activeVariants.map(v => v.color).filter(Boolean))) as string[];
    const sizes = Array.from(new Set(activeVariants.map(v => v.size).filter(Boolean))) as string[];
    const materials = Array.from(new Set(activeVariants.map(v => v.material).filter(Boolean))) as string[];
    const customValues = Array.from(new Set(activeVariants.map(v => v.custom_value).filter(Boolean))) as string[];

    const currentColor = type === 'color' ? value : item.selected_variant?.color;
    const currentSize = type === 'size' ? value : item.selected_variant?.size;
    const currentMaterial = type === 'material' ? value : item.selected_variant?.material;
    const currentCustomValue = type === 'customValue' ? value : item.selected_variant?.custom_value;

    let match = activeVariants.find(v => {
      const colorMatch = !colors.length || v.color === currentColor;
      const sizeMatch = !sizes.length || v.size === currentSize;
      const materialMatch = !materials.length || v.material === currentMaterial;
      const customMatch = !customValues.length || v.custom_value === currentCustomValue;
      return colorMatch && sizeMatch && materialMatch && customMatch;
    });

    if (!match) {
      match = activeVariants.find(v => {
        if (type === 'color') return v.color === value;
        if (type === 'size') return v.size === value;
        if (type === 'material') return v.material === value;
        if (type === 'customValue') return v.custom_value === value;
        return false;
      });
    }

    if (match) {
      const newItems = [...items];
      newItems[idx].selected_variant = match;
      newItems[idx].unit_price = match.price || newItems[idx].product.price || 0;
      updateItemTotal(newItems[idx]);
      setItems(newItems);
    }
  };

  const handleSave = async () => {
    await runOrderSave('save-order', async () => {
    try {

      const newLogs: StatusLogItem[] = [];
      const now = new Date().toISOString();

      const addedItems = items.filter(i => i._isNew);
      if (addedItems.length > 0) {
        newLogs.push({
          id: Math.random().toString(36).substring(7),
          type: 'status_change',
          message: 'Items added to order',
          notes: addedItems.map(i => `+ ${i.product.name} (x${i.quantity})`).join('\n'),
          created_at: now
        });
      }

      const removedItems = (initialOrder.items || []).filter(oi => 
        !items.some(i => i.id === oi.id)
      );
      if (removedItems.length > 0) {
        newLogs.push({
          id: Math.random().toString(36).substring(7),
          type: 'status_change',
          message: 'Items removed from order',
          notes: removedItems.map(i => `- ${i.product.name} (x${i.quantity})`).join('\n'),
          created_at: now
        });
      }

      const modifiedItems = items.filter(i => !i._isNew);
      const qtyChanges: string[] = [];
      modifiedItems.forEach(i => {
        const orig = (initialOrder.items || []).find(oi => oi.id === i.id);
        if (orig && orig.quantity !== i.quantity) {
          qtyChanges.push(`~ ${i.product.name}: qty changed from ${orig.quantity} to ${i.quantity}`);
        }
      });
      if (qtyChanges.length > 0) {
        newLogs.push({
          id: Math.random().toString(36).substring(7),
          type: 'status_change',
          message: 'Item quantities updated',
          notes: qtyChanges.join('\n'),
          created_at: now
        });
      }

      if (shippingAmount !== (initialOrder.shipping_amount || 0)) {
        newLogs.push({
          id: Math.random().toString(36).substring(7),
          type: 'status_change',
          message: 'Delivery charges updated',
          notes: `Delivery charges changed from Rs. ${initialOrder.shipping_amount || 0} to Rs. ${shippingAmount}`,
          created_at: now
        });
      }

      if (extraAmount !== (initRawDiscount < 0 ? Math.abs(initRawDiscount) : 0)) {
        newLogs.push({
          id: Math.random().toString(36).substring(7),
          type: 'status_change',
          message: 'Extra amount adjustment updated',
          notes: `Overall extra amount set to +Rs. ${extraAmount}`,
          created_at: now
        });
      }

      const updatedLogs = [...(initialOrder.status_logs || []), ...newLogs];

      const cleanItems = items.map(i => {
        const { _isNew, _isCustom, _adjustMode, ...rest } = i;
        if (_isNew) {
          return { ...rest, added_later: true };
        }
        return rest;
      });

      const result = await updateOrderDetailsSafe(initialOrder.id, {
        items: cleanItems,
        subtotal,
        total,
        discountAmount: netDiscountAmount,
        shippingAmount,
        discountCode,
        statusLogs: updatedLogs
      });
      if (!result.success) throw new Error(result.error);
      const updated = result.data;
      toast.success('Order updated successfully');
      onSave(updated);
    } catch (error) {
      console.error(error);
      toast.error('Failed to update order');
    }
    });
  };

  return (
    <div className="flex flex-col gap-3 sm:gap-4 w-full">
      {/* Sticky Native Header - Executive Shopify Polaris Style */}
      <div className="sticky top-0 z-30 bg-slate-50 dark:bg-[#0c0c16] -mt-3 sm:-mt-4 pt-3 sm:pt-4 pb-2.5 border-b border-gray-200 dark:border-white/10 -mx-3 sm:-mx-4 md:-mx-5 px-3 sm:px-4 md:px-5 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <button 
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="p-1 -ml-1 text-gray-500 hover:text-gray-900 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors cursor-pointer shrink-0"
            title="Back to order detail"
            aria-label="Back to order detail"
          >
            <ArrowLeft className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
          </button>
          <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-md sm:rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Package className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </div>
          <h2 className="text-sm sm:text-base font-black text-gray-900 dark:text-white truncate">
            Edit Order {initialOrder.order_number ? `· ${initialOrder.order_number}` : ''}
          </h2>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button 
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="px-2.5 sm:px-3 h-7 sm:h-8 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-bold hover:bg-white dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button 
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="px-3 sm:px-4 h-7 sm:h-8 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-2xs transition-colors flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            {isSaving ? (
              <span className="w-3.5 h-3.5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
            ) : (
              <Check className="w-3.5 h-3.5 stroke-[3]" />
            )}
            <span>Save</span>
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-[#16162a] rounded-xl sm:rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm p-3.5 sm:p-5 space-y-5 sm:space-y-6">
        {/* Items List */}
        <div className="space-y-3">
          {items.map((item, idx) => {
            const catalogProd = products.find(p => p.id === item.product.id);
            const hydratedItem =
              catalogProd && (!item.product.variants || item.product.variants.length === 0)
                ? { ...item, product: { ...item.product, variants: catalogProd.variants } }
                : item;
            return (
              <OrderItemCard
                key={item.id || `${item.product.id}-${idx}`}
                item={hydratedItem}
                idx={idx}
                settings={settings}
                onItemDiscountChange={handleItemDiscountChange}
                onQuantityChange={handleQuantityChange}
                onRemoveItem={handleRemoveItem}
                onSelectOption={handleSelectOption}
                onPreviewImage={setPreviewImageUrl}
              />
            );
          })}
        </div>

        {/* Search / Add Products + Add Custom Product */}
        <OrderProductSearch
          products={products}
          settings={settings}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          onAddProduct={handleAddProduct}
          onAddCustomProduct={handleAddCustomProduct}
        />

        {/* Financial Adjustments */}
        <OrderFinancialSummary
          subtotal={subtotal}
          total={total}
          settings={settings}
          freeShippingThreshold={freeShippingThreshold}
          discountCode={discountCode}
          setDiscountCode={setDiscountCode}
          discountType={discountType}
          setDiscountType={setDiscountType}
          discountAmount={discountAmount}
          setDiscountAmount={setDiscountAmount}
          discountPercent={discountPercent}
          setDiscountPercent={setDiscountPercent}
          extraAmount={extraAmount}
          setExtraAmount={setExtraAmount}
          shippingAmount={shippingAmount}
          setShippingAmount={setShippingAmount}
          onManualShippingChange={() => {
            isManualShippingRef.current = true;
          }}
        />
      </div>

      <ImagePreviewModal
        url={previewImageUrl}
        onClose={() => setPreviewImageUrl(null)}
      />
    </div>
  );
}
