import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { useRecyclingState } from '@shopify/flash-list';
import { Animated, Image, Platform, Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { Card, Checkbox, Text } from 'react-native-paper';
import type { Label, NoteDisplayMode, NotePreview } from '../models/note';
import { useAppTheme } from '../theme';
import { backgroundColor, backgroundImage, defaultImageOpacity, localImageOptions, parseCloudImageBackground } from '../theme/backgrounds';
import { localUriForBackgroundAsset } from '../cloud/background-assets';
import { useCloud } from '../cloud/provider';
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
  selected?: boolean;
  selectionMode?: boolean;
  onSelectToggle?: (uuid: string) => void;
}


export const NoteCard = memo(function NoteCard({ note, label, width, displayMode = 'comfortable', onOpen, onFlag, onMove, onDrop, onHover,
  onCancel, onRegister, insertAt, reducedMotion, canMove, onTrash, dragShift, selected = false, selectionMode = false, onSelectToggle }: Props) {
  const theme = useAppTheme();
  const { preferences } = usePreferences();
  const rows = displayMode !== 'comfortable';
  const titleOnly = displayMode === 'super-compact';
  const previewLines = displayMode === 'compact' ? 1 : preferences.cutoff;
  const [translation] = useState(() => new Animated.ValueXY());
  const [dragging, setDragging] = useRecyclingState(false, [note.uuid]);
  const [hovered, setHovered] = useState(false);
  const touch = useRef<{ x: number; y: number; held: boolean; moved: boolean } | null>(null);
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
    if (!start || start.moved) return;
    // Android: long-press selects (when supported) instead of starting drag reorder.
    if (onSelectToggle) {
      start.held = true;
      onSelectToggle(note.uuid);
      return;
    }
    if (!canMove) return;
    start.held = true;
    setDragging(true, true);
    onHover(note.uuid, start.x, start.y);
  };
  const finish = (event: GestureResponderEvent, canceled: boolean) => {
    const start = touch.current;
    const held = start?.held;
    touch.current = null;
    if (!held) return;
    // Selection long-press does not start a drag.
    if (!dragging) return;
    finger.current = { x: 0, y: 0 };
    shiftRef.current = { x: 0, y: 0 };
    translation.setValue({ x: 0, y: 0 });
    setDragging(false, true);
    if (canceled) onCancel(note.uuid);
    else void onDrop(note.uuid, event.nativeEvent.pageX, event.nativeEvent.pageY);
  };
  const cloud = useCloud();
  const [resolved, setResolved] = useState<string | undefined>(() => localUriForBackgroundAsset(note.background));
  useEffect(() => {
    const ref = parseCloudImageBackground(note.background);
    if (!ref) { setResolved(undefined); return; }
    const local = localUriForBackgroundAsset(note.background);
    if (local) { setResolved(local); return; }
    if (!cloud.signedIn) return;
    let active = true;
    void cloud.client.ensureBackgroundAsset(note.background).then((uri) => { if (active) setResolved(uri); }).catch(() => undefined);
    return () => { active = false; };
  }, [cloud.client, cloud.signedIn, note.background]);
  const custom = localImageOptions(note.background, resolved);
  const image = custom?.pending ? undefined : backgroundImage(note.background, resolved);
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
  const showCheckbox = Platform.OS === 'web' && !!onSelectToggle && !note.trashedAt && (hovered || selected || selectionMode);
  const press = () => {
    if (note.trashedAt) return;
    if (selectionMode && onSelectToggle) { onSelectToggle(note.uuid); return; }
    onOpen(note.uuid);
  };
  const borderColor = selected ? theme.colors.primary : (Platform.OS === 'web' && hovered && !note.trashedAt ? theme.colors.outline : theme.colors.outlineVariant);

  const webHover = Platform.OS === 'web' ? ({
    onMouseEnter: () => setHovered(true),
    onMouseLeave: () => setHovered(false),
  } as const) : {};
  return <Animated.View {...(Platform.OS === 'web' ? webHover : {
    onTouchStart: (event: GestureResponderEvent) => {
      if (event.nativeEvent.touches.length > 1) { finish(event, true); return; }
      touch.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY, held: false, moved: false };
    },
    onTouchMove: (event: GestureResponderEvent) => {
      const start = touch.current;
      if (!start) return;
      const { pageX, pageY } = event.nativeEvent;
      const dx = pageX - start.x;
      const dy = pageY - start.y;
      if (!start.held && Math.hypot(dx, dy) > 8) start.moved = true;
      if (!start.held) return;
      if (!dragging) return;
      finger.current = { x: dx, y: dy };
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
     <WebNoteDrag key={note.uuid} enabled={canMove && !selectionMode} onHover={(x, y) => onHover(note.uuid, x, y)} onCancel={() => onCancel(note.uuid)}
       onDrop={(x, y) => onDrop(note.uuid, x, y)}>
     <Card mode="outlined" onPress={press} delayLongPress={220}
       onLongPress={Platform.OS !== 'web' && (onSelectToggle || canMove) ? hold : undefined} accessibilityLabel={note.title || 'Untitled note'}
      style={{ backgroundColor: color, overflow: 'hidden', borderRadius: rows ? theme.radii.small : theme.radii.large,
        minHeight: displayMode === 'compact' ? 72 : titleOnly ? 56 : undefined,
        borderColor, borderWidth: selected ? 2 : 1 }}>
       {image && <View pointerEvents="none" style={StyleSheet.absoluteFill}><Image source={image} resizeMode="cover"
         style={{ width: '100%', height: '100%', opacity: custom?.opacity ?? defaultImageOpacity }} /></View>}
       {content}
       {showCheckbox && <Pressable
         accessibilityRole="checkbox"
         accessibilityLabel={selected ? `Deselect ${note.title || 'Untitled note'}` : `Select ${note.title || 'Untitled note'}`}
         accessibilityState={{ checked: selected }}
         onPress={(e) => { e.stopPropagation?.(); onSelectToggle?.(note.uuid); }}
         style={{ position: 'absolute', top: 0, right: 0, padding: 2, backgroundColor: color + 'CC', borderBottomLeftRadius: 8 }}>
         <Checkbox status={selected ? 'checked' : 'unchecked'} />
       </Pressable>}
    </Card>
    </WebNoteDrag>
    </View>
  </Animated.View>;
});

