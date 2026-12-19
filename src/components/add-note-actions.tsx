import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { FAB } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../theme';
import { useReducedMotion } from './use-reduced-motion';
import { useLanguage } from '../theme/language';

type NoteKind = 'text' | 'checklist' | 'canvas';

export function AddNoteActions({ expanded, onToggle, onAdd }: {
  expanded: boolean; onToggle: () => void; onAdd: (kind: NoteKind) => void;
}) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const reduced = useReducedMotion();
  const [progress] = useState(() => [new Animated.Value(0), new Animated.Value(0), new Animated.Value(0)]);
  useEffect(() => {
    if (!expanded || reduced) { progress.forEach((value) => value.setValue(expanded ? 1 : 0)); return; }
    const reveal = Animated.stagger(65, [...progress].reverse().map((value) =>
      Animated.timing(value, { toValue: 1, duration: 150, useNativeDriver: true })));
    reveal.start();
    return () => reveal.stop();
  }, [expanded, progress, reduced]);
  const kinds: NoteKind[] = ['text', 'checklist', 'canvas'];
  const icon = (kind: NoteKind) => kind === 'text' ? 'text' : kind === 'checklist' ? 'checkbox-marked-outline' : 'gesture';
  const label = (kind: NoteKind) => t(kind === 'text' ? 'text' : kind === 'checklist' ? 'checklist' : 'canvas');
  return <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
    {expanded && <Pressable accessibilityLabel="Close add note menu" accessibilityRole="button"
      onPress={onToggle} style={StyleSheet.absoluteFill} />}
    <View pointerEvents="box-none" style={{ position: 'absolute', right: theme.spacing[4] + insets.right, bottom: theme.spacing[4] + insets.bottom, alignItems: 'flex-end', gap: theme.spacing[2] }}>
      {expanded && kinds.map((kind, index) => <Animated.View key={kind} style={{
        opacity: reduced ? 1 : progress[index], transform: [{ translateY: reduced ? 0 :
          progress[index].interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
      }}>
        <FAB size="small" icon={icon(kind)} label={label(kind)} onPress={() => onAdd(kind)} />
      </Animated.View>)}
      <FAB icon={expanded ? 'close' : 'plus'} accessibilityLabel={expanded ? t('cancel') : t('add')}
        accessibilityState={{ expanded }} onPress={onToggle} />
    </View>
  </View>;
}
