'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, X } from '@/components/common/Icons';
import { PK_CITIES } from '@/lib/data/pk-cities';

interface CitySelectProps {
  value: string;
  onChange: (val: string) => void;
  /** Extra cities to merge in (e.g. courier-serviceable zone cities). */
  extraCities?: string[];
  required?: boolean;
  /** Distinct placeholder shown when no city is selected. */
  placeholder?: string;
}

interface DropdownPosition {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  /** Max height available for the scrollable list (px). */
  listMaxHeight: number;
}

/**
 * Searchable single-select city picker for storefront checkout.
 * Allows free-text (customer can type a city not in the list) while offering
 * a filtered dropdown of known PK cities. Mobile-first, keyboard + touch friendly.
 *
 * The dropdown renders in a portal with fixed positioning above every sticky
 * bar / bottom nav (`z-[200]`) and clamps itself to the visual viewport (so the
 * on-screen keyboard never hides it): it opens downward when there is room,
 * otherwise upward.
 */
export default function CitySelect({
  value,
  onChange,
  extraCities = [],
  required = false,
  placeholder = 'Select city…',
}: CitySelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [mounted, setMounted] = useState(false);
  const [pos, setPos] = useState<DropdownPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => setMounted(true), []);

  const cities = useMemo(() => {
    const merged = [...PK_CITIES, ...extraCities];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const c of merged) {
      const key = c.trim().toLowerCase();
      if (key && !seen.has(key)) { seen.add(key); out.push(c.trim()); }
    }
    return out.sort((a, b) => a.localeCompare(b));
  }, [extraCities]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cities;
    return cities.filter((c) => c.toLowerCase().includes(q));
  }, [cities, query]);

  /** The full list is ~900 towns — render a slice so mobile stays smooth. */
  const MAX_VISIBLE = 80;
  const visible = useMemo(() => filtered.slice(0, MAX_VISIBLE), [filtered]);
  const hiddenCount = filtered.length - visible.length;

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vv = window.visualViewport;
    const viewportH = vv?.height ?? window.innerHeight;
    const viewportW = vv?.width ?? window.innerWidth;
    const GAP = 8;
    const HEADER_H = 48;
    const width = Math.max(rect.width, Math.min(340, viewportW - GAP * 2));
    const left = Math.min(Math.max(GAP, rect.left), Math.max(GAP, viewportW - width - GAP));
    const spaceBelow = viewportH - rect.bottom - GAP;
    const spaceAbove = rect.top - GAP;
    const openUp = spaceBelow < 220 && spaceAbove > spaceBelow;
    if (openUp) {
      setPos({
        left,
        width,
        bottom: Math.max(GAP, viewportH - rect.top + GAP),
        listMaxHeight: Math.max(140, Math.min(300, spaceAbove - HEADER_H + GAP)),
      });
    } else {
      setPos({
        left,
        width,
        top: Math.max(GAP, rect.bottom + GAP),
        listMaxHeight: Math.max(140, Math.min(300, spaceBelow - HEADER_H)),
      });
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const raf = requestAnimationFrame(updatePosition);
    const onDown = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onViewportChange = () => updatePosition();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown, { passive: true });
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, { passive: true, capture: true });
    window.visualViewport?.addEventListener('resize', onViewportChange);
    window.visualViewport?.addEventListener('scroll', onViewportChange);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
      window.visualViewport?.removeEventListener('resize', onViewportChange);
      window.visualViewport?.removeEventListener('scroll', onViewportChange);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const id = requestAnimationFrame(() => searchRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(id);
  }, [open]);

  const select = (city: string) => {
    onChange(city);
    setOpen(false);
    setQuery('');
  };

  const trimmedQuery = query.trim();
  const exactMatch = trimmedQuery
    ? cities.some((c) => c.toLowerCase() === trimmedQuery.toLowerCase())
    : false;

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        style={value ? { paddingRight: 46 } : undefined}
        className="field-input flex items-center justify-between gap-2 text-left border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-[#0f0f1b]/50 cursor-pointer"
      >
        <span className={`min-w-0 truncate ${value ? 'text-gray-900 dark:text-white font-semibold' : 'text-gray-400 font-normal'}`}>
          {value || placeholder}
        </span>
      </button>
      <div className="pointer-events-none absolute inset-y-0 right-3 flex items-center gap-0.5">
        {value && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
              triggerRef.current?.focus();
            }}
            aria-label="Clear city"
            className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:text-[#e94560] active:scale-90 transition-all cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
        <ChevronDown
          className={`pointer-events-none h-4 w-4 shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </div>

      {/* Hidden input keeps native required-validation working */}
      <input type="text" required={required} value={value} onChange={() => {}} tabIndex={-1} aria-hidden className="sr-only" />

      {mounted && open && pos
        ? createPortal(
            <div
              ref={panelRef}
              role="listbox"
              aria-label="Cities"
              style={{
                position: 'fixed',
                left: pos.left,
                width: pos.width,
                top: pos.top,
                bottom: pos.bottom,
                zIndex: 200,
              }}
              className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#16162a] shadow-2xl overflow-hidden"
            >
              <div className="relative flex items-center border-b border-gray-100 dark:border-gray-800">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" aria-hidden="true" />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (trimmedQuery) select(exactMatch ? cities.find((c) => c.toLowerCase() === trimmedQuery.toLowerCase()) || trimmedQuery : trimmedQuery);
                    }
                  }}
                  placeholder="Search or type your city…"
                  aria-label="Search city"
                  autoComplete="off"
                  enterKeyHint="done"
                  className="w-full bg-transparent py-3 pl-9 pr-3 text-base sm:text-sm font-medium text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none"
                />
              </div>
              <div
                className="overflow-y-auto overscroll-contain p-1"
                style={{ maxHeight: pos.listMaxHeight }}
              >
                {trimmedQuery && !exactMatch && (
                  <button
                    type="button"
                    role="option"
                    aria-selected={false}
                    onClick={() => select(trimmedQuery)}
                    className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-bold text-[#e94560] hover:bg-[#e94560]/10 active:scale-[0.99] cursor-pointer"
                  >
                    Use &ldquo;{trimmedQuery}&rdquo;
                  </button>
                )}
                {visible.map((c) => {
                  const selected = c.toLowerCase() === value.trim().toLowerCase();
                  return (
                    <button
                      key={c}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => select(c)}
                      className={`w-full text-left px-3 py-2.5 rounded-lg text-sm transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#e94560]/10 text-[#e94560] font-bold'
                          : 'text-gray-700 dark:text-gray-300 font-medium hover:bg-gray-100 dark:hover:bg-white/5'
                      }`}
                    >
                      {c}
                    </button>
                  );
                })}
                {hiddenCount > 0 && (
                  <span className="block text-[11px] text-gray-400 italic text-center py-2 border-t border-gray-100 dark:border-gray-800 mt-1">
                    +{hiddenCount} more — type to narrow
                  </span>
                )}
                {filtered.length === 0 && !trimmedQuery && (
                  <span className="block text-[11px] text-gray-400 italic text-center py-4">No cities</span>
                )}
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
