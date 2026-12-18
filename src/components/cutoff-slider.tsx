import { useRef, useState } from 'react';
import { PanResponder, Platform, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useAppTheme } from '../theme';

const MIN = 1;
const MAX = 32;

function clamp(value: number) {
  return Math.min(MAX, Math.max(MIN, Math.round(value)));
}

export function CutoffSlider({ value, disabled, onChange, onCommit }: {
  value: number;
  disabled?: boolean;
  onChange: (value: number) => void;
  onCommit: (value: number) => void;
}) {
  const theme = useAppTheme();
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);
  const valueRef = useRef(value);
  valueRef.current = value;
  const pending = useRef<number | null>(null);

  const valueForX = (x: number) => {
    const w = widthRef.current;
    if (w <= 0) return valueRef.current;
    const ratio = Math.min(1, Math.max(0, x / w));
    return clamp(MIN + ratio * (MAX - MIN));
  };

  const responder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => !disabled,
    onMoveShouldSetPanResponder: () => !disabled,
    onPanResponderGrant: (event) => {
      const next = valueForX(event.nativeEvent.locationX);
      pending.current = next;
      onChange(next);
    },
    onPanResponderMove: (event, gesture) => {
      // locationX can be flaky during move on some platforms; derive from initial touch + dx.
      const startX = event.nativeEvent.locationX - gesture.dx;
      const next = valueForX(startX + gesture.dx);
      if (next !== pending.current) {
        pending.current = next;
        onChange(next);
      }
    },
    onPanResponderRelease: () => {
      const next = pending.current ?? valueRef.current;
      pending.current = null;
      onCommit(next);
    },
    onPanResponderTerminate: () => {
      const next = pending.current ?? valueRef.current;
      pending.current = null;
      onCommit(next);
    },
  })).current;

  const ratio = (clamp(value) - MIN) / (MAX - MIN);
  const thumbSize = 20;
  const thumbX = width > 0 ? ratio * width : 0;

  if (Platform.OS === 'web') {
    // Native range input gives smooth, accessible sliding on web.
    return <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text variant="bodyMedium">{value} {value === 1 ? 'line' : 'lines'}</Text>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>{MIN}–{MAX}</Text>
      </View>
      {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (require('react') as typeof import('react')).createElement('input', {
          type: 'range', min: MIN, max: MAX, step: 1, value,
          disabled,
          onChange: (e: any) => onChange(clamp(Number(e.target.value))),
          onMouseUp: (e: any) => onCommit(clamp(Number(e.target.value))),
          onTouchEnd: (e: any) => onCommit(clamp(Number(e.target.value))),
          onKeyUp: (e: any) => onCommit(clamp(Number(e.target.value))),
          style: { width: '100%', accentColor: theme.colors.primary, cursor: disabled ? 'default' : 'pointer' },
          'aria-label': 'Note preview cutoff',
        })
      }
    </View>;
  }

  return <View style={{ gap: 8, opacity: disabled ? 0.5 : 1 }}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <Text variant="bodyMedium">{value} {value === 1 ? 'line' : 'lines'}</Text>
      <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>{MIN}–{MAX}</Text>
    </View>
    <View
      onLayout={(e) => { const w = e.nativeEvent.layout.width; widthRef.current = w; setWidth(w); }}
      {...(!disabled ? responder.panHandlers : {})}
      style={{ height: 32, justifyContent: 'center' }}
      accessibilityRole="adjustable"
      accessibilityLabel="Note preview cutoff"
      accessibilityValue={{ min: MIN, max: MAX, now: clamp(value) }}
    >
      <View style={{ height: 4, borderRadius: 2, backgroundColor: theme.colors.surfaceVariant, overflow: 'hidden' }}>
        <View style={{ width: thumbX, height: 4, backgroundColor: theme.colors.primary }} />
      </View>
      <View style={{
        position: 'absolute', left: Math.max(0, thumbX - thumbSize / 2), width: thumbSize, height: thumbSize,
        borderRadius: thumbSize / 2, backgroundColor: theme.colors.primary,
      }} />
    </View>
  </View>;
}
