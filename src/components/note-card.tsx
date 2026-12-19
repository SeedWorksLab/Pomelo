import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { useRecyclingState } from '@shopify/flash-list';
import { Animated, Image, Platform, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { Card, Text } from 'react-native-paper';
import type { Label, NoteDisplayMode, NotePreview } from '../models/note';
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
  displayMode?: NoteDisplayMode;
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
  dragShift?: { x: number; y: number };
}


export const NoteCard = memo(function NoteCard({ note, label, width, displayMode = 'comfortable', onOpen, onFlag, onMove, onDrop, onHover,
  onCancel, onRegister, insertAt, reducedMotion, canMove, onTrash, dragShift }: Props) {
  const theme = useAppTheme();
  const { preferences } = usePreferences();
  const rows = displayMode !== 'comfortable';
  const titleOnly = displayMode === 'super-compact';
  const previewLines = displayMode === 'compact' ? 1 : preferences.cutoff;
  const [translation] = useState(() => new Animated.ValueXY());
  const [dragging, setDragging] = useRecyclingState(false, [note.uuid]);
  const touch = useRef<{ x: number; y: number; held: boolean } | null>(null);
  const finger = useRef({ x: 0, y: 0 });
  const shiftRef = useRef({ x: 0, y: 0 });
  const register = useCallback((view: View | null) => onRegister(note.uuid, view), [note.uuid, onRegister]);
  useEffect(() => () => {
    touch.current = null;
    finger.current = { x: 0, y: 0 };
    shiftRef.current = { x: 0, y: 0 };
    translation.setValue({ x: 0, y: 0 });
    onCancel(note.uuid);
  }, [note.uuid, onCancel, translation]);
  useEffect(() => {
    shiftRef.current = dragShift ?? { x: 0, y: 0 };
    if (touch.current?.held) {
      translation.setValue({
        x: finger.current.x - shiftRef.current.x,
        y: finger.current.y - shiftRef.current.y,
      });
    }
  }, [dragShift, dragging, translation]);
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
    finger.current = { x: 0, y: 0 };
    shiftRef.current = { x: 0, y: 0 };
    translation.setValue({ x: 0, y: 0 });
    setDragging(false, true);
    if (canceled) onCancel(note.uuid);
    else void onDrop(note.uuid, event.nativeEvent.pageX, event.nativeEvent.pageY);
  };
  const image = backgroundImage(note.background);
  const color = note.background === 'default' ? theme.colors.surface : backgroundColor(note.background) ?? theme.colors.surface;
  const ink = prefersLightInk(color) ? lightColors.onPrimary : lightColors.onSurface;
  const content = <View style={{ padding: rows ? theme.spacing[2] : theme.spacing[3],
    flex: titleOnly ? 1 : undefined, justifyContent: titleOnly ? 'center' : undefined }}>
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
       <Text variant={rows ? 'titleSmall' : 'titleMedium'} numberOfLines={rows ? 1 : 2}
         style={[{ flex: 1 }, textFormatStyle(note.formats?.title, ink)]}>{note.title || 'Untitled note'}</Text>
    </View>
    {!titleOnly && note.pinned && <Text variant="labelSmall" style={{ color: ink }}>Pinned</Text>}
    {!titleOnly && !!note.preview && <View style={{ marginTop: theme.spacing[1], overflow: 'hidden' }}>
       {note.kind === 'canvas' ? <Text variant="bodyMedium" numberOfLines={previewLines} style={{ color: ink, opacity: 0.85 }}>
         {note.preview === 'Drawing' ? '✎ Drawing' : note.preview}
       </Text> : note.kind === 'checklist' ? (() => {
         const lines = note.preview.split('\n');
         const unchecked = lines.filter((l) => l.trimStart().startsWith('☐'));
         const checkedCount = lines.filter((l) => l.trimStart().startsWith('☑')).length;
         const shown = unchecked.slice(0, previewLines);
         const truncated = note.preview.length >= 120 || unchecked.length > previewLines;
         return <>
           <View>
             {shown.length > 0 ? shown.map((line, index) => {
               const indented = line.startsWith('  ');
               const text = line.replace(/^\s*[☐☑]\s?/, '');
               return <Text key={index} variant="bodyMedium" numberOfLines={1}
                 style={{ color: ink, marginLeft: indented ? theme.spacing[4] : 0, opacity: 0.95 }}>
                 {line.trimStart().startsWith('☑') ? '☑' : '☐'} {text}
               </Text>;
             }) : <Text variant="bodyMedium" style={{ color: ink }}>No unchecked items</Text>}
           </View>
           {truncated && <Text variant="bodySmall" style={{ color: ink, opacity: 0.7 }}>…</Text>}
           {checkedCount > 0 && <Text variant="bodySmall" style={{ color: ink, opacity: 0.6 }}>+ {checkedCount} checked item{checkedCount === 1 ? '' : 's'}</Text>}
         </>;
       })() : <>
         <Text variant="bodyMedium" numberOfLines={previewLines} style={{ color: ink }}>
           {note.preview.split('\n').map((paragraph, index) => <Text key={index}
             style={textFormatStyle(paragraphFormat(note.formats ?? {}, index), ink)}>{index > 0 ? '\n' : ''}{paragraph}</Text>)}
         </Text>
         {(note.preview.length >= 120 || note.preview.split('\n').length > previewLines) &&
           <Text variant="bodySmall" style={{ color: ink, opacity: 0.7 }}>…</Text>}
       </>}
     </View>}
    {!titleOnly && label && <NoteLabelBadge label={label} />}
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
      finger.current = { x: pageX - start.x, y: pageY - start.y };
      translation.setValue({
        x: finger.current.x - shiftRef.current.x,
        y: finger.current.y - shiftRef.current.y,
      });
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
      style={{ backgroundColor: color, overflow: 'hidden', borderRadius: rows ? theme.radii.small : theme.radii.large,
        minHeight: displayMode === 'compact' ? 72 : titleOnly ? 56 : undefined }}>
       {image && <View pointerEvents="none" style={StyleSheet.absoluteFill}><Image source={image} resizeMode="cover"
         style={{ width: '100%', height: '100%', opacity: localImageOptions(note.background)?.opacity ?? defaultImageOpacity }} /></View>}
       {content}
    </Card>
    </WebNoteDrag>
    </View>
  </Animated.View>;
});

