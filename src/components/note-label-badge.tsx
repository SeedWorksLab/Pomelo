import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import type { Label } from '../models/note';
import { useAppTheme } from '../theme';

export function NoteLabelBadge({ label }: { label: Label }) {
  const { colors, radii, spacing } = useAppTheme();
  return <View style={[styles.badge, {
    backgroundColor: colors.surface, borderRadius: radii.pill, borderColor: colors.outlineVariant,
    marginTop: spacing[2], paddingHorizontal: spacing[2], paddingVertical: spacing[1], gap: spacing[1],
  }]}>
    <View style={{ width: spacing[2], height: spacing[2], borderRadius: radii.pill, backgroundColor: label.color }} />
    <Text numberOfLines={1} variant="labelSmall" style={{ color: colors.onSurface, flexShrink: 1 }}>{label.name}</Text>
  </View>;
}
const styles = StyleSheet.create({
  badge: { alignSelf: 'flex-start', alignItems: 'center', flexDirection: 'row', maxWidth: '100%', borderWidth: StyleSheet.hairlineWidth },
});
