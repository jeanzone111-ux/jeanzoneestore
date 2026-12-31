'use client';

import React, { useState } from 'react';
import { Check, ChevronDown, Copy, Download, Loader2, WhatsAppIcon } from '@/components/common/Icons';
import { Maximize2, QrCode, X } from 'lucide-react';
import { toast } from 'sonner';
import { Modal } from '@/components/common/Modal';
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
  paymentMethodName?: string;
  storeName?: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

async function loadQrBitmap(url: string): Promise<HTMLImageElement> {
  const res = await fetch(url, { mode: 'cors', cache: 'force-cache' });
  if (!res.ok) throw new Error('QR fetch failed');
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });
}

export default function PaymentInstructionsCard({
  instructions,
  variant = 'checkout',
  orderNumber,
  orderTotalText,
  paymentMethodName,
  storeName,
}: PaymentInstructionsCardProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copyingKey, setCopyingKey] = useState<string | null>(null);
  const [qrExpanded, setQrExpanded] = useState(variant === 'success');
  const [qrLightboxOpen, setQrLightboxOpen] = useState(false);
  const [downloadingQr, setDownloadingQr] = useState(false);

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
  const qrTitle = cfg.qr_label || paymentMethodName || 'Scan & Pay QR';
  const qrImageUrl = showQrOption
    ? `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=6&data=${encodeURIComponent(qrPayload)}`
    : '';
  const qrHighResUrl = showQrOption
    ? `https://api.qrserver.com/v1/create-qr-code/?size=600x600&margin=12&data=${encodeURIComponent(qrPayload)}`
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

  const handleDownloadQrCard = async () => {
    if (!qrHighResUrl) return;
    setDownloadingQr(true);
    const safeSlug = (storeName || paymentMethodName || cfg.account_title || 'payment')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'payment';
    const fileName = `${safeSlug}-qr${orderNumber ? `-${orderNumber.replace(/[^a-z0-9-]/gi, '')}` : ''}.png`;

    try {
      const qrImg = await loadQrBitmap(qrHighResUrl);

      const metaRows: Array<{ label: string; value: string; mono?: boolean }> = fields.map((f) => ({
        label: f.label,
        value: f.value,
        mono: f.mono,
      }));
      if (orderNumber) metaRows.push({ label: 'Order #', value: orderNumber, mono: true });
      if (orderTotalText) metaRows.push({ label: 'Amount Payable', value: orderTotalText, mono: true });

      const W = 900;
      const qrBoxSize = 500;
      const rowHeight = 76;
      const headerH = 148;
      const rowsBlockH = metaRows.length > 0 ? metaRows.length * rowHeight + 36 : 0;
      const footerH = 104;
      const H = headerH + qrBoxSize + 64 + rowsBlockH + footerH;

      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      // Background
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, W, H);

      // Outer Card
      drawRoundedRect(ctx, 32, 32, W - 64, H - 64, 36);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#e2e8f0';
      ctx.stroke();

      // Header Accent Banner
      ctx.save();
      drawRoundedRect(ctx, 32, 32, W - 64, headerH, 36);
      ctx.clip();
      ctx.fillStyle = '#1a1a2e';
      ctx.fillRect(32, 32, W - 64, headerH);
      ctx.fillStyle = '#e94560';
      ctx.fillRect(32, 32 + headerH - 8, W - 64, 8);
      ctx.restore();

      // Header Text
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = '700 22px system-ui, -apple-system, sans-serif';
      const topSubtitle = [storeName, paymentMethodName].filter(Boolean).join(' · ').toUpperCase() || 'PAYMENT DETAILS';
      ctx.fillText(topSubtitle.slice(0, 48), W / 2, 88);

      ctx.fillStyle = '#ffffff';
      ctx.font = '800 38px system-ui, -apple-system, sans-serif';
      const mainTitle = wrapCanvasText(ctx, qrTitle, W - 160)[0] || 'Scan & Pay QR';
      ctx.fillText(mainTitle, W / 2, 140);

      // QR Frame
      const qrFrameX = (W - qrBoxSize) / 2;
      const qrFrameY = headerH + 64;
      drawRoundedRect(ctx, qrFrameX, qrFrameY, qrBoxSize, qrBoxSize, 28);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#e2e8f0';
      ctx.stroke();

      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(qrImg, qrFrameX + 26, qrFrameY + 26, qrBoxSize - 52, qrBoxSize - 52);
      ctx.imageSmoothingEnabled = true;

      // Structured Account Details Rows
      let curY = qrFrameY + qrBoxSize + 40;
      if (metaRows.length > 0) {
        for (const row of metaRows) {
          drawRoundedRect(ctx, 84, curY, W - 168, rowHeight - 12, 18);
          ctx.fillStyle = '#f8fafc';
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = '#e2e8f0';
          ctx.stroke();

          ctx.textAlign = 'left';
          ctx.fillStyle = '#64748b';
          ctx.font = '700 18px system-ui, -apple-system, sans-serif';
          ctx.fillText(row.label.toUpperCase(), 112, curY + 28);

          ctx.fillStyle = '#0f172a';
          ctx.font = row.mono
            ? '800 26px ui-monospace, SFMono-Regular, Menlo, monospace'
            : '800 26px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText(row.value.slice(0, 34), W - 112, curY + 42);

          curY += rowHeight;
        }
      }

      // Footer instruction
      ctx.textAlign = 'center';
      ctx.fillStyle = '#64748b';
      ctx.font = '600 20px system-ui, -apple-system, sans-serif';
      ctx.fillText('Open Bank App  →  Scan QR  →  Pay & Send Screenshot', W / 2, H - 72);

      const pngBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png', 1)
      );
      if (!pngBlob) throw new Error('PNG export failed');

      const dlUrl = URL.createObjectURL(pngBlob);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(dlUrl), 1500);
      toast.success('QR Payment Card downloaded!');
    } catch {
      // Safe fallback: direct high-res QR image download
      try {
        const res = await fetch(qrHighResUrl);
        const blob = await res.blob();
        const dlUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = dlUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(dlUrl), 1500);
        toast.success('QR Code downloaded!');
      } catch {
        toast.error('Could not download QR image. Tap View Big and take a screenshot.');
      }
    } finally {
      setDownloadingQr(false);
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
                  className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer disabled:opacity-60 touch-manipulation active:scale-95 ${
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
                  {qrTitle}
                </span>
                <span className="block text-[10.5px] text-gray-500 dark:text-gray-400">
                  {qrExpanded ? 'Tap QR to open full view or download' : 'Tap to show QR & scan in your Bank App'}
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
              <button
                type="button"
                onClick={() => setQrLightboxOpen(true)}
                title="Tap to open large QR view"
                aria-label="Open large QR view"
                className="group relative w-28 h-28 rounded-xl bg-white p-1.5 border border-gray-200 hover:border-[#e94560] shrink-0 flex items-center justify-center shadow-2xs transition-all cursor-pointer touch-manipulation active:scale-95"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qrImageUrl}
                  alt={qrTitle}
                  width={100}
                  height={100}
                  loading="lazy"
                  className="w-full h-full object-contain"
                />
                <span className="absolute bottom-1 right-1 w-6 h-6 rounded-md bg-black/70 text-white flex items-center justify-center opacity-90 group-hover:scale-110 transition-transform">
                  <Maximize2 className="w-3 h-3" />
                </span>
              </button>

              <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
                <p className="text-[11.5px] text-gray-600 dark:text-gray-300 leading-relaxed">
                  Apni <strong>Bank App</strong> (Meezan, HBL, EasyPaisa, JazzCash, NayaPay, SadaPay) open karein → <strong>Scan &amp; Pay / QR Scanner</strong> ke andar ja kar is QR code ko scan karein.
                </p>

                <div className="flex flex-wrap justify-center sm:justify-start gap-2">
                  <button
                    type="button"
                    onClick={() => setQrLightboxOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 dark:bg-white/10 dark:hover:bg-white/15 text-gray-800 dark:text-gray-100 text-[11.5px] font-bold border border-gray-200 dark:border-gray-700 transition-all cursor-pointer touch-manipulation active:scale-95"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Big View</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadQrCard()}
                    disabled={downloadingQr}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1a1a2e] hover:bg-[#e94560] text-white text-[11.5px] font-bold shadow-2xs transition-all cursor-pointer disabled:opacity-60 touch-manipulation active:scale-95"
                  >
                    {downloadingQr ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>{downloadingQr ? 'Preparing...' : 'Download QR'}</span>
                  </button>
                </div>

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
          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] active:scale-[0.98] text-white text-xs sm:text-[13px] font-extrabold shadow-sm transition-all cursor-pointer touch-manipulation"
        >
          <WhatsAppIcon className="w-4 h-4 fill-current shrink-0" />
          <span>Send Payment Screenshot on WhatsApp</span>
        </a>
      )}

      {/* Shared Lightbox Modal for Big QR View + Download (RULE MODAL1 — zero backdrop-blur) */}
      {showQrOption && (
        <Modal
          open={qrLightboxOpen}
          onClose={() => setQrLightboxOpen(false)}
          variant="lightbox"
          showClose={false}
          ariaLabel={qrTitle}
          zIndexClassName="z-[1100]"
        >
          <div className="relative w-full max-w-md mx-auto bg-white dark:bg-[#16162a] rounded-3xl overflow-hidden shadow-2xl border border-gray-200/80 dark:border-gray-700">
            <button
              type="button"
              onClick={() => setQrLightboxOpen(false)}
              aria-label="Close QR preview"
              className="absolute top-3 right-3 z-10 w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-all cursor-pointer active:scale-95 touch-manipulation"
            >
              <X className="w-4.5 h-4.5" />
            </button>

            <div className="px-5 pt-5 pb-4 bg-[#1a1a2e] text-white text-center border-b-4 border-[#e94560]">
              {(storeName || paymentMethodName) && (
                <div className="text-[11px] font-bold uppercase tracking-wider text-white/75 truncate pr-6">
                  {[storeName, paymentMethodName].filter(Boolean).join(' · ')}
                </div>
              )}
              <h3 className="text-lg font-black tracking-tight mt-0.5">{qrTitle}</h3>
            </div>

            <div className="p-5 space-y-4">
              <div className="mx-auto w-full max-w-[280px] aspect-square rounded-2xl bg-white p-3 border-2 border-gray-200 shadow-sm flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qrHighResUrl}
                  alt={qrTitle}
                  className="w-full h-full object-contain"
                />
              </div>

              {(fields.length > 0 || orderNumber || orderTotalText) && (
                <div className="space-y-1.5">
                  {fields.map((f) => {
                    const isCopied = copiedKey === f.key;
                    return (
                      <div
                        key={`lb-${f.key}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-gray-50 dark:bg-white/5 border border-gray-200/80 dark:border-gray-800"
                      >
                        <div className="min-w-0">
                          <span className="block text-[9.5px] font-extrabold uppercase tracking-wider text-gray-400">
                            {f.label}
                          </span>
                          <span
                            className={`block text-xs font-extrabold text-gray-900 dark:text-white break-all ${
                              f.mono ? 'font-mono' : ''
                            }`}
                          >
                            {f.value}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopy(f)}
                          aria-label={`Copy ${f.label}`}
                          className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-bold bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 cursor-pointer active:scale-95"
                        >
                          {isCopied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                          <span>{isCopied ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    );
                  })}
                  {(orderNumber || orderTotalText) && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/60 text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                      <span>{orderNumber ? `Order #${orderNumber}` : 'Payable Total'}</span>
                      {orderTotalText && <span className="font-mono">{orderTotalText}</span>}
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleDownloadQrCard()}
                disabled={downloadingQr}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#1a1a2e] hover:bg-[#e94560] text-white text-sm font-extrabold shadow-sm transition-all cursor-pointer disabled:opacity-60 touch-manipulation active:scale-[0.98]"
              >
                {downloadingQr ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>{downloadingQr ? 'Generating QR Card...' : 'Download QR Card (PNG)'}</span>
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
