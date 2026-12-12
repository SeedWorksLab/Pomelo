import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, LayoutAnimation, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { router, useNavigation } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Appbar, Button, Dialog, Portal, Searchbar, Text, TextInput } from 'react-native-paper';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { NoteCard } from '../components/note-card';
import { NavigationDrawer, type NoteSection } from '../components/navigation-drawer';
import { useNoteDropPreview } from '../components/use-note-drop-preview';
import { useReducedMotion } from '../components/use-reduced-motion';
import { eraseTrashedNote, getNotes, moveNote, purgeExpiredTrash, setNoteFlag, setNoteTrashed } from '../database/notes';
import { createLabel, getLabels } from '../database/labels';
import { NOTE_LIMITS, type Label, type NotePreview } from '../models/note';
import { useAppTheme } from '../theme';
import { planNoteMove } from '../services/note-order';
import { getNoteGridLayout } from '../services/note-grid';
import { onNotesChanged } from '../services/note-events';
import { useCloud } from '../cloud/provider';
import { AddNoteActions } from '../components/add-note-actions';
import { AccountMenu } from '../components/account-menu';
import { useLanguage } from '../theme/language';
import { hostedWeb } from '../cloud/seed-login';

export default function NotesScreen() {
  const theme = useAppTheme();
  const { t } = useLanguage();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const overlayDrawer = Platform.OS === 'android' && width < 600;
  const cloud = useCloud();
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState(false);
  const [adding, setAdding] = useState(false);
  const moving = useRef(false);
  const [search, setSearch] = useState('');
  const [section, setSection] = useState<NoteSection>('notes');
  const [labels, setLabels] = useState<Label[]>([]);
  const [addingLabel, setAddingLabel] = useState(false);
  const [labelName, setLabelName] = useState('');
  const [labelColor, setLabelColor] = useState('#638645');
  const [labelError, setLabelError] = useState('');
  const [savingLabel, setSavingLabel] = useState(false);
  const [erase, setErase] = useState<string | null>(null);
  const labelId = section.startsWith('label:') ? section.slice(6) : null;
  const filter = useMemo(() => labelId ? { labelId } : section === 'trash' ? 'trash' : section === 'archive', [labelId, section]);
  const canMove = section === 'notes' || section === 'archive';
  const [notes, setNotes] = useState<NotePreview[]>([]);
  const { gridRef, register, hover, layoutChanged, cancel, release, preview, dragging, dragId } = useNoteDropPreview(notes);
  const reducedMotion = useReducedMotion();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const request = useRef(0);
  const paging = useRef(false);
  const [gridWidth, setGridWidth] = useState(0);
  const grid = getNoteGridLayout(gridWidth, theme.spacing[2], theme.spacing[1]);
  const labelsById = useMemo(() => new Map(labels.map((label) => [label.id, label])), [labels]);
  const cardDisplay = useMemo(() => ({ width: grid.cardWidth, preview, reducedMotion, labelsById }),
    [grid.cardWidth, preview, reducedMotion, labelsById]);
  const displayNotes = preview && dragId ? planNoteMove(notes, dragId, preview.direction)?.notes ?? notes : notes;

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query), 200);
    return () => clearTimeout(timer);
  }, [query]);

  const refresh = useCallback(() => {
    const current = ++request.current;
    paging.current = true;
    return getNotes(filter, search).then((rows) => {
      if (current !== request.current) return;
      setError(null);
      setNotes(rows);
      setHasMore(rows.length === NOTE_LIMITS.page);
    }).catch(() => {
      if (current === request.current) setError('Could not load local notes. Your data has not been cleared.');
    }).finally(() => {
      if (current === request.current) { paging.current = false; setLoading(false); }
    });
  }, [filter, search]);

  useEffect(() => {
    const purge = () => { void purgeExpiredTrash().catch(() => setError('Could not clear expired trash.')); };
    purge();
    const listener = AppState.addEventListener('change', (state) => { if (state === 'active') purge(); });
    void getLabels().then(setLabels).catch(() => setError('Could not load labels.'));
    return () => listener.remove();
  }, []);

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
      const rows = await getNotes(filter, search, notes.length);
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
  const animateHover = useCallback((uuid: string, x: number, y: number) => {
    hover(uuid, x, y, !reducedMotion);
  }, [hover, reducedMotion]);
  const onTrash = useCallback(async (uuid: string, operation: 'trash' | 'restore' | 'erase') => {
    if (operation === 'erase') { setErase(uuid); return; }
    try { await setNoteTrashed(uuid, operation === 'trash'); await refresh(); }
    catch { setError('Could not update trash. Try again.'); }
  }, [refresh]);
  const drawer = <NavigationDrawer visible={menu} overlay={overlayDrawer} section={section} labels={labels} onClose={() => setMenu(false)}
    onAddLabel={() => { setLabelName(''); setLabelError(''); setAddingLabel(true); }}
    onSelect={(destination) => {
      if (destination === 'settings') { setMenu(false); router.push('/settings'); }
      else { setSection(destination); if (overlayDrawer) setMenu(false); }
    }} />;

  return (
     <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={styles.screen}>
       {overlayDrawer && menu && <>
         <StatusBar style="light" />
         <View pointerEvents="none" style={[styles.systemEdge, { top: 0, height: insets.top, backgroundColor: theme.colors.backdrop }]} />
         <View pointerEvents="none" style={[styles.systemEdge, { bottom: 0, height: insets.bottom, backgroundColor: theme.colors.backdrop }]} />
       </>}
      <View style={styles.workspace}>
       {!overlayDrawer && drawer}
       <View style={styles.main} importantForAccessibility={overlayDrawer && menu ? 'no-hide-descendants' : 'auto'}>
      <Appbar.Header statusBarHeight={0}>
         <Appbar.Action icon="menu" accessibilityLabel={menu ? t('closeMenu') : t('openMenu')}
          accessibilityState={{ expanded: menu }} onPress={() => { setAdding(false); setMenu(!menu); }} />
          <Searchbar placeholder={t('search')} accessibilityLabel={t('search')} value={query} onChangeText={setQuery}
           style={{ flex: 1, height: 48 }} inputStyle={{ minHeight: 48 }} icon="magnify" />
          <AccountMenu />
      </Appbar.Header>
      <View style={{ padding: theme.spacing[4], gap: theme.spacing[3] }}>
          {hostedWeb() && cloud.signedIn && <Text variant="labelSmall" accessibilityLiveRegion="polite">
            {t(cloud.error ? 'syncError' : cloud.busy || !cloud.lastSyncedAt ? 'syncing' : 'synced')}{cloud.error ? ` · ${cloud.error}` : ''}
          </Text>}
          {cloud.client.canShare && section === 'notes' && <Button icon="account-multiple-outline"
            style={{ alignSelf: 'flex-start' }} onPress={() => router.push('./shared')}>{t('shared')}</Button>}
          {section === 'archive' && <Text variant="titleMedium">{t('archive')}</Text>}
         {section === 'trash' && <Text variant="titleMedium">Trash · Notes are deleted after 30 days</Text>}
         {labelId && <Text variant="titleMedium">{labels.find((label) => label.id === labelId)?.name}</Text>}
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
           data={displayNotes} keyExtractor={(note) => note.uuid}
          numColumns={grid.columns}
           masonry
           optimizeItemArrangement={false}
          scrollEnabled={!dragging}
          alwaysBounceVertical
          maintainVisibleContentPosition={{ disabled: true }}
          contentContainerStyle={{ padding: theme.spacing[2], paddingBottom: 100 }}
          onScroll={layoutChanged}
          extraData={cardDisplay}
           renderItem={({ item }) => <NoteCard note={item} label={item.labelId ? labelsById.get(item.labelId) : undefined}
             width={grid.cardWidth} onOpen={openNote} onFlag={changeFlag} onMove={reorder}
             onDrop={drop} onHover={animateHover} onCancel={cancel} onRegister={register} reducedMotion={reducedMotion}
             canMove={canMove} onTrash={onTrash}
            insertAt={preview?.target === item.uuid ? (preview.after ? 'bottom' : 'top') : undefined} />}
          ListEmptyComponent={<Text variant="bodyLarge">
             {search || labelId ? 'No matching notes.' : section === 'trash' ? 'Trash is empty.' :
               section === 'archive' ? 'No archived notes.' : 'A little space for your thoughts. Create your first note.'}
          </Text>}
          ListFooterComponent={hasMore ? <Button onPress={() => void loadMore()}>Load more</Button> : null}
          keyboardShouldPersistTaps="handled"
        />
      )}
      </View>
       {section !== 'trash' && <View style={{ position: 'absolute', right: theme.spacing[4] + insets.right, bottom: theme.spacing[4] + insets.bottom }}>
         <AddNoteActions expanded={adding} onToggle={() => setAdding(!adding)} onAdd={(kind) => {
           setAdding(false);
           router.push({ pathname: '/note', params: { kind, ...(labelId ? { labelId } : {}) } });
         }} />
       </View>}
       </View>
       {overlayDrawer && menu && <Pressable accessibilityLabel="Close navigation menu" accessibilityRole="button"
         onPress={() => setMenu(false)} style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.backdrop, zIndex: 1 }]} />}
       {overlayDrawer && <View pointerEvents={menu ? 'auto' : 'none'} style={[styles.overlay, { width: Math.min(320, width * 0.8) }]}>
         {drawer}
       </View>}
       </View>
       <Portal>
         <Dialog visible={addingLabel} dismissable={!savingLabel} onDismiss={() => setAddingLabel(false)}>
           <Dialog.Title>New label</Dialog.Title>
           <Dialog.Content>
             <TextInput label="Name" value={labelName} onChangeText={setLabelName} maxLength={80} />
             <TextInput label="Color (#RRGGBB)" value={labelColor} onChangeText={setLabelColor} maxLength={7} autoCapitalize="none" />
             {!!labelError && <Text accessibilityLiveRegion="polite">{labelError}</Text>}
           </Dialog.Content>
           <Dialog.Actions>
             <Button disabled={savingLabel} onPress={() => setAddingLabel(false)}>Cancel</Button>
             <Button disabled={savingLabel} onPress={async () => {
               setSavingLabel(true);
               try { await createLabel(labelName, labelColor); setLabels(await getLabels()); setAddingLabel(false); }
               catch { setLabelError('Enter a name and a color such as #638645.'); }
               finally { setSavingLabel(false); }
             }}>Add label</Button>
           </Dialog.Actions>
         </Dialog>
         <Dialog visible={erase !== null} onDismiss={() => setErase(null)}>
           <Dialog.Title>Delete permanently?</Dialog.Title>
           <Dialog.Content><Text>You can’t restore this note after deleting it.</Text></Dialog.Content>
           <Dialog.Actions>
             <Button onPress={() => setErase(null)}>Cancel</Button>
             <Button onPress={async () => {
               if (!erase) return;
               setErase(null);
               try { await eraseTrashedNote(erase); await refresh(); }
               catch { setError('Could not delete the note. Try again.'); }
             }}>Delete permanently</Button>
           </Dialog.Actions>
         </Dialog>
       </Portal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  workspace: { flex: 1, flexDirection: 'row', overflow: 'hidden' },
  main: { flex: 1, minWidth: 0, overflow: 'hidden' },
  grid: { flex: 1 },
  overlay: { position: 'absolute', top: 0, bottom: 0, left: 0, zIndex: 2 },
  systemEdge: { position: 'absolute', left: 0, right: 0, zIndex: 1 },
});
