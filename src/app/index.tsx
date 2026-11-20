import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { ActivityIndicator, Button, Searchbar, SegmentedButtons, Text } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NoteCard } from '../components/note-card';
import { getNotes, setNoteFlag } from '../database/notes';
import { NOTE_LIMITS, type NotePreview } from '../models/note';
import { useAppTheme } from '../theme';

export default function NotesScreen() {
  const theme = useAppTheme();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [section, setSection] = useState('notes');
  const [notes, setNotes] = useState<NotePreview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const request = useRef(0);
  const paging = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query), 200);
    return () => clearTimeout(timer);
  }, [query]);

  const refresh = useCallback(async () => {
    const current = ++request.current;
    paging.current = false;
    setLoading(true);
    setError(null);
    try {
      const rows = await getNotes(section === 'archive', search);
      if (current !== request.current) return;
      setNotes(rows);
      setHasMore(rows.length === NOTE_LIMITS.page);
    } catch {
      if (current === request.current) setError('Could not load local notes. Your data has not been cleared.');
    } finally {
      if (current === request.current) setLoading(false);
    }
  }, [section, search]);

  useFocusEffect(useCallback(() => {
    void refresh();
    return () => { request.current += 1; };
  }, [refresh]));

  const loadMore = async () => {
    if (!hasMore || loading || paging.current) return;
    paging.current = true;
    const current = request.current;
    try {
      const rows = await getNotes(section === 'archive', search, notes.length);
      if (current !== request.current) return;
      setNotes((previous) => [...previous, ...rows]);
      setHasMore(rows.length === NOTE_LIMITS.page);
    } catch {
      if (current === request.current) setError('Could not load more notes. Try again.');
    } finally {
      if (current === request.current) paging.current = false;
    }
  };

  const openNote = useCallback((uuid: string) => {
    router.push({ pathname: '/note', params: { uuid } });
  }, []);

  const changeFlag = useCallback(async (uuid: string, flag: 'pinned' | 'archived', value: boolean) => {
    try {
      await setNoteFlag(uuid, flag, value);
      await refresh();
    } catch {
      setError('Could not update the note. Please try again.');
    }
  }, [refresh]);

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.screen}>
      <View style={{ padding: theme.spacing[4], gap: theme.spacing[3] }}>
        <Text variant="labelMedium">SeedWorks Lab · Local notes · Cloud not connected</Text>
        <Searchbar placeholder="Search notes" accessibilityLabel="Search local notes" value={query} onChangeText={setQuery} />
        <SegmentedButtons value={section} onValueChange={setSection} buttons={[
          { value: 'notes', label: 'Notes', accessibilityLabel: 'Active notes' },
          { value: 'archive', label: 'Archive', accessibilityLabel: 'Archived notes' },
        ]} />
        <Button mode="contained" icon="plus" onPress={() => router.push('/note')}>New note</Button>
        {error && <View accessibilityLiveRegion="polite">
          <Text style={{ color: theme.colors.error }}>{error}</Text>
          <Button onPress={() => void refresh()}>Retry</Button>
        </View>}
      </View>
      {loading ? <ActivityIndicator accessibilityLabel="Loading notes" /> : (
        <FlatList
          data={notes} keyExtractor={(note) => note.uuid}
          contentContainerStyle={{ padding: theme.spacing[4], paddingTop: 0 }}
          renderItem={({ item }) => <NoteCard note={item} onOpen={openNote} onFlag={changeFlag} />}
          initialNumToRender={10} maxToRenderPerBatch={10}
          ListEmptyComponent={<Text variant="bodyLarge">
            {search ? 'No matching notes.' : section === 'archive' ? 'No archived notes.' : 'A little space for your thoughts. Create your first note.'}
          </Text>}
          ListFooterComponent={hasMore ? <Button onPress={() => void loadMore()}>Load more</Button> : null}
          keyboardShouldPersistTaps="handled"
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });
