'use client';

import React, { useState, useMemo } from 'react';
import { Product, CartItem, ProductVariant, StoreSettings, StatusLogItem } from '@/lib/types';
import { Package, Check, ArrowLeft } from '@/components/common/Icons';
import { toast } from 'sonner';
import { OrderItemCard, OrderProductSearch } from '@/components/admin/order-editor';
import ImagePreviewModal from '@/components/admin/ImagePreviewModal';
import { formatPrice } from '@/lib/utils/whatsapp';
import { AbandonedCart, AbandonedCartItem } from './AbandonedCartTypes';
import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';

interface AbandonedCartEditorProps {
  cart: AbandonedCart;
  settings: StoreSettings;
  products: Product[];
  onSave: (updatedCart: AbandonedCart) => void;
  onCancel: () => void;
}

type EditableCartItem = CartItem & { _isNew?: boolean };

function normalizeCartItem(raw: AbandonedCartItem, products: Product[]): EditableCartItem {
  const productId = raw.product_id || raw.product?.id || '';
  const catalogProduct = products.find((p) => p.id === productId);
  const basePrice = Number(raw.unit_price ?? raw.price ?? raw.product?.price ?? catalogProduct?.price ?? 0);
  const qty = Math.max(1, Number(raw.quantity ?? 1));

  const fallbackProduct: Product = catalogProduct || ({
    id: productId || `item-${Math.random().toString(36).slice(2, 8)}`,
    name: raw.product?.name || raw.name || 'Product',
    slug: '',
    description: '',
    price: basePrice,
    compare_at_price: null,
    cost_price: null,
    sku: raw.selected_variant?.sku || '',
    stock: 99,
    track_inventory: false,
    has_variants: Boolean(raw.selected_variant || raw.selectedVariant),
    variants: [],
    images: (raw.product?.images || [])
      .filter((img): img is { url: string } => Boolean(img?.url))
      .map((img, i) => ({ id: `${i}`, url: img.url, position: i })),
    categories: [],
    tags: [],
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  } as unknown as Product);

  const rawVariant = raw.selected_variant || raw.selectedVariant || undefined;
  const matchedVariant = rawVariant && catalogProduct?.variants?.length
    ? catalogProduct.variants.find(
        (v) =>
          (rawVariant.color ? v.color === rawVariant.color : true) &&
          (rawVariant.size ? v.size === rawVariant.size : true) &&
          (rawVariant.material ? v.material === rawVariant.material : true)
      ) || (rawVariant as unknown as ProductVariant)
    : (rawVariant as unknown as ProductVariant | undefined);

  const lineTotal = Number(raw.total ?? basePrice * qty);

  return {
    id: raw.id || Math.random().toString(36).substring(2, 9),
    product: fallbackProduct,
    selected_variant: matchedVariant,
    selected_modifiers: [],
    quantity: qty,
    unit_price: basePrice,
    total: lineTotal,
  };
}

