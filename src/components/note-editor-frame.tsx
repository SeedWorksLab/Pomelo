import { useEffect, useState, type ReactNode } from 'react';
import { Image, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions, type ImageSourcePropType } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Portal } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppTheme } from '../theme';

export function NoteEditorFrame({ children, onClose, color, image, opacity = 0.14, lightIcons, fullscreen = false }: {
  children: ReactNode; onClose: () => void; color?: string; image?: ImageSourcePropType; opacity?: number; lightIcons?: boolean; fullscreen?: boolean;
}) {
  const theme = useAppTheme();
  const { width, height } = useWindowDimensions();
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const surface = color ?? theme.colors.surface;
  const wallpaper = image && <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <Image source={image} resizeMode="cover" style={[styles.wallpaper, { opacity }]} />
  </View>;
  if (Platform.OS === 'web') {
    const inset = width < 600 ? theme.spacing[3] : theme.spacing[6];
    return <Modal transparent onRequestClose={onClose} accessibilityLabel="Note editor">
      <Portal.Host>
        <View style={[styles.center, { padding: fullscreen ? 0 : inset }]}>
          <Pressable accessible={false} focusable={false} disabled={fullscreen} onPress={onClose}
            style={[StyleSheet.absoluteFill, { backgroundColor: fullscreen ? surface : theme.colors.backdrop }]} />
          <View style={[styles.sheet, fullscreen
            ? { height, maxWidth: '100%', borderRadius: 0, borderWidth: 0, backgroundColor: surface }
            : { height: Math.min(560, height - 2 * inset), borderRadius: theme.radii.xl, borderColor: theme.colors.outlineVariant, backgroundColor: surface }]}>
            {wallpaper}
            {children}
          </View>
        </View>
      </Portal.Host>
    </Modal>;
  }
  return <Portal.Host>
    <View style={[styles.fill, { backgroundColor: surface }]}>
      <StatusBar style={(lightIcons ?? theme.dark) ? 'light' : 'dark'} />
      {wallpaper}
      <SafeAreaView style={styles.fill} edges={keyboard ? ['top', 'left', 'right'] : ['top', 'left', 'right', 'bottom']}>
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {children}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  </Portal.Host>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 640, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  wallpaper: { width: '100%', height: '100%' },
});
