import { useEffect, useRef, useState } from 'react';
import { BackHandler, ImageBackground, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { router, Stack, useLocalSearchParams, useNavigation } from 'expo-router';
import { ActivityIndicator, Button, Checkbox, Dialog, IconButton, Menu, Portal, Text, TextInput } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { createNote, deleteNote, getNote, saveNoteDraft } from '../database/notes';
import { NOTE_LIMITS, type ChecklistItem, type Note } from '../models/note';
import { validateNote } from '../services/note-service';
import { useAppTheme } from '../theme';
import { backgroundColor, backgroundImage, backgrounds, imageBackgrounds } from '../theme/backgrounds';
import { importBackground } from '../integrations/local-images';
import { deleteCompleted, uncheckAll, updateItem } from '../services/checklist-service';

export default function NoteScreen() {
  const theme = useAppTheme();
  const navigation = useNavigation();
  const { uuid, kind: requestedKind } = useLocalSearchParams<{ uuid?: string; kind?: string }>();
  const [kind, setKind] = useState<'text' | 'checklist'>(requestedKind === 'checklist' ? 'checklist' : 'text');
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [background, setBackground] = useState('default');
  const [doneOpen, setDoneOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [action, setAction] = useState<'items' | 'note' | null>(null);
  const [initialExtra, setInitialExtra] = useState(JSON.stringify({ items: [], background: 'default' }));
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [initial, setInitial] = useState({ title: '', body: '' });
  const [loading, setLoading] = useState(!!uuid);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const allowExit = useRef(false);
  const saveLock = useRef(false);
  const openedNote = useRef<Note | null>(null);
  const dirty = title !== initial.title || body !== initial.body || JSON.stringify({ items, background }) !== initialExtra;

  useEffect(() => {
    if (!uuid) return;
    let active = true;
    void getNote(uuid).then((note) => {
      if (!active) return;
      if (!note) throw new Error('Missing note');
      openedNote.current = note;
      setTitle(note.title);
      setBody(note.body);
      setInitial({ title: note.title, body: note.body });
      setKind(note.kind);
      setItems(note.items);
      setBackground(note.background);
      setInitialExtra(JSON.stringify({ items: note.items, background: note.background }));
    }).catch(() => {
      if (active) {
        setLoadFailed(true);
        setError('Could not open this note. Go back and try again.');
      }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [uuid]);

  const leave = () => {
    if (saveLock.current) return;
    if (dirty) setConfirm(true);
    else router.back();
  };

  useEffect(() => {
    return navigation.addListener('beforeRemove', (event) => {
      if (allowExit.current || (!dirty && !saveLock.current)) return;
      event.preventDefault();
      if (!saveLock.current) setConfirm(true);
    });
  }, [navigation, dirty]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!dirty && !saveLock.current) return false;
      if (!saveLock.current) setConfirm(true);
      return true;
    });
    return () => subscription.remove();
  }, [dirty]);

  const save = async () => {
    if (saveLock.current || loading || loadFailed) return;
    const input = { title, body, kind, items, background };
    const problem = validateNote(input);
    if (problem) { setError(problem); return; }
    saveLock.current = true;
    setSaving(true);
    setError(null);
    try {
      if (uuid && openedNote.current) await saveNoteDraft(uuid, input, openedNote.current);
      else await createNote(input);
      allowExit.current = true;
      router.back();
    } catch {
      setError('Could not save. Your text is still here; please try again.');
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  };

  const pickImage = async () => {
    try {
      const uri = await importBackground();
      if (uri) setBackground(uri);
    } catch { setError('Could not import image. Choose a local image smaller than 20 MB.'); }
  };
  const renderItem = (item: ChecklistItem) => <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
    <IconButton icon="close" accessibilityLabel={`Delete item ${item.text || 'empty item'}`} disabled={saving}
      onPress={() => setItems((previous) => previous.filter((value) => value.id !== item.id))} />
    <TextInput mode="flat" placeholder="List item" accessibilityLabel="Checklist item"
      value={item.text} maxLength={1000} editable={!saving}
      onChangeText={(text) => setItems((previous) => updateItem(previous, item.id, { text }))}
      style={{ flex: 1, textDecorationLine: item.done ? 'line-through' : 'none' }} />
    <Checkbox.Android status={item.done ? 'checked' : 'unchecked'} disabled={saving}
      accessibilityLabel={`${item.done ? 'Uncheck' : 'Check'} ${item.text || 'empty item'}`}
      onPress={() => setItems((previous) => updateItem(previous, item.id, { done: !item.done }))} />
  </View>;

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.screen}>
      <Stack.Screen options={{
        headerBackVisible: false,
        headerLeft: () => <Button onPress={leave} disabled={saving}>Back</Button>,
        headerRight: () => <Button onPress={() => void save()} loading={saving} disabled={saving || loading || loadFailed}>Save</Button>,
      }} />
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {loading ? <ActivityIndicator accessibilityLabel="Opening note" /> : (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: theme.spacing[4], gap: theme.spacing[4] }}>
            {background !== 'default' && <ImageBackground source={backgroundImage(background)}
              style={{ minHeight: 64, backgroundColor: backgroundColor(background) ?? theme.colors.surface, borderRadius: theme.radii.large, overflow: 'hidden' }}>
              <Text style={{ padding: theme.spacing[3], backgroundColor: theme.colors.surface, alignSelf: 'flex-start' }}>Note background preview</Text>
            </ImageBackground>}
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <TextInput label="Title" accessibilityLabel="Note title" mode="flat" style={{ flex: 1 }}
              value={title} onChangeText={setTitle} maxLength={NOTE_LIMITS.title}
              editable={!saving && !loadFailed} />
            <Menu visible={menu} onDismiss={() => setMenu(false)} anchor={
              <IconButton icon="dots-vertical" accessibilityLabel="Note options" disabled={saving || loadFailed} onPress={() => setMenu(true)} />
            }>
              {kind === 'checklist' && <Menu.Item title="Uncheck all items" onPress={() => { setItems(uncheckAll); setMenu(false); }} />}
              {kind === 'checklist' && <Menu.Item title="Delete checked items" onPress={() => { setAction('items'); setMenu(false); }} />}
              {uuid && <Menu.Item title="Delete note" onPress={() => { setAction('note'); setMenu(false); }} />}
            </Menu>
            </View>
            {kind === 'checklist' ? <View>
              {items.filter((item) => !item.done).map(renderItem)}
              <Button icon="plus" disabled={saving || loadFailed || items.length >= 500} onPress={() => setItems((previous) => [
                ...previous, { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, text: '', done: false },
              ])}>Add item</Button>
              {items.some((item) => item.done) && <Button icon={doneOpen ? 'chevron-up' : 'chevron-down'} accessibilityLabel="Toggle done items"
                onPress={() => setDoneOpen(!doneOpen)}>Done ({items.filter((item) => item.done).length})</Button>}
              {doneOpen && items.filter((item) => item.done).map(renderItem)}
            </View> : <TextInput label="Note" accessibilityLabel="Note text" mode="flat" multiline
              value={body} onChangeText={setBody} maxLength={NOTE_LIMITS.body}
              editable={!saving && !loadFailed} style={{ minHeight: theme.spacing[10] * 4 }}
              contentStyle={styles.body} />}
            <Button icon="palette-outline" onPress={() => setAppearanceOpen(!appearanceOpen)} disabled={saving || loadFailed}>Note background</Button>
            {appearanceOpen && <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {Object.entries(backgrounds).map(([value, option]) => <Button key={value} disabled={saving || loadFailed}
                mode={background === value ? 'contained' : 'text'} onPress={() => setBackground(value)}>{option.label}</Button>)}
              {Object.keys(imageBackgrounds).map((value) => <Button key={value} disabled={saving || loadFailed}
                mode={background === value ? 'contained' : 'text'} onPress={() => setBackground(value)}>{value} image</Button>)}
              <Button icon="image-plus" disabled={saving || loadFailed} onPress={() => void pickImage()}>Import image</Button>
            </View>}
            <Text variant="bodySmall">Saved locally first. Seed Cloud syncs saved changes only when enabled. Save before leaving.</Text>
            {error && <Text accessibilityLiveRegion="polite" style={{ color: theme.colors.error }}>{error}</Text>}
            <View style={{ flexDirection: 'row', gap: theme.spacing[3] }}>
              <Button mode="contained" onPress={() => void save()} loading={saving} disabled={saving || loadFailed}>Save note</Button>
            </View>
          </ScrollView>
        )}
      </KeyboardAvoidingView>
      <Portal>
        <Dialog visible={action !== null} onDismiss={() => setAction(null)}>
          <Dialog.Title>{action === 'items' ? 'Delete checked items?' : 'Delete note?'}</Dialog.Title>
          <Dialog.Content><Text>{action === 'items' ? 'These items will be permanently removed when you save the note.' : 'This note will be removed from your notes.'}</Text></Dialog.Content>
          <Dialog.Actions>
            <Button disabled={saving} onPress={() => setAction(null)}>Cancel</Button>
            <Button disabled={saving} onPress={() => {
              if (action === 'items') { setItems(deleteCompleted); setAction(null); }
              else if (uuid) {
                saveLock.current = true;
                setSaving(true);
                void deleteNote(uuid).then(() => { allowExit.current = true; router.back(); })
                  .catch(() => { setError('Could not delete note. Please try again.'); setAction(null); })
                  .finally(() => { saveLock.current = false; setSaving(false); });
              }
            }}>Delete</Button>
          </Dialog.Actions>
        </Dialog>
        <Dialog visible={confirm} onDismiss={() => setConfirm(false)}>
          <Dialog.Title>Discard unsaved changes?</Dialog.Title>
          <Dialog.Content><Text>Your latest edits have not been saved.</Text></Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setConfirm(false)}>Keep editing</Button>
            <Button onPress={() => {
              allowExit.current = true;
              setConfirm(false);
              router.back();
            }}>Discard changes</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { textAlignVertical: 'top' },
});
