import { drawerProgressFromDrag, isHorizontalDrawerSwipe, shouldClaimDrawerSwipe, shouldSettleDrawerOpen } from '../../src/services/drawer-swipe';

it('only claims deliberate horizontal swipes in the relevant direction', () => {
  expect(shouldClaimDrawerSwipe(false, 20, 2)).toBe(true);
  expect(shouldClaimDrawerSwipe(false, -20, 2)).toBe(false);
  expect(shouldClaimDrawerSwipe(true, -20, 2)).toBe(true);
  expect(shouldClaimDrawerSwipe(true, 20, 2)).toBe(false);
  expect(shouldClaimDrawerSwipe(false, 7, 1)).toBe(false);
  expect(shouldClaimDrawerSwipe(false, 20, 18)).toBe(true);
  expect(shouldClaimDrawerSwipe(false, 20, Number.NaN)).toBe(false);
});

it('tracks the finger without overshooting the drawer width', () => {
  expect(drawerProgressFromDrag(0, 40, 320)).toBe(40);
  expect(drawerProgressFromDrag(120, -40, 320)).toBe(80);
  expect(drawerProgressFromDrag(0, -40, 320)).toBe(0);
  expect(drawerProgressFromDrag(300, 100, 320)).toBe(320);
  expect(drawerProgressFromDrag(100, 20, 0)).toBe(0);
});

it('settles by flick first and by nearest half otherwise', () => {
  expect(shouldSettleDrawerOpen(10, 320, 0.6)).toBe(true);
  expect(shouldSettleDrawerOpen(310, 320, -0.6)).toBe(false);
  expect(shouldSettleDrawerOpen(161, 320, 0)).toBe(true);
  expect(shouldSettleDrawerOpen(160, 320, 0)).toBe(false);
  expect(shouldSettleDrawerOpen(0, 0, 0)).toBe(false);
});

it('rejects diagonal gestures that are not mostly horizontal', () => {
  expect(isHorizontalDrawerSwipe(20, 20)).toBe(false);
  expect(isHorizontalDrawerSwipe(30, 10)).toBe(true);
  expect(isHorizontalDrawerSwipe(20, 18)).toBe(true);
  expect(isHorizontalDrawerSwipe(10, 12)).toBe(false);
  expect(isHorizontalDrawerSwipe(8, 0)).toBe(true);
  expect(isHorizontalDrawerSwipe(7, 0)).toBe(false);
});
