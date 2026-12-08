import { Animated, View } from 'react-native';
import { Icon } from 'react-native-paper';
import { useAppTheme } from '../theme';
import { useRef } from 'react';

export function ChecklistDragHandle({ disabled, color, onStart, onEnd, offset }: {
  disabled: boolean; color: string; onStart: () => void; onEnd: (delta: number) => void; offset: Animated.Value;
}) {
  const theme = useAppTheme();
  const start = useRef(0);
  return <View accessibilityLabel="Drag checklist item"
    onStartShouldSetResponder={() => !disabled}
    onResponderGrant={(event) => { start.current = event.nativeEvent.pageY; onStart(); }}
    onResponderMove={(event) => offset.setValue(event.nativeEvent.pageY - start.current)}
    onResponderRelease={(event) => { offset.setValue(0); onEnd(event.nativeEvent.pageY - start.current); }}
    onResponderTerminate={() => { offset.setValue(0); onEnd(0); }}
    onResponderTerminationRequest={() => false}
    style={{ width: theme.spacing[8], height: theme.spacing[8], alignItems: 'center', justifyContent: 'center', touchAction: 'none' }}>
    <Icon source="drag" size={20} color={color} />
  </View>;
}
