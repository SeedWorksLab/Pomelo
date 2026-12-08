import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, AppState, BackHandler, Image, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { ActivityIndicator, Button, Checkbox, Dialog, IconButton, Menu, Portal, Text } from 'react-native-paper';
import { NoteEditorFrame } from '../components/note-editor-frame';
import { getNote, saveNoteDraft, setNoteTrashed } from '../database/notes';
import { getLabels } from '../database/labels';
import { NOTE_LIMITS, type ChecklistItem, type Label, type Note, type NoteInput, type TextFormat } from '../models/note';
import { NoteAutosave, type SaveStatus } from '../services/note-autosave';
import { useAppTheme } from '../theme';
import { backgroundColor, backgroundImage, backgrounds, imageBackgrounds, pastelInk } from '../theme/backgrounds';
import { importBackground } from '../integrations/local-images';
import { deleteCompleted, insertItemAfter, moveItem, uncheckAll, updateItem } from '../services/checklist-service';
import { ChecklistDragHandle } from '../components/checklist-drag-handle';
import { isTextColor, textFormatStyle } from '../services/text-format';

function closeEditor() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export default function NoteScreen() {
  const { uuid, kind: requestedKind, labelId } = useLocalSearchParams<{ uuid?: string; kind?: string; labelId?: string }>();
  return <EditorLoader key={uuid ?? requestedKind ?? 'new'} uuid={uuid} labelId={labelId}
    kind={requestedKind === 'checklist' ? 'checklist' : 'text'} />;
}

function EditorLoader({ uuid, kind, labelId }: { uuid?: string; kind: Note['kind']; labelId?: string }) {
  const [note, setNote] = useState<Note | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!uuid) return;
    let active = true;
    void getNote(uuid).then((row) => {
      if (active) { if (row) setNote(row); else setFailed(true); }
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [uuid]);
  if (uuid && !note) return <NoteEditorFrame onClose={closeEditor}>
    <IconButton icon="arrow-left" accessibilityLabel="Back to notes" onPress={closeEditor} />
    {failed ? <Text accessibilityLiveRegion="polite">Could not open this note. Go back and try again.</Text>
      : <ActivityIndicator accessibilityLabel="Opening note" />}
  </NoteEditorFrame>;
  return <NoteEditor note={note} newKind={kind} initialLabelId={labelId} />;
}

