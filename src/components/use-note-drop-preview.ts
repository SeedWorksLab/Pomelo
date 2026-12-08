import { useCallback, useRef, useState } from 'react';
import type { View } from 'react-native';
import type { NotePreview } from '../models/note';
import { containsPoint, findDropTarget, getDropDestination, type CardBounds } from '../services/note-order';

function boundsOf(id: string, view: View): CardBounds {
  const { x, y, width, height } = view.getBoundingClientRect();
  return { id, x, y, width, height };
}

export function useNoteDropPreview(notes: NotePreview[]) {
  const gridRef = useRef<View>(null);
  const cards = useRef(new Map<string, View>());
  const drag = useRef<{ uuid: string; x: number; y: number } | null>(null);
  const geometry = useRef<{ grid: CardBounds; cards: CardBounds[] } | null>(null);
  const [preview, setPreview] = useState<ReturnType<typeof getDropDestination>>(null);
  const [dragging, setDragging] = useState(false);

  const register = useCallback((uuid: string, view: View | null) => {
    if (view) cards.current.set(uuid, view);
    else cards.current.delete(uuid);
    geometry.current = null;
  }, []);

  const locate = useCallback((uuid: string, x: number, y: number) => {
    if (!gridRef.current) return null;
    // Measure mounted cells once per gesture/layout, never the translated source.
    const bounds = geometry.current ??= {
      grid: boundsOf('grid', gridRef.current),
      cards: [...cards.current].filter(([id]) => id !== uuid).map(([id, view]) => boundsOf(id, view)),
    };
    if (!containsPoint(bounds.grid, x, y)) return null;
    return getDropDestination(notes, uuid, findDropTarget(bounds.cards, x, y));
  }, [notes]);

  const hover = useCallback((uuid: string, x: number, y: number) => {
    if (drag.current?.uuid !== uuid) {
      geometry.current = null;
      setDragging(true);
    }
    drag.current = { uuid, x, y };
    const next = locate(uuid, x, y);
    setPreview((last) => last?.target === next?.target && last?.after === next?.after ? last : next);
  }, [locate]);

  const layoutChanged = useCallback(() => {
    geometry.current = null;
    const point = drag.current;
    if (point) hover(point.uuid, point.x, point.y);
  }, [hover]);

  const cancel = useCallback((uuid: string) => {
    if (drag.current?.uuid !== uuid) return;
    drag.current = null;
    geometry.current = null;
    setDragging(false);
    setPreview(null);
  }, []);

  const release = useCallback((uuid: string, x: number, y: number) => {
    if (drag.current?.uuid !== uuid) return null;
    const destination = locate(uuid, x, y);
    cancel(uuid);
    return destination;
  }, [cancel, locate]);

  return { gridRef, register, hover, layoutChanged, cancel, release, preview, dragging };
}
