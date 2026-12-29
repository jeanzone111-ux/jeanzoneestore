'use client';

import React, { useEffect, useState } from 'react';
import { GoogleReviewConfig } from '@/lib/types';
import { useSettings } from '@/lib/hooks/useSettings';
import { updateSettingsSafe } from '@/lib/services/settings/mutations';
import ReviewPostSubmitScreen, {
  isValidGoogleReviewUrl,
} from '@/components/store/reviews/ReviewPostSubmitScreen';
import { Check, ExternalLink, Save, Star, WhatsAppIcon, Loader2 } from '@/components/common/Icons';
import { toast } from 'sonner';

const DEFAULT_CONFIG: GoogleReviewConfig = {
  enabled: false,
  google_review_url: '',
  min_stars: 4,
  low_rating_whatsapp_enabled: true,
  low_rating_title: "We're Sorry — Let Us Fix This!",
  low_rating_message:
    'Thank you for sharing your honest feedback. Our support team would love to resolve this for you right away on WhatsApp.',
  whatsapp_support_template:
    'Assalam-o-Alaikum! I just left feedback ({rating}/5) for {product}. Name: {name}. {comment}',
  show_direct_button: false,
};

export default function GoogleReviewSettingsTab() {
  const { settings, loading } = useSettings();
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<GoogleReviewConfig>(DEFAULT_CONFIG);
  const [initialized, setInitialized] = useState(false);
  const [previewMode, setPreviewMode] = useState<'high' | 'low'>('high');

  useEffect(() => {
    if (!initialized && settings) {
      setConfig({
        ...DEFAULT_CONFIG,
        ...(settings.google_review_config || {}),
      });
      setInitialized(true);
    }
  }, [settings, initialized]);

  const urlTrimmed = (config.google_review_url || '').trim();
  const urlValid = !urlTrimmed || isValidGoogleReviewUrl(urlTrimmed);

  const handleSave = async () => {
    if (config.enabled && !isValidGoogleReviewUrl(urlTrimmed)) {
      toast.error('Please enter a valid https:// Google Review link before enabling.');
      return;
    }
    if (!urlValid) {
      toast.error('Google Review link must start with https://');
      return;
    }
    setSaving(true);
    try {
      const cleanPayload: GoogleReviewConfig = {
        ...config,
        google_review_url: urlTrimmed,
        min_stars: config.min_stars === 5 ? 5 : 4,
      };
      const res = await updateSettingsSafe({ google_review_config: cleanPayload });
      if (!res.success) {
        toast.error(res.error || 'Failed to save Google Review settings');
        return;
      }
      setConfig(cleanPayload);
      toast.success('Google Review & Support settings saved!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-36 rounded-2xl bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-800 animate-pulse" />
        <div className="h-56 rounded-2xl bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-800 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Configuration Controls */}
      <div className="lg:col-span-7 space-y-5">
        <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#16162a] p-5 space-y-5 shadow-xs">
          {/* Master Enable Toggle */}
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-gray-100 dark:border-gray-800">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                <h2 className="text-base font-bold text-gray-900 dark:text-white">
                  Smart Google Review &amp; Support Prompt
                </h2>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                100% optional. Happy reviewers (4★/5★) get a 1-tap Copy &amp; Post on Google prompt; lower ratings get instant WhatsApp support.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
              <input
                type="checkbox"
                checked={Boolean(config.enabled)}
                onChange={(e) => setConfig((prev) => ({ ...prev, enabled: e.target.checked }))}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-200 dark:bg-gray-700 rounded-full peer peer-checked:after:translate-x-5 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#e94560]" />
            </label>
          </div>

          {/* 3-Step Quick Guide */}
          <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-800/40 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1">
            <p className="font-bold">Google Review Link kahan se milega (1-min setup):</p>
            <ol className="list-decimal list-inside space-y-0.5 text-[11.5px] opacity-90">
              <li>
                Open <strong>business.google.com</strong> (apna verified store profile kholein)
              </li>
              <li>
                Click <strong>&ldquo;Ask for reviews&rdquo;</strong> button
              </li>
              <li>
                Link copy karke neeche paste karein (e.g. <code>https://g.page/r/.../review</code>)
              </li>
            </ol>
          </div>

          {/* Google Review Link */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-gray-700 dark:text-gray-300">
                Google Review Link
              </label>
              {isValidGoogleReviewUrl(urlTrimmed) && (
                <a
                  href={urlTrimmed}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#e94560] hover:underline"
                >
                  <span>Test Link</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            <input
              type="url"
              value={config.google_review_url || ''}
              onChange={(e) => setConfig((prev) => ({ ...prev, google_review_url: e.target.value }))}
              placeholder="https://g.page/r/your-business-id/review"
              className={`w-full h-10 px-3.5 rounded-xl border bg-gray-50/70 dark:bg-[#0f0f1b] text-xs font-medium text-gray-900 dark:text-white focus:outline-none ${
                urlValid
                  ? 'border-gray-200 dark:border-gray-800 focus:border-[#e94560]'
                  : 'border-red-400 focus:border-red-500'
              }`}
            />
            {!urlValid && (
              <p className="text-[11px] font-semibold text-red-500">
                Link must start with https://
              </p>
            )}
          </div>

          {/* Minimum Rating + Direct Button Toggle */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700 dark:text-gray-300 block">
                Minimum Rating for Google Prompt
              </label>
              <select
                value={config.min_stars === 5 ? 5 : 4}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    min_stars: Number(e.target.value) === 5 ? 5 : 4,
                  }))
                }
                className="w-full h-10 px-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-[#0f0f1b] text-xs font-semibold text-gray-900 dark:text-white"
              >
                <option value={4}>4★ &amp; 5★ Reviews (Recommended)</option>
                <option value={5}>5★ Reviews Only</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-gray-200/80 dark:border-gray-800 bg-gray-50/50 dark:bg-white/[0.02]">
              <div className="min-w-0">
                <span className="text-xs font-bold text-gray-800 dark:text-gray-200 block">
                  /reviews Header Google Button
                </span>
                <span className="text-[10.5px] text-gray-400 block">
                  Show &ldquo;Review us on Google&rdquo; next to Write a Review
                </span>
              </div>
              <input
                type="checkbox"
                checked={Boolean(config.show_direct_button)}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, show_direct_button: e.target.checked }))
                }
                className="h-4 w-4 accent-[#e94560] rounded cursor-pointer shrink-0"
              />
            </div>
          </div>

          {/* Low-Rating WhatsApp Support Section */}
          <div className="pt-4 border-t border-gray-100 dark:border-gray-800 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <WhatsAppIcon className="w-4 h-4 text-[#25D366]" />
                <div>
                  <span className="text-xs font-bold text-gray-900 dark:text-white block">
                    Low-Rating (1★ – {(config.min_stars === 5 ? 4 : 3)}★) WhatsApp Support
                  </span>
                  <span className="text-[10.5px] text-gray-400">
                    Connected store WhatsApp:{' '}
                    <strong className="text-gray-600 dark:text-gray-300">
                      {settings?.whatsapp_number || 'Not set in Settings → General'}
                    </strong>
                  </span>
                </div>
              </div>
              <input
                type="checkbox"
                checked={config.low_rating_whatsapp_enabled !== false}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    low_rating_whatsapp_enabled: e.target.checked,
                  }))
                }
                className="h-4 w-4 accent-[#25D366] rounded cursor-pointer shrink-0"
              />
            </div>

            {config.low_rating_whatsapp_enabled !== false && (
              <div className="space-y-3 pl-3 border-l-2 border-[#25D366]/40">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-gray-600 dark:text-gray-400">
                    Support Heading
                  </label>
                  <input
                    type="text"
                    value={config.low_rating_title || ''}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, low_rating_title: e.target.value }))
                    }
                    className="w-full h-9 px-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-[#0f0f1b] text-xs font-medium text-gray-900 dark:text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-gray-600 dark:text-gray-400">
                    Support Message
                  </label>
                  <textarea
                    rows={2}
                    value={config.low_rating_message || ''}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, low_rating_message: e.target.value }))
                    }
                    className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-[#0f0f1b] text-xs font-medium text-gray-900 dark:text-white resize-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Save Button */}
          <div className="pt-2 flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-gray-400">
              <Check className="w-3.5 h-3.5 text-emerald-500" />
              Works automatically on /reviews &amp; all Product Pages
            </span>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1a1a2e] hover:bg-[#e94560] disabled:opacity-60 text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{saving ? 'Saving...' : 'Save Settings'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Right: Interactive Live Preview */}
      <div className="lg:col-span-5 space-y-3">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-extrabold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Live Customer Preview
          </span>
          <div className="inline-flex rounded-lg bg-gray-100 dark:bg-white/5 p-0.5 border border-gray-200 dark:border-gray-800">
            <button
              type="button"
              onClick={() => setPreviewMode('high')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                previewMode === 'high'
                  ? 'bg-white dark:bg-[#16162a] text-gray-900 dark:text-white shadow-xs'
                  : 'text-gray-500'
              }`}
            >
              5★ Review
            </button>
            <button
              type="button"
              onClick={() => setPreviewMode('low')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                previewMode === 'low'
                  ? 'bg-white dark:bg-[#16162a] text-gray-900 dark:text-white shadow-xs'
                  : 'text-gray-500'
              }`}
            >
              2★ Review
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#16162a] shadow-sm overflow-hidden">
          <ReviewPostSubmitScreen
            submitted={
              previewMode === 'high'
                ? {
                    rating: 5,
                    customerName: 'Ayesha',
                    productName: 'Kids Winter Tracksuit Set',
                    comment: 'Fabric quality bohot zabardast hai, stitching aur delivery dono 10/10!',
                  }
                : {
                    rating: 2,
                    customerName: 'Bilal',
                    productName: 'Kids Winter Tracksuit Set',
                    comment: 'Size thora chhota aaya hai, exchange karwana hai.',
                  }
            }
            config={{
              ...config,
              enabled: true,
              google_review_url: urlTrimmed || 'https://g.page/r/example/review',
            }}
            whatsappNumber={settings?.whatsapp_number || '923001234567'}
            storeName={settings?.store_name}
            onDone={() => {}}
            isPreview
          />
        </div>
      </div>
    </div>
  );
}
