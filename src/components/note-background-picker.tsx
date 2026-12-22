import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Icon, Text } from 'react-native-paper';
import { useEffect, useState } from 'react';
import { backgrounds, imageBackgrounds, localImageOptions, parseCloudImageBackground } from '../theme/backgrounds';
import { localUriForBackgroundAsset } from '../cloud/background-assets';
import { useCloud } from '../cloud/provider';
import { useAppTheme } from '../theme';

export function NoteBackgroundPicker({ value, disabled, onSelect, onColor, onImage, onOpacity }: {
  value: string; disabled: boolean; onSelect: (value: string) => void;
  onColor: () => void; onImage: () => void; onOpacity: () => void;
}) {
  const theme = useAppTheme();
  const size = theme.spacing[10];
  const circle = { width: size, height: size, borderRadius: theme.radii.pill };
  const contents = { gap: theme.spacing[2], paddingVertical: theme.spacing[1] };
  const cloud = useCloud();
  const [downloaded, setDownloaded] = useState<string | undefined>();
  const local = localUriForBackgroundAsset(value);
  const resolved = local ?? downloaded;
  useEffect(() => {
    const ref = parseCloudImageBackground(value);
    if (!ref || localUriForBackgroundAsset(value) || !cloud.signedIn) return;
    let active = true;
    void cloud.client.ensureBackgroundAsset(value).then((uri) => { if (active) setDownloaded(uri); }).catch(() => undefined);
    return () => { active = false; };
  }, [cloud.client, cloud.signedIn, value]);
  const customImage = localImageOptions(value, resolved);
  const swatch = (label: string, selected: boolean, onPress: () => void, child: React.ReactNode, color = theme.colors.surface) =>
    <Pressable key={label} accessibilityLabel={label} accessibilityRole="button" accessibilityState={{ selected, disabled }}
      disabled={disabled} onPress={onPress} style={[circle, styles.swatch, {
        backgroundColor: color, borderColor: selected ? theme.colors.primary : theme.colors.outline,
        borderWidth: selected ? 3 : StyleSheet.hairlineWidth,
      }]}>{child}</Pressable>;
  return <View style={{ paddingHorizontal: theme.spacing[3], paddingVertical: theme.spacing[1], backgroundColor: theme.colors.surface }}>
    <Text variant="labelLarge">Color</Text>
    <ScrollView horizontal automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="always" contentContainerStyle={contents}>
      {Object.entries(backgrounds).map(([id, color]) => swatch(color.label, id === value,
        () => onSelect(id), null, id === 'default' ? theme.colors.surface : color.color))}
      {swatch('Custom color', value.startsWith('#'), onColor, <Icon source="palette-outline" size={22} />)}
    </ScrollView>
    <Text variant="labelLarge">Picture</Text>
    <ScrollView horizontal automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="always" contentContainerStyle={contents}>
      {Object.entries(imageBackgrounds).map(([id, source], index) => swatch(`Background ${index + 1}`, id === value,
        () => onSelect(id), <Image source={source} resizeMode="cover" style={styles.picture} />))}
      {swatch('Choose a picture from this device', !!parseCloudImageBackground(value) || !!customImage, onImage, customImage ?
        <Image source={{ uri: customImage.uri }} resizeMode="cover" style={styles.picture} /> :
        <Icon source="image-plus" size={22} />)}
      {customImage && <Button compact disabled={disabled} onPress={onOpacity}>
        Opacity {Math.round(customImage.opacity * 100)}%
      </Button>}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  swatch: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  picture: { width: '100%', height: '100%' },
});
