'use client';

import React from 'react';
import { Search, X } from '@/components/common/Icons';

/**
 * Shared matched-character highlighter used across Storefront Search, City Picker,
 * Order Edit Search, Bought Together Search, Customizer Product Picker, and Navigation Search.
 */
export function highlightSearchMatch(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q || !text) return text;
  const words = q.split(/\s+/).filter((w) => w.length > 0);
  if (words.length === 0) return text;
  const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const re = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(re);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark key={idx} className="bg-[#e94560]/12 text-[#e94560] font-extrabold rounded-[3px] px-0.5">
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

interface UnifiedSearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  autoFocus?: boolean;
  size?: 'sm' | 'md';
  resultCount?: number;
  onEnter?: () => void;
  onClear?: () => void;
  onClick?: (e: React.MouseEvent<HTMLInputElement>) => void;
  className?: string;
}

/**
 * Unified modern pill search input — consistent look, clear button, keyboard hints,
 * and instant focus across Storefront & Admin pickers.
 */
export function UnifiedSearchInput({
  value,
  onChange,
  placeholder = 'Search products, SKU, or variants...',
  inputRef,
  autoFocus = false,
  size = 'sm',
  resultCount,
  onEnter,
  onClear,
  onClick,
  className = '',
}: UnifiedSearchInputProps) {
  const isSm = size === 'sm';
  return (
    <div
      className={`flex items-center gap-2 rounded-xl border border-gray-200 dark:border-gray-700/80 bg-gray-50/90 dark:bg-[#0f0f1b] focus-within:border-[#e94560] focus-within:bg-white dark:focus-within:bg-[#16162a] focus-within:ring-2 focus-within:ring-[#e94560]/15 transition-all duration-150 ${
        isSm ? 'px-2.5 py-1.5' : 'px-3.5 py-2'
      } ${className}`}
    >
      <Search
        className={`${isSm ? 'h-3.5 w-3.5' : 'h-4 w-4'} text-gray-400 shrink-0 pointer-events-none`}
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        data-autofocus={autoFocus ? '' : undefined}
        autoFocus={autoFocus}
        type="search"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        value={value}
        onClick={onClick}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && onEnter) {
            e.preventDefault();
            onEnter();
          } else if (e.key === 'Escape' && value) {
            e.preventDefault();
            onChange('');
            onClear?.();
          }
        }}
        placeholder={placeholder}
        className={`w-full min-w-0 bg-transparent border-none p-0 focus:outline-none focus:ring-0 font-semibold text-gray-900 dark:text-white placeholder-gray-400 ${
          isSm ? 'text-xs' : 'text-sm'
        }`}
      />
      {typeof resultCount === 'number' && value.trim().length > 0 && (
        <span className="shrink-0 rounded-full bg-gray-200/80 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-gray-600 dark:text-gray-300 tabular-nums">
          {resultCount}
        </span>
      )}
      {value && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onChange('');
            onClear?.();
            inputRef?.current?.focus();
          }}
          aria-label="Clear search"
          className="flex h-5 w-5 items-center justify-center rounded-full text-gray-400 hover:bg-gray-200/80 dark:hover:bg-white/10 hover:text-gray-700 dark:hover:text-gray-200 transition-colors cursor-pointer shrink-0"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}
