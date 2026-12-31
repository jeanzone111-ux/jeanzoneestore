import React, { useState } from 'react';
import { StoreSettings } from '@/lib/types';
import { formatPrice } from '@/lib/utils/whatsapp';
import { Tag, Truck, Check, Loader2, Plus } from '@/components/common/Icons';
import { validateCouponCode } from '@/lib/services/coupons';
import { toast } from 'sonner';

interface OrderFinancialSummaryProps {
  subtotal: number;
  total: number;
  settings: StoreSettings;
  freeShippingThreshold?: number;
  discountCode: string;
  setDiscountCode: (code: string) => void;
  discountType: 'fixed' | 'percentage';
  setDiscountType: (type: 'fixed' | 'percentage') => void;
  discountAmount: number;
  setDiscountAmount: (amt: number) => void;
  discountPercent: number;
  setDiscountPercent: (pct: number) => void;
  extraAmount: number;
  setExtraAmount: (amt: number) => void;
  shippingAmount: number;
  setShippingAmount: (amt: number) => void;
  onManualShippingChange?: () => void;
}

export default function OrderFinancialSummary({
  subtotal,
  total,
  settings,
  freeShippingThreshold,
  discountCode,
  setDiscountCode,
  discountType,
  setDiscountType,
  discountAmount,
  setDiscountAmount,
  discountPercent,
  setDiscountPercent,
  extraAmount,
  setExtraAmount,
  shippingAmount,
  setShippingAmount,
  onManualShippingChange,
}: OrderFinancialSummaryProps) {
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [appliedInfo, setAppliedInfo] = useState<string | null>(null);

  const handleApplyCoupon = async () => {
    const code = discountCode.trim().toUpperCase();
    if (!code) {
      toast.error('Enter a coupon code first');
      return;
    }
    setApplyingCoupon(true);
    setAppliedInfo(null);
    try {
      const res = await validateCouponCode(code, subtotal);
      if (!res) {
        toast.error(`Coupon "${code}" is invalid or inactive`);
        return;
      }
      if ('error' in res) {
        toast.error(res.error);
        return;
      }
      const { coupon } = res;
      const couponVal = Number(coupon.value) || 0;
      setDiscountCode(coupon.code);
      if (coupon.discount_type === 'percentage') {
        setDiscountType('percentage');
        setDiscountPercent(couponVal);
        setAppliedInfo(`${coupon.code} (${couponVal}% off)`);
      } else {
        setDiscountType('fixed');
        setDiscountAmount(couponVal);
        setAppliedInfo(`${coupon.code} (${formatPrice(couponVal, settings.currency_symbol)} off)`);
      }
      toast.success(`Coupon ${coupon.code} applied`);
    } catch {
      toast.error('Could not validate coupon');
    } finally {
      setApplyingCoupon(false);
    }
  };

  return (
    <div className="bg-gray-50 dark:bg-gray-900/30 -mx-5 -mb-5 px-5 py-5 border-t border-gray-100 dark:border-gray-800 space-y-4">
      <div className="flex justify-between items-center text-sm">
        <span className="text-gray-600 dark:text-gray-400 font-medium">Subtotal</span>
        <span className="font-bold text-gray-900 dark:text-white">{formatPrice(subtotal, settings.currency_symbol)}</span>
      </div>
      
      <div className="flex flex-wrap justify-between items-center text-sm gap-3">
        <div className="flex flex-wrap items-center gap-2 text-gray-600 dark:text-gray-400 font-medium">
          <Tag className="w-4 h-4 shrink-0" />
          <span>Discount</span>
          <div className="flex items-center gap-1">
            <input 
              type="text"
              placeholder="Coupon code"
              value={discountCode}
              onChange={e => {
                setDiscountCode(e.target.value.toUpperCase());
                setAppliedInfo(null);
              }}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleApplyCoupon();
                }
              }}
              className="w-28 text-xs font-semibold uppercase px-2.5 py-1 bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-700 rounded-lg focus:outline-none focus:border-[#e94560] text-gray-900 dark:text-white"
            />
            <button
              type="button"
              onClick={() => void handleApplyCoupon()}
              disabled={applyingCoupon || !discountCode.trim()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-[#1a1a2e] dark:bg-[#e94560] text-white hover:opacity-90 disabled:opacity-40 cursor-pointer transition-opacity"
            >
              {applyingCoupon ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Apply'}
            </button>
          </div>
          {appliedInfo && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
              <Check className="w-3 h-3" /> {appliedInfo}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <select 
            value={discountType}
            onChange={e => setDiscountType(e.target.value as 'fixed' | 'percentage')}
            className="text-xs bg-transparent border-none text-gray-500 focus:ring-0 p-0 pr-4"
          >
            <option value="fixed">{settings.currency_symbol}</option>
            <option value="percentage">%</option>
          </select>
          <input 
            type="number" 
            min="0"
            value={discountType === 'percentage' ? discountPercent || '' : discountAmount || ''}
            onChange={e => {
              const val = parseFloat(e.target.value) || 0;
              if (discountType === 'percentage') {
                setDiscountPercent(val);
              } else {
                setDiscountAmount(val);
              }
            }}
            className="w-20 text-right px-2 py-1 text-sm bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-700 rounded-md font-bold focus:ring-1 focus:ring-indigo-500"
          />
        </div>
      </div>

      <div className="flex justify-between items-center text-sm gap-4">
        <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-medium">
          <Plus className="w-4 h-4 shrink-0" />
          <span>Extra Amount (Overall)</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">+ {settings.currency_symbol}</span>
          <input
            type="number"
            min="0"
            placeholder="0"
            value={extraAmount || ''}
            onChange={e => setExtraAmount(Math.max(0, parseFloat(e.target.value) || 0))}
            className="w-20 text-right px-2 py-1 text-sm bg-white dark:bg-[#16162a] border border-emerald-200 dark:border-emerald-800 rounded-md font-bold text-emerald-700 dark:text-emerald-300 focus:ring-1 focus:ring-emerald-500"
          />
        </div>
      </div>

      <div className="flex justify-between items-center text-sm gap-4">
        <div className="flex items-center gap-2 text-gray-600 dark:text-gray-400 font-medium flex-wrap">
          <Truck className="w-4 h-4 shrink-0" /> Shipping
          {freeShippingThreshold && freeShippingThreshold > 0 ? (
            subtotal >= freeShippingThreshold ? (
              <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                Free Delivery (≥ {formatPrice(freeShippingThreshold, settings.currency_symbol)})
              </span>
            ) : (
              <span className="text-[10px] font-medium text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-800">
                + DC added (&lt; {formatPrice(freeShippingThreshold, settings.currency_symbol)})
              </span>
            )
          ) : null}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-gray-500">+ {settings.currency_symbol}</span>
          <input 
            type="number" 
            min="0"
            value={shippingAmount || ''}
            onChange={e => {
              onManualShippingChange?.();
              setShippingAmount(parseFloat(e.target.value) || 0);
            }}
            className="w-20 text-right px-2 py-1 text-sm bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-700 rounded-md font-bold focus:ring-1 focus:ring-indigo-500"
          />
        </div>
      </div>

      <div className="pt-3 border-t border-gray-200 dark:border-gray-700/50 flex justify-between items-center">
        <span className="font-bold text-gray-900 dark:text-white">Total</span>
        <span className="text-xl font-black text-indigo-600 dark:text-indigo-400">
          {formatPrice(total, settings.currency_symbol)}
        </span>
      </div>
    </div>
  );
}
