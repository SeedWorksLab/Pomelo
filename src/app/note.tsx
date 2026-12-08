import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Image, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { ActivityIndicator, Button, Checkbox, Dialog, IconButton, Menu, Portal, Text } from 'react-native-paper';
import { NoteEditorFrame } from '../components/note-editor-frame';
import { deleteNote, getNote, saveNoteDraft } from '../database/notes';
import { NOTE_LIMITS, type ChecklistItem, type Note, type NoteInput } from '../models/note';
import { NoteAutosave, type SaveStatus } from '../services/note-autosave';
import { useAppTheme } from '../theme';
import { backgroundColor, backgroundImage, backgrounds, imageBackgrounds, pastelInk } from '../theme/backgrounds';
import { importBackground } from '../integrations/local-images';
import { deleteCompleted, uncheckAll, updateItem } from '../services/checklist-service';

function closeEditor() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export default function NoteScreen() {
  const { uuid, kind: requestedKind } = useLocalSearchParams<{ uuid?: string; kind?: string }>();
  return <EditorLoader key={uuid ?? requestedKind ?? 'new'} uuid={uuid} kind={requestedKind === 'checklist' ? 'checklist' : 'text'} />;
}

function EditorLoader({ uuid, kind }: { uuid?: string; kind: Note['kind'] }) {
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
  return <NoteEditor note={note} newKind={kind} />;
}

