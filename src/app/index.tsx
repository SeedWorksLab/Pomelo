import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, LayoutAnimation, StyleSheet, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { router, useNavigation } from 'expo-router';
import { ActivityIndicator, Appbar, Button, FAB, Menu, Searchbar, Text } from 'react-native-paper';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { NoteCard } from '../components/note-card';
import { NavigationDrawer } from '../components/navigation-drawer';
import { useNoteDropPreview } from '../components/use-note-drop-preview';
import { useReducedMotion } from '../components/use-reduced-motion';
import { getNotes, moveNote, setNoteFlag } from '../database/notes';
import { NOTE_LIMITS, type NotePreview } from '../models/note';
import { useAppTheme } from '../theme';
import { planNoteMove } from '../services/note-order';
import { getNoteGridLayout } from '../services/note-grid';
import { onNotesChanged } from '../services/note-events';

export default function NotesScreen() {
  const theme = useAppTheme();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState(false);
  const [adding, setAdding] = useState(false);
  const moving = useRef(false);
  const [search, setSearch] = useState('');
  const [section, setSection] = useState<'notes' | 'archive'>('notes');
  const [notes, setNotes] = useState<NotePreview[]>([]);
  const { gridRef, register, hover, layoutChanged, cancel, release, preview, dragging } = useNoteDropPreview(notes);
  const reducedMotion = useReducedMotion();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const request = useRef(0);
  const paging = useRef(false);
  const [gridWidth, setGridWidth] = useState(0);
  const grid = getNoteGridLayout(gridWidth, theme.spacing[2], theme.spacing[1]);
  const cardDisplay = useMemo(() => ({ width: grid.cardWidth, preview, reducedMotion }), [grid.cardWidth, preview, reducedMotion]);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query), 200);
    return () => clearTimeout(timer);
  }, [query]);

  const refresh = useCallback(() => {
    const current = ++request.current;
    paging.current = true;
    return getNotes(section === 'archive', search).then((rows) => {
      if (current !== request.current) return;
      setError(null);
      setNotes(rows);
      setHasMore(rows.length === NOTE_LIMITS.page);
    }).catch(() => {
      if (current === request.current) setError('Could not load local notes. Your data has not been cleared.');
    }).finally(() => {
      if (current === request.current) { paging.current = false; setLoading(false); }
    });
  }, [section, search]);

  // The feed also mounts underneath a directly opened web editor.
  useEffect(() => {
    void refresh();
    const unsubscribe = navigation.addListener('focus', () => { void refresh(); });
    return () => { unsubscribe(); request.current += 1; };
  }, [navigation, refresh]);

  useEffect(() => onNotesChanged((source) => {
    if (source === 'cloud') void refresh();
  }), [refresh]);

  const loadMore = async () => {
    if (!hasMore || loading || paging.current || moving.current) return;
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
    if (moving.current || loading || paging.current) return;
    const current = request.current;
    const plan = planNoteMove(notes, uuid, direction);
    if (!plan) return;
    moving.current = true;
    if (!reducedMotion) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setNotes(plan.notes);
    try {
      await moveNote(uuid, plan.target, plan.after);
    } catch {
      if (current === request.current) {
        setNotes(notes);
        setError('Could not save note order. Try again.');
      }
    }
    finally { moving.current = false; }
  }, [notes, loading, reducedMotion]);

  const drop = useCallback(async (uuid: string, x: number, y: number) => {
    const destination = release(uuid, x, y);
    if (destination) await reorder(uuid, destination.direction);
  }, [release, reorder]);

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={styles.screen}>
      <View style={styles.workspace}>
      <NavigationDrawer visible={menu} section={section} onClose={() => setMenu(false)}
        onSelect={(destination) => {
          if (destination === 'settings') { setMenu(false); router.push('/settings'); }
          else setSection(destination);
        }} />
      <View style={styles.main}>
      <Appbar.Header statusBarHeight={0}>
        <Appbar.Action icon="menu" accessibilityLabel={menu ? 'Hide navigation menu' : 'Open navigation menu'}
          accessibilityState={{ expanded: menu }} onPress={() => { setAdding(false); setMenu(!menu); }} />
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.spacing[2] }}>
          <Image source={require('../../assets/pomelo-logo.jpg')} accessibilityLabel="Pomelo logo" style={{ width: 36, height: 36, borderRadius: theme.radii.medium }} />
          <Text variant="titleLarge">Pomelo</Text>
        </View>
        <View style={{ width: 48 }} />
      </Appbar.Header>
      <View style={{ padding: theme.spacing[4], gap: theme.spacing[3] }}>
        <Searchbar placeholder="Search notes" accessibilityLabel="Search local notes" value={query} onChangeText={setQuery} />
        {section === 'archive' && <Text variant="titleMedium">Archive</Text>}
        {error && <View accessibilityLiveRegion="polite">
          <Text style={{ color: theme.colors.error }}>{error}</Text>
          <Button onPress={() => void refresh()}>Retry</Button>
        </View>}
      </View>
      <View ref={gridRef} style={styles.grid} onLayout={(event) => {
        setGridWidth(event.nativeEvent.layout.width);
        layoutChanged();
      }}>
      {loading ? <ActivityIndicator accessibilityLabel="Loading notes" /> : gridWidth > 0 && (
        <FlashList
          data={notes} keyExtractor={(note) => note.uuid}
          numColumns={grid.columns}
          masonry
          scrollEnabled={!dragging}
          maintainVisibleContentPosition={{ disabled: true }}
          contentContainerStyle={{ padding: theme.spacing[2], paddingBottom: 100 }}
          onScroll={layoutChanged}
          extraData={cardDisplay}
          renderItem={({ item }) => <NoteCard note={item} width={grid.cardWidth} onOpen={openNote} onFlag={changeFlag} onMove={reorder}
            onDrop={drop} onHover={hover} onCancel={cancel} onRegister={register} reducedMotion={reducedMotion}
            insertAt={preview?.target === item.uuid ? (preview.after ? 'bottom' : 'top') : undefined} />}
          ListEmptyComponent={<Text variant="bodyLarge">
            {search ? 'No matching notes.' : section === 'archive' ? 'No archived notes.' : 'A little space for your thoughts. Create your first note.'}
          </Text>}
          ListFooterComponent={hasMore ? <Button onPress={() => void loadMore()}>Load more</Button> : null}
          keyboardShouldPersistTaps="handled"
        />
      )}
      </View>
      <View style={{ position: 'absolute', right: theme.spacing[4] + insets.right, bottom: theme.spacing[4] + insets.bottom }}>
        <Menu visible={adding} onDismiss={() => setAdding(false)} anchor={
          <FAB icon="plus" accessibilityLabel="Add note" onPress={() => setAdding(true)} />
        } anchorPosition="top">
          <Menu.Item leadingIcon="text" title="Text note" onPress={() => { setAdding(false); router.push('/note'); }} />
          <Menu.Item leadingIcon="checkbox-marked-outline" title="Checklist" onPress={() => { setAdding(false); router.push({ pathname: '/note', params: { kind: 'checklist' } }); }} />
        </Menu>
      </View>
      </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  workspace: { flex: 1, flexDirection: 'row', overflow: 'hidden' },
  main: { flex: 1, minWidth: 0, overflow: 'hidden' },
  grid: { flex: 1 },
});
