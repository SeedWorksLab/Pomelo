export const DRAWER_SWIPE_SLOP = 8;

/** A swipe must be mostly horizontal and beyond the touch slop before it claims the gesture. */
export function isHorizontalDrawerSwipe(dx: number, dy: number, slop = DRAWER_SWIPE_SLOP): boolean {
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);
  return absDx >= slop && absDx > absDy;
}

/** Closed drawers open on rightward swipes; open drawers close on leftward swipes. */
export function shouldClaimDrawerSwipe(open: boolean, dx: number, dy: number): boolean {
  if (!isHorizontalDrawerSwipe(dx, dy)) return false;
  return open ? dx < -DRAWER_SWIPE_SLOP : dx > DRAWER_SWIPE_SLOP;
}

/** Keep the dragged drawer edge exactly under the finger. */
export function drawerProgressFromDrag(start: number, dx: number, width: number): number {
  if (width <= 0) return 0;
  return Math.max(0, Math.min(width, start + dx));
}

/** Flick velocity wins; otherwise the drawer settles on whichever half holds the edge. */
export function shouldSettleDrawerOpen(value: number, width: number, velocity: number): boolean {
  if (velocity > 0.5) return true;
  if (velocity < -0.5) return false;
  return width > 0 && value > width / 2;
}
