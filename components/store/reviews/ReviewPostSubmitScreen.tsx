'use client';

import React, { useEffect, useState } from 'react';
import { GoogleReviewConfig } from '@/lib/types';
import { cleanWhatsAppPhone } from '@/lib/utils/whatsapp';
import { Check, Copy, ExternalLink, Loader2, Star, WhatsAppIcon } from '@/components/common/Icons';
import { toast } from 'sonner';

export interface SubmittedReviewContext {
  rating: number;
  comment?: string;
  customerName?: string;
  productName?: string;
}

interface ReviewPostSubmitScreenProps {
  submitted: SubmittedReviewContext;
  config?: GoogleReviewConfig;
  whatsappNumber?: string;
  storeName?: string;
  onDone: () => void;
  isPreview?: boolean;
}

export function isValidGoogleReviewUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function shouldShowPostSubmitScreen(
  rating: number,
  config?: GoogleReviewConfig,
  whatsappNumber?: string
): boolean {
  if (!config?.enabled) return false;
  const threshold = config.min_stars === 5 ? 5 : 4;
  if (rating >= threshold) {
    return isValidGoogleReviewUrl(config.google_review_url);
  }
  return config.low_rating_whatsapp_enabled !== false && Boolean(cleanWhatsAppPhone(whatsappNumber || ''));
}

