'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle } from '@/components/common/Icons';

interface HelpTooltipProps {
  /** Help copy shown in the popover. */
  text: string;
  /** Accessible label for the trigger (defaults to "Help"). */
  label?: string;
  className?: string;
}

/**
 * ONE shared "?" help tooltip (tap-friendly, portal-rendered fixed popover so
 * it is never clipped by cards, sticky bars or the keyboard). Use this instead
 * of inline helper paragraphs under fields — the help copy lives once here.
 */
export default function HelpTooltip({ text, label = 'Help', className = '' }: HelpTooltipProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [style, setStyle] = useState<React.CSSProperties | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 640);
    queueMicrotask(() => {
      setMounted(true);
      check();
    });
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const position = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;
    const GAP = 8;
    const width = Math.min(280, Math.max(200, viewportW - 24));
    const left = Math.min(Math.max(GAP, rect.left + rect.width / 2 - width / 2), Math.max(GAP, viewportW - width - GAP));
    const below = viewportH - rect.bottom - GAP;
    const placeAbove = below < 130 && rect.top > 130;
    setStyle(
      placeAbove
        ? { position: 'fixed', left, width, bottom: Math.max(GAP, viewportH - rect.top + GAP), zIndex: 1200 }
        : { position: 'fixed', left, width, top: Math.max(GAP, rect.bottom + GAP), zIndex: 1200 }
    );
  }, []);

  useEffect(() => {
    if (!open || isMobile) return;
    position();
    const onDown = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || popRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onResize = () => position();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown, { passive: true });
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, { passive: true, capture: true });
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, { capture: true });
    };
  }, [open, isMobile, position]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        aria-label={label}
        aria-expanded={open}
        title={label}
        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200 active:scale-90 transition-all cursor-pointer touch-manipulation ${className}`}
      >
        <HelpCircle className="h-4 w-4" aria-hidden="true" />
      </button>
      {mounted && open && isMobile
        ? createPortal(
            <div
              className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/50 p-4"
              onClick={() => setOpen(false)}
              role="dialog"
              aria-modal="true"
              aria-label={label}
            >
              <div
                ref={popRef}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-xs rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#16162a] text-gray-800 dark:text-gray-100 p-4 shadow-2xl"
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-black uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    {label}
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="text-xs font-bold text-[#e94560] px-2 py-1 rounded-lg hover:bg-[#e94560]/10 cursor-pointer"
                  >
                    OK
                  </button>
                </div>
                <p className="text-sm leading-relaxed font-medium">{text}</p>
              </div>
            </div>,
            document.body
          )
        : null}
      {mounted && open && !isMobile && style
        ? createPortal(
            <div
              ref={popRef}
              role="tooltip"
              style={style}
              className="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-900 dark:bg-gray-800 text-white text-[11.5px] leading-relaxed font-medium p-3 shadow-2xl"
            >
              {text}
            </div>,
            document.body
          )
        : null}
    </>
  );
}
