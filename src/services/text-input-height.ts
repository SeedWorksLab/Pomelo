export function nextInputHeight(current: number | null, contentHeight: number): number | null {
  if (!Number.isFinite(contentHeight) || contentHeight <= 0) return current;
  return current === contentHeight ? current : contentHeight;
}
