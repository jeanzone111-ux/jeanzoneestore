'use client';

import React, { useState } from 'react';
import { ResolvedAssistantConfig } from '@/lib/ai/assistant-defaults';
import {
  Sparkles,
  ShoppingCart,
  Send,
  X,
  MessageCircle,
  Ruler,
  Monitor,
  Smartphone,
} from '@/components/common/Icons';

interface AssistantLivePreviewProps {
  config: ResolvedAssistantConfig;
  currencySymbol?: string;
}

export default function AssistantLivePreview({
  config,
  currencySymbol = 'Rs.',
}: AssistantLivePreviewProps) {
  const [device, setDevice] = useState<'mobile' | 'desktop'>('mobile');
  const [selectedChip, setSelectedChip] = useState<string | null>(null);
  const [cartCount, setCartCount] = useState(1);
  const [previewLang, setPreviewLang] = useState<'Auto' | 'Roman' | 'اردو' | 'EN'>('Auto');

  const radiusClass =
    config.corner_style === 'sharp'
      ? 'rounded-lg'
      : config.corner_style === 'pill'
      ? 'rounded-3xl'
      : 'rounded-2xl';

  const btnRadiusClass =
    config.corner_style === 'sharp'
      ? 'rounded-md'
      : config.corner_style === 'pill'
      ? 'rounded-full'
      : 'rounded-xl';

  const accent = config.accent_color || '#e94560';

  return (
    <div className="space-y-3 sticky top-4">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span className="text-xs font-extrabold uppercase tracking-wider text-gray-600">
            Live Storefront Preview
          </span>
        </div>
        <div className="inline-flex rounded-xl bg-gray-100 p-0.5 border border-gray-200">
          <button
            type="button"
            onClick={() => setDevice('mobile')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
              device === 'mobile' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-500'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            Mobile
          </button>
          <button
            type="button"
            onClick={() => setDevice('desktop')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
              device === 'desktop' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-500'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            Desktop
          </button>
        </div>
      </div>

      {/* Preview Frame */}
      <div
        className={`mx-auto transition-all duration-200 bg-gray-100/90 border border-gray-200 p-3 rounded-2xl ${
          device === 'mobile' ? 'max-w-[340px]' : 'w-full'
        }`}
      >
        <div
          className={`bg-white border border-gray-200/90 shadow-lg overflow-hidden flex flex-col ${radiusClass}`}
        >
          {/* Chat Header */}
          <div
            className="px-3.5 py-3 text-white flex items-center justify-between gap-2"
            style={{ backgroundColor: accent }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {config.avatar_url ? (
                <img
                  src={config.avatar_url}
                  alt={config.name}
                  className="w-8 h-8 rounded-full object-cover bg-white p-0.5 shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4 text-white" />
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-extrabold truncate leading-tight">{config.name}</div>
                <div className="text-[10px] text-white/85 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 inline-block" />
                  <span>Online · AI Salesman</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {config.allow_customer_language_switch && (
                <button
                  type="button"
                  onClick={() => {
                    const order: Array<'Auto' | 'Roman' | 'اردو' | 'EN'> = ['Auto', 'Roman', 'اردو', 'EN'];
                    const next = order[(order.indexOf(previewLang) + 1) % order.length];
                    setPreviewLang(next);
                  }}
                  title="Switch chat language"
                  className="px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-[9.5px] font-extrabold text-white cursor-pointer"
                >
                  {previewLang}
                </button>
              )}
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white/15 text-[10px] font-bold">
                <ShoppingCart className="w-3 h-3" />
                {cartCount}
              </span>
              <span className="p-1 rounded-full bg-white/15">
                <X className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>

          {/* Chat Body */}
          <div className="p-3 space-y-3 bg-gray-50/70 min-h-[290px]">
            {/* Greeting bubble */}
            <div className="bg-white border border-gray-200/80 rounded-2xl rounded-tl-sm p-3 text-xs text-gray-800 leading-relaxed shadow-2xs">
              {config.greeting}
            </div>

            {/* Quick Buttons */}
            <div className="flex flex-wrap gap-1.5">
              {config.quick_buttons.slice(0, 4).map((btn, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setSelectedChip(btn)}
                  className={`px-3 py-1.5 text-[11px] font-bold border transition-all cursor-pointer ${btnRadiusClass}`}
                  style={
                    selectedChip === btn
                      ? { backgroundColor: accent, color: '#ffffff', borderColor: accent }
                      : {
                          backgroundColor: '#ffffff',
                          color: accent,
                          borderColor: `${accent}55`,
                        }
                  }
                >
                  {btn}
                </button>
              ))}
            </div>

            {/* Sample In-Chat Product Card */}
            <div className="bg-white border border-gray-200/80 rounded-xl p-2.5 flex items-center gap-2.5 shadow-2xs">
              <div
                className="w-14 h-14 rounded-lg flex items-center justify-center text-[10px] font-black text-white shrink-0"
                style={{ backgroundColor: `${accent}dd` }}
              >
                IMG
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[11.5px] font-bold text-gray-900 truncate">
                  Kids Fleece Tracksuit Set (4–12Y)
                </div>
                <div className="text-[11px] font-extrabold mt-0.5" style={{ color: accent }}>
                  {currencySymbol} 1,650{' '}
                  <span className="text-[10px] text-gray-400 font-semibold line-through ml-1">
                    {currencySymbol} 2,450
                  </span>
                </div>
                <div className="flex items-center gap-1 mt-1.5">
                  <span className="px-1.5 py-0.5 text-[9.5px] font-bold rounded bg-gray-100 text-gray-700">
                    4-5Y
                  </span>
                  <span className="px-1.5 py-0.5 text-[9.5px] font-bold rounded bg-gray-100 text-gray-700">
                    6-7Y
                  </span>
                  <button
                    type="button"
                    onClick={() => setCartCount((c) => c + 1)}
                    className={`ml-auto px-2.5 py-1 text-[10px] font-bold text-white cursor-pointer ${btnRadiusClass}`}
                    style={{ backgroundColor: accent }}
                  >
                    + Add
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Quick Chips + Input */}
          <div className="p-2.5 bg-white border-t border-gray-200/80 space-y-2">
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-600 shrink-0">
                Best Sellers
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-600 shrink-0">
                <Ruler className="w-2.5 h-2.5" />
                Size chart
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 shrink-0">
                <MessageCircle className="w-2.5 h-2.5" />
                Insaan se baat
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="flex-1 h-9 px-3 rounded-xl bg-gray-100 text-[11px] text-gray-400 flex items-center">
                Kuch bhi poochein...
              </div>
              <span
                className={`h-9 w-9 flex items-center justify-center text-white shrink-0 ${btnRadiusClass}`}
                style={{ backgroundColor: accent }}
              >
                <Send className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>
        </div>

        {/* Launcher Pill Preview */}
        <div
          className={`mt-3 flex ${
            config.launcher_position === 'left' ? 'justify-start' : 'justify-end'
          }`}
        >
          <div
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-white text-xs font-bold shadow-md"
            style={{ backgroundColor: accent }}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{config.launcher_label}</span>
          </div>
        </div>
      </div>

      {/* Status Pill */}
      <div className="flex items-center justify-between text-[11px] text-gray-500 px-1">
        <span>
          Status:{' '}
          <strong className={config.enabled ? 'text-emerald-600' : 'text-amber-600'}>
            {config.enabled ? 'LIVE on Storefront' : 'OFF (Draft Mode)'}
          </strong>
        </span>
        <span>
          Theme:{' '}
          <strong className="text-gray-700">
            {config.use_store_appearance ? 'Auto Appearance' : 'Custom Accent'}
          </strong>
        </span>
      </div>
    </div>
  );
}
