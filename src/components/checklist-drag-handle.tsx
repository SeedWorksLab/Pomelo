import { useCallback, useMemo, useRef } from 'react';
import { Animated, PanResponder, View } from 'react-native';
import { useAppTheme } from '../theme';
import { dragTouchStyle } from './drag-touch-style';
import { idleDrag, nextChecklistDragState, type ChecklistDragLimits, type ChecklistDragState, type Point } from '../services/checklist-drag';

const zero: Point = { x: 0, y: 0 };

export function ChecklistDragHandle({ disabled, color, onStart, onEnd, onMove, offset, indented, getLimits, getScrollAdjustment }: {
  disabled: boolean; color: string; onStart: (point: Point) => void; onEnd: (state: ChecklistDragState) => void;
  onMove?: (state: ChecklistDragState, point: Point) => void;
  offset: Animated.ValueXY; indented?: boolean; getLimits: () => ChecklistDragLimits; getScrollAdjustment?: () => number;
}) {
  const theme = useAppTheme();
  const iconScale = 0.6;
  const dot = 5 * iconScale;
  const gap = theme.spacing[1] * iconScale;
  const latest = useRef({ onStart, onEnd, onMove, getLimits, getScrollAdjustment, offset });
  latest.current = { onStart, onEnd, onMove, getLimits, getScrollAdjustment, offset };
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const active = useRef(false);
  const start = useRef<Point>(zero);
  const state = useRef<ChecklistDragState>(idleDrag);
  const limits = useRef<ChecklistDragLimits | null>(null);

  const moveTo = useCallback((point: Point) => {
    if (!active.current || !limits.current) return idleDrag;
    const adjustment = latest.current.getScrollAdjustment?.() ?? 0;
    const delta = { x: point.x - start.current.x, y: point.y - start.current.y + adjustment };
    const next = nextChecklistDragState(state.current, delta, limits.current);
    state.current = next;
    latest.current.offset.setValue(next.offset);
    latest.current.onMove?.(next, point);
    return next;
  }, []);

  const reset = useCallback(() => {
    active.current = false;
    state.current = idleDrag;
    limits.current = null;
    latest.current.offset.setValue(zero);
  }, []);

  const finish = useCallback((point: Point) => {
    const ended = moveTo(point);
    reset();
    latest.current.onEnd(ended);
  }, [moveTo, reset]);

  const cancel = useCallback(() => {
    if (!active.current) return;
    reset();
    latest.current.onEnd(idleDrag);
  }, [reset]);

  // Capture the gesture from the surrounding ScrollView so the item keeps following
  // the finger after it passes over other rows or text.
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponderCapture: () => !disabledRef.current,
    onMoveShouldSetPanResponderCapture: () => active.current,
    onStartShouldSetPanResponder: () => !disabledRef.current,
    onMoveShouldSetPanResponder: () => active.current,
    onPanResponderGrant: ({ nativeEvent }) => {
      if (disabledRef.current) return;
      const preventable = nativeEvent as unknown as { preventDefault?: () => void };
      preventable.preventDefault?.();
      start.current = { x: nativeEvent.pageX, y: nativeEvent.pageY };
      state.current = idleDrag;
      limits.current = latest.current.getLimits();
      active.current = true;
      latest.current.onStart(start.current);
    },
    onPanResponderMove: ({ nativeEvent }) => moveTo({ x: nativeEvent.pageX, y: nativeEvent.pageY }),
    onPanResponderRelease: ({ nativeEvent }) => finish({ x: nativeEvent.pageX, y: nativeEvent.pageY }),
    onPanResponderTerminate: () => cancel(),
    onPanResponderTerminationRequest: () => false,
  }), [cancel, finish, moveTo]);

  return <View accessibilityLabel="Drag checklist item"
    hitSlop={theme.spacing[1]} {...pan.panHandlers}
    style={[{ width: theme.spacing[8], height: theme.spacing[8], alignItems: 'center', justifyContent: 'center', marginLeft: indented ? theme.spacing[8] : 0 }, dragTouchStyle]}>
    <View pointerEvents="none" style={{ gap }}>
      {[0, 1, 2].map((row) => <View key={row} style={{ flexDirection: 'row', gap }}>
        {[0, 1].map((column) => <View key={column} style={{ width: dot, height: dot, borderRadius: theme.radii.pill, backgroundColor: color }} />)}
      </View>)}
    </View>
  </View>;
}
