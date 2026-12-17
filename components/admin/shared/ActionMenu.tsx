'use client';

import React, { useEffect, useMemo, useReducer } from 'react';
import { createPortal } from 'react-dom';
import { Loader2 } from '@/components/common/Icons';
import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';

/**
 * ActionMenu — ONE shared "More actions / ⋯" dropdown menu for the admin app
 * (RULE SSOT1).
 *
 * Anchored dropdown (portal + fixed positioning) — NOT a blocking dialog:
 * it opens right under the tapped button like a native menu, never clipped by
 * `overflow-hidden` parents or the sticky order header, and stays inside the
 * viewport on 320–390px phones (opens upward when there is no room below).
 *
 * Async actions keep the menu open with an animated spinner on the tapped row
 * (all other rows disabled) until the action settles, then the menu closes —
 * every click has a visible loading outcome (STRICT UI RULES #2/#3).
 *
 * Usage:
 *   <ActionMenu
 *     open={isMenuOpen}
 *     onClose={() => setMenuOpen(false)}
 *     anchorEl={moreButtonEl}
 *     items={[
 *       { label: 'Book at PostEx', onClick: () => router.push(...) },
 *       { label: 'Move to Trash', tone: 'danger', divider: true, onClick: () => handleMoveToTrash() },
 *     ]}
 *   />
 */
export type ActionMenuTone = 'default' | 'danger' | 'warning' | 'success' | 'info' | 'purple';

export interface ActionMenuItem {
  /** Row label. `false`/`null` entries are filtered out so callers can inline conditions. */
  label: string;
  /** Sync action closes the menu immediately; a returned Promise shows a row spinner until it settles. */
  onClick: () => void | Promise<unknown>;
  tone?: ActionMenuTone;
  disabled?: boolean;
  /** Draw a subtle separator above this row. */
  divider?: boolean;
  /** Small uppercase heading rendered above this row (first row of a group). */
  sectionLabel?: string;
  hidden?: boolean;
}

interface ActionMenuProps {
  open: boolean;
  onClose: () => void;
  items: (ActionMenuItem | false | null | undefined)[];
  /** Menu heading — used as the accessible name of the menu. */
  title?: string;
  /** Accessible name when no visible title is passed. */
  ariaLabel?: string;
  /** Trigger element the dropdown anchors to. */
  anchorEl?: HTMLElement | null;
  /** Horizontal alignment relative to the trigger (default: right edge). */
  align?: 'left' | 'right';
}

const TONE_CLASS: Record<ActionMenuTone, string> = {
  default: 'text-gray-700 dark:text-gray-200',
  danger: 'text-red-600 dark:text-red-400',
  warning: 'text-amber-600 dark:text-amber-400',
  success: 'text-emerald-600 dark:text-emerald-400',
  info: 'text-blue-600 dark:text-blue-400',
  purple: 'text-purple-600 dark:text-purple-400',
};

const MENU_WIDTH = 240;
const VIEWPORT_GAP = 8;