export default function AbandonedCartEditor({
  cart: initialCart,
  settings,
  products,
  onSave,
  onCancel,
}: AbandonedCartEditorProps) {
  const [items, setItems] = useState<EditableCartItem[]>(() =>
    (initialCart.items || []).map((item) => normalizeCartItem(item, products))
  );
  const [searchQuery, setSearchQuery] = useState('');
  const { isBusy, isPending, run } = useSingleFlightAction();
  const isSaving = isBusy;
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  const updateItemTotal = (item: EditableCartItem) => {
    const baseTotal = item.unit_price * item.quantity;
    const discountAmt =
      item.discount_type === 'percent'
        ? (baseTotal * (item.discount_value || 0)) / 100
        : item.discount_value || 0;
    item.discount_amount = discountAmt;
    item.total = Math.max(0, baseTotal - discountAmt);
  };

  const subtotal = useMemo(() => {
    return items.reduce((sum, item) => sum + Number(item.total ?? item.unit_price * item.quantity), 0);
  }, [items]);

  const handleItemDiscountChange = (idx: number, type: 'fixed' | 'percent', value: number) => {
    const newItems = [...items];
    newItems[idx].discount_type = type;
    newItems[idx].discount_value = value;
    updateItemTotal(newItems[idx]);
    setItems(newItems);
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
    const defaultVariant =
      variant || (product.has_variants && product.variants?.length > 0 ? product.variants[0] : undefined);
    const unitPrice = defaultVariant?.price || product.price || 0;

    const existingIdx = items.findIndex(
      (item) => item.product.id === product.id && item.selected_variant?.id === defaultVariant?.id
    );

    if (existingIdx >= 0) {
      handleQuantityChange(existingIdx, items[existingIdx].quantity + 1);
    } else {
      const newItem: EditableCartItem = {
        id: Math.random().toString(36).substring(2, 9),
        product,
        selected_variant: defaultVariant,
        selected_modifiers: [],
        quantity: 1,
        unit_price: unitPrice,
        total: unitPrice,
        _isNew: true,
      };
      updateItemTotal(newItem);
      setItems([...items, newItem]);
    }
    setSearchQuery('');
  };

  const handleSelectOption = (
    idx: number,
    type: 'color' | 'size' | 'material' | 'customValue',
    value: string
  ) => {
    const item = items[idx];
    const activeVariants = item.product.variants || [];

    const colors = Array.from(new Set(activeVariants.map((v) => v.color).filter(Boolean))) as string[];
    const sizes = Array.from(new Set(activeVariants.map((v) => v.size).filter(Boolean))) as string[];
    const materials = Array.from(new Set(activeVariants.map((v) => v.material).filter(Boolean))) as string[];
    const customValues = Array.from(new Set(activeVariants.map((v) => v.custom_value).filter(Boolean))) as string[];

    const currentColor = type === 'color' ? value : item.selected_variant?.color;
    const currentSize = type === 'size' ? value : item.selected_variant?.size;
    const currentMaterial = type === 'material' ? value : item.selected_variant?.material;
    const currentCustomValue = type === 'customValue' ? value : item.selected_variant?.custom_value;

    let match = activeVariants.find((v) => {
      const colorMatch = !colors.length || v.color === currentColor;
      const sizeMatch = !sizes.length || v.size === currentSize;
      const materialMatch = !materials.length || v.material === currentMaterial;
      const customMatch = !customValues.length || v.custom_value === currentCustomValue;
      return colorMatch && sizeMatch && materialMatch && customMatch;
    });

    if (!match) {
      match = activeVariants.find((v) => {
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
    await run('save', async () => {
    try {
      const now = new Date().toISOString();
      const newLogs: StatusLogItem[] = [];

      const origItems = (initialCart.items || []).map((i) => normalizeCartItem(i, products));
      const addedItems = items.filter((i) => i._isNew);
      if (addedItems.length > 0) {
        newLogs.push({
          id: Math.random().toString(36).substring(2, 9),
          type: 'status_change',
          message: 'Items added to cart',
          notes: addedItems.map((i) => `+ ${i.product.name} (x${i.quantity})`).join('\n'),
          created_at: now,
        });
      }

      const removedItems = origItems.filter((oi) => !items.some((i) => i.id === oi.id));
      if (removedItems.length > 0) {
        newLogs.push({
          id: Math.random().toString(36).substring(2, 9),
          type: 'status_change',
          message: 'Items removed from cart',
          notes: removedItems.map((i) => `- ${i.product.name} (x${i.quantity})`).join('\n'),
          created_at: now,
        });
      }

      const qtyChanges: string[] = [];
      items
        .filter((i) => !i._isNew)
        .forEach((i) => {
          const orig = origItems.find((oi) => oi.id === i.id);
          if (orig && orig.quantity !== i.quantity) {
            qtyChanges.push(`~ ${i.product.name}: qty changed from ${orig.quantity} to ${i.quantity}`);
          }
        });
      if (qtyChanges.length > 0) {
        newLogs.push({
          id: Math.random().toString(36).substring(2, 9),
          type: 'status_change',
          message: 'Item quantities updated',
          notes: qtyChanges.join('\n'),
          created_at: now,
        });
      }

      const cleanItems = items.map(({ _isNew, ...rest }) => ({
        ...rest,
        product_id: rest.product.id,
        price: rest.unit_price,
        name: rest.product.name,
        ...(_isNew ? { added_later: true } : {}),
      }));

      const updatedLogs = [...(initialCart.statusLogs || []), ...newLogs];

      const res = await fetch(`/api/admin/abandoned-carts/${initialCart.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cleanItems,
          subtotal,
          statusLogs: updatedLogs,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.cart) throw new Error(data.error || 'Failed to update cart');

      toast.success('Cart items updated');
      onSave(data.cart as AbandonedCart);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to update cart');
    }
    });
  };

  return (
    <div className="flex flex-col gap-3 sm:gap-4 w-full">
      <div className="sticky top-0 z-30 bg-slate-50 dark:bg-[#0c0c16] -mt-3 sm:-mt-4 pt-3 sm:pt-4 pb-2.5 border-b border-gray-200 dark:border-white/10 -mx-3 sm:-mx-4 md:-mx-5 px-3 sm:px-4 md:px-5 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="p-1 -ml-1 text-gray-500 hover:text-gray-900 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors cursor-pointer shrink-0"
            title="Back to cart detail"
            aria-label="Back to cart detail"
          >
            <ArrowLeft className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
          </button>
          <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-md sm:rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Package className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </div>
          <h2 className="text-sm sm:text-base font-black text-gray-900 dark:text-white truncate">
            Edit Cart · #{initialCart.sessionId.replace('cs_', '').slice(0, 10)}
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
            aria-busy={isSaving || undefined}
            className="px-3 sm:px-4 h-7 sm:h-8 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-2xs transition-colors flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer active:scale-95"
          >
            {isSaving ? (
              <span className="w-3.5 h-3.5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
            ) : (
              <Check className="w-3.5 h-3.5 stroke-[3]" />
            )}
            <span>{isSaving ? 'Saving...' : 'Save'}</span>
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-[#16162a] rounded-xl sm:rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm p-3.5 sm:p-5 space-y-5 sm:space-y-6">
        <div className="space-y-3">
          {items.map((item, idx) => (
            <OrderItemCard
              key={`${item.product.id}-${idx}`}
              item={item}
              idx={idx}
              settings={settings}
              onItemDiscountChange={handleItemDiscountChange}
              onQuantityChange={handleQuantityChange}
              onRemoveItem={handleRemoveItem}
              onSelectOption={handleSelectOption}
              onPreviewImage={setPreviewImageUrl}
            />
          ))}
        </div>

        <OrderProductSearch
          products={products}
          settings={settings}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          onAddProduct={handleAddProduct}
        />

        <div className="pt-4 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between text-sm font-black text-gray-900 dark:text-white">
          <span>Updated Cart Subtotal ({items.reduce((s, i) => s + i.quantity, 0)} items)</span>
          <span>{formatPrice(subtotal, settings.currency_symbol)}</span>
        </div>
      </div>

      <ImagePreviewModal url={previewImageUrl} onClose={() => setPreviewImageUrl(null)} />
    </div>
  );
}
