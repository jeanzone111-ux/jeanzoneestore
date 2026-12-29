'use client';

import React, { useState } from 'react';
import { Check, ChevronDown, Copy, Loader2, WhatsAppIcon } from '@/components/common/Icons';
import { QrCode } from 'lucide-react';
import { toast } from 'sonner';
import { cleanWhatsAppPhone } from '@/lib/utils/whatsapp';
import {
  DEFAULT_WHATSAPP_PAYMENT_MSG,
  parsePaymentInstructions,
} from '@/lib/utils/paymentInstructions';

interface AccountField {
  key: 'bank' | 'title' | 'number';
  label: string;
  value: string;
  mono?: boolean;
}

interface PaymentInstructionsCardProps {
  instructions: string;
  variant?: 'checkout' | 'success';
  orderNumber?: string;
  orderTotalText?: string;
}

export default function PaymentInstructionsCard({
  instructions,
  variant = 'checkout',
  orderNumber,
  orderTotalText,
}: PaymentInstructionsCardProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copyingKey, setCopyingKey] = useState<string | null>(null);
  const [qrExpanded, setQrExpanded] = useState(variant === 'success');

  const cfg = parsePaymentInstructions(instructions);

  const fields: AccountField[] = [];
  if (cfg.show_bank_name && cfg.bank_name) {
    fields.push({ key: 'bank', label: 'Bank Name', value: cfg.bank_name });
  }
  if (cfg.show_account_title && cfg.account_title) {
    fields.push({ key: 'title', label: 'Account Title', value: cfg.account_title });
  }
  if (cfg.show_account_number && cfg.account_number) {
    fields.push({ key: 'number', label: 'Account Number', value: cfg.account_number, mono: true });
  }

  const cleanWa = cfg.show_whatsapp && cfg.whatsapp_number ? cleanWhatsAppPhone(cfg.whatsapp_number) : '';
  const waTextParts = [
    cfg.whatsapp_message || DEFAULT_WHATSAPP_PAYMENT_MSG,
    orderNumber ? `Order #: ${orderNumber}` : '',
    orderTotalText ? `Amount: ${orderTotalText}` : '',
  ].filter(Boolean);
  const waHref = cleanWa
    ? `https://wa.me/${cleanWa}?text=${encodeURIComponent(waTextParts.join('\n'))}`
    : '';

  const qrPayload = cfg.qr_data.trim();
  const showQrOption = cfg.show_qr && Boolean(qrPayload);
  const qrImageUrl = showQrOption
    ? `https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=6&data=${encodeURIComponent(qrPayload)}`
    : '';

  const handleCopy = async (field: AccountField) => {
    setCopyingKey(field.key);
    try {
      await navigator.clipboard.writeText(field.value);
      setCopiedKey(field.key);
      toast.success(`${field.label} copied!`);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === field.key ? null : prev));
      }, 2200);
    } catch {
      toast.error(`Please copy ${field.label} manually.`);
    } finally {
      setCopyingKey(null);
    }
  };

  const hasCustomNote = Boolean(cfg.show_custom_note && cfg.custom_note);
  if (fields.length === 0 && !showQrOption && !waHref && !hasCustomNote) {
    return null;
  }

  const containerClass =
    variant === 'success'
      ? 'p-4 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900/30 space-y-3'
      : 'p-4 bg-gray-50 dark:bg-gray-900/50 rounded-xl border border-gray-200 dark:border-gray-800/80 space-y-3 shadow-inner animate-fade-in';

  return (
    <div className={containerClass}>
      {variant === 'checkout' && (
        <div className="flex items-center justify-between gap-2">
          <span className="font-extrabold text-gray-800 dark:text-gray-200 uppercase tracking-wider text-[10.5px]">
            📋 Payment Instructions
          </span>
        </div>
      )}

      {/* 3 Separate Account Detail Rows (Bank Name, Account Title, Account Number) */}
      {fields.length > 0 && (
        <div className="space-y-2">
          {fields.map((f) => {
            const isCopied = copiedKey === f.key;
            const isCopying = copyingKey === f.key;
            return (
              <div
                key={f.key}
                className="flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl bg-white dark:bg-[#16162a] border border-gray-200/90 dark:border-gray-800 shadow-2xs"
              >
                <div className="min-w-0 flex-1">
                  <span className="block text-[10px] font-extrabold uppercase tracking-wider text-gray-400">
                    {f.label}
                  </span>
                  <span
                    className={`block text-xs sm:text-[13px] font-bold text-gray-900 dark:text-white break-all mt-0.5 ${
                      f.mono ? 'font-mono tracking-wide' : ''
                    }`}
                  >
                    {f.value}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(f)}
                  disabled={isCopying}
                  aria-label={`Copy ${f.label}`}
                  className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer disabled:opacity-60 ${
                    isCopied
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                      : 'bg-gray-50 hover:bg-gray-100 text-gray-700 border-gray-200 dark:bg-white/5 dark:hover:bg-white/10 dark:text-gray-200 dark:border-gray-700'
                  }`}
                >
                  {isCopying ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : isCopied ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{isCopied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Well-Organized Expand / Collapse Scan & Pay QR Card (Checkout + Order Success) */}
      {showQrOption && (
        <div className="rounded-xl bg-white dark:bg-[#16162a] border border-gray-200/90 dark:border-gray-800 overflow-hidden shadow-2xs">
          <button
            type="button"
            onClick={() => setQrExpanded((v) => !v)}
            aria-expanded={qrExpanded}
            className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 text-left hover:bg-gray-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer touch-manipulation active:scale-[0.99]"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#e94560]/10 text-[#e94560] flex items-center justify-center shrink-0">
                <QrCode className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="block text-xs font-extrabold text-gray-900 dark:text-white truncate">
                  {cfg.qr_label || 'Scan & Pay QR'}
                </span>
                <span className="block text-[10.5px] text-gray-500 dark:text-gray-400">
                  {qrExpanded ? 'Tap to hide QR code' : 'Tap to show QR & scan in your Bank App'}
                </span>
              </div>
            </div>
            <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-white/10 text-[11px] font-bold text-gray-700 dark:text-gray-200">
              <span>{qrExpanded ? 'Hide QR' : 'Show QR'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${qrExpanded ? 'rotate-180' : ''}`}
              />
            </span>
          </button>

          {qrExpanded && (
            <div className="px-3 pb-3 pt-2.5 border-t border-gray-100 dark:border-gray-800 flex flex-col sm:flex-row items-center sm:items-start gap-3.5 animate-in fade-in zoom-in-95 duration-200">
              <div className="w-28 h-28 rounded-xl bg-white p-1.5 border border-gray-200 shrink-0 flex items-center justify-center shadow-2xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qrImageUrl}
                  alt={cfg.qr_label || 'Scan & Pay QR'}
                  width={100}
                  height={100}
                  loading="lazy"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="min-w-0 flex-1 space-y-2 text-center sm:text-left">
                <p className="text-[11.5px] text-gray-600 dark:text-gray-300 leading-relaxed">
                  Apni <strong>Bank App</strong> (Meezan, HBL, EasyPaisa, JazzCash, NayaPay, SadaPay) open karein → <strong>Scan &amp; Pay / QR Scanner</strong> ke andar ja kar is QR code ko scan karein.
                </p>
                <div className="flex flex-wrap justify-center sm:justify-start gap-1.5">
                  <span className="px-2 py-0.5 rounded-md bg-gray-100 dark:bg-white/10 text-[10px] font-bold text-gray-700 dark:text-gray-300">
                    1. Open Bank App
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-gray-100 dark:bg-white/10 text-[10px] font-bold text-gray-700 dark:text-gray-300">
                    2. Tap QR Scan
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-gray-100 dark:bg-white/10 text-[10px] font-bold text-gray-700 dark:text-gray-300">
                    3. Pay &amp; Send Screenshot
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Custom Note / Instructions (supports Urdu & English) */}
      {cfg.show_custom_note && cfg.custom_note && (
        <div className="text-xs sm:text-[13px] text-gray-700 dark:text-gray-300 leading-relaxed whitespace-pre-line pt-0.5">
          {cfg.custom_note}
        </div>
      )}

      {/* 1-Tap WhatsApp Screenshot Redirect Button */}
      {waHref && (
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] active:scale-[0.98] text-white text-xs sm:text-[13px] font-extrabold shadow-sm transition-all cursor-pointer"
        >
          <WhatsAppIcon className="w-4 h-4 fill-current shrink-0" />
          <span>Send Payment Screenshot on WhatsApp</span>
        </a>
      )}
    </div>
  );
}
