const MAX_CARD_WIDTH = 240;

export function getNoteGridLayout(width: number, padding: number, margin: number) {
  const availableWidth = Math.max(0, width - padding * 2);
  const columns = Math.max(2, Math.ceil(availableWidth / (MAX_CARD_WIDTH + margin * 2)));
  return {
    columns,
    cardWidth: Math.max(0, availableWidth / columns - margin * 2),
  };
}
