'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { 
  Calendar, ShoppingBag, ChevronDown, ChevronUp, Package, MapPin, Truck 
} from '@/components/common/Icons';
import { Order, ProductImage } from '@/lib/types';
import { formatPrice } from '@/lib/utils/whatsapp';
import { getItemVariant, getItemImageUrl } from '@/lib/utils/formatVariant';
import { useSettings } from '@/lib/hooks/useSettings';
import ProductTitle from '@/components/common/ProductTitle';

interface AccountOrdersListProps {
  orders: Order[];
}

export function AccountOrdersList({ orders }: AccountOrdersListProps) {
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const { settings } = useSettings();

  const toggleOrderExpand = (id: string) => {
    setExpandedOrderId(prev => (prev === id ? null : id));
  };

  const getStatusColor = (status: Order['status']) => {
    switch (status) {
      case 'pending':
        return 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-900/30';
      case 'confirmed':
        return 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200 dark:border-blue-900/30';
      case 'shipped':
        return 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-900/30';
      case 'delivered':
        return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-gray-800/85';
      case 'cancelled':
        return 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-900/30';
      default:
        return 'bg-gray-100 text-gray-800 dark:bg-gray-800/40 dark:text-gray-300 border border-gray-200 dark:border-gray-700/30';
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-black text-gray-900 dark:text-white flex items-center gap-2">
        <ShoppingBag className="h-5 w-5 text-primary" />
        Order History ({orders.length})
      </h2>

      {orders.length === 0 ? (
        <div className="bg-white dark:bg-[#16162a] rounded-3xl border border-gray-100 dark:border-gray-800/80 p-12 text-center space-y-4 shadow-sm">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gray-50 dark:bg-[#0f0f1b] border border-gray-100 dark:border-gray-800 mx-auto">
            <Package className="h-8 w-8 text-gray-300 dark:text-gray-600" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-gray-900 dark:text-white">No orders found</h3>
            <p className="text-xs text-gray-400 dark:text-gray-500 max-w-xs mx-auto">
              If you recently placed an order, it will appear here as soon as we link it to your profile.
            </p>
          </div>
          <Link href="/" className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[var(--btn-primary-bg,var(--color-primary))] text-[var(--btn-primary-text,#ffffff)] text-xs font-bold shadow-md hover:brightness-95 active:scale-95 transition-all">
            Shop Now
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map(order => {
            const isExpanded = expandedOrderId === order.id;
            const itemsCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
            const orderDate = new Date(order.created_at).toLocaleDateString('en-PK', {
              year: 'numeric', month: 'long', day: 'numeric'
            });

            return (
              <div 
                key={order.id}
                className="bg-white dark:bg-[#16162a] rounded-3xl border border-gray-100 dark:border-gray-800/80 shadow-sm overflow-hidden transition-all duration-200"
              >
                {/* Order Summary Trigger Row */}
                <div 
                  onClick={() => toggleOrderExpand(order.id)}
                  className="p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 cursor-pointer hover:bg-gray-50/50 dark:hover:bg-[#16162a]/50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-gray-50 dark:bg-[#0f0f1b] border border-gray-100 dark:border-gray-800 flex items-center justify-center text-gray-400">
                      <Package className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-black text-gray-900 dark:text-white text-sm">
                          {order.order_number}
                        </span>
                        <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md ${getStatusColor(order.status)}`}>
                          {order.status}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-gray-400 font-semibold mt-1">
                        <Calendar className="h-3.5 w-3.5" />
                        <span>{orderDate}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 w-full sm:w-auto justify-between sm:justify-end border-t sm:border-t-0 pt-3 sm:pt-0 border-gray-100 dark:border-gray-800">
                    <div className="text-right">
                      <div className="text-xs text-gray-400 font-semibold">{itemsCount} {itemsCount === 1 ? 'item' : 'items'}</div>
                      <div className="text-sm font-black text-gray-900 dark:text-white mt-0.5">
                        {formatPrice(order.total)}
                      </div>
                    </div>
                    {isExpanded ? (
                      <ChevronUp className="h-5 w-5 text-gray-400" />
                    ) : (
                      <ChevronDown className="h-5 w-5 text-gray-400" />
                    )}
                  </div>
                </div>

                {/* Order Details Accordion Content */}
                {isExpanded && (
                  <div className="px-5 pb-5 pt-1 border-t border-gray-100 dark:border-gray-800/60 bg-gray-50/20 dark:bg-[#16162a]/10 space-y-4">
                    
                    {/* Items Breakdown */}
                    <div className="space-y-3">
                      <h4 className="text-xs font-black uppercase tracking-wider text-gray-400 dark:text-gray-500">Ordered Items</h4>
                      <div className="divide-y divide-gray-100 dark:divide-gray-800/50">
                        {order.items.map((item, idx) => {
                          const variantDetails = getItemVariant(item);
                          const img = getItemImageUrl(item) || '';

                          return (
                            <div key={idx} className="py-3 flex items-center gap-3 first:pt-0 last:pb-0">
                              <div className="relative w-12 h-12 aspect-square rounded-lg border border-gray-200 dark:border-gray-800 overflow-hidden shrink-0 bg-gray-50 dark:bg-[#0f0f1b]">
                                {img ? (
                                  <Image src={img} alt={item.product.name} fill sizes="48px" className="object-cover" unoptimized />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center"><Package className="h-5 w-5 text-gray-300" /></div>
                                )}
                              </div>
                              <div className="flex-1 min-w-0">
                                <ProductTitle
                                  title={item.product.name}
                                  titleLineLimit={settings?.title_line_limit}
                                  as="div"
                                  className="font-semibold text-gray-900 dark:text-white text-xs leading-[1.35]"
                                />
                                {variantDetails.summary && (
                                  <p className="text-[10px] text-gray-400 font-semibold mt-0.5">{variantDetails.summary}</p>
                                )}
                              </div>
                              <div className="text-right shrink-0">
                                <div className="text-xs text-gray-400 font-semibold">Qty {item.quantity}</div>
                                <div className="text-xs font-bold text-gray-900 dark:text-white mt-0.5">{formatPrice(item.unit_price * item.quantity)}</div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Shipping Info & Subtotal Summary Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-3 border-t border-gray-100 dark:border-gray-800/60">
                      
                      {/* Shipping address info */}
                      {order.notes && (
                        <div className="space-y-1.5 text-xs">
                          <h4 className="font-black uppercase tracking-wider text-gray-400 dark:text-gray-500 text-[10px] flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5" />
                            Delivery Address
                          </h4>
                          <div className="bg-gray-50 dark:bg-[#0f0f1b]/50 border border-gray-100 dark:border-gray-800/80 rounded-xl p-3 text-gray-600 dark:text-gray-300 font-semibold leading-relaxed whitespace-pre-line">
                            {order.notes}
                          </div>
                        </div>
                      )}

                      {/* Subtotal table summary */}
                      <div className="space-y-2 text-xs">
                        <h4 className="font-black uppercase tracking-wider text-gray-400 dark:text-gray-500 text-[10px] flex items-center gap-1.5">
                            <Truck className="h-3.5 w-3.5" />
                            Order Summary
                        </h4>
                        <div className="bg-gray-50 dark:bg-[#0f0f1b]/50 border border-gray-100 dark:border-gray-800/80 rounded-xl p-3.5 space-y-2 text-gray-500 dark:text-gray-400 font-semibold">
                          <div className="flex justify-between">
                            <span>Subtotal</span>
                            <span className="font-bold text-gray-900 dark:text-white">{formatPrice(order.subtotal)}</span>
                          </div>
                          {(() => {
                            const shipAmount = order.shipping_amount || 0;
                            const effectiveShip = shipAmount > 0 ? shipAmount : (order.total > order.subtotal ? order.total - order.subtotal : 0);
                            const shipLabel = order.shipping_method_name || 'Delivery Charges';
                            return (
                              <div className="flex justify-between">
                                <span>{shipLabel}</span>
                                <span className="font-bold text-gray-900 dark:text-white">{effectiveShip > 0 ? formatPrice(effectiveShip) : 'Free'}</span>
                              </div>
                            );
                          })()}
                          <div className="flex justify-between pt-2 border-t border-gray-200 dark:border-gray-800 text-sm font-black text-gray-900 dark:text-white">
                            <span>Total Paid</span>
                            <span>{formatPrice(order.total)}</span>
                          </div>
                        </div>
                      </div>

                    </div>

                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
