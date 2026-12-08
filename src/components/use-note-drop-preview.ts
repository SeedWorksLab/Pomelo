import { useCallback, useRef, useState } from 'react';
import { LayoutAnimation, type View } from 'react-native';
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
  const [dragId, setDragId] = useState<string | null>(null);
  const destination = useRef<ReturnType<typeof getDropDestination>>(null);

  const register = useCallback((uuid: string, view: View | null) => {
    if (view) cards.current.set(uuid, view);
    else cards.current.delete(uuid);
    if (!drag.current) geometry.current = null;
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

  const hover = useCallback((uuid: string, x: number, y: number, animate = false) => {
    if (drag.current?.uuid !== uuid) {
      geometry.current = null;
      setDragging(true);
      setDragId(uuid);
    }
    drag.current = { uuid, x, y };
    const next = locate(uuid, x, y);
    if (destination.current?.target === next?.target && destination.current?.after === next?.after) return;
    if (animate) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    destination.current = next;
    setPreview(next);
  }, [locate]);

  const layoutChanged = useCallback(() => {
    if (!drag.current) geometry.current = null;
  }, []);

  const cancel = useCallback((uuid: string) => {
    if (drag.current?.uuid !== uuid) return;
    drag.current = null;
    geometry.current = null;
    setDragging(false);
    setDragId(null);
    destination.current = null;
    setPreview(null);
  }, []);

  const release = useCallback((uuid: string, x: number, y: number) => {
    if (drag.current?.uuid !== uuid) return null;
    const destination = locate(uuid, x, y);
    cancel(uuid);
    return destination;
  }, [cancel, locate]);

  return { gridRef, register, hover, layoutChanged, cancel, release, preview, dragging, dragId };
}