export default function ReviewPostSubmitScreen({
  submitted,
  config,
  whatsappNumber,
  storeName,
  onDone,
  isPreview = false,
}: ReviewPostSubmitScreenProps) {
  const [copied, setCopied] = useState(false);
  const [copyingText, setCopyingText] = useState(false);
  const [openingGoogle, setOpeningGoogle] = useState(false);

  const threshold = config?.min_stars === 5 ? 5 : 4;
  const isHighRating = submitted.rating >= threshold;
  const googleUrl = (config?.google_review_url || '').trim();
  const hasGoogleLink = isValidGoogleReviewUrl(googleUrl);
  const cleanPhone = cleanWhatsAppPhone(whatsappNumber || '');
  const reviewText = (submitted.comment || '').trim();
  const displayName = (submitted.customerName || '').trim();

  // Best-effort auto-copy when a high-rating review has text
  useEffect(() => {
    if (isPreview || !isHighRating || !reviewText || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }
    navigator.clipboard
      .writeText(reviewText)
      .then(() => setCopied(true))
      .catch(() => {
        // Browser blocked passive clipboard write; button click below will copy explicitly
      });
  }, [isPreview, isHighRating, reviewText]);

  const handleCopyAndOpenGoogle = async () => {
    if (isPreview) {
      toast.info('Preview mode: opens Google Review link in a new tab.');
      return;
    }
    setOpeningGoogle(true);
    try {
      if (reviewText && navigator.clipboard) {
        try {
          await navigator.clipboard.writeText(reviewText);
          setCopied(true);
          toast.success('Review copied! Just paste & post on Google.');
        } catch {
          // Fallback: still open Google link cleanly
        }
      }
      if (hasGoogleLink) {
        window.open(googleUrl, '_blank', 'noopener,noreferrer');
      }
    } finally {
      setOpeningGoogle(false);
    }
  };

  const handleCopyOnly = async () => {
    if (!reviewText || !navigator.clipboard) return;
    setCopyingText(true);
    try {
      await navigator.clipboard.writeText(reviewText);
      setCopied(true);
      toast.success('Review text copied!');
    } catch {
      toast.error('Please select and copy the text manually.');
    } finally {
      setCopyingText(false);
    }
  };

  const buildWhatsAppUrl = () => {
    if (!cleanPhone) return '';
    const template =
      (config?.whatsapp_support_template || '').trim() ||
      'Assalam-o-Alaikum! I just left feedback ({rating}/5) for {product}. Name: {name}. {comment}';
    const message = template
      .replace(/\{rating\}/g, String(submitted.rating))
      .replace(/\{product\}/g, submitted.productName || storeName || 'my order')
      .replace(/\{name\}/g, submitted.customerName || 'Customer')
      .replace(/\{comment\}/g, reviewText ? `Details: ${reviewText}` : 'I need quick help with my order.')
      .trim();
    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
  };

  // ── HIGH RATING (4★ / 5★) → THANK YOU + 1-TAP GOOGLE POST ──
  if (isHighRating && hasGoogleLink) {
    return (
      <div className="p-5 sm:p-6 text-center space-y-4 animate-in fade-in zoom-in-95 duration-200">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 flex items-center justify-center">
          <Check className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
        </div>

        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-0.5 justify-center">
            {Array.from({ length: submitted.rating }).map((_, idx) => (
              <Star key={idx} className="w-4 h-4 text-amber-400 fill-amber-400" />
            ))}
          </div>
          <h3 className="text-lg font-black text-gray-900 dark:text-white">
            {displayName
              ? `Thank You, ${displayName}!`
              : `Thank You for Your ${submitted.rating}-Star Review!`}
          </h3>
          <p className="text-xs sm:text-[13px] text-gray-600 dark:text-gray-300 max-w-md mx-auto leading-relaxed">
            Your kind words mean so much to us. Your review is already copied — we&apos;d be truly grateful if you could paste it on Google, select <strong>5 stars</strong>, and attach a quick photo if you have one!
          </p>
          <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/50">
              1. Tap 5★
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50">
              2. Paste Review
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 dark:bg-white/5 text-gray-600 dark:text-gray-300 border border-gray-200/70 dark:border-gray-700/60">
              3. Attach Photo
            </span>
          </div>
        </div>

        {reviewText && (
          <div className="text-left rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/80 dark:bg-white/5 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400">
                Your Review Text
              </span>
              <button
                type="button"
                onClick={handleCopyOnly}
                disabled={copyingText}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer disabled:opacity-60"
              >
                {copyingText ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : copied ? (
                  <Check className="w-3 h-3" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>{copied ? 'Copied!' : 'Copy Text'}</span>
              </button>
            </div>
            <p className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed line-clamp-3">
              &ldquo;{reviewText}&rdquo;
            </p>
          </div>
        )}

        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={handleCopyAndOpenGoogle}
            disabled={openingGoogle}
            className="w-full inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl text-sm font-bold shadow-sm bg-[var(--btn-primary-bg,var(--color-primary,#e94560))] text-[var(--btn-primary-text,#ffffff)] hover:brightness-95 transition-all cursor-pointer disabled:opacity-60"
          >
            {openingGoogle ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Star className="w-4 h-4 fill-amber-300 text-amber-300" />
            )}
            <span>{reviewText ? 'Copy & Post on Google' : 'Post Review on Google'}</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-90" />
          </button>

          <button
            type="button"
            onClick={onDone}
            className="w-full h-10 rounded-xl text-xs font-bold text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
          >
            Maybe Later / Done
          </button>
        </div>
      </div>
    );
  }

  // ── LOW RATING (1★ – 3★) → FRIENDLY WHATSAPP SUPPORT (PROTECTS GOOGLE RATING) ──
  const waUrl = buildWhatsAppUrl();
  return (
    <div className="p-5 sm:p-6 text-center space-y-4 animate-in fade-in zoom-in-95 duration-200">
      <div className="mx-auto w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 flex items-center justify-center">
        <WhatsAppIcon className="w-6 h-6 text-[#25D366]" />
      </div>

      <div className="space-y-1.5">
        <h3 className="text-lg font-black text-gray-900 dark:text-white">
          {displayName
            ? `We're Sorry, ${displayName} — Let Us Fix This!`
            : (config?.low_rating_title || '').trim() || "We're Sorry — Let Us Fix This!"}
        </h3>
        <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 max-w-sm mx-auto leading-relaxed">
          {(config?.low_rating_message || '').trim() ||
            'Thank you for sharing your honest feedback. Our support team would love to resolve this for you right away on WhatsApp.'}
        </p>
      </div>

      <div className="space-y-2 pt-1">
        {waUrl && (
          <a
            href={isPreview ? undefined : waUrl}
            target={isPreview ? undefined : '_blank'}
            rel={isPreview ? undefined : 'noopener noreferrer'}
            onClick={
              isPreview
                ? (e) => {
                    e.preventDefault();
                    toast.info('Preview mode: opens WhatsApp support chat.');
                  }
                : undefined
            }
            className="w-full inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl text-sm font-bold shadow-sm bg-[#25D366] hover:bg-[#1ebe5d] text-white transition-all cursor-pointer"
          >
            <WhatsAppIcon className="w-4 h-4 fill-current" />
            <span>Chat on WhatsApp Support</span>
          </a>
        )}

        <button
          type="button"
          onClick={onDone}
          className="w-full h-10 rounded-xl text-xs font-bold text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
        >
          Close
        </button>
      </div>
    </div>
  );
}
