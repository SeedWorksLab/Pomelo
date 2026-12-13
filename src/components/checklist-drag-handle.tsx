import { Animated, View } from 'react-native';
import { useAppTheme } from '../theme';
import { useRef } from 'react';
import { dragTouchStyle } from './drag-touch-style';

export function ChecklistDragHandle({ disabled, color, onStart, onEnd, offset, indented }: {
  disabled: boolean; color: string; onStart: () => void; onEnd: (delta: { x: number; y: number }) => void; offset: Animated.ValueXY; indented?: boolean;
}) {
  const theme = useAppTheme();
  const iconScale = 0.6;
  const dot = 5 * iconScale;
  const gap = theme.spacing[1] * iconScale;
  const start = useRef({ x: 0, y: 0 });
  const zero = { x: 0, y: 0 };
  return <View accessibilityLabel="Drag checklist item"
    onStartShouldSetResponder={() => !disabled}
    onResponderGrant={({ nativeEvent }) => { start.current = { x: nativeEvent.pageX, y: nativeEvent.pageY }; onStart(); }}
    onResponderMove={({ nativeEvent }) => offset.setValue({ x: nativeEvent.pageX - start.current.x, y: nativeEvent.pageY - start.current.y })}
    onResponderRelease={({ nativeEvent }) => {
      offset.setValue(zero);
      onEnd({ x: nativeEvent.pageX - start.current.x, y: nativeEvent.pageY - start.current.y });
    }}
    onResponderTerminate={() => { offset.setValue(zero); onEnd(zero); }}
    onResponderTerminationRequest={() => false}
    style={[{ width: theme.spacing[8], height: theme.spacing[8], alignItems: 'center', justifyContent: 'center', marginLeft: indented ? theme.spacing[8] : 0 }, dragTouchStyle]}>
    <View pointerEvents="none" style={{ gap }}>
      {[0, 1, 2].map((row) => <View key={row} style={{ flexDirection: 'row', gap }}>
        {[0, 1].map((column) => <View key={column} style={{ width: dot, height: dot, borderRadius: theme.radii.pill, backgroundColor: color }} />)}
      </View>)}
    </View>
  </View>;
}