function NoteEditor({ note, newKind }: { note: Note | null; newKind: Note['kind'] }) {
  const theme = useAppTheme();
  const navigation = useNavigation();
  const [draft, setDraft] = useState<Required<NoteInput>>(() => ({
    title: note?.title ?? '', body: note?.kind === 'text' ? note.body : '',
    items: note?.items ?? [], kind: note?.kind ?? newKind, background: note?.background ?? 'default',
  }));
  const latest = useRef(draft);
  const { title, body, kind, items, background } = draft;
  const [doneOpen, setDoneOpen] = useState(false);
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
  const setItems = (change: (current: ChecklistItem[]) => ChecklistItem[]) => edit({ items: change(latest.current.items) });
  const setBackground = (value: string) => edit({ background: value });

  const finish = useCallback(async (exit: () => void, remove = false) => {
    if (leaving.current) return;
    leaving.current = true;
    setDisabled(true);
    try {
      if (!await autosave.flush()) return;
      if (remove && autosave.uuid) await deleteNote(autosave.uuid);
      allowExit.current = true;
      exit();
    } catch {
      setError('Could not remove this note. Please try again.');
    } finally {
      if (!allowExit.current) { leaving.current = false; setDisabled(false); }
    }
  }, [autosave]);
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
  const renderItem = (item: ChecklistItem) => <View key={item.id} style={styles.row}>
    <Checkbox.Android status={item.done ? 'checked' : 'unchecked'} disabled={disabled} color={ink} uncheckedColor={hint}
      accessibilityLabel={`${item.done ? 'Uncheck' : 'Check'} ${item.text || 'empty item'}`}
      onPress={() => setItems((previous) => updateItem(previous, item.id, { done: !item.done }))} />
    <TextInput placeholder="List item" accessibilityLabel="Checklist item" underlineColorAndroid="transparent"
      placeholderTextColor={hint} value={item.text} maxLength={1000} editable={!disabled}
      onChangeText={(text) => setItems((previous) => updateItem(previous, item.id, { text }))}
      style={[theme.fonts.bodyLarge, styles.item, { color: ink, textDecorationLine: item.done ? 'line-through' : 'none' }]} />
    <IconButton icon="close" iconColor={hint} accessibilityLabel={`Delete item ${item.text || 'empty item'}`} disabled={disabled}
      onPress={() => setItems((previous) => previous.filter((value) => value.id !== item.id))} />
  </View>;

  return (
    <NoteEditorFrame onClose={() => {
      if (action) setAction(null);
      else if (menu) setMenu(false);
      else leave();
    }}>
      <View style={[styles.row, { paddingHorizontal: theme.spacing[3], paddingVertical: theme.spacing[1] }]}>
        <IconButton icon="arrow-left" accessibilityLabel="Back to notes" disabled={disabled} onPress={leave} />
        <Text style={[styles.fill, { color: theme.colors.onSurfaceVariant }]} variant="labelLarge">
          {kind === 'checklist' ? 'Checklist' : 'Text note'}
        </Text>
      </View>
      <View style={[styles.fill, { backgroundColor: pastel ?? theme.colors.surface }]}>
        {image && <Image source={image} resizeMode="cover" style={[StyleSheet.absoluteFill, styles.image]} />}
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{
          flexGrow: 1, paddingHorizontal: theme.spacing[6], paddingVertical: theme.spacing[4], gap: theme.spacing[3],
        }}>
          <TextInput placeholder="Title" accessibilityLabel="Note title" underlineColorAndroid="transparent"
            placeholderTextColor={hint} style={[theme.fonts.headlineSmall, styles.field, { color: ink }]}
            value={title} onChangeText={(text) => edit({ title: text })} maxLength={NOTE_LIMITS.title} editable={!disabled} />
          {kind === 'checklist' ? <View>
            {items.filter((item) => !item.done).map(renderItem)}
            <Button icon="plus" textColor={ink} style={styles.start} disabled={disabled || items.length >= 500} onPress={() => setItems((previous) => [
              ...previous, { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, text: '', done: false },
            ])}>Add item</Button>
            {items.some((item) => item.done) && <Button textColor={ink} style={styles.start} icon={doneOpen ? 'chevron-up' : 'chevron-down'} accessibilityLabel="Toggle done items"
              onPress={() => setDoneOpen(!doneOpen)}>Done ({items.filter((item) => item.done).length})</Button>}
            {doneOpen && items.filter((item) => item.done).map(renderItem)}
          </View> : <TextInput placeholder="Take a note…" accessibilityLabel="Note text" multiline underlineColorAndroid="transparent"
            placeholderTextColor={hint} textAlignVertical="top"
            value={body} onChangeText={(text) => edit({ body: text })} maxLength={NOTE_LIMITS.body}
            editable={!disabled} style={[theme.fonts.bodyLarge, styles.field, styles.body, { color: ink }]} />}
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
      {error && <View style={[styles.row, { paddingHorizontal: theme.spacing[4] }]}>
        <Text accessibilityLiveRegion="polite" style={[styles.fill, { color: theme.colors.error }]}>{error}</Text>
        {status === 'error' && <Button onPress={() => void autosave.flush()}>Retry</Button>}
      </View>}
      <View style={[styles.row, { paddingHorizontal: theme.spacing[3], borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.outlineVariant }]}>
        <IconButton icon="palette-outline" accessibilityLabel="Note background" accessibilityState={{ expanded: appearanceOpen }}
          disabled={disabled} onPress={() => setAppearanceOpen(!appearanceOpen)} />
        <Text variant="bodySmall" style={[styles.fill, { color: theme.colors.onSurfaceVariant }]}>
          {status === 'pending' ? 'Saving…' : status === 'saved' ? 'Saved locally' : ''}
        </Text>
        {(autosave.uuid || kind === 'checklist') && <Menu visible={menu} onDismiss={() => setMenu(false)} anchor={
          <IconButton icon="dots-vertical" accessibilityLabel="Note options" disabled={disabled} onPress={() => setMenu(true)} />
        }>
          {kind === 'checklist' && <Menu.Item title="Uncheck all items" onPress={() => { setItems(uncheckAll); setMenu(false); }} />}
          {kind === 'checklist' && <Menu.Item title="Delete checked items" onPress={() => { setAction('items'); setMenu(false); }} />}
          {autosave.uuid && <Menu.Item title="Delete note" onPress={() => { setAction('note'); setMenu(false); }} />}
        </Menu>}
      </View>
      <Portal>
        <Dialog visible={action !== null} onDismiss={() => setAction(null)}>
          <Dialog.Title>{action === 'items' ? 'Delete checked items?' : 'Delete note?'}</Dialog.Title>
          <Dialog.Content><Text>{action === 'items' ? 'These items will be removed from the checklist.' : 'This note will be removed from your notes.'}</Text></Dialog.Content>
          <Dialog.Actions>
            <Button disabled={disabled} onPress={() => setAction(null)}>Cancel</Button>
            <Button disabled={disabled} onPress={() => {
              if (action === 'items') { setItems(deleteCompleted); setAction(null); }
              else { setAction(null); void finish(closeEditor, true); }
            }}>Delete</Button>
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
