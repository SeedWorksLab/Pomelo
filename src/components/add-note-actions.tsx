import { useEffect, useState } from 'react';
import { Animated, View } from 'react-native';
import { FAB } from 'react-native-paper';
import { useAppTheme } from '../theme';
import { useReducedMotion } from './use-reduced-motion';
import { useLanguage } from '../theme/language';

export function AddNoteActions({ expanded, onToggle, onAdd }: {
  expanded: boolean; onToggle: () => void; onAdd: (kind: 'text' | 'checklist') => void;
}) {
  const theme = useAppTheme();
  const { t } = useLanguage();
  const reduced = useReducedMotion();
  const [progress] = useState(() => [new Animated.Value(0), new Animated.Value(0)]);
  useEffect(() => {
    if (!expanded || reduced) { progress.forEach((value) => value.setValue(expanded ? 1 : 0)); return; }
    const reveal = Animated.stagger(65, [...progress].reverse().map((value) =>
      Animated.timing(value, { toValue: 1, duration: 150, useNativeDriver: true })));
    reveal.start();
    return () => reveal.stop();
  }, [expanded, progress, reduced]);
  return <View style={{ alignItems: 'flex-end', gap: theme.spacing[2] }}>
    {expanded && (['text', 'checklist'] as const).map((kind, index) => <Animated.View key={kind} style={{
      opacity: reduced ? 1 : progress[index], transform: [{ translateY: reduced ? 0 :
        progress[index].interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
    }}>
      <FAB size="small" icon={kind === 'text' ? 'text' : 'checkbox-marked-outline'}
        label={t(kind === 'text' ? 'text' : 'checklist')} onPress={() => onAdd(kind)} />
    </Animated.View>)}
    <FAB icon={expanded ? 'close' : 'plus'} accessibilityLabel={expanded ? t('cancel') : t('add')}
      accessibilityState={{ expanded }} onPress={onToggle} />
  </View>;
}
