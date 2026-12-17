'use client';

import React from 'react';
import Link from 'next/link';
import { formatPrice } from '@/lib/utils/whatsapp';
import { CouponUsageRow } from './types';

interface Props {
  rows: CouponUsageRow[];
  currencySymbol: string;
  couponOrders: number;
  couponDiscountTotal: number;
  volumeDiscountTotal: number;
  totalDiscountGiven: number;
  totalRevenue: number;
}

export default function CouponReportTable({
  rows,
  currencySymbol,
  couponOrders,
  couponDiscountTotal,
  volumeDiscountTotal,
  totalDiscountGiven,
  totalRevenue,
}: Props) {
  return (
    <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-xs p-5 space-y-4">
      <div>
        <h3 className="text-sm font-black text-gray-900 dark:text-white">Coupon Usage</h3>
        <p className="text-[11px] text-gray-400 font-semibold mt-0.5">
          Discounts attributed to each coupon code from non-cancelled, non-refunded orders in the selected period
        </p>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl p-3 bg-indigo-50 dark:bg-indigo-900/15 border border-indigo-100 dark:border-indigo-900/30">
          <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400 block">Coupon Orders</span>
          <span className="text-base font-black text-indigo-700 dark:text-indigo-300 block mt-0.5">{couponOrders}</span>
        </div>
        <div className="rounded-xl p-3 bg-emerald-50 dark:bg-emerald-900/15 border border-emerald-100 dark:border-emerald-900/30">
          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 block">Coupon Discount</span>
          <span className="text-base font-black text-emerald-700 dark:text-emerald-300 block mt-0.5">{formatPrice(couponDiscountTotal, currencySymbol)}</span>
        </div>
        <div className="rounded-xl p-3 bg-amber-50 dark:bg-amber-900/15 border border-amber-100 dark:border-amber-900/30">
          <span className="text-[10px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400 block">Volume Discount</span>
          <span className="text-base font-black text-amber-700 dark:text-amber-300 block mt-0.5">{formatPrice(volumeDiscountTotal, currencySymbol)}</span>
        </div>
        <div className="rounded-xl p-3 bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-700/50">
          <span className="text-[10px] font-black uppercase tracking-wider text-gray-500 dark:text-gray-400 block">Total Discount Given</span>
          <span className="text-base font-black text-gray-700 dark:text-gray-300 block mt-0.5">{formatPrice(totalDiscountGiven, currencySymbol)}</span>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="py-10 text-center text-xs text-gray-400 font-semibold border border-dashed border-gray-200 dark:border-gray-700 rounded-xl">
          No coupon-tracked orders in this period
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-gray-100 dark:border-gray-800 text-[10px] font-black uppercase tracking-wider text-gray-400">
                <th className="py-2.5 pr-3">Code</th>
                <th className="py-2.5 pr-3 text-right">Orders</th>
                <th className="py-2.5 pr-3 text-right">Coupon Discount</th>
                <th className="py-2.5 pr-3 text-right">Volume Discount</th>
                <th className="py-2.5 pr-3 text-right">Total Discount</th>
                <th className="py-2.5 text-right">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50 dark:divide-gray-800/50 font-semibold text-gray-700 dark:text-gray-300">
              {rows.map(row => (
                <tr key={row.code} className="hover:bg-gray-50/40 dark:hover:bg-white/2 transition-colors">
                  <td className="py-2.5 pr-3">
                    <Link
                      href={`/admin/orders?coupon=${encodeURIComponent(row.code)}&timeRange=all`}
                      className="inline-flex items-center px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-black tracking-wider hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors pressable"
                      title={`View all orders using ${row.code}`}
                    >
                      {row.code}
                    </Link>
                  </td>
                  <td className="py-2.5 pr-3 text-right tabular-nums font-black text-gray-900 dark:text-white">
                    <Link
                      href={`/admin/orders?coupon=${encodeURIComponent(row.code)}&timeRange=all`}
                      className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors pressable"
                      title={`View all orders using ${row.code}`}
                    >
                      {row.orders}
                    </Link>
                  </td>
                  <td className="py-2.5 pr-3 text-right tabular-nums text-emerald-600 dark:text-emerald-400">{formatPrice(row.couponDiscount, currencySymbol)}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums text-amber-600 dark:text-amber-400">{formatPrice(row.volumeDiscount, currencySymbol)}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums font-black">{formatPrice(row.totalDiscount, currencySymbol)}</td>
                  <td className="py-2.5 text-right tabular-nums font-black text-gray-900 dark:text-white">{formatPrice(row.revenue, currencySymbol)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-gray-200 dark:border-gray-700 text-[11px] font-black text-gray-900 dark:text-white">
                <td className="py-2.5 pr-3">Total</td>
                <td className="py-2.5 pr-3 text-right tabular-nums">{couponOrders}</td>
                <td className="py-2.5 pr-3 text-right tabular-nums">{formatPrice(couponDiscountTotal, currencySymbol)}</td>
                <td className="py-2.5 pr-3 text-right tabular-nums">{formatPrice(rows.reduce((s, r) => s + r.volumeDiscount, 0), currencySymbol)}</td>
                <td className="py-2.5 pr-3 text-right tabular-nums">{formatPrice(rows.reduce((s, r) => s + r.totalDiscount, 0), currencySymbol)}</td>
                <td className="py-2.5 text-right tabular-nums">{formatPrice(totalRevenue, currencySymbol)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
