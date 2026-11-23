import { Image, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Appbar, Divider, Drawer, Text } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppTheme } from '../theme';

interface Props {
  visible: boolean;
  section: 'notes' | 'archive';
  onClose: () => void;
  onSelect: (destination: 'notes' | 'archive' | 'settings') => void;
}

export function NavigationDrawer({ visible, section, onClose, onSelect }: Props) {
  const theme = useAppTheme();
  const { width } = useWindowDimensions();

  return <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
    <View style={styles.overlay}>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss navigation menu"
        onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.backdrop }]} />
      <SafeAreaView style={[styles.drawer, {
        width: Math.min(360, width * 0.88), backgroundColor: theme.colors.surface,
      }]}>
        <Appbar.Header statusBarHeight={0} style={{ backgroundColor: theme.colors.surface }}>
          <Appbar.Action icon="close" accessibilityLabel="Close navigation menu" onPress={onClose} />
          <View style={[styles.brand, { gap: theme.spacing[2] }]}>
            <Image source={require('../../assets/pomelo-logo.jpg')} accessibilityLabel="Pomelo logo"
              style={{ width: 36, height: 36, borderRadius: theme.radii.medium }} />
            <Text variant="titleLarge">Pomelo</Text>
          </View>
        </Appbar.Header>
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
      </SafeAreaView>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1 },
  drawer: { flex: 1 },
  brand: { flexDirection: 'row', alignItems: 'center' },
});
