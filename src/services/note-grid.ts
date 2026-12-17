import type { NoteDisplayMode } from '../models/note';

const MAX_CARD_WIDTH = 240;

export interface NoteGridLayout {
  columns: number;
  cardWidth: number;
  masonry: boolean;
}

export function getNoteGridLayout(
  width: number, padding: number, margin: number, mode: NoteDisplayMode = 'comfortable',
): NoteGridLayout {
  const availableWidth = Math.max(0, width - padding * 2);
  if (mode !== 'comfortable') {
    return {
      columns: 1,
      cardWidth: Math.max(0, availableWidth - margin * 2),
      masonry: false,
    };
  }
  const columns = Math.max(2, Math.ceil(availableWidth / (MAX_CARD_WIDTH + margin * 2)));
  return {
    columns,
    cardWidth: Math.max(0, availableWidth / columns - margin * 2),
    masonry: true,
  };
}
