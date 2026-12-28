'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from '@/components/common/Icons';
import { Modal } from '@/components/common/Modal';
import { PK_CITIES } from '@/lib/data/pk-cities';

const POPULAR_CITIES = [
  'Lahore',
  'Karachi',
  'Islamabad',
  'Rawalpindi',
  'Faisalabad',
  'Multan',
  'Peshawar',
  'Sialkot',
  'Gujranwala',
  'Quetta',
];

interface CitySelectProps {
  value: string;
  onChange: (val: string) => void;
  /** Extra cities to merge in (e.g. courier-serviceable zone cities). */
  extraCities?: string[];
  required?: boolean;
  /** Distinct placeholder shown when no city is selected. */
  placeholder?: string;
  /** Optional async loading / error / retry state for dynamic city sources. */
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

interface DropdownPosition {
  left: number;
  width: number;
  top: number;
  listMaxHeight: number;
}

/**
 * Searchable single-select city picker for storefront checkout.
 * - Mobile (< 640px): opens in a stable native bottom sheet (`Modal variant="sheet"`)
 *   with popular city chips + search so the list never jumps up/down with the keyboard.
 * - Desktop (>= 640px): opens a clean downward portal dropdown right below the field.
 */
export default function CitySelect({
  value,
  onChange,
  extraCities = [],
  required = false,
  placeholder = 'Select city…',
  loading = false,
  error = null,
  onRetry,
}: CitySelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [mounted, setMounted] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [pos, setPos] = useState<DropdownPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 640);
    queueMicrotask(() => {
      setMounted(true);
      check();
    });
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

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
    const starts: string[] = [];
    const contains: string[] = [];
    for (const c of cities) {
      const lc = c.toLowerCase();
      if (lc.startsWith(q)) starts.push(c);
      else if (lc.includes(q)) contains.push(c);
    }
    return [...starts, ...contains];
  }, [cities, query]);

  /** The full list is ~900 towns — render a slice so mobile stays smooth. */
  const MAX_VISIBLE = 80;
  const visible = useMemo(() => filtered.slice(0, MAX_VISIBLE), [filtered]);
  const hiddenCount = filtered.length - visible.length;

  const updateDesktopPosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el || window.innerWidth < 640) return;
    const rect = el.getBoundingClientRect();
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;
    const GAP = 6;
    const HEADER_H = 48;
    const width = Math.max(rect.width, Math.min(340, viewportW - GAP * 2));
    const left = Math.min(Math.max(GAP, rect.left), Math.max(GAP, viewportW - width - GAP));
    const top = Math.min(rect.bottom + GAP, Math.max(GAP, viewportH - 220));
    const spaceBelow = viewportH - top - GAP;
    setPos({
      left,
      width,
      top,
      listMaxHeight: Math.max(160, Math.min(280, spaceBelow - HEADER_H)),
    });
  }, []);

  const closePicker = useCallback(() => {
    // Dismiss the mobile keyboard explicitly (iOS Safari keeps it open otherwise)
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setOpen(false);
    setQuery('');
  }, []);

  useEffect(() => {
    if (!open || isMobile) return;
    updateDesktopPosition();
    const raf = requestAnimationFrame(updateDesktopPosition);
    const onDown = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      closePicker();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closePicker();
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown, { passive: true });
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', updateDesktopPosition);
    window.addEventListener('scroll', updateDesktopPosition, { passive: true, capture: true });
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', updateDesktopPosition);
      window.removeEventListener('scroll', updateDesktopPosition, true);
    };
  }, [open, isMobile, updateDesktopPosition, closePicker]);

  useEffect(() => {
    if (!open || isMobile) return;
    const id = requestAnimationFrame(() => searchRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(id);
  }, [open, isMobile]);

  const select = (city: string) => {
    onChange(city);
    closePicker();
  };

  const trimmedQuery = query.trim();
  const exactMatch = trimmedQuery
    ? cities.some((c) => c.toLowerCase() === trimmedQuery.toLowerCase())
    : false;

  const renderHighlightedCity = (city: string, q: string) => {
    if (!q) return city;
    const lowerCity = city.toLowerCase();
    const lowerQ = q.toLowerCase();
    const parts: React.ReactNode[] = [];
    let cursor = 0;
    let idx = lowerCity.indexOf(lowerQ, cursor);
    let key = 0;
    while (idx !== -1) {
      if (idx > cursor) {
        parts.push(<span key={key++}>{city.slice(cursor, idx)}</span>);
      }
      parts.push(
        <mark
          key={key++}
          className="bg-[#e94560]/12 text-[#e94560] font-extrabold rounded-[4px] px-0.5"
        >
          {city.slice(idx, idx + q.length)}
        </mark>
      );
      cursor = idx + q.length;
      idx = lowerCity.indexOf(lowerQ, cursor);
    }
    if (cursor < city.length) {
      parts.push(<span key={key++}>{city.slice(cursor)}</span>);
    }
    return parts.length > 0 ? parts : city;
  };

  const renderOptions = (isSheet: boolean) => (
    <div
      className={
        isSheet
          ? 'flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-2 space-y-0.5'
          : 'overflow-y-auto overscroll-contain p-1.5 space-y-0.5'
      }
      style={
        isSheet
          ? { WebkitOverflowScrolling: 'touch' }
          : { maxHeight: pos?.listMaxHeight ?? 240 }
      }
    >
      {isSheet && !trimmedQuery && (
        <div className="px-2 pt-1.5 pb-3 mb-1.5 border-b border-gray-100 dark:border-gray-800">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-2">
            Popular Cities
          </span>
          <div className="flex flex-wrap gap-1.5">
            {POPULAR_CITIES.map((c) => {
              const selected = c.toLowerCase() === value.trim().toLowerCase();
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => select(c)}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all active:scale-95 cursor-pointer ${
                    selected
                      ? 'bg-[#e94560] text-white border-[#e94560] shadow-xs'
                      : 'bg-gray-50 dark:bg-white/5 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-700 hover:border-[#e94560]/50'
                  }`}
                >
                  {c}
                </button>
              );
            })}
          </div>
        </div>
      )}
        {!loading && !error && visible.map((c) => {
          const selected = c.toLowerCase() === value.trim().toLowerCase();
          return (
            <button
              key={c}
              type="button"
              role="option"
              aria-selected={selected}
              onClick={() => select(c)}
              className={`w-full flex items-center justify-between gap-2 text-left px-3.5 py-2.5 rounded-xl text-sm transition-all cursor-pointer active:scale-[0.99] ${
                selected
                  ? 'bg-[#e94560]/10 text-[#e94560] font-bold'
                  : 'text-gray-800 dark:text-gray-200 font-medium hover:bg-gray-100/80 dark:hover:bg-white/5'
              }`}
            >
              <span className="min-w-0 truncate">{renderHighlightedCity(c, trimmedQuery)}</span>
              {selected && <Check className="h-4 w-4 shrink-0 text-[#e94560]" aria-hidden="true" />}
            </button>
          );
        })}
        {!loading && !error && trimmedQuery && !exactMatch && (
          <div className="pt-1.5 mt-1 border-t border-gray-100 dark:border-gray-800">
            <button
              type="button"
              role="option"
              aria-selected={false}
              onClick={() => select(trimmedQuery)}
              className="w-full flex items-center justify-between gap-2 text-left px-3.5 py-2.5 rounded-xl text-sm font-bold text-[#e94560] bg-[#e94560]/[0.05] hover:bg-[#e94560]/10 active:scale-[0.99] cursor-pointer transition-colors"
            >
              <span className="truncate">Use &ldquo;{trimmedQuery}&rdquo;</span>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#e94560]/12 text-[#e94560] shrink-0">
                Custom
              </span>
            </button>
          </div>
        )}
        {!loading && !error && hiddenCount > 0 && (
          <span className="block text-[11px] text-gray-400 italic text-center py-2 border-t border-gray-100 dark:border-gray-800 mt-1">
            +{hiddenCount} more — type city name to filter
          </span>
        )}
        {loading && (
          <div className="flex items-center justify-center gap-2 py-6 text-xs font-medium text-gray-500 dark:text-gray-400" role="status">
            <span className="h-3.5 w-3.5 rounded-full border-2 border-gray-300 border-t-[#e94560] animate-spin" aria-hidden="true" />
            Loading cities…
          </div>
        )}
        {!loading && error && (
          <div className="py-5 px-3 text-center space-y-2" role="alert">
            <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="px-3 py-2 rounded-lg text-xs font-bold bg-[#e94560] text-white cursor-pointer"
              >
                Retry
              </button>
            )}
          </div>
        )}
        {!loading && filtered.length === 0 && trimmedQuery && (
          <div className="py-3 px-3 text-center space-y-2">
            <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
              No city found matching &ldquo;{trimmedQuery}&rdquo;
            </p>
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-xs font-bold text-gray-600 dark:text-gray-300 underline cursor-pointer"
            >
              Clear search
            </button>
          </div>
        )}
        {!loading && !error && filtered.length === 0 && !trimmedQuery && (
          <span className="block text-[11px] text-gray-400 italic text-center py-4">No cities</span>
        )}
    </div>
  );

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (open) closePicker();
          else setOpen(true);
        }}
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

      {/* Mobile (<640px): Fixed-height sheet picker fitted above keyboard */}
      {mounted && isMobile && (
        <Modal
          open={open}
          onClose={closePicker}
          variant="sheet"
          title="Select City"
          ariaLabel="Select City"
          fitHeight
          restoreFocus={false}
        >
          <div className="shrink-0 border-b border-gray-100 dark:border-gray-800 px-3 py-2">
            <div className="relative flex items-center rounded-xl bg-gray-50 dark:bg-[#0f0f1b] border border-gray-200 dark:border-gray-700">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" aria-hidden="true" />
              <input
                ref={searchRef}
                data-autofocus
                type="search"
                inputMode="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (trimmedQuery) select(exactMatch ? cities.find((c) => c.toLowerCase() === trimmedQuery.toLowerCase()) || trimmedQuery : trimmedQuery);
                  }
                }}
                placeholder="Type your city name (e.g. Lahore)…"
                aria-label="Search city"
                autoComplete="off"
                enterKeyHint="done"
                className="w-full bg-transparent py-2.5 pl-9 pr-9 text-base font-medium text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 flex h-7 w-7 items-center justify-center rounded-full text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          {renderOptions(true)}
        </Modal>
      )}

      {/* Desktop (>=640px): Clean downward portal dropdown */}
      {mounted && !isMobile && open && pos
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
                  className="w-full bg-transparent py-3 pl-9 pr-3 text-sm font-medium text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none"
                />
              </div>
              {renderOptions(false)}
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
