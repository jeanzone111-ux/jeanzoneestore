'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { Order } from '@/lib/types';
import { formatPrice } from '@/lib/utils/whatsapp';
import { Modal } from '@/components/common/Modal';
import { UnifiedSearchInput } from '@/components/common/UnifiedSearchInput';
import {
  Plus,
  Edit,
  Trash2,
  Loader2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Download,
  Users,
  RefreshCw,
} from '@/components/common/Icons';
import { toast } from 'sonner';

export interface OrderBooker {
  id: string;
  name: string;
  code: string;
  commission_type: 'fixed_per_order' | 'percent_of_sales';
  commission_value: number;
  is_active: boolean;
  notes?: string | null;
}

interface BookerCommissionReportProps {
  orders: Order[];
  currencySymbol: string;
  onSyncCourierStatus?: () => void;
  isSyncingCourier?: boolean;
}

function orderMatchesTag(order: Order, code: string): boolean {
  const clean = code.trim().replace(/^#/, '').toLowerCase();
  if (!clean) return false;
  const hay = `${order.notes || ''}\n${order.staff_notes || ''}`.toLowerCase();
  if (!hay) return false;
  // Match `#code` or standalone word `code` (word-boundary safe so "ali" doesn't match "quality")
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:#${escaped}|\\b${escaped}\\b)`, 'i');
  return re.test(hay);
}

export default function BookerCommissionReport({
  orders,
  currencySymbol,
  onSyncCourierStatus,
  isSyncingCourier = false,
}: BookerCommissionReportProps) {
  const [bookers, setBookers] = useState<OrderBooker[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Add/Edit Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<OrderBooker | null>(null);
  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formType, setFormType] = useState<'fixed_per_order' | 'percent_of_sales'>('fixed_per_order');
  const [formValue, setFormValue] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/reporting/bookers', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d && Array.isArray(d.bookers)) {
          setBookers(d.bookers as OrderBooker[]);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => { active = false; };
  }, []);

  const openAddModal = () => {
    setEditing(null);
    setFormName('');
    setFormCode('');
    setFormType('fixed_per_order');
    setFormValue('50');
    setIsModalOpen(true);
  };

  const openEditModal = (b: OrderBooker) => {
    setEditing(b);
    setFormName(b.name);
    setFormCode(b.code);
    setFormType(b.commission_type);
    setFormValue(String(b.commission_value ?? 0));
    setIsModalOpen(true);
  };

  const handleSave = async () => {
    const name = formName.trim();
    const code = (formCode.trim() || name).replace(/^#/, '').replace(/\s+/g, '').toLowerCase();
    if (!name || !code) {
      toast.error('Enter team member name and note tag');
      return;
    }
    setIsSaving(true);
    try {
      const res = await fetch('/api/admin/reporting/bookers', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          id: editing?.id,
          name,
          code,
          commission_type: formType,
          commission_value: Math.max(0, parseFloat(formValue) || 0),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { booker?: OrderBooker; error?: string };
      if (!res.ok || !json.booker) throw new Error(json.error || 'Failed to save team member');
      setBookers((prev) =>
        editing ? prev.map((x) => (x.id === editing.id ? json.booker! : x)) : [...prev, json.booker!]
      );
      toast.success(editing ? 'Updated team member' : `Added ${name} (#${code})`);
      setIsModalOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/admin/reporting/bookers?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (!res.ok) throw new Error('Delete failed');
      setBookers((prev) => prev.filter((x) => x.id !== id));
      toast.success('Team member removed');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setDeletingId(null);
    }
  };

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookers
      .filter((b) => !q || b.name.toLowerCase().includes(q) || b.code.toLowerCase().includes(q))
      .map((b) => {
        const matched = orders.filter((o) => orderMatchesTag(o, b.code));
        const delivered = matched.filter((o) => o.status === 'delivered');
        const cancelled = matched.filter((o) => o.status === 'cancelled' || o.status === 'refunded');
        const inProgress = matched.filter(
          (o) => o.status !== 'delivered' && o.status !== 'cancelled' && o.status !== 'refunded'
        );
        const deliveredSales = delivered.reduce((s, o) => s + Number(o.total || 0), 0);
        const totalBookedSales = matched
          .filter((o) => o.status !== 'cancelled' && o.status !== 'refunded')
          .reduce((s, o) => s + Number(o.total || 0), 0);
        const payable =
          b.commission_type === 'percent_of_sales'
            ? Math.round((deliveredSales * Number(b.commission_value || 0)) / 100)
            : delivered.length * Number(b.commission_value || 0);
        const deliveryRate = matched.length > 0 ? Math.round((delivered.length / matched.length) * 100) : 0;

        return {
          booker: b,
          matched,
          deliveredCount: delivered.length,
          inProgressCount: inProgress.length,
          cancelledCount: cancelled.length,
          deliveredSales,
          totalBookedSales,
          payable,
          deliveryRate,
        };
      });
  }, [bookers, orders, search]);

  const grandTotals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        booked: acc.booked + r.matched.length,
        delivered: acc.delivered + r.deliveredCount,
        inProgress: acc.inProgress + r.inProgressCount,
        cancelled: acc.cancelled + r.cancelledCount,
        deliveredSales: acc.deliveredSales + r.deliveredSales,
        payable: acc.payable + r.payable,
      }),
      { booked: 0, delivered: 0, inProgress: 0, cancelled: 0, deliveredSales: 0, payable: 0 }
    );
  }, [rows]);

  const exportCsv = () => {
    const headers = ['Team Member', 'Note Tag', 'Rate', 'Total Booked', 'Delivered', 'In-Progress', 'Cancelled', 'Delivery %', 'Delivered Sales', 'Payable Commission'];
    const csvEsc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [headers.join(',')];
    rows.forEach((r) => {
      const rateStr =
        r.booker.commission_type === 'percent_of_sales'
          ? `${r.booker.commission_value}%`
          : `${currencySymbol} ${r.booker.commission_value}/order`;
      lines.push(
        [
          r.booker.name,
          `#${r.booker.code}`,
          rateStr,
          r.matched.length,
          r.deliveredCount,
          r.inProgressCount,
          r.cancelledCount,
          `${r.deliveryRate}%`,
          r.deliveredSales,
          r.payable,
        ]
          .map(csvEsc)
          .join(',')
      );
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `team-booker-payout-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-black text-gray-900 dark:text-white flex items-center gap-2">
              <Users className="h-4 w-4 text-indigo-500" />
              <span>Team / Order Bookers Payout (Note Tag Matching)</span>
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Team members write their tag (e.g. <code className="font-mono font-bold text-indigo-600 dark:text-indigo-400">#staff1</code>) in the checkout Note box. Commission calculates strictly on <b>Delivered</b> orders in the selected Date Range.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onSyncCourierStatus && (
              <button
                type="button"
                onClick={onSyncCourierStatus}
                disabled={isSyncingCourier}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
              >
                {isSyncingCourier ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                <span>{isSyncingCourier ? 'Syncing...' : 'Sync Courier'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Team Member</span>
            </button>
            {rows.length > 0 && (
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/5 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>CSV</span>
              </button>
            )}
          </div>
        </div>

        {bookers.length > 0 && (
          <UnifiedSearchInput
            value={search}
            onChange={setSearch}
            placeholder="Filter team member by name or #tag..."
            resultCount={rows.length}
          />
        )}
      </div>

      {isLoading ? (
        <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 py-12 flex items-center justify-center gap-2 text-xs font-bold text-gray-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading team bookers...</span>
        </div>
      ) : rows.length === 0 ? (
        <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-dashed border-gray-200 dark:border-gray-800 py-12 text-center space-y-2">
          <p className="text-sm font-bold text-gray-700 dark:text-gray-300">No team members added yet</p>
          <p className="text-xs text-gray-400">
            Click &ldquo;Add Team Member&rdquo; (e.g. Staff 1 → tag <code className="font-mono">#staff1</code> → Rs. 50/delivered order).
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => {
            const isOpen = expandedId === r.booker.id;
            const rateLabel =
              r.booker.commission_type === 'percent_of_sales'
                ? `${r.booker.commission_value}% of delivered`
                : `${formatPrice(r.booker.commission_value, currencySymbol)} / delivered`;

            return (
              <div
                key={r.booker.id}
                className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 overflow-hidden shadow-xs"
              >
                <div className="p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : r.booker.id)}
                      className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 cursor-pointer shrink-0"
                    >
                      {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </button>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-gray-900 dark:text-white">{r.booker.name}</span>
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] font-mono font-extrabold text-amber-800 dark:text-amber-300">
                          #{r.booker.code}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-gray-100 dark:bg-white/10 text-[10px] font-bold text-gray-600 dark:text-gray-300">
                          {rateLabel}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 mt-1 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                        <span>Booked: <b className="text-gray-900 dark:text-white">{r.matched.length}</b></span>
                        <span>Delivered: <b className="text-emerald-600 dark:text-emerald-400">{r.deliveredCount}</b> ({r.deliveryRate}%)</span>
                        <span>In-Progress: <b className="text-blue-600 dark:text-blue-400">{r.inProgressCount}</b></span>
                        <span>Cancelled: <b className="text-red-500">{r.cancelledCount}</b></span>
                        <span>Delivered Sales: <b className="text-gray-900 dark:text-white">{formatPrice(r.deliveredSales, currencySymbol)}</b></span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-2.5 shrink-0">
                    <div className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-right">
                      <div className="text-[9px] font-black uppercase text-emerald-700 dark:text-emerald-400">Payable</div>
                      <div className="text-sm font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                        {formatPrice(r.payable, currencySymbol)}
                      </div>
                    </div>

                    <a
                      href={`/admin/orders?note=${encodeURIComponent(`#${r.booker.code}`)}&timeRange=all`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 inline-flex items-center gap-1"
                      title="Open in Orders Log"
                    >
                      <span>Orders</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>

                    <button
                      type="button"
                      onClick={() => openEditModal(r.booker)}
                      className="p-2 rounded-xl border border-gray-200 dark:border-gray-700 text-gray-500 hover:text-indigo-600 cursor-pointer"
                      title="Edit rate"
                    >
                      <Edit className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(r.booker.id)}
                      disabled={deletingId === r.booker.id}
                      className="p-2 rounded-xl border border-gray-200 dark:border-gray-700 text-gray-400 hover:text-red-600 cursor-pointer disabled:opacity-40"
                      title="Remove"
                    >
                      {deletingId === r.booker.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="border-t border-gray-100 dark:border-gray-800 bg-gray-50/80 dark:bg-[#101020] px-3 sm:px-4 py-2.5">
                    {r.matched.length === 0 ? (
                      <div className="py-4 text-center text-xs text-gray-400 font-semibold">
                        No orders with <code className="font-mono">#{r.booker.code}</code> in this date range
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="border-b border-gray-200 dark:border-gray-800 text-[10px] font-black uppercase text-gray-400">
                              <th className="py-1.5 pr-3">Order #</th>
                              <th className="py-1.5 pr-3">Customer</th>
                              <th className="py-1.5 pr-3">Date</th>
                              <th className="py-1.5 pr-3">Status</th>
                              <th className="py-1.5 pr-3 text-right">Order Total</th>
                              <th className="py-1.5 text-right">Commission</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100 dark:divide-gray-800/60 font-semibold">
                            {r.matched.map((o) => {
                              const isDel = o.status === 'delivered';
                              const comm = isDel
                                ? r.booker.commission_type === 'percent_of_sales'
                                  ? Math.round((Number(o.total || 0) * Number(r.booker.commission_value || 0)) / 100)
                                  : Number(r.booker.commission_value || 0)
                                : 0;
                              return (
                                <tr key={o.id}>
                                  <td className="py-2 pr-3 whitespace-nowrap">
                                    <a
                                      href={`/admin/orders/detail?id=${encodeURIComponent(o.id)}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 font-black text-indigo-600 dark:text-indigo-400 hover:underline"
                                    >
                                      <span>{o.order_number}</span>
                                      <ExternalLink className="h-3 w-3 opacity-70" />
                                    </a>
                                  </td>
                                  <td className="py-2 pr-3 text-gray-800 dark:text-gray-200">{o.customer_name || 'Guest'}</td>
                                  <td className="py-2 pr-3 text-gray-500 whitespace-nowrap tabular-nums">
                                    {new Date(o.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' })}
                                  </td>
                                  <td className="py-2 pr-3 capitalize">{o.status.replace(/_/g, ' ')}</td>
                                  <td className="py-2 pr-3 text-right tabular-nums">{formatPrice(o.total, currencySymbol)}</td>
                                  <td className="py-2 text-right font-black tabular-nums text-emerald-600 dark:text-emerald-400">
                                    {isDel ? formatPrice(comm, currencySymbol) : '—'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* Grand Payout Summary */}
          <div className="bg-gray-900 dark:bg-[#121226] text-white rounded-2xl p-4 border border-gray-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                Total Team Payout Summary
              </div>
              <div className="text-sm font-black mt-0.5">
                {grandTotals.booked} Booked · {grandTotals.delivered} Delivered · {grandTotals.inProgress} In-Progress · {grandTotals.cancelled} Cancelled
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <div className="text-[10px] uppercase font-bold text-gray-400">Delivered Sales</div>
                <div className="text-base font-black tabular-nums">{formatPrice(grandTotals.deliveredSales, currencySymbol)}</div>
              </div>
              <div className="text-right border-l border-gray-700 pl-4">
                <div className="text-[10px] uppercase font-bold text-emerald-400">Total Payable</div>
                <div className="text-base font-black text-emerald-400 tabular-nums">{formatPrice(grandTotals.payable, currencySymbol)}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Team Member Modal */}
      <Modal
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        variant="sheet"
        size="sm"
        title={editing ? 'Edit Team Member' : 'Add Team Member (Note Tag)'}
        footer={
          <div className="flex justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-3.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-600 dark:text-gray-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{editing ? 'Update' : 'Save Member'}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-1">Member Name</label>
            <input
              type="text"
              value={formName}
              onChange={(e) => {
                setFormName(e.target.value);
                if (!editing && !formCode) {
                  // let user keep custom code or default to lowercase name on save
                }
              }}
              placeholder="e.g. Staff 1"
              className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-[#0f0f1b] px-3 py-2 text-sm font-semibold text-gray-900 dark:text-white focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-1">
              Note Tag Keyword (written in checkout Note box)
            </label>
            <div className="flex items-center rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-[#0f0f1b] px-3 py-2">
              <span className="text-sm font-black text-amber-600 mr-1">#</span>
              <input
                type="text"
                value={formCode}
                onChange={(e) => setFormCode(e.target.value.replace(/^#/, '').replace(/\s+/g, ''))}
                placeholder="staff1"
                className="w-full bg-transparent text-sm font-mono font-bold text-gray-900 dark:text-white focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-1">Commission Type</label>
              <select
                value={formType}
                onChange={(e) => setFormType(e.target.value as 'fixed_per_order' | 'percent_of_sales')}
                className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-[#0f0f1b] px-2.5 py-2 text-xs font-bold text-gray-900 dark:text-white focus:outline-none"
              >
                <option value="fixed_per_order">Fixed {currencySymbol} / Delivered</option>
                <option value="percent_of_sales">% of Delivered Sales</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-600 dark:text-gray-300 mb-1">
                {formType === 'percent_of_sales' ? 'Percentage (%)' : `Amount (${currencySymbol})`}
              </label>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={formValue}
                onChange={(e) => setFormValue(e.target.value)}
                placeholder={formType === 'percent_of_sales' ? '5' : '50'}
                className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-[#0f0f1b] px-3 py-2 text-sm font-bold text-gray-900 dark:text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
