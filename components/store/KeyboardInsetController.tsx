'use client';

import { useEffect } from 'react';

const EDITABLE_SELECTOR = 'input:not([type="button"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"]):not([type="hidden"]), textarea, select, [contenteditable="true"]';

/**
 * Global keyboard-aware viewport controller (storefront).
 *
 * Sets `html[data-keyboard-open="true"]` + `--keyboard-inset` while the
 * on-screen keyboard is lifting the visual viewport for a focused field. CSS
 * in `globals.css` uses these to hide bottom nav / View Bag bar / sticky order
 * bars / floating contacts (`.keyboard-hide`) and to float toasts above the
 * keyboard so bars, toasts and fields never cover each other.
 */
export default function KeyboardInsetController() {
  useEffect(() => {
    const root = document.documentElement;
    let baseline = Math.max(window.innerHeight, window.visualViewport?.height || 0);
    let raf = 0;

    const isEditable = () => {
      const el = document.activeElement as HTMLElement | null;
      return Boolean(el && el.matches && el.matches(EDITABLE_SELECTOR));
    };

    const apply = () => {
      const vv = window.visualViewport;
      const visibleHeight = vv ? vv.height : window.innerHeight;
      const current = Math.min(window.innerHeight, visibleHeight);
      const shrink = baseline - current;
      const keyboardOpen = isEditable() && shrink > 120;
      const inset = keyboardOpen ? Math.max(0, Math.round(shrink)) : 0;

      if (keyboardOpen) {
        root.setAttribute('data-keyboard-open', 'true');
      } else {
        root.removeAttribute('data-keyboard-open');
      }
      root.style.setProperty('--keyboard-inset', `${inset}px`);
    };

    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        apply();
      });
    };

    const onFocusChange = () => {
      // Wait a frame for the keyboard animation to start/settle.
      window.setTimeout(schedule, 60);
      window.setTimeout(schedule, 320);
    };

    const onResize = () => {
      // Keep the baseline fresh only while no field is focused (orientation /
      // browser chrome changes); keyboard shrink must never reset it.
      if (!isEditable()) {
        baseline = Math.max(window.innerHeight, window.visualViewport?.height || 0);
      }
      schedule();
    };

    apply();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.addEventListener('focusin', onFocusChange);
    window.addEventListener('focusout', onFocusChange);
    window.visualViewport?.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('scroll', schedule);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.removeEventListener('focusin', onFocusChange);
      window.removeEventListener('focusout', onFocusChange);
      window.visualViewport?.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('scroll', schedule);
      root.removeAttribute('data-keyboard-open');
      root.style.removeProperty('--keyboard-inset');
    };
  }, []);

  return null;
}
