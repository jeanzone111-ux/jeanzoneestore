'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { Order, StoreSettings } from '@/lib/types';
import { Edit, Loader2 } from '@/components/common/Icons';
import { buildOrderEmailURL, buildOrderWhatsAppURL, extractStructuredNotesFields } from '@/lib/utils/whatsapp';
import { getCustomerOrderCount } from '@/lib/services/orders/read';
import { AdminCustomerInfoBody } from '@/components/admin/shared/AdminCustomerInfoBody';
import CityDatalist, { PK_CITY_LIST_ID } from '@/components/common/CityDatalist';

interface OrderCustomerCardProps {
  order: Order;
  settings: StoreSettings;
  isEditingCustomer: boolean;
  setIsEditingCustomer: (editing: boolean) => void;
  editCustomerName: string;
  setEditCustomerName: (val: string) => void;
  editCustomerPhone: string;
  setEditCustomerPhone: (val: string) => void;
  editAddress: string;
  setEditAddress: (val: string) => void;
  editApt: string;
  setEditApt: (val: string) => void;
  editCity: string;
  setEditCity: (val: string) => void;
  editPostal: string;
  setEditPostal: (val: string) => void;
  editContact: string;
  setEditContact: (val: string) => void;
  editPayment: string;
  setEditPayment: (val: string) => void;
  handleSaveCustomer: () => void;
  isUpdating: boolean;
  isSaving?: boolean;
}

export function OrderCustomerCard({
  order,
  settings,
  isEditingCustomer,
  setIsEditingCustomer,
  editCustomerName,
  setEditCustomerName,
  editCustomerPhone,
  setEditCustomerPhone,
  editAddress,
  setEditAddress,
  editApt,
  setEditApt,
  editCity,
  setEditCity,
  editPostal,
  setEditPostal,
  editContact,
  setEditContact,
  editPayment,
  setEditPayment,
  handleSaveCustomer,
  isUpdating,
  isSaving = false
}: OrderCustomerCardProps) {
  const router = useRouter();
  const [orderCount, setOrderCount] = React.useState<number | null>(null);

  const handleViewCustomerOrders = () => {
    const params = new URLSearchParams();
    if (order.customer_id) params.set('customerId', String(order.customer_id));
    if (order.customer_phone) params.set('customerPhone', order.customer_phone);
    if (order.customer_name) params.set('customerName', order.customer_name);
    params.set('timeRange', 'all');
    router.push(`/admin/orders?${params.toString()}`);
  };

  React.useEffect(() => {
    let alive = true;
    if (!order.customer_id) { setOrderCount(null); return; }
    getCustomerOrderCount(order.customer_id as string)
      .then((n) => { if (alive) setOrderCount(n); })
      .catch(() => { if (alive) setOrderCount(null); });
    return () => { alive = false; };
  }, [order.customer_id]);

  return (
    <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden">
      <div className="px-4 py-3.5 flex items-center justify-between border-b border-gray-200 dark:border-gray-800">
        <div className="text-[13.5px] font-bold text-gray-900 dark:text-white">Customer</div>
        {!isEditingCustomer ? (
          <button
            type="button"
            onClick={() => setIsEditingCustomer(true)}
            disabled={isUpdating}
            className="w-7 h-7 rounded flex items-center justify-center text-gray-500 hover:bg-[#f1f1f1] dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-white transition-colors cursor-pointer active:scale-90 disabled:opacity-50 disabled:cursor-not-allowed"
            title="Edit Customer"
          >
            <Edit className="h-4 w-4" />
          </button>
        ) : (
          <div className="flex gap-1.5">
            <button type="button" onClick={() => setIsEditingCustomer(false)} disabled={isUpdating} className="text-[12px] font-medium text-gray-600 px-1.5 hover:underline cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed">Cancel</button>
            <button
              type="button"
              onClick={handleSaveCustomer}
              disabled={isUpdating}
              aria-busy={isSaving || undefined}
              className="inline-flex items-center gap-1 text-[12px] font-bold text-blue-600 px-1.5 hover:underline cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSaving && <Loader2 className="h-3 w-3 animate-spin" />}
              {isSaving ? 'Saving...' : 'Save'}
            </button>
          </div>
        )}
      </div>

      <div className="p-4">
        {isEditingCustomer ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1 tracking-wide">Name</label>
                <input
                  type="text"
                  value={editCustomerName}
                  onChange={e => setEditCustomerName(e.target.value)}
                  className="w-full text-[13px] rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1 tracking-wide">Phone</label>
                <input
                  type="text"
                  value={editCustomerPhone}
                  onChange={e => setEditCustomerPhone(e.target.value)}
                  className="w-full text-[13px] rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1 tracking-wide">Address</label>
              <input
                type="text"
                value={editAddress}
                onChange={e => setEditAddress(e.target.value)}
                className="w-full text-[13px] rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1 tracking-wide">Apt/Suite</label>
              <input
                type="text"
                value={editApt}
                onChange={e => setEditApt(e.target.value)}
                className="w-full text-[13px] rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1 tracking-wide">City</label>
                <input
                  type="text"
                  list={PK_CITY_LIST_ID}
                  value={editCity}
                  onChange={e => setEditCity(e.target.value)}
                  className="w-full text-[13px] rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                <CityDatalist />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1 tracking-wide">Postal Code</label>
                <input
                  type="text"
                  value={editPostal}
                  onChange={e => setEditPostal(e.target.value)}
                  className="w-full text-[13px] rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1 tracking-wide">Contact / Email</label>
              <input
                type="text"
                value={editContact}
                onChange={e => setEditContact(e.target.value)}
                className="w-full text-[13px] rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-500 uppercase mb-1 tracking-wide">Payment Method</label>
              <input
                type="text"
                value={editPayment}
                onChange={e => setEditPayment(e.target.value)}
                className="w-full text-[13px] rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>
        ) : (
          (() => {
            const fields = extractStructuredNotesFields(order.notes);
            const contactEmail = fields['contact'] || order.customer_email || '';
            const badgeText =
              orderCount === null
                ? (order.customer_id ? 'Loading orders…' : 'Guest (no account)')
                : `${orderCount} order${orderCount === 1 ? '' : 's'}`;
            const whatsappHref = buildOrderWhatsAppURL(order, settings) || undefined;
            const emailHref = contactEmail ? buildOrderEmailURL(order, settings, contactEmail) || undefined : undefined;

            return (
              <AdminCustomerInfoBody
                customerName={order.customer_name}
                onNameClick={handleViewCustomerOrders}
                nameTitle="Click to view all orders from this customer"
                badgeText={badgeText}
                onBadgeClick={handleViewCustomerOrders}
                phone={order.customer_phone}
                whatsappHref={whatsappHref}
                email={contactEmail || undefined}
                emailHref={emailHref}
                address={fields['address'] || undefined}
                apartment={fields['apt/suite'] || undefined}
                city={fields['city'] || undefined}
                postalCode={fields['postal'] || undefined}
                coordinates={fields['coordinates'] || undefined}
                emptyNameFallback="Guest Customer"
                emptyAddressFallback="No address provided"
                showBillingAddress
              />
            );
          })()
        )}
      </div>
    </div>
  );
}
