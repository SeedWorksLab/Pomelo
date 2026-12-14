import { useState } from 'react';
import { Image, ScrollView, StyleSheet, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import { Button, Dialog, IconButton, Text, TextInput } from 'react-native-paper';
import { AutoDismissTextInput } from './auto-dismiss-text-input';
import { useAppTheme } from '../theme';
import { rgbAt, wheelPosition } from '../services/color-picker';
import { isTextColor } from '../services/text-format';
import { dragTouchStyle } from './drag-touch-style';

export function NoteColorPicker({ title, initial, onApply, onDefault, onClose }: {
  title: string; initial: string; onApply: (hex: string) => void; onDefault?: () => void; onClose: () => void;
}) {
  const theme = useAppTheme();
  const { width, height } = useWindowDimensions();
  const size = Math.max(84, Math.min(192, width - 96, height * 0.28));
  const [hex, setHex] = useState(initial);
  const [brightness, setBrightness] = useState(1);
  const [point, setPoint] = useState<{ hue: number; saturation: number } | null>(null);
  const valid = isTextColor(hex);
  const pick = ({ nativeEvent }: GestureResponderEvent) => {
    const value = wheelPosition(nativeEvent.locationX, nativeEvent.locationY, size);
    setPoint(value);
    setHex(rgbAt(value.hue, value.saturation, brightness));
  };
  const adjust = (delta: number) => {
    const next = Math.max(0, Math.min(1, brightness + delta));
    setBrightness(next);
    if (point) setHex(rgbAt(point.hue, point.saturation, next));
  };
  return <Dialog visible onDismiss={onClose}>
    <Dialog.Title>{title}</Dialog.Title>
    <Dialog.ScrollArea style={{ maxHeight: height * 0.6 }}>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: theme.spacing[2], paddingVertical: theme.spacing[2] }}>
        <View accessibilityLabel="Color wheel. You can also enter a hex color below."
          onStartShouldSetResponder={() => true} onResponderGrant={pick} onResponderMove={pick}
          onResponderTerminationRequest={() => false}
          style={[{ width: size, height: size, alignSelf: 'center' }, dragTouchStyle]}>
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Image source={require('../../assets/color-wheel.png')} style={{ width: size, height: size }} />
            {point && <View style={{
              position: 'absolute', width: 14, height: 14, borderRadius: theme.radii.pill,
              borderWidth: 2, borderColor: theme.colors.onSurface, backgroundColor: valid ? hex : theme.colors.surface,
              left: size / 2 * (1 + point.saturation * Math.cos(point.hue * 2 * Math.PI)) - 7,
              top: size / 2 * (1 + point.saturation * Math.sin(point.hue * 2 * Math.PI)) - 7,
            }} />}
          </View>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }}>
          <IconButton icon="minus" accessibilityLabel="Reduce brightness" disabled={brightness <= 0} onPress={() => adjust(-0.1)} />
          <Text>Brightness {Math.round(brightness * 100)}%</Text>
          <IconButton icon="plus" accessibilityLabel="Increase brightness" disabled={brightness >= 1} onPress={() => adjust(0.1)} />
        </View>
        <AutoDismissTextInput autoCapitalize="characters" autoCorrect={false} label="Hex color" placeholder="#RRGGBB"
          value={hex} onChangeText={(text) => { setHex(text); setPoint(null); }} maxLength={7}
          right={valid ? <TextInput.Icon icon="circle" color={hex} /> : undefined} />
      </ScrollView>
    </Dialog.ScrollArea>
    <Dialog.Actions>
      {onDefault && <Button onPress={onDefault}>Default</Button>}
      <Button onPress={onClose}>Cancel</Button>
      <Button disabled={!valid} onPress={() => onApply(hex)}>Apply</Button>
    </Dialog.Actions>
  </Dialog>;
}
