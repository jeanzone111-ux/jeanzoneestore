'use client';

import React from 'react';
import { ChevronLeft, ChevronRight, Truck, Lock, Send, AlertCircle, WhatsAppIcon } from '@/components/common/Icons';
import { StoreSettings, ShippingMethod, PaymentMethod, CartItem, ShippingZone } from '@/lib/types';
import { formatPrice } from '@/lib/utils/whatsapp';
import PhoneInput from '@/components/store/PhoneInput';
import CitySelect from '@/components/store/CitySelect';
import { getPaymentMethodIcon } from '@/lib/utils/paymentIcons';
import StickyCheckoutBar from './StickyCheckoutBar';
import type { SharedCartLine } from '@/lib/cart/share-token';

interface CartCheckoutViewProps {
  settings: StoreSettings;
  items: CartItem[];
  emailOrPhone: string;
  setEmailOrPhone: (val: string) => void;
  firstName: string;
  setFirstName: (val: string) => void;
  lastName: string;
  setLastName: (val: string) => void;
  address: string;
  setAddress: (val: string) => void;
  apartment: string;
  setApartment: (val: string) => void;
  city: string;
  setCity: (val: string) => void;
  postalCode: string;
  setPostalCode: (val: string) => void;
  phone: string;
  setPhone: (val: string) => void;
  notes: string;
  setNotes: (val: string) => void;
  saveInfo: boolean;
  setSaveInfo: (val: boolean) => void;
  shippingMethods: ShippingMethod[];
  selectedShippingId: string | null;
  setSelectedShippingId: (id: string | null) => void;
  loadingMethods: boolean;
  paymentMethods: PaymentMethod[];
  selectedPaymentId: string | null;
  setSelectedPaymentId: (id: string | null) => void;
  loadingPayments: boolean;
  shippingZones?: ShippingZone[];
  loading: boolean;
  onBackToCart: () => void;
  handleOrderSubmit: (e: React.FormEvent) => void;
  summaryPanel: React.ReactNode;
  submitError?: { message: string; whatsappFallbackUrl?: string } | null;
  honeypot?: string;
  setHoneypot?: (val: string) => void;
  /** payable total (for the sticky confirm bar) */
  finalTotal: number;
  itemCount: number;
  /** cart identities for the sticky bar's share action */
  shareLines?: SharedCartLine[];
}

