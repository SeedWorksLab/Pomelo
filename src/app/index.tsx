import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Image, LayoutAnimation, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { ActivityIndicator, Appbar, Button, FAB, Menu, Searchbar, Text } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NoteCard } from '../components/note-card';
import { getNotes, moveNote, setNoteFlag } from '../database/notes';
import { NOTE_LIMITS, type NotePreview } from '../models/note';
import { useAppTheme } from '../theme';

export default function NotesScreen() {
  const theme = useAppTheme();
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState(false);
  const [adding, setAdding] = useState(false);
  const moving = useRef(false);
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

  const reorder = useCallback(async (uuid: string, direction: number) => {
    if (moving.current || loading) return;
    const index = notes.findIndex((note) => note.uuid === uuid);
    const targetIndex = Math.max(0, Math.min(notes.length - 1, index + direction));
    if (targetIndex === index) return;
    const target = notes[targetIndex];
    if (!target || !notes[index] || target.pinned !== notes[index].pinned) return;
    moving.current = true;
    try {
      await moveNote(uuid, target.uuid, direction > 0);
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      const reordered = [...notes];
      const [item] = reordered.splice(index, 1);
      reordered.splice(targetIndex, 0, item);
      setNotes(reordered);
    } catch { setError('Could not save note order. Try again.'); }
    finally { moving.current = false; }
  }, [notes, loading]);

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={styles.screen}>
      <Appbar.Header statusBarHeight={0}>
        <View style={{ width: 48 }} />
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.spacing[2] }}>
          <Image source={require('../../assets/pomelo-logo.jpg')} accessibilityLabel="Pomelo logo" style={{ width: 36, height: 36, borderRadius: theme.radii.medium }} />
          <Text variant="titleLarge">Pomelo</Text>
        </View>
        <Menu visible={menu} onDismiss={() => setMenu(false)} anchor={
          <Appbar.Action icon="menu" accessibilityLabel="Open navigation menu" onPress={() => setMenu(true)} />
        }>
          <Menu.Item title="Notes" leadingIcon="note-outline" onPress={() => { setSection('notes'); setMenu(false); }} />
          <Menu.Item title="Archive" leadingIcon="archive-outline" onPress={() => { setSection('archive'); setMenu(false); }} />
          <Menu.Item title="Settings" leadingIcon="cog-outline" onPress={() => { setMenu(false); router.push('/settings'); }} />
        </Menu>
      </Appbar.Header>
      <View style={{ padding: theme.spacing[4], gap: theme.spacing[3] }}>
        <Searchbar placeholder="Search notes" accessibilityLabel="Search local notes" value={query} onChangeText={setQuery} />
        {section === 'archive' && <Text variant="titleMedium">Archive</Text>}
        {error && <View accessibilityLiveRegion="polite">
          <Text style={{ color: theme.colors.error }}>{error}</Text>
          <Button onPress={() => void refresh()}>Retry</Button>
        </View>}
      </View>
      {loading ? <ActivityIndicator accessibilityLabel="Loading notes" /> : (
        <FlatList
          data={notes} keyExtractor={(note) => note.uuid}
          numColumns={2}
          contentContainerStyle={{ padding: theme.spacing[2], paddingBottom: 100 }}
          renderItem={({ item }) => <NoteCard note={item} onOpen={openNote} onFlag={changeFlag} onMove={reorder} />}
          initialNumToRender={10} maxToRenderPerBatch={10}
          ListEmptyComponent={<Text variant="bodyLarge">
            {search ? 'No matching notes.' : section === 'archive' ? 'No archived notes.' : 'A little space for your thoughts. Create your first note.'}
          </Text>}
          ListFooterComponent={hasMore ? <Button onPress={() => void loadMore()}>Load more</Button> : null}
          keyboardShouldPersistTaps="handled"
        />
      )}
      <View style={{ position: 'absolute', right: theme.spacing[4], bottom: theme.spacing[4] }}>
        <Menu visible={adding} onDismiss={() => setAdding(false)} anchor={
          <FAB icon="plus" accessibilityLabel="Add note" onPress={() => setAdding(true)} />
        } anchorPosition="top">
          <Menu.Item leadingIcon="text" title="Text note" onPress={() => { setAdding(false); router.push('/note'); }} />
          <Menu.Item leadingIcon="checkbox-marked-outline" title="Checklist" onPress={() => { setAdding(false); router.push({ pathname: '/note', params: { kind: 'checklist' } }); }} />
        </Menu>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });
