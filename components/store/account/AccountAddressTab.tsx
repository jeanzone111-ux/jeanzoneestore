'use client';

import React, { useEffect, useState } from 'react';
import { MapPin, Save } from '@/components/common/Icons';
import CitySelect from '@/components/store/CitySelect';
import { Button } from '@/components/common/Button';
import { toast } from 'sonner';
import { readSavedCheckoutInfo, persistCheckoutInfo } from '@/components/store/cart-container/hooks/useCheckoutFormState';

interface AccountAddressTabProps {
  profile: {
    name: string;
    email: string | null;
    phone: string | null;
  };
}

const EMPTY = {
  firstName: '',
  lastName: '',
  phone: '',
  emailOrPhone: '',
  address: '',
  apartment: '',
  city: '',
  postalCode: '',
};

/**
 * Account → Address tab. Shows the address saved from checkout (shared
 * `checkout_info` storage — same data the checkout form prefills from) and
 * lets the customer edit it here in one save.
 */
export function AccountAddressTab({ profile }: AccountAddressTabProps) {
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const saved = readSavedCheckoutInfo();
    const nameParts = (profile.name || '').trim().split(/\s+/);
    setForm({
      firstName: saved?.firstName || nameParts[0] || '',
      lastName: saved?.lastName || nameParts.slice(1).join(' ') || '',
      phone: saved?.phone || profile.phone || '',
      emailOrPhone: saved?.emailOrPhone || profile.email || profile.phone || '',
      address: saved?.address || '',
      apartment: saved?.apartment || '',
      city: saved?.city || '',
      postalCode: saved?.postalCode || '',
    });
    setLoaded(true);
  }, [profile]);

  const set = (key: keyof typeof EMPTY, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!form.address.trim() || !form.city.trim()) {
      toast.error('Address aur city zaroori hain');
      return;
    }
    setSaving(true);
    try {
      persistCheckoutInfo({
        emailOrPhone: form.emailOrPhone.trim(),
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        address: form.address.trim(),
        apartment: form.apartment.trim(),
        city: form.city.trim(),
        postalCode: form.postalCode.trim(),
        phone: form.phone.trim(),
      });
      toast.success('Address saved — checkout will prefill it');
    } catch {
      toast.error('Could not save address. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-100 dark:border-gray-800/80 p-4 sm:p-6 shadow-sm space-y-4">
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/15">
          <MapPin className="h-4.5 w-4.5" />
        </div>
        <div>
          <h2 className="text-sm font-black text-gray-900 dark:text-white">Delivery Address</h2>
          <p className="text-[11px] text-gray-400">Saved once, prefilled automatically at checkout</p>
        </div>
      </div>

      {!loaded ? (
        <div className="space-y-3 animate-pulse">
          <div className="h-11 rounded-xl bg-gray-100 dark:bg-gray-800" />
          <div className="h-11 rounded-xl bg-gray-100 dark:bg-gray-800" />
          <div className="h-11 rounded-xl bg-gray-100 dark:bg-gray-800" />
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="acc-first-name" className="field-label">First Name</label>
              <input
                id="acc-first-name"
                type="text"
                autoComplete="given-name"
                value={form.firstName}
                onChange={(e) => set('firstName', e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="acc-last-name" className="field-label">Last Name</label>
              <input
                id="acc-last-name"
                type="text"
                autoComplete="family-name"
                value={form.lastName}
                onChange={(e) => set('lastName', e.target.value)}
                className="field-input"
              />
            </div>
          </div>

          <div>
            <label htmlFor="acc-phone" className="field-label">Phone</label>
            <input
              id="acc-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="03xx xxxxxxx"
              value={form.phone}
              onChange={(e) => set('phone', e.target.value)}
              className="field-input"
            />
          </div>

          <div>
            <label htmlFor="acc-email" className="field-label">Email or Phone</label>
            <input
              id="acc-email"
              type="text"
              autoComplete="email"
              value={form.emailOrPhone}
              onChange={(e) => set('emailOrPhone', e.target.value)}
              className="field-input"
            />
          </div>

          <div>
            <label htmlFor="acc-address" className="field-label">Street Address</label>
            <input
              id="acc-address"
              type="text"
              autoComplete="address-line1"
              placeholder="House number, street, area"
              value={form.address}
              onChange={(e) => set('address', e.target.value)}
              className="field-input"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="acc-apartment" className="field-label">Apartment (Optional)</label>
              <input
                id="acc-apartment"
                type="text"
                autoComplete="address-line2"
                value={form.apartment}
                onChange={(e) => set('apartment', e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="acc-postal" className="field-label">Postal Code (Optional)</label>
              <input
                id="acc-postal"
                type="text"
                inputMode="numeric"
                autoComplete="postal-code"
                value={form.postalCode}
                onChange={(e) => set('postalCode', e.target.value)}
                className="field-input"
              />
            </div>
          </div>

          <div>
            <label className="field-label">City</label>
            <CitySelect value={form.city} onChange={(v) => set('city', v)} required placeholder="Select city…" />
          </div>

          <Button
            type="submit"
            variant="primary"
            size="md"
            isLoading={saving}
            leftIcon={<Save className="h-4 w-4" />}
            className="w-full"
          >
            Save Address
          </Button>
        </form>
      )}
    </div>
  );
}
