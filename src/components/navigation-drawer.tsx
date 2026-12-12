import { useEffect, useState } from 'react';
import { Animated, BackHandler, Image, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Appbar, Avatar, Divider, Drawer, Text } from 'react-native-paper';
import { useNavigation } from 'expo-router';
import { useAppTheme } from '../theme';
import { useCloud } from '../cloud/provider';
import { useReducedMotion } from './use-reduced-motion';
import type { Label } from '../models/note';
import { useLanguage } from '../theme/language';

export type NoteSection = 'notes' | 'archive' | 'trash' | `label:${string}`;

interface Props {
  visible: boolean;
  overlay?: boolean;
  section: NoteSection;
  labels: Label[];
  onAddLabel: () => void;
  onClose: () => void;
  onSelect: (destination: NoteSection | 'settings') => void;
}

export function NavigationDrawer({ visible, overlay = false, section, labels, onAddLabel, onClose, onSelect }: Props) {
  const theme = useAppTheme();
  const { t } = useLanguage();
  const cloud = useCloud();
  const navigation = useNavigation();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const drawerWidth = Math.min(320, width * 0.8);
  const [animatedWidth] = useState(() => new Animated.Value(0));
  const [mounted, setMounted] = useState(visible);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const animation = Animated.timing(animatedWidth, {
      toValue: visible ? drawerWidth : 0, duration: reduceMotion ? 0 : 180, useNativeDriver: false,
    });
    animation.start(({ finished }) => { if (finished) setMounted(visible); });
    return () => animation.stop();
  }, [animatedWidth, drawerWidth, reduceMotion, visible]);

  useEffect(() => {
    if (!visible) return;
    if (Platform.OS === 'web') {
      const closeOnEscape = (event: KeyboardEvent) => {
        if (event.key === 'Escape' && navigation.isFocused()) { event.preventDefault(); onClose(); }
      };
      document.addEventListener('keydown', closeOnEscape);
      return () => document.removeEventListener('keydown', closeOnEscape);
    }
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isFocused()) return false;
      onClose(); return true;
    });
    return () => listener.remove();
  }, [navigation, onClose, visible]);

  return <Animated.View style={{ width: overlay ? drawerWidth : animatedWidth, flex: overlay ? undefined : undefined, overflow: 'hidden', ...(overlay ? { height: '100%' } : {}) }}
    pointerEvents={visible ? 'auto' : 'none'} accessibilityElementsHidden={!visible}
    importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}>
    {(visible || mounted) && <Animated.View style={[styles.drawer, {
        width: drawerWidth, backgroundColor: theme.colors.surface,
        borderRightColor: theme.colors.outlineVariant,
        transform: [{ translateX: Animated.subtract(animatedWidth, drawerWidth) }],
      }]}>
        <View style={{ flex: 1, paddingTop: overlay ? insets.top : 0, paddingBottom: overlay ? insets.bottom : 0 }}>
          <Appbar.Header statusBarHeight={0} style={{ backgroundColor: theme.colors.surface }}>
            <Appbar.Action icon="close" accessibilityLabel={t('closeMenu')} onPress={onClose} />
            <View style={[styles.brand, { gap: theme.spacing[2] }]}>
              <Image source={require('../../assets/pomelo-logo.jpg')} accessibilityLabel="Pomelo logo"
                style={{ width: 36, height: 36, borderRadius: theme.radii.medium }} />
              <Text variant="titleLarge">Pomelo</Text>
            </View>
          </Appbar.Header>
          {cloud.signedIn && <View style={{ padding: theme.spacing[4], gap: theme.spacing[2] }}>
            {cloud.picture
              ? <Avatar.Image size={48} source={{ uri: cloud.picture }} accessibilityLabel="Seed account profile picture" />
              : <Avatar.Icon size={48} icon="account" accessibilityLabel="Seed account" />}
            <Text variant="titleMedium" numberOfLines={2}>{cloud.username}</Text>
            <Text variant="bodySmall" accessibilityLiveRegion="polite">
              {cloud.error ? 'Sync needs attention in Settings' : cloud.busy ? 'Syncing…' : cloud.message}
            </Text>
          </View>}
          <Divider />
          <ScrollView contentContainerStyle={{ paddingVertical: theme.spacing[4] }}>
             <Drawer.Item label={t('notes')} icon="note-outline" active={section === 'notes'}
               accessibilityLabel={t('notes')} accessibilityState={{ selected: section === 'notes' }}
              onPress={() => onSelect('notes')} />
              <Drawer.Item label={t('archive')} icon="archive-outline" active={section === 'archive'}
               accessibilityLabel={t('archive')} accessibilityState={{ selected: section === 'archive' }}
               onPress={() => onSelect('archive')} />
              <Drawer.Item label={t('trash')} icon="trash-can-outline" active={section === 'trash'} onPress={() => onSelect('trash')} />
             <Divider style={{ margin: theme.spacing[4] }} />
              <Text variant="labelLarge" style={{ marginHorizontal: theme.spacing[4] }}>{t('labels')}</Text>
              <Drawer.Item label={t('addLabel')} icon="plus" onPress={onAddLabel} />
             {labels.map((label) => <Drawer.Item key={label.id} label={label.name}
               icon={({ size }) => <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: label.color }} />}
               active={section === `label:${label.id}`} onPress={() => onSelect(`label:${label.id}`)} />)}
            <Divider style={{ margin: theme.spacing[4] }} />
             <Drawer.Item label={t('settings')} icon="cog-outline" accessibilityLabel={t('settings')}
              onPress={() => onSelect('settings')} />
          </ScrollView>
        </View>
      </Animated.View>}
  </Animated.View>;
}

const styles = StyleSheet.create({
  drawer: { flex: 1, borderRightWidth: StyleSheet.hairlineWidth },
  brand: { flexDirection: 'row', alignItems: 'center' },
});
