import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { useRecyclingState } from '@shopify/flash-list';
import { Animated, Image, Platform, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Card, IconButton, Menu, Text } from 'react-native-paper';
import type { Label, NotePreview } from '../models/note';
import { useAppTheme } from '../theme';
import { backgroundColor, backgroundImage, defaultImageOpacity, localImageOptions } from '../theme/backgrounds';
import { usePreferences } from '../theme/preferences';
import { WebNoteDrag } from './web-note-drag';
import { textFormatStyle } from '../services/text-format';
import { prefersLightInk } from '../services/color-picker';
import { lightColors } from '../theme/tokens/colors';
import { paragraphFormat } from '../services/note-paragraphs';
import { NoteLabelBadge } from './note-label-badge';

interface Props {
  note: NotePreview;
  label?: Label;
  width: number;
  onOpen: (uuid: string) => void;
  onFlag: (uuid: string, flag: 'pinned' | 'archived', value: boolean) => void;
  onMove: (uuid: string, direction: number) => void;
  onDrop: (uuid: string, x: number, y: number) => Promise<void>;
  onHover: (uuid: string, x: number, y: number) => void;
  onCancel: (uuid: string) => void;
  onRegister: (uuid: string, view: View | null) => void;
  insertAt?: 'top' | 'bottom';
  reducedMotion: boolean;
  canMove: boolean;
  onTrash: (uuid: string, operation: 'trash' | 'restore' | 'erase') => void;
}

function InsertionMarker({ edge, reducedMotion }: { edge: 'top' | 'bottom'; reducedMotion: boolean }) {
  const theme = useAppTheme();
  const [progress] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  useEffect(() => {
    if (reducedMotion) { progress.setValue(1); return; }
    const reveal = Animated.timing(progress, { toValue: 1, duration: 130, useNativeDriver: true });
    reveal.start();
    return () => reveal.stop();
  }, [progress, reducedMotion]);
  return <Animated.View pointerEvents="none" style={{
    position: 'absolute', [edge]: 0, left: 0, right: 0, alignItems: 'center',
    flexDirection: edge === 'top' ? 'column' : 'column-reverse', opacity: progress,
    transform: [{ scaleX: progress.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }],
  }}>
    <View style={{ alignSelf: 'stretch', height: theme.spacing[1], backgroundColor: theme.colors.primary, borderRadius: theme.radii.pill }} />
    <Text variant="labelSmall" style={{ backgroundColor: theme.colors.primary, color: theme.colors.onPrimary,
      borderRadius: theme.radii.small, paddingHorizontal: theme.spacing[2] }}>{edge === 'top' ? 'Drop before' : 'Drop after'}</Text>
  </Animated.View>;
}

