import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { WebNoteDragProps } from './web-note-drag';

interface Drag {
  pointerId: number;
  startX: number;
  startY: number;
  left: number;
  top: number;
  width: number;
  dx: number;
  dy: number;
}

export function WebNoteDrag({ children, enabled = true, onDrop, onHover, onCancel }: WebNoteDragProps) {
  const pending = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const saving = useRef(false);
  const mounted = useRef(true);
  const [drag, setDrag] = useState<Drag | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const current = pending.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const next = { ...current, dx: event.clientX - current.startX, dy: event.clientY - current.startY };
    if (!suppressClick.current && Math.hypot(next.dx, next.dy) < 6) return;
    suppressClick.current = true;
    pending.current = next;
    setDrag(next);
    onHover(event.clientX, event.clientY);
    event.preventDefault();
  };

  const finish = async (event: PointerEvent<HTMLDivElement>) => {
    const current = pending.current;
    if (!current || current.pointerId !== event.pointerId) return;
    pending.current = null;
    if (!suppressClick.current) return;
    saving.current = true;
    try {
      await onDrop(event.clientX, event.clientY);
    } finally {
      saving.current = false;
      if (mounted.current) setDrag(null);
    }
  };

  const cancel = (event: PointerEvent<HTMLDivElement>) => {
    if (pending.current?.pointerId !== event.pointerId) return;
    pending.current = null;
    setDrag(null);
    onCancel();
  };

  if (!enabled) return children;
  return <div
    style={{ userSelect: 'none', WebkitUserSelect: 'none', touchAction: 'none', cursor: drag ? 'grabbing' : 'grab' }}
    onDragStart={(event) => event.preventDefault()}
    onPointerDown={(event) => {
      if (!saving.current) suppressClick.current = false;
      if (event.button !== 0 || saving.current || !event.isPrimary ||
        (event.target instanceof Element && event.target.closest('[id^="note-actions-"]'))) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      pending.current = {
        pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
        left: bounds.left, top: bounds.top, width: bounds.width, dx: 0, dy: 0,
      };
    }}
    onPointerMove={(event) => {
      move(event);
      if (suppressClick.current && pending.current) event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerUp={(event) => { void finish(event); }}
    onPointerCancel={cancel}
    onLostPointerCapture={cancel}
    onClickCapture={(event) => {
      if (suppressClick.current) { event.preventDefault(); event.stopPropagation(); }
    }}
    onKeyDownCapture={() => { suppressClick.current = false; }}
  >
    <div style={{ opacity: drag ? 0.25 : 1 }}>{children}</div>
    {drag && createPortal(<div aria-hidden style={{
      position: 'fixed', left: drag.left + drag.dx, top: drag.top + drag.dy,
      width: drag.width, zIndex: 10000, pointerEvents: 'none', userSelect: 'none', opacity: 0.65,
    }}>{children}</div>, document.body)}
  </div>;
}
