'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Copy, Check } from '@/components/common/Icons';
import { toast } from 'sonner';

interface StructuredNotesListProps {
  notes?: string | null;
  emailHrefOverride?: string;
}

interface FieldTone {
  rowClass: string;
  labelClass: string;
  valueClass: string;
  dotClass: string;
  type: 'address' | 'city' | 'phone' | 'email' | 'payment' | 'coords' | 'note' | 'default';
}

function getFieldTone(rawLabel: string): FieldTone {
  const key = rawLabel.toLowerCase().trim();
  if (key.includes('address') || key.includes('apt') || key.includes('suite')) {
    return {
      type: 'address',
      rowClass: 'bg-indigo-50/60 dark:bg-indigo-950/25 border-indigo-200/70 dark:border-indigo-800/40',
      labelClass: 'text-indigo-700 dark:text-indigo-300',
      valueClass: 'text-gray-900 dark:text-gray-100 font-medium',
      dotClass: 'bg-indigo-500',
    };
  }
  if (key === 'city') {
    return {
      type: 'city',
      rowClass: 'bg-sky-50/80 dark:bg-sky-950/30 border-sky-200/80 dark:border-sky-800/50',
      labelClass: 'text-sky-700 dark:text-sky-300',
      valueClass: 'text-sky-900 dark:text-sky-100 font-bold',
      dotClass: 'bg-sky-500',
    };
  }
  if (key.includes('phone') || key.includes('whatsapp') || key.includes('mobile')) {
    return {
      type: 'phone',
      rowClass: 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200/80 dark:border-emerald-800/45',
      labelClass: 'text-emerald-700 dark:text-emerald-300',
      valueClass: 'text-emerald-900 dark:text-emerald-100 font-semibold font-mono',
      dotClass: 'bg-emerald-500',
    };
  }
  if (key === 'contact' || key.includes('email')) {
    return {
      type: 'email',
      rowClass: 'bg-blue-50/75 dark:bg-blue-950/30 border-blue-200/80 dark:border-blue-800/50',
      labelClass: 'text-blue-700 dark:text-blue-300',
      valueClass: 'text-[#2c6ecb] dark:text-blue-300 font-semibold',
      dotClass: 'bg-blue-500',
    };
  }
  if (key.includes('payment')) {
    return {
      type: 'payment',
      rowClass: 'bg-amber-50/85 dark:bg-amber-950/30 border-amber-200/90 dark:border-amber-800/50',
      labelClass: 'text-amber-800 dark:text-amber-300',
      valueClass: 'text-amber-950 dark:text-amber-100 font-bold',
      dotClass: 'bg-amber-500',
    };
  }
  if (key.includes('postal') || key.includes('coord') || key.includes('gps')) {
    return {
      type: 'coords',
      rowClass: 'bg-violet-50/70 dark:bg-violet-950/25 border-violet-200/80 dark:border-violet-800/45',
      labelClass: 'text-violet-700 dark:text-violet-300',
      valueClass: 'text-violet-900 dark:text-violet-100 font-mono font-medium',
      dotClass: 'bg-violet-500',
    };
  }
  return {
    type: 'default',
    rowClass: 'bg-slate-50/80 dark:bg-slate-900/50 border-slate-200/80 dark:border-slate-700/60',
    labelClass: 'text-slate-700 dark:text-slate-300',
    valueClass: 'text-gray-800 dark:text-gray-200 font-medium',
    dotClass: 'bg-slate-400',
  };
}

/**
 * Shared color-coded renderer for structured order & abandoned cart notes.
 * Highlights customer instructions in blue, color-codes structured fields,
 * and includes 1-click Copy buttons on every row and Note block.
 */