export const NoteCard = memo(function NoteCard({ note, label, width, onOpen, onFlag, onMove, onDrop, onHover,
  onCancel, onRegister, insertAt, reducedMotion, canMove, onTrash }: Props) {
  const theme = useAppTheme();
  const [menu, setMenu] = useRecyclingState(false, [note.uuid]);
  const { preferences } = usePreferences();
  const [translation] = useState(() => new Animated.ValueXY());
  const [dragging, setDragging] = useRecyclingState(false, [note.uuid]);
  const touch = useRef<{ x: number; y: number; held: boolean } | null>(null);
  const register = useCallback((view: View | null) => onRegister(note.uuid, view), [note.uuid, onRegister]);
  useEffect(() => () => {
    touch.current = null;
    translation.setValue({ x: 0, y: 0 });
    onCancel(note.uuid);
  }, [note.uuid, onCancel, translation]);
  const hold = () => {
    const start = touch.current;
    if (!start) return;
    start.held = true;
    setDragging(true, true);
    onHover(note.uuid, start.x, start.y);
  };
  const finish = (event: GestureResponderEvent, canceled: boolean) => {
    const held = touch.current?.held;
    touch.current = null;
    if (!held) return;
    translation.setValue({ x: 0, y: 0 });
    setDragging(false, true);
    if (canceled) onCancel(note.uuid);
    else void onDrop(note.uuid, event.nativeEvent.pageX, event.nativeEvent.pageY);
  };
  const image = backgroundImage(note.background);
  const color = note.background === 'default' ? theme.colors.surface : backgroundColor(note.background) ?? theme.colors.surface;
  const ink = prefersLightInk(color) ? lightColors.onPrimary : lightColors.onSurface;
  const content = <View style={{ padding: theme.spacing[3] }}>
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
       <Text variant="titleMedium" numberOfLines={2} style={[{ flex: 1 }, textFormatStyle(note.formats?.title, ink)]}>{note.title || 'Untitled note'}</Text>
      <View nativeID={`note-actions-${note.uuid}`}><Menu visible={menu} onDismiss={() => setMenu(false)} anchor={
        <IconButton size={18} icon="dots-vertical" iconColor={ink} accessibilityLabel={`Options for ${note.title || 'untitled note'}`} onPress={() => setMenu(true)} style={{ margin: 0 }} />
      }>
         {!note.trashedAt && <Menu.Item title={note.pinned ? 'Unpin note' : 'Pin note'} leadingIcon="pin-outline"
           onPress={() => { setMenu(false); onFlag(note.uuid, 'pinned', !note.pinned); }} />}
         {!note.trashedAt && <Menu.Item title={note.archived ? 'Restore from archive' : 'Archive note'} leadingIcon="archive-outline"
           onPress={() => { setMenu(false); onFlag(note.uuid, 'archived', !note.archived); }} />}
         {canMove && <Menu.Item title="Move note earlier" leadingIcon="arrow-up"
           onPress={() => { setMenu(false); onMove(note.uuid, -1); }} />}
         {canMove && <Menu.Item title="Move note later" leadingIcon="arrow-down"
           onPress={() => { setMenu(false); onMove(note.uuid, 1); }} />}
         <Menu.Item title={note.trashedAt ? 'Restore note' : 'Move to trash'} leadingIcon={note.trashedAt ? 'restore' : 'trash-can-outline'}
           onPress={() => { setMenu(false); onTrash(note.uuid, note.trashedAt ? 'restore' : 'trash'); }} />
         {note.trashedAt && <Menu.Item title="Delete permanently" leadingIcon="delete-forever-outline"
           onPress={() => { setMenu(false); onTrash(note.uuid, 'erase'); }} />}
      </Menu></View>
    </View>
    {note.pinned && <Text variant="labelSmall" style={{ color: ink }}>Pinned</Text>}
    {!!note.preview && <View style={{ marginTop: theme.spacing[2], overflow: 'hidden' }}>
       <Text variant="bodyMedium" numberOfLines={preferences.cutoff} style={{ color: ink }}>
         {note.kind === 'text' ? note.preview.split('\n').map((paragraph, index) => <Text key={index}
           style={textFormatStyle(paragraphFormat(note.formats ?? {}, index), ink)}>{index > 0 ? '\n' : ''}{paragraph}</Text>) : note.preview}
       </Text>
      {(note.preview.length >= 120 || note.preview.split('\n').length > preferences.cutoff) &&
        <LinearGradient pointerEvents="none" colors={[`${color}00`, color]} style={styles.fade} />}
     </View>}
    {label && <NoteLabelBadge label={label} />}
   </View>;
  return <Animated.View {...(Platform.OS === 'web' ? {} : {
    onTouchStart: (event: GestureResponderEvent) => {
      if (event.nativeEvent.touches.length > 1) { finish(event, true); return; }
      touch.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY, held: false };
    },
    onTouchMove: (event: GestureResponderEvent) => {
      const start = touch.current;
      if (!start?.held) return;
      const { pageX, pageY } = event.nativeEvent;
      translation.setValue({ x: pageX - start.x, y: pageY - start.y });
      onHover(note.uuid, pageX, pageY);
    },
    onTouchEnd: (event: GestureResponderEvent) => finish(event, false),
    onTouchCancel: (event: GestureResponderEvent) => finish(event, true),
  })}
    style={{ width, margin: theme.spacing[1], opacity: dragging ? 0.65 : 1, transform: translation.getTranslateTransform() }}>
     <View collapsable={false} ref={register}>
     <WebNoteDrag key={note.uuid} enabled={canMove} onHover={(x, y) => onHover(note.uuid, x, y)} onCancel={() => onCancel(note.uuid)}
       onDrop={(x, y) => onDrop(note.uuid, x, y)}>
     <Card mode="outlined" onPress={note.trashedAt ? undefined : () => onOpen(note.uuid)} delayLongPress={220}
       onLongPress={canMove ? hold : undefined} accessibilityLabel={note.title || 'Untitled note'}
      style={{ backgroundColor: color, overflow: 'hidden', borderRadius: theme.radii.large }}>
       {image && <View pointerEvents="none" style={StyleSheet.absoluteFill}><Image source={image} resizeMode="cover"
         style={{ width: '100%', height: '100%', opacity: localImageOptions(note.background)?.opacity ?? defaultImageOpacity }} /></View>}
       {content}
    </Card>
    </WebNoteDrag>
    {insertAt && <InsertionMarker key={insertAt} edge={insertAt} reducedMotion={reducedMotion} />}
    </View>
  </Animated.View>;
});

const styles = StyleSheet.create({
  fade: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 24 },
});