interface MenuPosition {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

function computeMenuPosition(anchorEl: HTMLElement, estimatedHeight: number, align: 'left' | 'right'): MenuPosition {
  const rect = anchorEl.getBoundingClientRect();
  const vw = window.visualViewport?.width ?? window.innerWidth;
  const vh = window.visualViewport?.height ?? window.innerHeight;
  const width = Math.min(MENU_WIDTH, vw - VIEWPORT_GAP * 2);
  const rawLeft = align === 'right' ? rect.right - width : rect.left;
  const left = Math.min(Math.max(VIEWPORT_GAP, rawLeft), Math.max(VIEWPORT_GAP, vw - width - VIEWPORT_GAP));
  const below = vh - rect.bottom - VIEWPORT_GAP;
  const above = rect.top - VIEWPORT_GAP;
  const openUp = below < Math.min(estimatedHeight, 280) && above > below;

  if (openUp) {
    return {
      left,
      width,
      bottom: Math.max(VIEWPORT_GAP, vh - rect.top + 6),
      maxHeight: Math.max(140, Math.min(360, above - 6)),
    };
  }
  return {
    left,
    width,
    top: Math.max(VIEWPORT_GAP, rect.bottom + 6),
    maxHeight: Math.max(140, Math.min(360, below - 6)),
  };
}

export default function ActionMenu({
  open,
  onClose,
  items,
  title,
  ariaLabel,
  anchorEl,
  align = 'right',
}: ActionMenuProps) {
  const rows = useMemo(
    () => items.filter((i): i is ActionMenuItem => !!i && !i.hidden),
    [items]
  );
  const { pendingKey, isBusy, run } = useSingleFlightAction();
  // Re-render on viewport changes so the menu stays glued to its trigger.
  const [, bumpViewport] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isBusy) {
        onClose();
        anchorEl?.focus?.();
      }
    };
    const onReposition = () => bumpViewport();
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, { passive: true, capture: true });
    window.visualViewport?.addEventListener('resize', onReposition);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
      window.visualViewport?.removeEventListener('resize', onReposition);
    };
  }, [open, onClose, anchorEl, isBusy]);

  const estimatedHeight = 10 + rows.reduce(
    (h, r) => h + (r.sectionLabel ? 24 : 0) + (r.divider ? 9 : 0) + 40,
    0
  );

  const closeAndReset = () => {
    if (isBusy) return;
    onClose();
  };

  const handleRowClick = async (row: ActionMenuItem, key: string) => {
    if (isBusy || row.disabled) return;
    let wasAsync = false;
    await run(key, async () => {
      let result: void | Promise<unknown>;
      try {
        result = row.onClick();
      } catch (err) {
        console.error(err);
        onClose();
        return;
      }
      if (result && typeof (result as Promise<unknown>).then === 'function') {
        wasAsync = true;
        try {
          await result;
        } catch (err) {
          console.error(err);
        }
      } else {
        onClose();
      }
    });
    if (wasAsync) onClose();
  };

  // Can only be open after a client-side tap → `window` is always available here.
  if (!open || !anchorEl) return null;
  const pos = computeMenuPosition(anchorEl, estimatedHeight, align);

  return createPortal(
    <>
      {/* Invisible outside-click catcher — no dimmed modal backdrop, just a menu */}
      <div
        className="fixed inset-0"
        style={{ zIndex: 998 }}
        onClick={closeAndReset}
        onTouchStart={closeAndReset}
        aria-hidden="true"
      />
      <div
        role="menu"
        aria-label={ariaLabel || title || 'More actions'}
        style={{
          position: 'fixed',
          left: pos.left,
          top: pos.top,
          bottom: pos.bottom,
          width: pos.width,
          maxHeight: pos.maxHeight,
          zIndex: 999,
        }}
        className="flex flex-col overflow-y-auto overscroll-contain rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#16162a] shadow-xl py-1 animate-in fade-in zoom-in-95 duration-100"
      >
        {rows.map((row, idx) => {
          const key = `${row.label}-${idx}`;
          const isPending = pendingKey === key;
          const isDisabled = Boolean(row.disabled) || (pendingKey !== null && !isPending);
          return (
            <React.Fragment key={key}>
              {row.sectionLabel && (
                <div className="px-3.5 pt-1.5 pb-1 text-[10px] font-black uppercase tracking-wider text-gray-400 dark:text-gray-500">
                  {row.sectionLabel}
                </div>
              )}
              {row.divider && !row.sectionLabel && (
                <div className="mx-3 my-1 h-px bg-gray-100 dark:bg-gray-800" />
              )}
              <button
                type="button"
                role="menuitem"
                disabled={isDisabled}
                aria-busy={isPending || undefined}
                onClick={() => void handleRowClick(row, key)}
                className={`flex min-h-11 sm:min-h-8 w-full shrink-0 items-center gap-2 px-3.5 py-2 text-left text-[13px] font-semibold transition-colors hover:bg-gray-50 active:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-white/5 dark:active:bg-white/10 ${TONE_CLASS[row.tone || 'default']}`}
              >
                {isPending && (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                )}
                <span className="truncate">{row.label}</span>
              </button>
            </React.Fragment>
          );
        })}
        {rows.length === 0 && (
          <div className="px-3.5 py-4 text-center text-xs text-gray-400">No actions available</div>
        )}
      </div>
    </>,
    document.body
  );
}
