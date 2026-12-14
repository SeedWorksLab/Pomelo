import { Animated, View } from 'react-native';
import { useAppTheme } from '../theme';
import { useRef } from 'react';
import { dragTouchStyle } from './drag-touch-style';
import { idleDrag, nextChecklistDragState, type ChecklistDragLimits, type ChecklistDragState, type Point } from '../services/checklist-drag';

export function ChecklistDragHandle({ disabled, color, onStart, onEnd, offset, indented, getLimits }: {
  disabled: boolean; color: string; onStart: () => void; onEnd: (state: ChecklistDragState) => void;
  offset: Animated.ValueXY; indented?: boolean; getLimits: () => ChecklistDragLimits;
}) {
  const theme = useAppTheme();
  const iconScale = 0.6;
  const dot = 5 * iconScale;
  const gap = theme.spacing[1] * iconScale;
  const start = useRef<Point>({ x: 0, y: 0 });
  const state = useRef<ChecklistDragState>(idleDrag);
  const limits = useRef<ChecklistDragLimits | null>(null);
  const zero: Point = { x: 0, y: 0 };
  const move = (delta: Point) => {
    if (!limits.current) return idleDrag;
    const next = nextChecklistDragState(state.current, delta, limits.current);
    state.current = next;
    offset.setValue(next.offset);
    return next;
  };
  const finish = (delta: Point) => {
    const ended = move(delta);
    state.current = idleDrag;
    limits.current = null;
    offset.setValue(zero);
    onEnd(ended);
  };
  return <View accessibilityLabel="Drag checklist item"
    onStartShouldSetResponder={() => !disabled}
    onResponderGrant={({ nativeEvent }) => {
      start.current = { x: nativeEvent.pageX, y: nativeEvent.pageY };
      state.current = idleDrag;
      limits.current = getLimits();
      onStart();
    }}
    onResponderMove={({ nativeEvent }) => move({ x: nativeEvent.pageX - start.current.x, y: nativeEvent.pageY - start.current.y })}
    onResponderRelease={({ nativeEvent }) => finish({ x: nativeEvent.pageX - start.current.x, y: nativeEvent.pageY - start.current.y })}
    onResponderTerminate={() => finish(zero)}
    onResponderTerminationRequest={() => false}
    style={[{ width: theme.spacing[8], height: theme.spacing[8], alignItems: 'center', justifyContent: 'center', marginLeft: indented ? theme.spacing[8] : 0 }, dragTouchStyle]}>
    <View pointerEvents="none" style={{ gap }}>
      {[0, 1, 2].map((row) => <View key={row} style={{ flexDirection: 'row', gap }}>
        {[0, 1].map((column) => <View key={column} style={{ width: dot, height: dot, borderRadius: theme.radii.pill, backgroundColor: color }} />)}
      </View>)}
    </View>
  </View>;
}
