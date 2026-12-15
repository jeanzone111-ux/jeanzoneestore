'use client';

import React from 'react';
import { Modal } from '@/components/common/Modal';

/**
 * ActionMenu — ONE shared "More actions / ⋯" menu for the admin app
 * (RULE SSOT1 + RULE MODAL1).
 *
 * Why not a hand-rolled `absolute` dropdown:
 *  - an absolutely positioned menu is clipped by any `overflow-hidden` parent and
 *    drifts off-screen on 320–390px phones, which is exactly the "More options
 *    button kuch nahi karta / adhoora dikhta hai" report;
 *  - it needs its own backdrop + outside-click handling + scroll lock;
 *  - its rows were 24–28px tall — below the 44px touch target (RULE PWA1).
 *
 * This renders through the shared overlay system: a bottom sheet on phones
 * (thumb-reachable, safe-area padded, scrollable when long) and a compact
 * centered dialog on tablet/desktop. Rows are 44px tall, tone-coloured, and the
 * sheet always closes after a tap, so the page can never be left blocked.
 *
 * Usage:
 *   <ActionMenu
 *     open={isMenuOpen}
 *     onClose={() => setMenuOpen(false)}
 *     title="Order TV-6761"
 *     items={[
 *       { label: 'Book at PostEx', onClick: () => router.push(...) },
 *       { label: 'Move to Trash', tone: 'danger', divider: true, onClick: () => {...} },
 *     ]}
 *   />
 */
export type ActionMenuTone = 'default' | 'danger' | 'warning' | 'success' | 'info' | 'purple';

export interface ActionMenuItem {
  /** Row label. `false`/`null` entries are filtered out so callers can inline conditions. */
  label: string;
  onClick: () => void;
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
  /** Menu heading, e.g. the order number. */
  title?: string;
  /** Accessible name when no visible title is passed. */
  ariaLabel?: string;
}

const TONE_CLASS: Record<ActionMenuTone, string> = {
  default: 'text-gray-700 dark:text-gray-200',
  danger: 'text-red-600 dark:text-red-400',
  warning: 'text-amber-600 dark:text-amber-400',
  success: 'text-emerald-600 dark:text-emerald-400',
  info: 'text-blue-600 dark:text-blue-400',
  purple: 'text-purple-600 dark:text-purple-400',
};

export default function ActionMenu({ open, onClose, items, title, ariaLabel }: ActionMenuProps) {
  const rows = items.filter((i): i is ActionMenuItem => !!i && !i.hidden);

  return (
    <Modal
      open={open}
      onClose={onClose}
      variant="sheet"
      size="sm"
      title={title}
      ariaLabel={ariaLabel || title || 'More actions'}
      className="p-0 overflow-hidden"
    >
      <div className="flex flex-col pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {rows.map((row, idx) => (
          <React.Fragment key={`${row.label}-${idx}`}>
            {row.sectionLabel && (
              <div className="px-4 pt-2 pb-1 text-[10.5px] font-black uppercase tracking-wider text-gray-400 dark:text-gray-500">
                {row.sectionLabel}
              </div>
            )}
            {row.divider && !row.sectionLabel && (
              <div className="mx-4 my-1 h-px bg-gray-100 dark:bg-gray-800" />
            )}
            <button
              type="button"
              disabled={row.disabled}
              onClick={() => {
                // Close first so a slow action never leaves the sheet blocking the page.
                onClose();
                row.onClick();
              }}
              className={`flex min-h-11 w-full items-center px-4 py-2.5 text-left text-[13.5px] font-semibold transition-colors hover:bg-gray-50 active:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-white/5 dark:active:bg-white/10 ${TONE_CLASS[row.tone || 'default']}`}
            >
              {row.label}
            </button>
          </React.Fragment>
        ))}
        {rows.length === 0 && (
          <div className="px-4 py-6 text-center text-xs text-gray-400">No actions available</div>
        )}
      </div>
    </Modal>
  );
}
