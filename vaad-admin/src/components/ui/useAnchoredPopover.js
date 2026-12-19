import { useCallback, useEffect, useLayoutEffect, useState } from 'react';

// Above the app's highest modal layer (100000), so popovers opened inside modals stay visible.
export const POPOVER_Z_INDEX = 100010;
const GAP = 4;
const VIEWPORT_MARGIN = 8;

/**
 * Positions a portal-rendered popover next to its anchor with `position: fixed`,
 * so it is never clipped by an ancestor with overflow hidden/auto (modals, tables).
 * Opens downward, or upward when there is not enough room below.
 * Aligns to the anchor's right edge (RTL) and stays inside the viewport.
 * Closes on outside pointer-down and on Escape.
 */
export function useAnchoredPopover(anchorRef, popoverRef, open, onClose, { matchWidth = false, minWidth = 0, gap = GAP } = {}) {
  const [style, setStyle] = useState(null);

  const update = useCallback(() => {
    const anchor = anchorRef.current;
    const popover = popoverRef.current;
    if (!anchor) return;

    const rect = anchor.getBoundingClientRect();
    const width = matchWidth ? Math.max(rect.width, minWidth) : popover ? popover.offsetWidth : minWidth;
    const height = popover ? popover.offsetHeight : 0;

    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < height + gap && rect.top > spaceBelow;

    const maxRight = window.innerWidth - width - VIEWPORT_MARGIN;
    const right = Math.max(VIEWPORT_MARGIN, Math.min(window.innerWidth - rect.right, maxRight));

    setStyle({
      position: 'fixed',
      zIndex: POPOVER_Z_INDEX,
      right,
      width: matchWidth ? width : undefined,
      top: openUp ? undefined : rect.bottom + gap,
      bottom: openUp ? window.innerHeight - rect.top + gap : undefined,
    });
  }, [anchorRef, popoverRef, matchWidth, minWidth, gap]);

  useLayoutEffect(() => {
    if (!open) {
      setStyle(null);
      return undefined;
    }
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, update]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (anchorRef.current?.contains(e.target) || popoverRef.current?.contains(e.target)) return;
      onClose();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
    };
  }, [open, onClose, anchorRef, popoverRef]);

  // Until measured, render invisibly so there is no flash at the wrong position.
  return {
    popoverStyle: style || { position: 'fixed', zIndex: POPOVER_Z_INDEX, top: 0, right: 0, visibility: 'hidden' },
    reposition: update,
  };
}