export function StructuredNotesList({ notes, emailHrefOverride }: StructuredNotesListProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (!notes || !notes.trim()) {
    return <p className="text-xs text-gray-500 dark:text-gray-400 italic">No notes</p>;
  }

  const lines = notes.split('\n').map((l) => l.trim()).filter(Boolean);
  const customerNotes: string[] = [];
  const structuredLines: Array<{ label: string; value: string }> = [];

  for (const line of lines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx > 0) {
      const label = line.substring(0, colonIdx).trim();
      const value = line.substring(colonIdx + 1).trim();
      if (label.toLowerCase() === 'notes' || label.toLowerCase() === 'note') {
        if (value) customerNotes.push(value);
      } else {
        structuredLines.push({ label, value });
      }
    } else {
      customerNotes.push(line);
    }
  }

  const handleCopy = async (key: string, text: string, label: string) => {
    const clean = text.trim();
    if (!clean) return;
    try {
      await navigator.clipboard.writeText(clean);
      setCopiedKey(key);
      toast.success(`${label} copied`);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1500);
    } catch {
      toast.error(`Failed to copy ${label.toLowerCase()}`);
    }
  };

  return (
    <div className="space-y-2 text-xs min-w-0 max-w-full overflow-hidden break-words [overflow-wrap:anywhere]">
      {customerNotes.length > 0 && (
        <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/35 border border-blue-200/90 dark:border-blue-800/60 text-blue-800 dark:text-blue-200 min-w-0 shadow-2xs">
          <div className="flex items-center justify-between gap-2 mb-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-400 shrink-0" />
              <span>Customer / Note</span>
            </div>
            <button
              type="button"
              onClick={() => handleCopy('customer-note', customerNotes.join(' · '), 'Note')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-blue-200 dark:border-blue-700 bg-white/80 dark:bg-blue-950/60 text-[10px] font-semibold text-blue-700 dark:text-blue-300 hover:bg-white cursor-pointer shrink-0"
              title="Copy customer note"
            >
              {copiedKey === 'customer-note' ? <Check className="h-2.5 w-2.5 text-emerald-500" /> : <Copy className="h-2.5 w-2.5" />}
              <span>{copiedKey === 'customer-note' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <p className="font-semibold text-xs leading-relaxed break-words [overflow-wrap:anywhere]">
            {customerNotes.join(' · ')}
          </p>
        </div>
      )}

      {structuredLines.length > 0 && (
        <div className="space-y-1.5 pt-0.5 min-w-0">
          {structuredLines.map((entry, idx) => {
            const tone = getFieldTone(entry.label);
            const cleanVal = entry.value;
            const rowKey = `row-${idx}`;
            const couponMatch = /^Coupon Discount\s*\(([^)]+)\)$/i.exec(entry.label.trim());
            const couponCode = couponMatch?.[1]?.trim().toUpperCase() || null;
            return (
              <div
                key={idx}
                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[12px] min-w-0 ${tone.rowClass}`}
              >
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0 flex-1">
                  <span className={`inline-flex items-center gap-1.5 font-bold shrink-0 text-[11px] ${tone.labelClass}`}>
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${tone.dotClass}`} />
                    {couponCode ? (
                      <span>
                        Coupon Discount (
                        <Link
                          href={`/admin/orders?coupon=${encodeURIComponent(couponCode)}&timeRange=all`}
                          className="underline decoration-dotted underline-offset-2 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors pressable cursor-pointer"
                          title={`View all orders using ${couponCode}`}
                        >
                          {couponCode}
                        </Link>
                        ):
                      </span>
                    ) : (
                      <span>{entry.label}:</span>
                    )}
                  </span>
                  {tone.type === 'phone' && cleanVal ? (
                    <a
                      href={`tel:${cleanVal.replace(/[\s\-\(\)]/g, '')}`}
                      className={`break-all [overflow-wrap:anywhere] min-w-0 text-[11.5px] hover:underline ${tone.valueClass}`}
                    >
                      {cleanVal}
                    </a>
                  ) : tone.type === 'email' && cleanVal && cleanVal.includes('@') ? (
                    <a
                      href={emailHrefOverride || `mailto:${cleanVal}`}
                      className={`break-all [overflow-wrap:anywhere] min-w-0 text-[11.5px] hover:underline ${tone.valueClass}`}
                      title="Email customer with pre-filled details"
                    >
                      {cleanVal}
                    </a>
                  ) : tone.type === 'payment' ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-100/90 dark:bg-amber-900/50 border border-amber-300/70 dark:border-amber-700/60 text-amber-900 dark:text-amber-200 font-bold text-[11px]">
                      {cleanVal}
                    </span>
                  ) : tone.type === 'city' ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-sky-100/90 dark:bg-sky-900/50 border border-sky-300/70 dark:border-sky-700/60 text-sky-900 dark:text-sky-100 font-bold text-[11px]">
                      {cleanVal}
                    </span>
                  ) : (
                    <span className={`break-all [overflow-wrap:anywhere] min-w-0 text-[11.5px] ${tone.valueClass}`}>
                      {cleanVal}
                    </span>
                  )}
                </div>
                {cleanVal && (
                  <button
                    type="button"
                    onClick={() => handleCopy(rowKey, cleanVal, entry.label)}
                    className="inline-flex items-center justify-center p-1 rounded border border-black/10 dark:border-white/10 bg-white/75 dark:bg-black/20 text-gray-500 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white cursor-pointer shrink-0 transition-colors"
                    title={`Copy ${entry.label}`}
                  >
                    {copiedKey === rowKey ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
