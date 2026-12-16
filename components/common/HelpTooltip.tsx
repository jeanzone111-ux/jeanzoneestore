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
  const [style, setStyle] = useState<React.CSSProperties | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => setMounted(true), []);

  const position = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vv = window.visualViewport;
    const viewportH = vv?.height ?? window.innerHeight;
    const viewportW = vv?.width ?? window.innerWidth;
    const GAP = 8;
    const width = Math.min(280, Math.max(180, viewportW - 16));
    const left = Math.min(Math.max(GAP, rect.left + rect.width / 2 - width / 2), Math.max(GAP, viewportW - width - GAP));
    const below = viewportH - rect.bottom - GAP;
    // Tooltips are short; place above when there isn't enough room below.
    const placeAbove = below < 120;
    setStyle(
      placeAbove
        ? { position: 'fixed', left, width, bottom: Math.max(GAP, viewportH - rect.top + GAP), zIndex: 1100 }
        : { position: 'fixed', left, width, top: Math.max(GAP, rect.bottom + GAP), zIndex: 1100 }
    );
  }, []);

  useEffect(() => {
    if (!open) return;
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
    window.visualViewport?.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('scroll', onResize);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('scroll', onResize);
    };
  }, [open, position]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={label}
        aria-expanded={open}
        title={label}
        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 active:scale-90 transition-all cursor-pointer ${className}`}
      >
        <HelpCircle className="h-4 w-4" aria-hidden="true" />
      </button>
      {mounted && open && style
        ? createPortal(
            <div
              ref={popRef}
              role="tooltip"
              style={style}
              className="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-900 dark:bg-gray-800 text-white text-[11.5px] leading-relaxed font-medium p-3 shadow-2xl animate-in fade-in zoom-in-95 duration-150"
            >
              {text}
            </div>,
            document.body
          )
        : null}
    </>
  );
}