function NoteEditor({ note, newKind, initialLabelId }: { note: Note | null; newKind: Note['kind']; initialLabelId?: string }) {
  const theme = useAppTheme();
  const navigation = useNavigation();
  const [draft, setDraft] = useState<Required<NoteInput>>(() => ({
    title: note?.title ?? '', body: note?.kind === 'text' ? note.body : '',
     items: note?.items ?? [], kind: note?.kind ?? newKind, background: note?.background ?? 'default',
    labelId: note?.labelId ?? initialLabelId ?? null, formats: note?.formats ?? {},
  }));
  const latest = useRef(draft);
  const { title, body, kind, items, background } = draft;
  const [doneOpen, setDoneOpen] = useState(false);
  const [focusItem, setFocusItem] = useState<string | null>(null);
  const [field, setField] = useState('body');
  const [formatOpen, setFormatOpen] = useState(false);
  const [colorOpen, setColorOpen] = useState(false);
  const [textColor, setTextColor] = useState('');
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [labels, setLabels] = useState<Label[]>([]);
  const [itemMenu, setItemMenu] = useState<string | null>(null);
  const [dragItem, setDragItem] = useState<string | null>(null);
  const [dragOffset] = useState(() => new Animated.Value(0));
  const itemLayouts = useRef(new Map<string, { y: number; height: number }>());
  const [menu, setMenu] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [action, setAction] = useState<'items' | 'note' | null>(null);
  const [status, setStatus] = useState<SaveStatus>(note ? 'saved' : 'idle');
  const [error, setError] = useState<string | null>(null);
  const [disabled, setDisabled] = useState(false);
  const leaving = useRef(false);
  const allowExit = useRef(false);
  const [autosave] = useState(() => new NoteAutosave(note, saveNoteDraft, (next, message) => {
    setStatus(next);
    setError(message ?? null);
  }));
  const edit = (changes: Partial<Required<NoteInput>>) => {
    if (leaving.current) return;
    latest.current = { ...latest.current, ...changes };
    setDraft(latest.current);
    autosave.edit(latest.current);
  };
  const setItems = (change: (current: ChecklistItem[]) => ChecklistItem[]) => {
    const items = change(latest.current.items);
    if (items === latest.current.items) return;
    const ids = new Set(items.map((item) => `item:${item.id}`));
    const formats = Object.fromEntries(Object.entries(latest.current.formats)
      .filter(([key]) => !key.startsWith('item:') || ids.has(key)));
    if (field.startsWith('item:') && !ids.has(field)) setField('title');
    edit({ items, formats });
  };
  const setBackground = (value: string) => edit({ background: value });

  const finish = useCallback(async (exit: () => void, remove = false) => {
    if (leaving.current) return;
    leaving.current = true;
    setDisabled(true);
    try {
      if (!await autosave.flush()) return;
       if (remove && autosave.uuid) await setNoteTrashed(autosave.uuid, true);
      allowExit.current = true;
      exit();
    } catch {
      setError('Could not remove this note. Please try again.');
    } finally {
      if (!allowExit.current) { leaving.current = false; setDisabled(false); }
    }
  }, [autosave, setError]);
  const leave = useCallback(() => { void finish(closeEditor); }, [finish]);

  useEffect(() => navigation.addListener('beforeRemove', (event) => {
    if (allowExit.current || (!autosave.busy && !leaving.current)) return;
    event.preventDefault();
    void finish(() => navigation.dispatch(event.data.action));
  }), [autosave, finish, navigation]);
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => { leave(); return true; });
    const app = AppState.addEventListener('change', (state) => { if (state !== 'active') void autosave.flush(); });
    const hide = () => { void autosave.flush(); };
    if (Platform.OS === 'web') window.addEventListener('pagehide', hide);
    return () => {
      back.remove(); app.remove();
      if (Platform.OS === 'web') window.removeEventListener('pagehide', hide);
      hide();
    };
  }, [autosave, leave]);
  const pickImage = async () => {
    try {
      const uri = await importBackground();
      if (uri) setBackground(uri);
    } catch { setError('Could not import image. Choose a local image smaller than 20 MB.'); }
  };
  const image = backgroundImage(background);
  const pastel = background !== 'default' && !image ? backgroundColor(background) : undefined;
  const ink = pastel ? pastelInk : theme.colors.onSurface;
  const hint = pastel ? pastelInk : theme.colors.onSurfaceVariant;
  const format = draft.formats[field];
  const setFormat = (change: Partial<TextFormat>) => {
    edit({ formats: { ...latest.current.formats, [field]: { ...latest.current.formats[field], ...change } } });
  };
  const itemKey = (id: string) => `item:${id}`;
  const moveInGroup = (item: ChecklistItem, direction: number) => setItems((previous) => {
    const same = previous.filter((entry) => entry.done === item.done);
    const moved = moveItem(same, item.id, direction);
    let index = 0;
    return previous.map((entry) => entry.done === item.done ? moved[index++] : entry);
  });
  const renderItem = (item: ChecklistItem) => <Animated.View key={item.id}
    onLayout={({ nativeEvent: { layout } }) => itemLayouts.current.set(item.id, layout)}
    style={[styles.row, { paddingLeft: item.indented ? theme.spacing[2] : 0 },
      dragItem === item.id && { zIndex: 2, backgroundColor: pastel ?? theme.colors.surface, transform: [{ translateY: dragOffset }] }]}>
    <ChecklistDragHandle disabled={disabled} color={hint}
      offset={dragOffset} onStart={() => setDragItem(item.id)} onEnd={(delta) => {
        setDragItem(null);
        const group = latest.current.items.filter((entry) => entry.done === item.done);
        const index = group.findIndex((entry) => entry.id === item.id);
        const start = itemLayouts.current.get(item.id);
        if (!start || !delta || index < 0) return;
        const y = start.y + start.height / 2 + delta;
        let closest = index;
        let distance = Math.abs(delta);
        group.forEach((entry, target) => {
          const layout = itemLayouts.current.get(entry.id);
          if (!layout) return;
          const gap = Math.abs(y - layout.y - layout.height / 2);
          if (gap < distance) { distance = gap; closest = target; }
        });
        if (closest !== index) moveInGroup(item, closest - index);
      }} />
    <Checkbox.Android status={item.done ? 'checked' : 'unchecked'} disabled={disabled} color={ink} uncheckedColor={hint}
      accessibilityLabel={`${item.done ? 'Uncheck' : 'Check'} ${item.text || 'empty item'}`}
      onPress={() => setItems((previous) => updateItem(previous, item.id, { done: !item.done }))} />
    <TextInput placeholder="List item" accessibilityLabel="Checklist item" underlineColorAndroid="transparent"
      autoFocus={focusItem === item.id} onFocus={() => { setFocusItem(null); setField(itemKey(item.id)); }}
      onSubmitEditing={() => {
        if (latest.current.items.length >= 500) return;
        const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        setItems((previous) => insertItemAfter(previous, item.id, id));
        setFocusItem(id);
      }} submitBehavior="submit" returnKeyType="next"
      placeholderTextColor={hint} value={item.text} maxLength={1000} editable={!disabled}
      onChangeText={(text) => setItems((previous) => updateItem(previous, item.id, { text }))}
       style={[theme.fonts.bodyLarge, styles.item, textFormatStyle(draft.formats[itemKey(item.id)], ink, item.done)]} />
    <Menu visible={itemMenu === item.id} onDismiss={() => setItemMenu(null)} anchor={
      <IconButton icon="dots-vertical" iconColor={hint} accessibilityLabel={`Options for ${item.text || 'empty item'}`}
        disabled={disabled} onPress={() => setItemMenu(item.id)} />
    }>
      <Menu.Item title={item.indented ? 'Outdent item' : 'Indent item'} onPress={() => {
        setItemMenu(null);
        setItems((previous) => updateItem(previous, item.id, { indented: !item.indented }));
      }} />
      <Menu.Item title="Move item up" onPress={() => { setItemMenu(null); moveInGroup(item, -1); }} />
      <Menu.Item title="Move item down" onPress={() => { setItemMenu(null); moveInGroup(item, 1); }} />
      <Menu.Item title="Delete item" onPress={() => {
        setItemMenu(null);
        setItems((previous) => previous.filter((value) => value.id !== item.id));
      }} />
    </Menu>
  </Animated.View>;

  return (
    <NoteEditorFrame onClose={() => {
      if (action) setAction(null);
      else if (menu) setMenu(false);
      else leave();
    }}>
       <View style={[styles.row, { paddingHorizontal: theme.spacing[3], paddingVertical: theme.spacing[1],
         backgroundColor: pastel ?? theme.colors.surface }]}>
         {image && <Image source={image} resizeMode="cover" style={[StyleSheet.absoluteFill, styles.image]} />}
         <IconButton icon="arrow-left" iconColor={ink} accessibilityLabel="Back to notes" disabled={disabled} onPress={leave} />
         <View style={styles.fill} />
      </View>
      <View style={[styles.fill, { backgroundColor: pastel ?? theme.colors.surface }]}>
        {image && <Image source={image} resizeMode="cover" style={[StyleSheet.absoluteFill, styles.image]} />}
         <ScrollView scrollEnabled={!dragItem} keyboardShouldPersistTaps="handled" contentContainerStyle={{
           flexGrow: 1, paddingHorizontal: theme.spacing[3], paddingVertical: theme.spacing[4], gap: theme.spacing[3],
        }}>
          <TextInput placeholder="Title" accessibilityLabel="Note title" underlineColorAndroid="transparent"
             onFocus={() => setField('title')}
             placeholderTextColor={hint} style={[theme.fonts.headlineSmall, styles.field, textFormatStyle(draft.formats.title, ink)]}
            value={title} onChangeText={(text) => edit({ title: text })} maxLength={NOTE_LIMITS.title} editable={!disabled} />
          {kind === 'checklist' ? <View>
             <View>{items.filter((item) => !item.done).map(renderItem)}</View>
            <Button icon="plus" textColor={ink} style={styles.start} disabled={disabled || items.length >= 500} onPress={() => setItems((previous) => [
              ...previous, { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, text: '', done: false },
            ])}>Add item</Button>
            {items.some((item) => item.done) && <Button textColor={ink} style={styles.start} icon={doneOpen ? 'chevron-up' : 'chevron-down'} accessibilityLabel="Toggle done items"
              onPress={() => setDoneOpen(!doneOpen)}>Done ({items.filter((item) => item.done).length})</Button>}
             {doneOpen && <View>{items.filter((item) => item.done).map(renderItem)}</View>}
          </View> : <TextInput placeholder="Take a note…" accessibilityLabel="Note text" multiline underlineColorAndroid="transparent"
             placeholderTextColor={hint} textAlignVertical="top" onFocus={() => setField('body')}
            value={body} onChangeText={(text) => edit({ body: text })} maxLength={NOTE_LIMITS.body}
             editable={!disabled} style={[theme.fonts.bodyLarge, styles.field, styles.body, textFormatStyle(draft.formats.body, ink)]} />}
        </ScrollView>
      </View>
      {appearanceOpen && <ScrollView keyboardShouldPersistTaps="handled" style={styles.palette}
        contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: theme.spacing[3] }}>
        {Object.entries(backgrounds).map(([value, option]) => <Button key={value} disabled={disabled}
          mode={background === value ? 'contained' : 'text'} onPress={() => setBackground(value)}>{option.label}</Button>)}
        {Object.keys(imageBackgrounds).map((value) => <Button key={value} disabled={disabled}
          mode={background === value ? 'contained' : 'text'} onPress={() => setBackground(value)}>{value} image</Button>)}
        <Button icon="image-plus" disabled={disabled} onPress={() => void pickImage()}>Import image</Button>
       </ScrollView>}
       {formatOpen && <ScrollView horizontal keyboardShouldPersistTaps="always" style={styles.palette}
         contentContainerStyle={{ alignItems: 'center', paddingHorizontal: theme.spacing[2] }}>
         <Text>{field === 'title' ? 'Title' : field === 'body' ? 'Note text' : 'Checklist item'}</Text>
         <Button compact onPress={() => setFormat({ heading: undefined })}>Body</Button>
         <Button compact mode={format?.heading === 1 ? 'contained' : 'text'} onPress={() => setFormat({ heading: 1 })}>H1</Button>
         <Button compact mode={format?.heading === 2 ? 'contained' : 'text'} onPress={() => setFormat({ heading: 2 })}>H2</Button>
         {(['bold', 'italic', 'underline'] as const).map((style) => <IconButton key={style} icon={`format-${style}`}
           accessibilityLabel={style} selected={!!format?.[style]} onPress={() => setFormat({ [style]: !format?.[style] })} />)}
         <Button compact onPress={() => { setTextColor(format?.color ?? ''); setColorOpen(true); }}>Text color</Button>
       </ScrollView>}
      {error && <View style={[styles.row, { paddingHorizontal: theme.spacing[4] }]}>
        <Text accessibilityLiveRegion="polite" style={[styles.fill, { color: theme.colors.error }]}>{error}</Text>
        {status === 'error' && <Button onPress={() => void autosave.flush()}>Retry</Button>}
      </View>}
       <View style={[styles.row, { paddingHorizontal: theme.spacing[3], borderTopWidth: StyleSheet.hairlineWidth,
         borderColor: theme.colors.outlineVariant, backgroundColor: pastel ?? theme.colors.surface }]}>
         {image && <Image source={image} resizeMode="cover" style={[StyleSheet.absoluteFill, styles.image]} />}
         <IconButton icon="palette-outline" iconColor={ink} accessibilityLabel="Note background" accessibilityState={{ expanded: appearanceOpen }}
           disabled={disabled} onPress={() => setAppearanceOpen(!appearanceOpen)} />
         <IconButton icon="format-text" iconColor={ink} accessibilityLabel="Text formatting" accessibilityState={{ expanded: formatOpen }}
           disabled={disabled} onPress={() => {
             if (kind === 'checklist' && field === 'body') setField('title');
             setFormatOpen(!formatOpen);
           }} />
         <IconButton icon="label-outline" iconColor={ink} accessibilityLabel="Choose label" disabled={disabled} onPress={async () => {
           try { setLabels(await getLabels()); setLabelsOpen(true); }
           catch { setError('Could not load labels. Try again.'); }
         }} />
         <Text variant="bodySmall" style={[styles.fill, { color: hint }]}>
          {status === 'pending' ? 'Saving…' : status === 'saved' ? 'Saved locally' : ''}
        </Text>
        {(autosave.uuid || kind === 'checklist') && <Menu visible={menu} onDismiss={() => setMenu(false)} anchor={
           <IconButton icon="dots-vertical" iconColor={ink} accessibilityLabel="Note options" disabled={disabled} onPress={() => setMenu(true)} />
        }>
          {kind === 'checklist' && <Menu.Item title="Uncheck all items" onPress={() => { setItems(uncheckAll); setMenu(false); }} />}
          {kind === 'checklist' && <Menu.Item title="Delete checked items" onPress={() => { setAction('items'); setMenu(false); }} />}
           {autosave.uuid && <Menu.Item title="Move to trash" onPress={() => { setAction('note'); setMenu(false); }} />}
        </Menu>}
      </View>
       <Portal>
         <Dialog visible={labelsOpen} onDismiss={() => setLabelsOpen(false)}>
           <Dialog.Title>Choose a label</Dialog.Title>
           <Dialog.ScrollArea style={{ maxHeight: 300 }}><ScrollView>
             <Button onPress={() => { edit({ labelId: null }); setLabelsOpen(false); }}>No label</Button>
             {labels.map((label) => <Button key={label.id} icon={draft.labelId === label.id ? 'check' : 'label-outline'}
               onPress={() => { edit({ labelId: label.id }); setLabelsOpen(false); }}>{label.name}</Button>)}
           </ScrollView></Dialog.ScrollArea>
         </Dialog>
         <Dialog visible={colorOpen} onDismiss={() => setColorOpen(false)}>
           <Dialog.Title>Text color</Dialog.Title>
           <Dialog.Content><TextInput accessibilityLabel="Text color, hex code" placeholder="#RRGGBB"
             value={textColor} onChangeText={setTextColor} maxLength={7} /></Dialog.Content>
           <Dialog.Actions>
             <Button onPress={() => { setFormat({ color: undefined }); setColorOpen(false); }}>Default</Button>
             <Button disabled={!isTextColor(textColor)} onPress={() => { setFormat({ color: textColor }); setColorOpen(false); }}>Apply</Button>
           </Dialog.Actions>
         </Dialog>
        <Dialog visible={action !== null} onDismiss={() => setAction(null)}>
           <Dialog.Title>{action === 'items' ? 'Delete checked items?' : 'Move note to trash?'}</Dialog.Title>
           <Dialog.Content><Text>{action === 'items' ? 'These items will be removed from the checklist.' : 'You can restore this note from Trash for 30 days.'}</Text></Dialog.Content>
          <Dialog.Actions>
            <Button disabled={disabled} onPress={() => setAction(null)}>Cancel</Button>
            <Button disabled={disabled} onPress={() => {
              if (action === 'items') { setItems(deleteCompleted); setAction(null); }
              else { setAction(null); void finish(closeEditor, true); }
             }}>{action === 'items' ? 'Delete' : 'Move to trash'}</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </NoteEditorFrame>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  field: { padding: 0, outlineWidth: 0 },
  item: { flex: 1, minWidth: 0, paddingVertical: 0, outlineWidth: 0 },
  body: { flexGrow: 1, minHeight: 120 },
  start: { alignSelf: 'flex-start' },
  image: { width: '100%', height: '100%', opacity: 0.14 },
  palette: { flexGrow: 0, maxHeight: 144 },
});
