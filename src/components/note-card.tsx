import { memo, useRef } from 'react';
import { useRecyclingState } from '@shopify/flash-list';
import { Animated, ImageBackground, PanResponder, Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Card, IconButton, Menu, Text } from 'react-native-paper';
import type { NotePreview } from '../models/note';
import { useAppTheme } from '../theme';
import { backgroundColor, backgroundImage, pastelInk } from '../theme/backgrounds';
import { usePreferences } from '../theme/preferences';
import { WebNoteDrag } from './web-note-drag';

interface Props {
  note: NotePreview;
  width: number;
  onOpen: (uuid: string) => void;
  onFlag: (uuid: string, flag: 'pinned' | 'archived', value: boolean) => void;
  onMove: (uuid: string, direction: number) => void;
  onDrop: (uuid: string, x: number, y: number) => Promise<void>;
  onRegister: (uuid: string, view: View | null) => void;
}

export const NoteCard = memo(function NoteCard({ note, width, onOpen, onFlag, onMove, onDrop, onRegister }: Props) {
  const theme = useAppTheme();
  const [menu, setMenu] = useRecyclingState(false, [note.uuid]);
  const { preferences } = usePreferences();
  const translation = useRef(new Animated.ValueXY()).current;
  const armed = useRef(false);
  const callbacks = useRef({ onDrop, uuid: note.uuid });
  callbacks.current = { onDrop, uuid: note.uuid };
  const responder = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => armed.current && Math.abs(gesture.dy) + Math.abs(gesture.dx) > 8,
    onPanResponderMove: (_, gesture) => translation.setValue({ x: gesture.dx, y: gesture.dy }),
    onPanResponderRelease: (_, gesture) => {
      armed.current = false;
      const finish = async () => {
        try {
          if (Math.abs(gesture.dy) + Math.abs(gesture.dx) > 8) {
            await callbacks.current.onDrop(callbacks.current.uuid, gesture.moveX, gesture.moveY);
          }
        } finally {
          Animated.spring(translation, { toValue: { x: 0, y: 0 }, useNativeDriver: true }).start();
        }
      };
      void finish();
    },
    onPanResponderTerminate: () => {
      armed.current = false;
      Animated.spring(translation, { toValue: { x: 0, y: 0 }, useNativeDriver: true }).start();
    },
  })).current;
  const image = backgroundImage(note.background);
  const color = note.background === 'default' ? theme.colors.surface : backgroundColor(note.background) ?? theme.colors.surface;
  const ink = note.background === 'default' || image ? theme.colors.onSurface : pastelInk;
  const content = <View style={{ padding: theme.spacing[3], backgroundColor: image ? `${theme.colors.surface}E6` : undefined }}>
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Text variant="titleMedium" numberOfLines={2} style={{ color: ink, flex: 1 }}>{note.title || 'Untitled note'}</Text>
      <View nativeID={`note-actions-${note.uuid}`}><Menu visible={menu} onDismiss={() => setMenu(false)} anchor={
        <IconButton size={18} icon="dots-vertical" iconColor={ink} accessibilityLabel={`Options for ${note.title || 'untitled note'}`} onPress={() => setMenu(true)} style={{ margin: 0 }} />
      }>
        <Menu.Item title={note.pinned ? 'Unpin note' : 'Pin note'} leadingIcon="pin-outline"
          onPress={() => { setMenu(false); onFlag(note.uuid, 'pinned', !note.pinned); }} />
        <Menu.Item title={note.archived ? 'Restore from archive' : 'Archive note'} leadingIcon="archive-outline"
          onPress={() => { setMenu(false); onFlag(note.uuid, 'archived', !note.archived); }} />
        <Menu.Item title="Move note earlier" leadingIcon="arrow-up"
          onPress={() => { setMenu(false); onMove(note.uuid, -1); }} />
        <Menu.Item title="Move note later" leadingIcon="arrow-down"
          onPress={() => { setMenu(false); onMove(note.uuid, 1); }} />
      </Menu></View>
    </View>
    {note.pinned && <Text variant="labelSmall" style={{ color: ink }}>Pinned</Text>}
    {!!note.preview && <View style={{ marginTop: theme.spacing[2], overflow: 'hidden' }}>
      <Text variant="bodyMedium" numberOfLines={preferences.cutoff} style={{ color: ink }}>{note.preview}</Text>
      {(note.preview.length >= 120 || note.preview.split('\n').length > preferences.cutoff) &&
        <LinearGradient pointerEvents="none" colors={[`${color}00`, color]} style={styles.fade} />}
    </View>}
  </View>;
  return <Animated.View {...(Platform.OS === 'web' ? {} : responder.panHandlers)}
    style={{ width, margin: theme.spacing[1], transform: translation.getTranslateTransform() }}>
     <View collapsable={false} ref={(view) => onRegister(note.uuid, view)}>
    <WebNoteDrag onDrop={(x, y) => onDrop(note.uuid, x, y)}>
    <Card mode="outlined" onPress={() => { armed.current = false; onOpen(note.uuid); }}
      onLongPress={() => { armed.current = true; }} accessibilityLabel={`Open ${note.title || 'untitled note'}`}
      style={{ backgroundColor: color, overflow: 'hidden', borderRadius: theme.radii.large }}>
      {image ? <ImageBackground source={image}>{content}</ImageBackground> : content}
    </Card>
    </WebNoteDrag>
    </View>
  </Animated.View>;
});

const styles = StyleSheet.create({
  fade: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 24 },
});
