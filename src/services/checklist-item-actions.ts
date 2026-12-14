/** The row X is available while its field is focused, or while hovered on web. */
export function showChecklistItemActions(field: string, hoveredItem: string | null, itemId: string, web: boolean): boolean {
  const itemField = `item:${itemId}`;
  return field === itemField || (web && hoveredItem === itemId);
}