export default function CartCheckoutView({
  settings,
  items,
  emailOrPhone,
  setEmailOrPhone,
  firstName,
  setFirstName,
  lastName,
  setLastName,
  address,
  setAddress,
  apartment,
  setApartment,
  city,
  setCity,
  postalCode,
  setPostalCode,
  phone,
  setPhone,
  notes,
  setNotes,
  saveInfo,
  setSaveInfo,
  shippingMethods,
  selectedShippingId,
  setSelectedShippingId,
  loadingMethods,
  paymentMethods,
  selectedPaymentId,
  setSelectedPaymentId,
  loadingPayments,
  shippingZones = [],
  loading,
  onBackToCart,
  handleOrderSubmit,
  summaryPanel,
  submitError,
  honeypot = '',
  setHoneypot,
  finalTotal,
  itemCount,
  shareLines = [],
}: CartCheckoutViewProps) {
  const zoneCities = shippingZones.flatMap((z) => z.cities || []);

  return (
    <div className="min-h-screen bg-white dark:bg-[#0f0f1b] text-gray-900 dark:text-white">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 pb-32 md:pb-24">
        <form id="cart-checkout-form" onSubmit={handleOrderSubmit} noValidate className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">

          {/* Invisible Anti-Bot Honeypot: 0px, offscreen, tabIndex -1. Real users never see or fill this. Bots auto-fill all inputs. */}
          <div
            style={{
              position: 'absolute',
              opacity: 0,
              zIndex: -1,
              pointerEvents: 'none',
              height: 0,
              width: 0,
              overflow: 'hidden',
            }}
            aria-hidden="true"
          >
            <label htmlFor="website_url_hp">Website URL</label>
            <input
              id="website_url_hp"
              type="text"
              name="website_url_hp"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot?.(e.target.value)}
            />
          </div>

          {/* LEFT: Checkout form */}
          <div className="lg:col-span-7 space-y-6">

            {/* Back to cart */}
            <button
              type="button"
              onClick={onBackToCart}
              className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-500 hover:text-[#e94560] transition-colors cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
              Back to Cart
            </button>

            {/* Progress */}
            <div className="flex items-center gap-2 text-xs font-semibold">
              <span className="text-gray-400">Cart</span>
              <ChevronRight className="h-3 w-3 text-gray-300" />
              <span className="text-[#e94560] font-black">Checkout</span>
              <ChevronRight className="h-3 w-3 text-gray-300" />
              <span className="text-gray-400">WhatsApp Confirm</span>
            </div>

            {/* Contact */}
            <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-100 dark:border-gray-800 p-5 shadow-sm space-y-4">
              <h2 className="text-base font-black text-gray-900 dark:text-white">Contact</h2>
              <input
                type="text"
                placeholder="Email or phone number"
                value={emailOrPhone}
                onChange={e => setEmailOrPhone(e.target.value)}
                className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-[#0f0f1b]/50 px-4 py-3 text-sm font-medium text-gray-900 dark:text-white placeholder-gray-400 focus:border-[#e94560] focus:bg-white dark:focus:bg-[#16162a] focus:outline-none transition-all"
              />
            </div>

            {/* Delivery */}
            <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-100 dark:border-gray-800 p-5 shadow-sm space-y-4">
              <h2 className="text-base font-black text-gray-900 dark:text-white">Delivery Address</h2>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1.5">Country / Region</label>
                <div className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-[#0f0f1b] px-4 py-3 text-sm font-semibold text-gray-500 dark:text-gray-400">
                  🇵🇰 Pakistan
                </div>
              </div>

              {/* Name grid */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1.5">First Name<span className="text-red-500 ml-0.5">*</span></label>
                  <input
                    type="text" required placeholder="Ali" autoComplete="given-name"
                    value={firstName} onChange={e => setFirstName(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-[#0f0f1b]/50 px-4 py-3 text-sm font-medium text-gray-900 dark:text-white placeholder-gray-400 focus:border-[#e94560] focus:bg-white dark:focus:bg-[#16162a] focus:outline-none transition-all"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1.5">Last Name<span className="text-gray-500 ml-1 font-normal normal-case text-[9px]">(Optional)</span></label>
                  <input
                    type="text" placeholder="Hassan" autoComplete="family-name"
                    value={lastName} onChange={e => setLastName(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-[#0f0f1b]/50 px-4 py-3 text-sm font-medium text-gray-900 dark:text-white placeholder-gray-400 focus:border-[#e94560] focus:bg-white dark:focus:bg-[#16162a] focus:outline-none transition-all"
                  />
                </div>
              </div>

              {/* Address */}
              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1.5">Address<span className="text-red-500 ml-0.5">*</span></label>
                <input
                  type="text" required placeholder="Street address, house number" autoComplete="address-line1"
                  value={address} onChange={e => setAddress(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-[#0f0f1b]/50 px-4 py-3 text-sm font-medium text-gray-900 dark:text-white placeholder-gray-400 focus:border-[#e94560] focus:bg-white dark:focus:bg-[#16162a] focus:outline-none transition-all"
                />
              </div>

              {/* Address Line 2 */}
              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1.5">Address Line 2<span className="text-gray-500 ml-1 font-normal normal-case text-[9px]">(Optional)</span></label>
                <input
                  type="text" placeholder="Apartment, suite, floor" autoComplete="address-line2"
                  value={apartment} onChange={e => setApartment(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-[#0f0f1b]/50 px-4 py-3 text-sm font-medium text-gray-900 dark:text-white placeholder-gray-400 focus:border-[#e94560] focus:bg-white dark:focus:bg-[#16162a] focus:outline-none transition-all"
                />
              </div>

              {/* City + Postal */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1.5">City<span className="text-red-500 ml-0.5">*</span></label>
                  <CitySelect value={city} onChange={setCity} extraCities={zoneCities} required placeholder="Karachi" />
                  <p className="mt-1 text-[10px] leading-snug text-gray-400">
                    City list mein naam na ho? Type kar ke &quot;Use …&quot; dabaein — manual enter kar ke order phir bhi place ho jayega.
                  </p>
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1.5">Postal Code<span className="text-gray-500 ml-1 font-normal normal-case text-[9px]">(Optional)</span></label>
                  <input
                    type="text" placeholder="75500" autoComplete="postal-code" inputMode="numeric"
                    value={postalCode} onChange={e => setPostalCode(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-[#0f0f1b]/50 px-4 py-3 text-sm font-medium text-gray-900 dark:text-white placeholder-gray-400 focus:border-[#e94560] focus:bg-white dark:focus:bg-[#16162a] focus:outline-none transition-all"
                  />
                </div>
              </div>

              {/* Phone */}
              <PhoneInput value={phone} onChange={setPhone} />

              {/* Order notes */}
              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1.5">Order Notes<span className="text-gray-500 ml-1 font-normal normal-case text-[9px]">(Optional)</span></label>
                <textarea
                  rows={2}
                  placeholder="Special instructions, colour preference, delivery timing..."
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-[#0f0f1b]/50 px-4 py-3 text-sm font-medium text-gray-900 dark:text-white placeholder-gray-400 focus:border-[#e94560] focus:bg-white dark:focus:bg-[#16162a] focus:outline-none transition-all resize-none"
                />
              </div>

              {/* Save info */}
              <label className="flex items-center gap-2.5 text-xs font-semibold text-gray-600 dark:text-gray-400 select-none cursor-pointer">
                <input
                  type="checkbox" checked={saveInfo} onChange={e => setSaveInfo(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300 accent-[#e94560]"
                />
                <span>Save this info for next time</span>
              </label>
            </div>

            {/* Shipping Method */}
            <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-100 dark:border-gray-800 p-5 shadow-sm space-y-3">
              <h2 className="text-base font-black text-gray-900 dark:text-white flex items-center gap-2">
                <Truck className="h-4 w-4 text-[#e94560]" />
                Shipping Method
              </h2>
              {loadingMethods ? (
                <div className="animate-pulse space-y-2">
                  <div className="h-12 rounded-xl bg-gray-100 dark:bg-gray-800" />
                  <div className="h-12 rounded-xl bg-gray-100 dark:bg-gray-800 opacity-60" />
                </div>
              ) : shippingMethods.length === 0 ? (
                <p className="text-sm text-gray-500">No shipping methods available. Contact via WhatsApp.</p>
              ) : (
                <div className="space-y-2">
                  {shippingMethods.map(method => {
                    const sel = selectedShippingId === method.id;
                    return (
                      <label key={method.id} className={`flex items-center justify-between p-3.5 rounded-xl border-2 cursor-pointer transition-all ${sel ? 'border-[#e94560] bg-red-50/30 dark:bg-red-900/10' : 'border-gray-200 dark:border-gray-800 hover:border-gray-300'}`}>
                        <div className="flex items-center gap-3">
                          <input type="radio" name="shippingCheckout" checked={sel} onChange={() => setSelectedShippingId(method.id)} className="accent-[#e94560] h-4 w-4" />
                          <div>
                            <div className="text-sm font-bold text-gray-800 dark:text-gray-200">{method.name}</div>
                            {method.estimated_days && <div className="text-xs text-gray-400">{method.estimated_days}</div>}
                          </div>
                        </div>
                        <span className={`text-sm font-black ${sel ? 'text-[#e94560]' : 'text-gray-600 dark:text-gray-300'}`}>
                          {formatPrice(method.cost, settings.currency_symbol)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Payment Method Selector */}
            <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-100 dark:border-gray-800 p-5 shadow-sm space-y-3">
              <h2 className="text-base font-black text-gray-900 dark:text-white flex items-center gap-2">
                <Lock className="h-4 w-4 text-[#e94560]" />
                Payment Method
              </h2>
              {loadingPayments ? (
                <div className="animate-pulse space-y-2">
                  <div className="h-12 rounded-xl bg-gray-100 dark:bg-gray-800" />
                </div>
              ) : paymentMethods.length === 0 ? (
                <p className="text-sm text-gray-500">No payment methods available.</p>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-2">
                    {paymentMethods.map(method => {
                      const sel = selectedPaymentId === method.id;
                      const iconSrc = getPaymentMethodIcon(method.code || method.name) || ((method.code || method.name || '').toLowerCase().includes('cod') ? '/payments/cod.ico' : null);
                      return (
                        <div key={method.id} className="space-y-2">
                          <label className={`flex items-center justify-between p-3.5 rounded-xl border-2 cursor-pointer transition-all ${sel ? 'border-[#e94560] bg-red-50/30 dark:bg-red-900/10' : 'border-gray-200 dark:border-gray-800 hover:border-gray-300'}`}>
                            <div className="flex items-center gap-3">
                              <input type="radio" name="paymentCheckout" checked={sel} onChange={() => setSelectedPaymentId(method.id)} className="accent-[#e94560] h-4 w-4" />
                              {iconSrc ? (
                                <div className="h-7 w-7 rounded-lg bg-white dark:bg-white/10 p-0.5 border border-black/5 dark:border-white/10 flex items-center justify-center shrink-0 shadow-2xs">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={iconSrc} alt={method.name} className="h-5 w-5 object-contain" />
                                </div>
                              ) : null}
                              <span className="text-sm font-bold text-gray-800 dark:text-gray-200">{method.name}</span>
                            </div>
                            <span className="text-xs font-semibold px-2 py-1 bg-gray-100 dark:bg-gray-800 rounded-md text-gray-600 dark:text-gray-400 uppercase">
                              {method.code}
                            </span>
                          </label>
                          
                          {sel && method.instructions && (
                            <div className="p-4 bg-gray-50 dark:bg-gray-900/50 rounded-xl border border-gray-200 dark:border-gray-800/80 text-xs text-gray-600 dark:text-gray-400 leading-relaxed whitespace-pre-line shadow-inner animate-fade-in">
                              <span className="font-extrabold block text-gray-800 dark:text-gray-200 mb-1.5 uppercase tracking-wider text-[10px]">
                                📋 Payment Instructions:
                              </span>
                              {method.instructions}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

          </div>

          {/* RIGHT: Summary + Submit */}
          <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-24">
            {summaryPanel}

            {/* Submit */}
            <button
              type="submit"
              id="checkout-confirm-order"
              disabled={loading}
              style={{ backgroundColor: 'var(--color-primary, #EA580C)' }}
              className={`relative overflow-hidden flex w-full items-center justify-center gap-2.5 rounded-2xl transition-all duration-200 shadow-lg shadow-black/10 cursor-pointer active:scale-98 text-white px-5 py-4.5 text-base font-black ${
                loading ? 'opacity-95 cursor-wait' : 'hover:brightness-105'
              }`}
            >
              {loading && (
                <div
                  className="absolute inset-0 flex items-center justify-center rounded-[inherit] pointer-events-none z-10"
                  style={{ backgroundColor: 'var(--color-primary, #EA580C)' }}
                >
                  <div className="flex items-center gap-2.5 relative z-10 text-white">
                    <div className="h-5 w-5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                    <span className="font-extrabold tracking-wide">Processing Order...</span>
                  </div>
                </div>
              )}
              <div className={`flex items-center gap-2.5 transition-opacity ${loading ? 'opacity-0' : 'opacity-100'}`}>
                <Send className="h-5 w-5" />Confirm Order
              </div>
            </button>

            {/* Error Fallback Card if Order Submission Fails */}
            {submitError && (
              <div className="p-4 rounded-2xl border-2 border-red-500/30 bg-red-50/70 dark:bg-red-950/30 space-y-3 animate-fade-in shadow-sm">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-bold text-red-900 dark:text-red-200">
                      Order Needs Attention
                    </p>
                    <p className="text-xs text-red-700 dark:text-red-300 mt-0.5">
                      {submitError.message}
                    </p>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 py-2.5 px-4 text-xs font-bold rounded-xl bg-gray-900 dark:bg-white text-white dark:text-gray-900 hover:opacity-90 active:scale-98 transition-all text-center cursor-pointer border-none shadow-sm"
                  >
                    Try again
                  </button>
                  {submitError.whatsappFallbackUrl && (
                    <a
                      href={submitError.whatsappFallbackUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 py-2.5 px-4 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white active:scale-98 transition-all text-center flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-emerald-600/20 no-underline"
                    >
                      <WhatsAppIcon className="h-4 w-4" />
                      Send my order on WhatsApp
                    </a>
                  )}
                </div>
              </div>
            )}

            <p className="text-center text-xs text-gray-400 font-semibold">
              🔒 Your information is safe · We only use it to process your order
            </p>
          </div>

        </form>
      </div>

      {/* Smart sticky confirm — same behaviour as the cart step's sticky bar: it
          only appears once the in-page "Confirm Order" button scrolls away, and
          submits this same form natively (`form` attribute). */}
      <StickyCheckoutBar
        total={finalTotal}
        itemCount={itemCount}
        currencySymbol={settings.currency_symbol}
        lines={shareLines}
        watchId="checkout-confirm-order"
        formId="cart-checkout-form"
        loading={loading}
        label="Confirm Order"
      />
    </div>
  );
}
