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
  const geometry = useRef<{ grid: CardBounds; dragged: CardBounds | null; cards: CardBounds[] } | null>(null);
  const [preview, setPreview] = useState<ReturnType<typeof getDropDestination>>(null);
  const [dragging, setDragging] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragShift, setDragShift] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const shiftRef = useRef({ x: 0, y: 0 });
  const destination = useRef<ReturnType<typeof getDropDestination>>(null);

  const register = useCallback((uuid: string, view: View | null) => {
    if (view) cards.current.set(uuid, view);
    else cards.current.delete(uuid);
    if (!drag.current) geometry.current = null;
  }, []);

  const locate = useCallback((uuid: string, x: number, y: number) => {
    if (!gridRef.current) return null;
    // Measure mounted cells once per gesture/layout, never the translated source.
    const bounds = geometry.current ??= (() => {
      const draggedView = cards.current.get(uuid);
      return {
        grid: boundsOf('grid', gridRef.current!),
        dragged: draggedView ? boundsOf(uuid, draggedView) : null,
        cards: [...cards.current].filter(([id]) => id !== uuid).map(([id, view]) => boundsOf(id, view)),
      };
    })();
    if (!containsPoint(bounds.grid, x, y)) return null;
    return getDropDestination(notes, uuid, findDropTarget(bounds.cards, x, y));
  }, [notes]);

  const hover = useCallback((uuid: string, x: number, y: number, animate = false) => {
    if (drag.current?.uuid !== uuid) {
      geometry.current = null;
      shiftRef.current = { x: 0, y: 0 };
      setDragShift({ x: 0, y: 0 });
      setDragging(true);
      setDragId(uuid);
    }
    drag.current = { uuid, x, y };
    const next = locate(uuid, x, y);
    if (destination.current?.target === next?.target && destination.current?.after === next?.after) return;

    // When the list reorders, the dragged card's layout slot jumps to the target slot.
    // Compensate its translation by the slot delta so it stays under the pointer.
    const prevSlotId = destination.current?.target ?? uuid;
    const nextSlotId = next?.target ?? uuid;
    if (prevSlotId !== nextSlotId && geometry.current) {
      const prevBounds = prevSlotId === uuid ? geometry.current.dragged : geometry.current.cards.find((c) => c.id === prevSlotId);
      const nextBounds = nextSlotId === uuid ? geometry.current.dragged : geometry.current.cards.find((c) => c.id === nextSlotId);
      if (prevBounds && nextBounds) {
        shiftRef.current = {
          x: shiftRef.current.x + (nextBounds.x - prevBounds.x),
          y: shiftRef.current.y + (nextBounds.y - prevBounds.y),
        };
        setDragShift({ ...shiftRef.current });
      }
    }

    // Don't animate layout during drag: the dragged card's slot moves with the reorder
    // and its transform is compensated in NoteCard, so LayoutAnimation would make it drift.
    if (animate && !drag.current) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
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
    shiftRef.current = { x: 0, y: 0 };
    setDragging(false);
    setDragId(null);
    setDragShift({ x: 0, y: 0 });
    destination.current = null;
    setPreview(null);
  }, []);

  const release = useCallback((uuid: string, x: number, y: number) => {
    if (drag.current?.uuid !== uuid) return null;
    const destination = locate(uuid, x, y);
    cancel(uuid);
    return destination;
  }, [cancel, locate]);

  return { gridRef, register, hover, layoutChanged, cancel, release, preview, dragging, dragId, dragShift };
}
