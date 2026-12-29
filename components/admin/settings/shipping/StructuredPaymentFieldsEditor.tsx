'use client';

import React from 'react';
import {
  parsePaymentInstructions,
  serializePaymentInstructions,
  StructuredPaymentConfig,
} from '@/lib/utils/paymentInstructions';

interface StructuredPaymentFieldsEditorProps {
  value: string;
  onChange: (serialized: string) => void;
}

export default function StructuredPaymentFieldsEditor({
  value,
  onChange,
}: StructuredPaymentFieldsEditorProps) {
  const cfg = parsePaymentInstructions(value);

  const patch = (next: Partial<StructuredPaymentConfig>) => {
    onChange(serializePaymentInstructions({ ...cfg, ...next }));
  };

  return (
    <div className="p-3 rounded-xl bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-800 space-y-2.5 text-xs">
      <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-gray-500">
        Payment Account Details, WhatsApp Screenshot &amp; QR (Toggle Any Field ON/OFF)
      </div>

      {/* 1. Bank Name */}
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={cfg.show_bank_name}
          onChange={(e) => patch({ show_bank_name: e.target.checked })}
          title="Show Bank Name"
          className="h-4 w-4 accent-[#e94560] shrink-0 cursor-pointer"
        />
        <input
          type="text"
          value={cfg.bank_name}
          onChange={(e) => patch({ bank_name: e.target.value })}
          placeholder="Bank Name (e.g. Meezan Bank / EasyPaisa)"
          className="flex-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-[#0f0f1b] px-2.5 py-1.5 text-xs font-semibold text-gray-900 dark:text-white focus:outline-none focus:border-[#e94560]"
        />
      </div>

      {/* 2. Account Title */}
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={cfg.show_account_title}
          onChange={(e) => patch({ show_account_title: e.target.checked })}
          title="Show Account Title"
          className="h-4 w-4 accent-[#e94560] shrink-0 cursor-pointer"
        />
        <input
          type="text"
          value={cfg.account_title}
          onChange={(e) => patch({ account_title: e.target.value })}
          placeholder="Account Title (e.g. JeanZon)"
          className="flex-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-[#0f0f1b] px-2.5 py-1.5 text-xs font-semibold text-gray-900 dark:text-white focus:outline-none focus:border-[#e94560]"
        />
      </div>

      {/* 3. Account Number / IBAN */}
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={cfg.show_account_number}
          onChange={(e) => patch({ show_account_number: e.target.checked })}
          title="Show Account Number"
          className="h-4 w-4 accent-[#e94560] shrink-0 cursor-pointer"
        />
        <input
          type="text"
          value={cfg.account_number}
          onChange={(e) => patch({ account_number: e.target.value })}
          placeholder="Account Number / IBAN (e.g. PK61MEZN0002830116852020)"
          className="flex-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-[#0f0f1b] px-2.5 py-1.5 text-xs font-mono font-semibold text-gray-900 dark:text-white focus:outline-none focus:border-[#e94560]"
        />
      </div>

      {/* 4. Separate Scan & Pay QR Code Generator (Independent link/text input — never uses Account Number!) */}
      <div className="p-2.5 rounded-lg bg-gray-50 dark:bg-white/5 border border-gray-200/80 dark:border-gray-800 space-y-2">
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className="text-[11px] font-bold text-gray-700 dark:text-gray-200">
            Enable QR Code Generator (Custom Link / Raast / Payment Text)
          </span>
          <input
            type="checkbox"
            checked={cfg.show_qr}
            onChange={(e) => patch({ show_qr: e.target.checked })}
            className="h-4 w-4 accent-[#e94560] cursor-pointer"
          />
        </label>
        {cfg.show_qr && (
          <div className="space-y-1.5">
            <input
              type="text"
              value={cfg.qr_label}
              onChange={(e) => patch({ qr_label: e.target.value })}
              placeholder="QR Heading (e.g. Scan & Pay QR / Raast QR)"
              className="w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#0f0f1b] px-2.5 py-1.5 text-[11px] font-semibold text-gray-900 dark:text-white focus:outline-none focus:border-[#e94560]"
            />
            <textarea
              rows={2}
              value={cfg.qr_data}
              onChange={(e) => patch({ qr_data: e.target.value })}
              placeholder="Paste QR link, Raast/EasyPaisa QR text, or custom text to generate QR..."
              className="w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#0f0f1b] px-2.5 py-1.5 text-[11px] font-mono leading-snug text-gray-900 dark:text-white focus:outline-none focus:border-[#e94560] resize-y min-h-[48px]"
            />
            {cfg.qr_data.trim() && (
              <div className="flex items-center gap-2.5 pt-1">
                <div className="w-16 h-16 rounded-lg bg-white p-1 border border-gray-200 shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=140x140&margin=4&data=${encodeURIComponent(cfg.qr_data.trim())}`}
                    alt="QR Preview"
                    width={56}
                    height={56}
                    loading="lazy"
                    className="w-full h-full object-contain"
                  />
                </div>
                <span className="text-[10.5px] text-gray-500 leading-snug">
                  Live QR generated strictly from your QR input above (separate from Account Number).
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 5. WhatsApp Screenshot Redirect */}
      <div className="space-y-1.5 pt-0.5">
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={cfg.show_whatsapp}
            onChange={(e) => patch({ show_whatsapp: e.target.checked })}
            title="Show WhatsApp Screenshot Button"
            className="h-4 w-4 accent-[#e94560] shrink-0 cursor-pointer"
          />
          <input
            type="text"
            value={cfg.whatsapp_number}
            onChange={(e) => patch({ whatsapp_number: e.target.value })}
            placeholder="WhatsApp Number for Payment Screenshot (e.g. 03704440072)"
            className="flex-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-[#0f0f1b] px-2.5 py-1.5 text-xs font-semibold text-gray-900 dark:text-white focus:outline-none focus:border-[#e94560]"
          />
        </div>
        {cfg.show_whatsapp && (
          <div className="space-y-1.5 pl-6">
            <textarea
              rows={2}
              dir="auto"
              value={cfg.whatsapp_message}
              onChange={(e) => patch({ whatsapp_message: e.target.value })}
              placeholder="Pre-filled WhatsApp message when customer clicks button..."
              className="w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-[#0f0f1b] px-2.5 py-2 text-[11.5px] font-medium leading-relaxed text-gray-800 dark:text-gray-200 focus:outline-none focus:border-[#e94560] resize-y min-h-[58px]"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold text-gray-400">Presets:</span>
              {[
                {
                  label: 'Roman Urdu',
                  text: 'Assalam-o-Alaikum! Main ne apnay order ki advance payment transfer kar di hai, payment screenshot verify kar lein.',
                },
                {
                  label: 'اردو',
                  text: 'السلام علیکم! میں نے اپنے آرڈر کی ایڈوانس پیمنٹ ٹرانسفر کر دی ہے، براہ کرم اسکرین شاٹ ویریفائی کر لیں۔',
                },
                {
                  label: 'English',
                  text: 'Hello! I have transferred the advance payment for my order. Please verify the attached payment screenshot.',
                },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => patch({ whatsapp_message: preset.text })}
                  className="px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-bold cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 6. Custom Note / Urdu Instructions */}
      <div className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={cfg.show_custom_note}
          onChange={(e) => patch({ show_custom_note: e.target.checked })}
          title="Show Custom Note"
          className="h-4 w-4 mt-1.5 accent-[#e94560] shrink-0 cursor-pointer"
        />
        <textarea
          rows={3}
          dir="auto"
          value={cfg.custom_note}
          onChange={(e) => patch({ custom_note: e.target.value })}
          placeholder="Custom Note / Urdu Instructions (e.g. اس اکاؤنٹ میں اماؤنٹ ٹرانسفر کر کے اسکرین شاٹ لازمی بھیجیں)"
          className="flex-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-[#0f0f1b] px-2.5 py-2 text-xs font-medium leading-relaxed text-gray-900 dark:text-white focus:outline-none focus:border-[#e94560] resize-y min-h-[82px]"
        />
      </div>
    </div>
  );
}
