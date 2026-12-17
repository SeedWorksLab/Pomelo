import { View } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import type { NoteDisplayMode } from '../models/note';
import { useAppTheme } from '../theme';
import { useLanguage } from '../theme/language';

interface Props {
  mode: NoteDisplayMode;
  onPress: () => void;
}

const modeLabels = {
  comfortable: 'displayComfortable',
  compact: 'displayCompact',
  'super-compact': 'displaySuperCompact',
} as const;

export function DisplayModeToggle({ mode, onPress }: Props) {
  const theme = useAppTheme();
  const { t } = useLanguage();
  return <TouchableRipple borderless onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={`${t('noteDisplay')}: ${t(modeLabels[mode])}`}
    accessibilityHint={t('changeDisplayMode')}
    style={{ width: 48, height: 48, borderRadius: theme.radii.pill, alignItems: 'center', justifyContent: 'center' }}>
    <DisplayGlyph mode={mode} color={theme.colors.onSurface} />
  </TouchableRipple>;
}

function DisplayGlyph({ mode, color }: { mode: NoteDisplayMode; color: string }) {
  if (mode === 'comfortable') {
    return <View importantForAccessibility="no-hide-descendants" style={{ width: 24, height: 24, gap: 4, justifyContent: 'center', alignItems: 'center' }}>
      {[0, 1].map((row) => <View key={row} style={{ flexDirection: 'row', gap: 4 }}>
        {[0, 1].map((column) => <View key={column} style={{ width: 8, height: 8, borderRadius: 1, backgroundColor: color }} />)}
      </View>)}
    </View>;
  }
  const compact = mode === 'compact';
  const rows = compact ? 3 : 5;
  return <View importantForAccessibility="no-hide-descendants" style={{ width: 24, height: 24, gap: compact ? 3 : 2, justifyContent: 'center', alignItems: 'center' }}>
    {Array.from({ length: rows }, (_, index) => <View key={index} style={{
      width: compact ? 20 : 16,
      height: compact ? 4 : 2,
      borderRadius: compact ? 1 : 1,
      backgroundColor: color,
    }} />)}
  </View>;
}
