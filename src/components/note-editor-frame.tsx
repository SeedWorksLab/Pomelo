import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Portal } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppTheme } from '../theme';

export function NoteEditorFrame({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const theme = useAppTheme();
  const { width, height } = useWindowDimensions();
  if (Platform.OS === 'web') {
    const inset = width < 600 ? theme.spacing[3] : theme.spacing[6];
    return <Modal transparent onRequestClose={onClose} accessibilityLabel="Note editor">
      <Portal.Host>
        <View style={[styles.center, { padding: inset }]}>
          <Pressable accessible={false} focusable={false} onPress={onClose}
            style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.backdrop }]} />
          <View style={[styles.sheet, { height: Math.min(560, height - 2 * inset),
            borderRadius: theme.radii.xl, borderColor: theme.colors.outlineVariant, backgroundColor: theme.colors.surface }]}>
            {children}
          </View>
        </View>
      </Portal.Host>
    </Modal>;
  }
  return <Portal.Host>
    <SafeAreaView style={[styles.fill, { backgroundColor: theme.colors.surface }]}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {children}
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Portal.Host>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 640, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
});
