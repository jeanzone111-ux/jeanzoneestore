'use client';

import React from 'react';
import { Loader2 } from '@/components/common/Icons';

interface ToggleSwitchProps {
  checked: boolean;
  onChange: () => void;
  /** Shows a spinner inside the knob and blocks further taps while true. */
  isLoading?: boolean;
  /** Disables this toggle (e.g. another action on the page is in flight). */
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  activeClassName?: string;
  inactiveClassName?: string;
  className?: string;
}

/**
 * RULE DS28 / DS27 — the ONE toggle switch primitive (role="switch").
 * Shows an on-control spinner while loading, disables while busy and keeps
 * the track/knob geometry stable so there is zero layout jump.
 */
export default function ToggleSwitch({
  checked,
  onChange,
  isLoading = false,
  disabled = false,
  title,
  ariaLabel,
  size = 'md',
  activeClassName = 'bg-emerald-500',
  inactiveClassName = 'bg-gray-200 dark:bg-gray-800',
  className = '',
}: ToggleSwitchProps) {
  const trackSize = size === 'sm' ? 'h-4.5 w-8' : 'h-6 w-11';
  const knobSize = size === 'sm' ? 'h-3.5 w-3.5' : 'h-5 w-5';
  const knobTranslate = checked
    ? size === 'sm' ? 'translate-x-3.5' : 'translate-x-5'
    : 'translate-x-0';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      aria-busy={isLoading || undefined}
      title={title}
      disabled={disabled || isLoading}
      onClick={onChange}
      className={`relative inline-flex ${trackSize} shrink-0 items-center rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e94560]/60 active:scale-95 disabled:cursor-not-allowed disabled:opacity-60 ${checked ? activeClassName : inactiveClassName} ${className}`}
    >
      <span
        className={`pointer-events-none inline-flex ${knobSize} items-center justify-center rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${knobTranslate}`}
      >
        {isLoading && <Loader2 className="h-2.5 w-2.5 animate-spin text-gray-600" />}
      </span>
    </button>
  );
}
