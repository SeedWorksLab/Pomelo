import { useEffect, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { router, Stack, useLocalSearchParams, useNavigation } from 'expo-router';
import { ActivityIndicator, Button, Dialog, Portal, Text, TextInput } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { createNote, getNote, updateNote } from '../database/notes';
import { NOTE_LIMITS } from '../models/note';
import { validateNote } from '../services/note-service';
import { useAppTheme } from '../theme';

export default function NoteScreen() {
  const theme = useAppTheme();
  const navigation = useNavigation();
  const { uuid } = useLocalSearchParams<{ uuid?: string }>();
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
  const dirty = title !== initial.title || body !== initial.body;

  useEffect(() => {
    if (!uuid) return;
    let active = true;
    void getNote(uuid).then((note) => {
      if (!active) return;
      if (!note) throw new Error('Missing note');
      setTitle(note.title);
      setBody(note.body);
      setInitial({ title: note.title, body: note.body });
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
    const problem = validateNote({ title, body });
    if (problem) { setError(problem); return; }
    saveLock.current = true;
    setSaving(true);
    setError(null);
    try {
      if (uuid) await updateNote(uuid, { title, body });
      else await createNote({ title, body });
      allowExit.current = true;
      router.back();
    } catch {
      setError('Could not save. Your text is still here; please try again.');
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  };

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.screen}>
      <Stack.Screen options={{
        headerBackVisible: false,
        headerLeft: () => <Button onPress={leave} disabled={saving}>Back</Button>,
      }} />
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {loading ? <ActivityIndicator accessibilityLabel="Opening note" /> : (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: theme.spacing[4], gap: theme.spacing[4] }}>
            <TextInput label="Title" accessibilityLabel="Note title" mode="outlined"
              value={title} onChangeText={setTitle} maxLength={NOTE_LIMITS.title}
              editable={!saving && !loadFailed} />
            <TextInput label="Note" accessibilityLabel="Note text" mode="outlined" multiline
              value={body} onChangeText={setBody} maxLength={NOTE_LIMITS.body}
              editable={!saving && !loadFailed} style={{ minHeight: theme.spacing[10] * 4 }}
              contentStyle={styles.body} />
            <Text variant="bodySmall">Stored only on this device. Save before leaving.</Text>
            {error && <Text accessibilityLiveRegion="polite" style={{ color: theme.colors.error }}>{error}</Text>}
            <View style={{ flexDirection: 'row', gap: theme.spacing[3] }}>
              <Button mode="contained" onPress={() => void save()} loading={saving} disabled={saving || loadFailed}>Save note</Button>
              <Button onPress={leave} disabled={saving}>Back</Button>
            </View>
          </ScrollView>
        )}
      </KeyboardAvoidingView>
      <Portal>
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
