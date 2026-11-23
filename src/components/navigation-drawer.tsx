import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, BackHandler, Image, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Appbar, Avatar, Divider, Drawer, Text } from 'react-native-paper';
import { useAppTheme } from '../theme';
import { useCloud } from '../cloud/provider';

interface Props {
  visible: boolean;
  section: 'notes' | 'archive';
  onClose: () => void;
  onSelect: (destination: 'notes' | 'archive' | 'settings') => void;
}

export function NavigationDrawer({ visible, section, onClose, onSelect }: Props) {
  const theme = useAppTheme();
  const cloud = useCloud();
  const { width } = useWindowDimensions();
  const drawerWidth = Math.min(320, width * 0.8);
  const [animatedWidth] = useState(() => new Animated.Value(0));
  const [mounted, setMounted] = useState(visible);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => { if (active) setReduceMotion(enabled); });
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { active = false; listener.remove(); };
  }, []);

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
        if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      };
      document.addEventListener('keydown', closeOnEscape);
      return () => document.removeEventListener('keydown', closeOnEscape);
    }
    const listener = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => listener.remove();
  }, [onClose, visible]);

  return <Animated.View style={{ width: animatedWidth, overflow: 'hidden' }}
    pointerEvents={visible ? 'auto' : 'none'} accessibilityElementsHidden={!visible}
    importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}>
    {(visible || mounted) && <Animated.View style={[styles.drawer, {
        width: drawerWidth, backgroundColor: theme.colors.surface,
        borderRightColor: theme.colors.outlineVariant,
        transform: [{ translateX: Animated.subtract(animatedWidth, drawerWidth) }],
      }]}>
        <Appbar.Header statusBarHeight={0} style={{ backgroundColor: theme.colors.surface }}>
          <Appbar.Action icon="close" accessibilityLabel="Close navigation menu" onPress={onClose} />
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
          <Drawer.Item label="Notes" icon="note-outline" active={section === 'notes'}
            accessibilityLabel="Notes" accessibilityState={{ selected: section === 'notes' }}
            onPress={() => onSelect('notes')} />
          <Drawer.Item label="Archive" icon="archive-outline" active={section === 'archive'}
            accessibilityLabel="Archive" accessibilityState={{ selected: section === 'archive' }}
            onPress={() => onSelect('archive')} />
          <Divider style={{ margin: theme.spacing[4] }} />
          <Drawer.Item label="Settings" icon="cog-outline" accessibilityLabel="Settings"
            onPress={() => onSelect('settings')} />
        </ScrollView>
      </Animated.View>}
  </Animated.View>;
}

const styles = StyleSheet.create({
  drawer: { flex: 1, borderRightWidth: StyleSheet.hairlineWidth },
  brand: { flexDirection: 'row', alignItems: 'center' },
});
