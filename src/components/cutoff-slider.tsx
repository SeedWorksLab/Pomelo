import { createElement, useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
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
  useEffect(() => { valueRef.current = value; }, [value]);

  const valueForX = (x: number) => {
    const w = widthRef.current;
    if (w <= 0) return valueRef.current;
    const r = Math.min(1, Math.max(0, x / w));
    return clamp(MIN + r * (MAX - MIN));
  };

  const handleX = (x: number, commit: boolean) => {
    if (disabled) return;
    const next = valueForX(x);
    onChange(next);
    if (commit) onCommit(next);
  };

  const ratio = (clamp(value) - MIN) / (MAX - MIN);
  const thumbSize = 20;
  const thumbX = width > 0 ? ratio * width : 0;

  if (Platform.OS === 'web') {
    return <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text variant="bodyMedium">{value} {value === 1 ? 'line' : 'lines'}</Text>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>{MIN}–{MAX}</Text>
      </View>
      {createElement('input', {
        type: 'range', min: MIN, max: MAX, step: 1, value,
        disabled,
        onChange: (e: unknown) => onChange(clamp(Number((e as { target: { value: string } }).target.value))),
        onMouseUp: (e: unknown) => onCommit(clamp(Number((e as { target: { value: string } }).target.value))),
        onTouchEnd: (e: unknown) => onCommit(clamp(Number((e as { target: { value: string } }).target.value))),
        onKeyUp: (e: unknown) => onCommit(clamp(Number((e as { target: { value: string } }).target.value))),
        style: { width: '100%', accentColor: theme.colors.primary, cursor: disabled ? 'default' : 'pointer' },
        'aria-label': 'Note preview cutoff',
      })}
    </View>;
  }

  return <View style={{ gap: 8, opacity: disabled ? 0.5 : 1 }}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <Text variant="bodyMedium">{value} {value === 1 ? 'line' : 'lines'}</Text>
      <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>{MIN}–{MAX}</Text>
    </View>
    <View
      onLayout={(e) => { const w = e.nativeEvent.layout.width; widthRef.current = w; setWidth(w); }}
      onStartShouldSetResponder={() => !disabled}
      onMoveShouldSetResponder={() => !disabled}
      onResponderGrant={(e) => handleX(e.nativeEvent.locationX, false)}
      onResponderMove={(e) => handleX(e.nativeEvent.locationX, false)}
      onResponderRelease={(e) => handleX(e.nativeEvent.locationX, true)}
      onResponderTerminate={(e) => handleX(e.nativeEvent.locationX, true)}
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
