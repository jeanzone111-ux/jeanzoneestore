export function getSharedAspectClass(ratio?: string): string {
  if (!ratio) return 'aspect-[3/4]';
  
  const normalized = ratio.toLowerCase().trim().replace(/[\s_/]/g, ':').replace('by', ':');
  
  switch (normalized) {
    case '3:4': 
    case 'portrait':
    case 'recommended':
      return 'aspect-[3/4]';
    case '4:3': 
    case 'landscape':
      return 'aspect-[4/3]';
    case '16:9': 
    case 'wide':
    case 'widescreen':
    case 'video':
      return 'aspect-[16/9] aspect-video';
    case 'auto': 
    case 'natural':
      return 'aspect-auto min-h-[220px] sm:min-h-[280px]';
    case '1:1':
    case 'square':
      return 'aspect-square';
    default:
      return 'aspect-[3/4]';
  }
}

export function getSharedTitleClampClass(limit?: string | number): string {
  const normalized = String(limit || '2').toLowerCase().trim();
  switch (normalized) {
    case '1':
      // 1 line × (11px × 1.375 leading-snug) ≈ 15px mobile; (12px × 1.375) ≈ 16.5px desktop
      return 'title-clamp-1 line-clamp-1 min-h-[16px] sm:min-h-[18px]';
    case 'none':
    case 'unlimited':
    case '0':
      return 'title-clamp-none line-clamp-none';
    case '2':
    default:
      // 2 lines × (11px × 1.375 leading-snug) ≈ 30px mobile; (12px × 1.375) ≈ 33px desktop
      return 'title-clamp-2 line-clamp-2 min-h-[30px] sm:min-h-[33px]';
  }
}

/* ---------------------------------------------------------------------------
 * Header ghost buttons (SSOT-UI1) — borderless page-header actions such as
 * "Share cart" / "Clear cart".
 *
 * Spec (cart header, all widths): 44px tap row on phones with a 40×40 visible
 * hover/press surface, 36px quiet ghost button with a text label from md up.
 * The icon button (`HEADER_GHOST_ICON_CLASS`) owns the pressed state so the tap
 * area can stay 44px while the visible pill stays 40px.
 * ------------------------------------------------------------------------- */
export const HEADER_GHOST_BTN_CLASS =
  'group inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl text-slate-600 transition-colors select-none cursor-pointer hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-300 dark:hover:text-white md:h-9 md:px-3';

export const HEADER_GHOST_ICON_CLASS =
  'grid h-10 w-10 place-items-center rounded-xl transition-all duration-200 group-hover:bg-slate-100 group-active:scale-95 group-active:bg-slate-100 motion-reduce:group-active:scale-100 dark:group-hover:bg-white/10 dark:group-active:bg-white/10';
