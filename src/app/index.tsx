import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Keyboard, LayoutAnimation, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { router, useNavigation } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Appbar, Button, Card, Dialog, List, Portal, Searchbar, SegmentedButtons, Text } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AutoDismissTextInput } from '../components/auto-dismiss-text-input';
import { NoteCard } from '../components/note-card';
import { DisplayModeToggle } from '../components/display-mode-toggle';
import { ProjectView } from '../components/project-view';
import { NotebookView } from '../components/notebook-view';
import { NavigationDrawer, type NoteSection } from '../components/navigation-drawer';
import { useNoteDropPreview } from '../components/use-note-drop-preview';
import { useReducedMotion } from '../components/use-reduced-motion';
import { eraseTrashedNote, eraseTrashedNotes, getNotes, moveNote, purgeExpiredTrash, setNoteFlag, setNotesFlag, setNotesTrashed, setNoteTrashed } from '../database/notes';
import { createLabel, getLabels } from '../database/labels';
import { applyProjectDrop, archiveProject, createProject, eraseProject, getArchivedProjects, getProjects, getTrashedProjects, trashProject } from '../database/projects';
import { applyNotebookDrop, archiveNotebook, createNotebook, eraseNotebook, getArchivedNotebooks, getNotebooks, getTrashedNotebooks, trashNotebook } from '../database/notebooks';
import type { Project } from '../models/project';
import type { Notebook } from '../models/notebook';
import { NOTE_LIMITS, type Label, type NotePreview, type Workspace } from '../models/note';
import { useAppTheme } from '../theme';
import { planNoteMove } from '../services/note-order';
import { getNoteGridLayout } from '../services/note-grid';
import { getNoteDisplayMode, nextNoteDisplayMode } from '../services/note-display';
import { onNotesChanged } from '../services/note-events';
import { useCloud } from '../cloud/provider';
import { parseShares, readSharedNote, asEditorNote, type ShareEntry } from '../cloud/collaboration';
import { canvasPreview, emptyCanvas } from '../services/canvas-doc';
import { AddNoteActions } from '../components/add-note-actions';
import { QuickNoteComposer } from '../components/quick-note-composer';
import { AccountMenu } from '../components/account-menu';
import { useLanguage } from '../theme/language';
import { hostedWeb } from '../cloud/seed-login';
import { usePreferences } from '../theme/preferences';
import { drawerProgressFromDrag, shouldClaimDrawerSwipe, shouldSettleDrawerOpen } from '../services/drawer-swipe';

export default function NotesScreen() {
  const theme = useAppTheme();
  const { t } = useLanguage();
  const navigation = useNavigation();
  const reducedMotion = useReducedMotion();

  const { width } = useWindowDimensions();
  const overlayDrawer = Platform.OS === 'android' && width < 600;
  // Wide windows keep the workspace switch beside search; compact ones stack it below.
  const wide = width >= 600;
  const cloud = useCloud();
  const { preferences, displayModes, updateDisplayMode } = usePreferences();
  const showSharing = cloud.client.canShare && cloud.signedIn;
  const [inviteRows, setInviteRows] = useState<ShareEntry[]>([]);
  const invites = useMemo(() => showSharing ? inviteRows.filter((entry) => !entry.accepted) : [], [showSharing, inviteRows]);
  const sharedAccepted = useMemo(() => showSharing ? inviteRows.filter((entry) => entry.accepted) : [], [showSharing, inviteRows]);
  const [inviteBusy, setInviteBusy] = useState<string | null>(null);
  useEffect(() => {
    if (!showSharing) return;
    let active = true;
    const load = async () => {
      try {
        const rows = parseShares(await cloud.client.collaborate('inbox'));
        if (active) setInviteRows(rows);
      } catch { /* ignore - invitations refresh on next open */ }
    };
    void load();
    const timer = setInterval(() => { void load(); }, 12_000);
    return () => { active = false; clearInterval(timer); };
  }, [cloud.client, showSharing]);
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState(false);
  const drawerWidthPx = Math.min(320, width * 0.8);
  const [drawerProgress] = useState(() => new Animated.Value(0));
  const menuRef = useRef(menu);
  useEffect(() => { menuRef.current = menu; }, [menu]);
  const drawerDragRef = useRef({ active: false, start: 0 });
  const drawerProgressValue = useRef(0);
  useEffect(() => {
    const id = drawerProgress.addListener(({ value }) => { drawerProgressValue.current = value; });
    return () => drawerProgress.removeListener(id);
  }, [drawerProgress]);

  const animateDrawer = useCallback((open: boolean, velocity = 0) => {
    menuRef.current = open;
    setMenu(open);
    if (reducedMotion) {
      drawerProgress.setValue(open ? drawerWidthPx : 0);
      return;
    }
    Animated.spring(drawerProgress, {
      toValue: open ? drawerWidthPx : 0,
      useNativeDriver: false,
      velocity,
      bounciness: 0,
      speed: 20,
      overshootClamping: true,
    }).start(({ finished }) => { if (finished && !open) setMenu(false); });
  }, [drawerProgress, drawerWidthPx, reducedMotion]);

  // Keep progress in sync when drawer width changes (e.g. rotation) while not dragging.
  useEffect(() => {
    if (drawerDragRef.current.active) return;
    drawerProgress.stopAnimation();
    drawerProgress.setValue(menuRef.current ? drawerWidthPx : 0);
  }, [drawerWidthPx, drawerProgress]);

  const [adding, setAdding] = useState(false);
  const moving = useRef(false);
  const [search, setSearch] = useState('');
  const [section, setSection] = useState<NoteSection>('notes');
  const [workspaceChoice, setWorkspaceChoice] = useState<Workspace | null>(null);
  const workspace = workspaceChoice ?? preferences.defaultWorkspace;
  const setWorkspace = setWorkspaceChoice;
  const [labels, setLabels] = useState<Label[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [archivedProjects, setArchivedProjects] = useState<Project[]>([]);
  const [trashedProjects, setTrashedProjects] = useState<Project[]>([]);
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [archivedNotebooks, setArchivedNotebooks] = useState<Notebook[]>([]);
  const [trashedNotebooks, setTrashedNotebooks] = useState<Notebook[]>([]);
  const [addingLabel, setAddingLabel] = useState(false);
  const [labelName, setLabelName] = useState('');
  const [labelColor, setLabelColor] = useState('#638645');
  const [labelError, setLabelError] = useState('');
  const [savingLabel, setSavingLabel] = useState(false);
  const [addingProject, setAddingProject] = useState(false);
  const [projectName, setProjectName] = useState('');
  const [projectError, setProjectError] = useState('');
  const [addingNotebook, setAddingNotebook] = useState(false);
  const [notebookName, setNotebookName] = useState('');
  const [notebookError, setNotebookError] = useState('');
  const [erase, setErase] = useState<string | null>(null);
  const [projectToErase, setProjectToErase] = useState<Project | null>(null);
  const [notebookToErase, setNotebookToErase] = useState<Notebook | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkErase, setBulkErase] = useState(false);
  const labelId = section.startsWith('label:') ? section.slice(6) : null;
  const projectId = section.startsWith('project:') ? section.slice(8) : null;
  const notebookId = section.startsWith('notebook:') ? section.slice(9) : null;
  const filter = useMemo(() => labelId ? { labelId } : section === 'trash' ? 'trash' : section === 'archive' ? true : { workspace }, [labelId, section, workspace]);
  const canMove = section === 'notes' || section === 'archive';
  const [notes, setNotes] = useState<NotePreview[]>([]);
  const [sharedNotes, setSharedNotes] = useState<NotePreview[]>([]);
  const { gridRef, register, hover, layoutChanged, cancel, release, preview, dragging, dragId, dragShift } = useNoteDropPreview(notes);

  // Android edge swipe uses the View responder directly: children still get first refusal.
  const edgeStartRef = useRef<{ x: number; y: number; lastX: number; lastTime: number } | null>(null);
  const startEdgeSwipe = useCallback((event: GestureResponderEvent) => {
    if (Platform.OS !== 'android' || dragging) return false;
    const { pageX, pageY, timestamp } = event.nativeEvent;
    edgeStartRef.current = { x: pageX, y: pageY, lastX: pageX, lastTime: timestamp };
    return false;
  }, [dragging]);
  const claimEdgeSwipe = useCallback((event: GestureResponderEvent) => {
    const start = edgeStartRef.current;
    if (Platform.OS !== 'android' || !start || dragging) return false;
    const dx = event.nativeEvent.pageX - start.x;
    const dy = event.nativeEvent.pageY - start.y;
    if (!shouldClaimDrawerSwipe(menuRef.current, dx, dy)) return false;
    // Mount immediately so the sidebar follows the finger during the opening drag.
    if (!menuRef.current && dx > 0) { menuRef.current = true; setMenu(true); }
    return true;
  }, [dragging]);
  const moveEdgeSwipe = useCallback((event: GestureResponderEvent) => {
    const start = edgeStartRef.current;
    if (!start) return;
    const dx = event.nativeEvent.pageX - start.x;
    drawerProgress.setValue(drawerProgressFromDrag(drawerDragRef.current.start, dx, drawerWidthPx));
    start.lastX = event.nativeEvent.pageX;
    start.lastTime = event.nativeEvent.timestamp;
  }, [drawerProgress, drawerWidthPx]);
  const finishEdgeSwipe = useCallback((event: GestureResponderEvent) => {
    const start = edgeStartRef.current;
    edgeStartRef.current = null;
    drawerDragRef.current.active = false;
    if (!start) return;
    const value = drawerProgressFromDrag(drawerDragRef.current.start, event.nativeEvent.pageX - start.x, drawerWidthPx);
    const velocity = (event.nativeEvent.pageX - start.lastX) / Math.max(1, event.nativeEvent.timestamp - start.lastTime);
    animateDrawer(shouldSettleDrawerOpen(value, drawerWidthPx, velocity), velocity * 1000);
  }, [animateDrawer, drawerWidthPx]);
  const cancelEdgeSwipe = useCallback(() => {
    edgeStartRef.current = null;
    drawerDragRef.current.active = false;
    animateDrawer(menuRef.current, 0);
  }, [animateDrawer]);
  const beginEdgeSwipe = useCallback(() => {
    drawerDragRef.current.active = true;
    drawerDragRef.current.start = drawerProgressValue.current;
    drawerProgress.stopAnimation();
  }, [drawerProgress]);
  const androidResponder = Platform.OS === 'android' ? {
    onStartShouldSetResponder: startEdgeSwipe,
    onStartShouldSetResponderCapture: () => false,
    onMoveShouldSetResponder: claimEdgeSwipe,
    // Capture horizontal drawer swipes before children (e.g. note cards) claim the responder.
    onMoveShouldSetResponderCapture: claimEdgeSwipe,
    onResponderGrant: beginEdgeSwipe,
    onResponderMove: moveEdgeSwipe,
    onResponderRelease: finishEdgeSwipe,
    onResponderTerminate: cancelEdgeSwipe,
    // Allow takeover only while we're not actively dragging; active drags keep control.
    onResponderTerminationRequest: () => !drawerDragRef.current.active,
  } : {};
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const request = useRef(0);
  const paging = useRef(false);
  const [gridWidth, setGridWidth] = useState(0);
  const displayMode = getNoteDisplayMode(displayModes, section);
  const grid = getNoteGridLayout(gridWidth, theme.spacing[2], theme.spacing[1], displayMode);
  const labelsById = useMemo(() => new Map(labels.map((label) => [label.id, label])), [labels]);
  const selectionMode = selectedIds.length > 0;
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const cardDisplay = useMemo(() => ({ width: grid.cardWidth, preview, reducedMotion, labelsById, displayMode, dragId, dragShift, selectionMode, selectedIds }),
    [grid.cardWidth, preview, reducedMotion, labelsById, displayMode, dragId, dragShift, selectionMode, selectedIds]);
  const mergedNotes = useMemo(() => {
    if (section !== 'notes') return notes;
    const needle = search.trim().toLowerCase();
    const filteredShared = needle
      ? sharedNotes.filter((note) => (note.title || '').toLowerCase().includes(needle) || note.preview.toLowerCase().includes(needle))
      : sharedNotes;
    return [...filteredShared, ...notes];
  }, [notes, sharedNotes, search, section]);
  const displayNotes = preview && dragId ? planNoteMove(mergedNotes, dragId, preview.direction)?.notes ?? mergedNotes : mergedNotes;

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query), 200);
    return () => clearTimeout(timer);
  }, [query]);

  const selectionKey = `${section}\0${search}`;
  const [prevSelectionKey, setPrevSelectionKey] = useState(selectionKey);
  if (selectionKey !== prevSelectionKey) {
    setPrevSelectionKey(selectionKey);
    setSelectedIds([]);
  }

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

  const refreshMeta = useCallback(() => Promise.all([
    getLabels(), getProjects(), getArchivedProjects(), getTrashedProjects(),
    getNotebooks(), getArchivedNotebooks(), getTrashedNotebooks(),
  ]).then(([nextLabels, nextProjects, nextArchived, nextTrashed, nextNotebooks, nextArchivedNotebooks, nextTrashedNotebooks]) => {
    setLabels(nextLabels);
    setProjects(nextProjects);
    setArchivedProjects(nextArchived);
    setTrashedProjects(nextTrashed);
    setNotebooks(nextNotebooks);
    setArchivedNotebooks(nextArchivedNotebooks);
    setTrashedNotebooks(nextTrashedNotebooks);
  }), []);

  useEffect(() => {
    const purge = () => { void purgeExpiredTrash().catch(() => setError('Could not clear expired trash.')); };
    purge();
    const listener = AppState.addEventListener('change', (state) => { if (state === 'active') purge(); });
    void refreshMeta().catch(() => setError('Could not load labels or projects.'));
    return () => listener.remove();
  }, [refreshMeta]);

  // The feed also mounts underneath a directly opened web editor.
  useEffect(() => {
    void refresh();
    const unsubscribe = navigation.addListener('focus', () => { void refresh(); });
    return () => { unsubscribe(); request.current += 1; };
  }, [navigation, refresh]);

  useEffect(() => onNotesChanged((source) => {
    void refreshMeta().catch(() => undefined);
    if (source === 'cloud') void refresh();
  }), [refresh, refreshMeta]);

  useEffect(() => {
    if (!showSharing || section !== 'notes') return;
    let active = true;
    void (async () => {
      const rows = await Promise.all(sharedAccepted.map(async (entry) => {
        try {
          const shared = await readSharedNote(cloud.client, entry.id);
          const note = asEditorNote(shared.record.note);
          const preview = note.kind === 'checklist'
            ? note.items.slice(0, NOTE_LIMITS.preview).map((item) => `${item.indented ? '  ' : ''}${item.done ? '☑' : '☐'} ${item.text}`).join('\n').slice(0, NOTE_LIMITS.preview)
            : note.kind === 'canvas' ? canvasPreview(note.canvas ?? emptyCanvas()) : note.body.slice(0, NOTE_LIMITS.preview);
          return { ...note, preview, sharedId: entry.id, sharedRole: shared.role } as NotePreview;
        } catch { return null; }
      }));
      if (active) setSharedNotes(rows.filter((row): row is NotePreview => !!row));
    })();
    return () => { active = false; };
  }, [cloud.client, showSharing, sharedAccepted, section]);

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
    const shared = mergedNotes.find((note) => note.uuid === uuid && note.sharedId);
    if (shared?.sharedId) { router.push({ pathname: '/note', params: { shared: shared.sharedId } }); return; }
    router.push({ pathname: '/note', params: { uuid } });
  }, [mergedNotes]);

  const cycleDisplayMode = useCallback(() => {
    void updateDisplayMode(section, nextNoteDisplayMode(displayMode))
      .catch(() => setError('Could not save the display mode. Try again.'));
  }, [section, displayMode, updateDisplayMode]);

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

  const toggleSelect = useCallback((uuid: string) => {
    setSelectedIds((prev) => prev.includes(uuid) ? prev.filter((id) => id !== uuid) : [...prev, uuid]);
  }, []);
  const clearSelection = useCallback(() => setSelectedIds([]), []);

  const bulkPin = useCallback(async () => {
    const ids = selectedIds.filter((id) => !sharedNotes.some((note) => note.uuid === id));
    if (!ids.length) { clearSelection(); return; }
    try { await setNotesFlag(ids, 'pinned', true); clearSelection(); await refresh(); }
    catch { setError('Could not update the notes. Please try again.'); }
  }, [selectedIds, sharedNotes, clearSelection, refresh]);
  const bulkArchive = useCallback(async () => {
    const ids = selectedIds.filter((id) => !sharedNotes.some((note) => note.uuid === id));
    if (!ids.length) { clearSelection(); return; }
    try { await setNotesFlag(ids, 'archived', section !== 'archive'); clearSelection(); await refresh(); }
    catch { setError('Could not update the notes. Please try again.'); }
  }, [selectedIds, sharedNotes, section, clearSelection, refresh]);
  const bulkDelete = useCallback(async () => {
    const ids = selectedIds.filter((id) => !sharedNotes.some((note) => note.uuid === id));
    if (!ids.length) { clearSelection(); return; }
    if (section === 'trash') { setBulkErase(true); return; }
    try { await setNotesTrashed(ids, true); clearSelection(); await refresh(); }
    catch { setError('Could not update trash. Try again.'); }
  }, [selectedIds, sharedNotes, section, clearSelection, refresh]);

  const openProject = useCallback((id: string) => {
    setSection(`project:${id}`);
    if (overlayDrawer) setMenu(false);
  }, [overlayDrawer]);
  const restoreProject = useCallback((id: string) => {
    void archiveProject(id, false).then(refreshMeta).catch(() => setError('Could not restore the project. Try again.'));
  }, [refreshMeta]);
  const deleteProject = useCallback((project: Project) => setProjectToErase(project), []);
  const openNotebook = useCallback((id: string) => {
    setSection(`notebook:${id}`);
    if (overlayDrawer) setMenu(false);
  }, [overlayDrawer]);
  const restoreNotebook = useCallback((id: string) => {
    void archiveNotebook(id, false).then(refreshMeta).catch(() => setError('Could not restore the notebook. Try again.'));
  }, [refreshMeta]);
  const deleteNotebook = useCallback((notebook: Notebook) => setNotebookToErase(notebook), []);
  const closeDrawer = useCallback(() => {
    animateDrawer(false);
  }, [animateDrawer]);

  const openDrawer = useCallback(() => {
    animateDrawer(true);
  }, [animateDrawer]);

  const drawer = <NavigationDrawer visible={menu} overlay={overlayDrawer} section={section} labels={labels} projects={projects} notebooks={notebooks} onClose={closeDrawer}
    progress={drawerProgress} drawerWidthPx={drawerWidthPx}
    onAddLabel={() => { setLabelName(''); setLabelError(''); setAddingLabel(true); }}
    onAddProject={() => { setProjectName(''); setProjectError(''); setAddingProject(true); }}
    onOpenProject={openProject}
    onDropProject={(id, targetId, placement) => {
      void applyProjectDrop(id, targetId, placement)
        .then(refreshMeta)
        .catch((e) => setError(e instanceof Error ? e.message : 'Could not move project.'));
    }}
    onAddNotebook={() => { setNotebookName(''); setNotebookError(''); setAddingNotebook(true); }}
    onOpenNotebook={openNotebook}
    onDropNotebook={(id, targetId, placement) => {
      void applyNotebookDrop(id, targetId, placement)
        .then(refreshMeta)
        .catch((e) => setError(e instanceof Error ? e.message : 'Could not move notebook.'));
    }}
    onSelect={(destination) => {
      if (destination === 'settings') { closeDrawer(); router.push('/settings'); }
      else { setSection(destination); if (overlayDrawer) closeDrawer(); }
    }} />;

  const drawerScrimOpacity = drawerWidthPx > 0 ? drawerProgress.interpolate({
    inputRange: [0, drawerWidthPx],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  }) : 0;

  return (
    <View style={styles.screen} {...androidResponder}>
      <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={styles.screen}>
      <View style={styles.workspace}>
       {!overlayDrawer && drawer}
       <View style={styles.main} importantForAccessibility={overlayDrawer && menu ? 'no-hide-descendants' : 'auto'}>
      <Appbar.Header statusBarHeight={0} style={selectionMode ? { backgroundColor: theme.colors.secondaryContainer } : undefined}>
         {selectionMode ? <>
           <Appbar.Action icon="close" accessibilityLabel="Clear selection" onPress={clearSelection} />
           <Appbar.Content title={`${selectedIds.length} selected`} />
           <Appbar.Action icon="pin-outline" accessibilityLabel="Pin selected notes" onPress={() => void bulkPin()} />
           <Appbar.Action icon={section === 'archive' ? 'archive-arrow-up-outline' : 'archive-outline'} accessibilityLabel={section === 'archive' ? 'Unarchive selected notes' : 'Archive selected notes'} onPress={() => void bulkArchive()} />
           <Appbar.Action icon="delete-outline" accessibilityLabel={section === 'trash' ? 'Delete selected notes permanently' : 'Move selected notes to trash'} onPress={() => void bulkDelete()} />
         </> : <>
           <Appbar.Action icon="menu" accessibilityLabel={menu ? t('closeMenu') : t('openMenu')}
            accessibilityState={{ expanded: menu }} onPress={() => { setAdding(false); if (menu) closeDrawer(); else openDrawer(); }} />
            <Searchbar placeholder={t('search')} accessibilityLabel={t('search')} value={query} onChangeText={setQuery}
              style={{ flex: 1, minWidth: 0, height: 48, backgroundColor: 'transparent' }} inputStyle={{ minHeight: 48 }}
              icon="magnify" elevation={0} />
            <DisplayModeToggle mode={displayMode} onPress={cycleDisplayMode} />
            {section === 'notes' && wide && <SegmentedButtons value={workspace} onValueChange={(v) => setWorkspace(v as Workspace)}
              density="small" style={{ flexShrink: 0, marginHorizontal: theme.spacing[2], minWidth: 220 }}
              buttons={[
                { value: 'personal', label: t('personal'), style: { minWidth: 104 } },
                { value: 'work', label: t('work'), style: { minWidth: 84 } },
              ]} />}
            <AccountMenu />
         </>}
      </Appbar.Header>
      {notebookId ? <NotebookView notebookId={notebookId} search={search} displayMode={displayMode} onClose={() => setSection('notes')} onChanged={refreshMeta} />
      : projectId ? <ProjectView projectId={projectId} search={search} displayMode={displayMode} onClose={() => setSection('notes')} onChanged={refreshMeta} /> : <>
      <View style={{ paddingHorizontal: theme.spacing[4], paddingTop: theme.spacing[3], paddingBottom: theme.spacing[3], gap: theme.spacing[3] }}>
          {hostedWeb() && cloud.signedIn && <Text variant="labelSmall" accessibilityLiveRegion="polite">
            {t(cloud.offline ? 'offline' : cloud.error ? 'syncError' : cloud.busy || !cloud.lastSyncedAt ? 'syncing' : 'synced')}
            {!cloud.offline && cloud.error ? ` · ${cloud.error}` : ''}
          </Text>}
          <Portal>
            <Dialog visible={section === 'notes' && invites.length > 0} dismissable={false}>
              <Dialog.Title>Shared note invitation</Dialog.Title>
              <Dialog.ScrollArea style={{ maxHeight: 320 }}>
                <ScrollView>
                  {invites.map((entry) => <View key={entry.id} style={{ gap: 4, paddingVertical: 8 }}>
                    <Text variant="bodyMedium">{entry.title || 'Untitled note'}</Text>
                    <Text variant="bodySmall">{entry.email} · {entry.role === 'viewer' ? 'Viewer' : 'Editor'}</Text>
                    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                      <Button mode="contained" compact disabled={inviteBusy === entry.id} onPress={() => {
                        setInviteBusy(entry.id);
                        void (async () => {
                          try {
                            await cloud.client.collaborate('accept', { id: entry.id });
                            setInviteRows((prev) => prev.filter((item) => item.id !== entry.id));
                            setInviteRows((prev) => prev.map((item) => item.id === entry.id ? { ...item, accepted: true } : item));
                            await refresh();
                          } catch { setError('Could not accept the invitation.'); }
                          finally { setInviteBusy(null); }
                        })();
                      }}>Accept</Button>
                      <Button compact disabled={inviteBusy === entry.id} onPress={() => {
                        setInviteBusy(entry.id);
                        void (async () => {
                          try {
                            await cloud.client.collaborate('leave', { id: entry.id });
                            setInviteRows((prev) => prev.filter((item) => item.id !== entry.id));
                          } catch { setError('Could not decline the invitation.'); }
                          finally { setInviteBusy(null); }
                        })();
                      }}>Reject</Button>
                    </View>
                  </View>)}
                </ScrollView>
              </Dialog.ScrollArea>
            </Dialog>
          </Portal>
          {section === 'notes' && <QuickNoteComposer workspace={workspace} labelId={labelId} onCreated={() => { void refresh(); }} onError={setError} />}

          {section === 'notes' && !wide && <View style={{ alignSelf: 'stretch', paddingVertical: theme.spacing[1] }}>
            <SegmentedButtons value={workspace} onValueChange={(v) => setWorkspace(v as Workspace)}
              density="small"
              buttons={[
                { value: 'personal', label: t('personal') },
                { value: 'work', label: t('work') },
              ]} />
          </View>}
          {section === 'archive' && <Text variant="titleMedium">{t('archive')}</Text>}
         {section === 'trash' && <Text variant="titleMedium">Trash · Notes are deleted after 30 days</Text>}
         {labelId && <Text variant="titleMedium">{labels.find((label) => label.id === labelId)?.name}</Text>}
        {error && <View accessibilityLiveRegion="polite">
          <Text style={{ color: theme.colors.error }}>{error}</Text>
          <Button onPress={() => void refresh()}>Retry</Button>
        </View>}
      </View>
      {(section === 'archive' && archivedProjects.some((project) => !project.parentId)) && <View style={{ paddingHorizontal: theme.spacing[4], paddingBottom: theme.spacing[2], gap: theme.spacing[2] }}>
        {archivedProjects.filter((project) => !project.parentId).map((project) => <Card key={project.id} mode="outlined"
          onPress={() => openProject(project.id)} accessibilityLabel={`Archived project ${project.name}`}>
          <Card.Title title={project.name || 'Untitled project'} titleVariant="titleMedium"
            subtitle="Archived project" left={(props) => <List.Icon {...props} icon="folder-outline" />}
            right={() => <Button compact onPress={() => restoreProject(project.id)}>Unarchive</Button>} />
        </Card>)}
      </View>}
      {(section === 'trash' && trashedProjects.some((project) => !project.parentId)) && <View style={{ paddingHorizontal: theme.spacing[4], paddingBottom: theme.spacing[2], gap: theme.spacing[2] }}>
        {trashedProjects.filter((project) => !project.parentId).map((project) => <Card key={project.id} mode="outlined"
          accessibilityLabel={`Deleted project ${project.name}`}>
          <Card.Title title={project.name || 'Untitled project'} titleVariant="titleMedium"
            subtitle="Project · deleted" left={(props) => <List.Icon {...props} icon="folder-outline" />}
            right={() => <View style={{ flexDirection: 'row' }}>
              <Button compact onPress={() => { void trashProject(project.id, false).then(refreshMeta).catch(() => setError('Could not restore the project.')); }}>Restore</Button>
              <Button compact textColor={theme.colors.error} onPress={() => deleteProject(project)}>Delete permanently</Button>
            </View>} />
        </Card>)}
      </View>}
      {(section === 'archive' && archivedNotebooks.some((notebook) => !notebook.parentId)) && <View style={{ paddingHorizontal: theme.spacing[4], paddingBottom: theme.spacing[2], gap: theme.spacing[2] }}>
        {archivedNotebooks.filter((notebook) => !notebook.parentId).map((notebook) => <Card key={notebook.id} mode="outlined"
          onPress={() => openNotebook(notebook.id)} accessibilityLabel={`Archived notebook ${notebook.name}`}>
          <Card.Title title={notebook.name || 'Untitled notebook'} titleVariant="titleMedium"
            subtitle="Archived notebook" left={(props) => <List.Icon {...props} icon="notebook-outline" />}
            right={() => <Button compact onPress={() => restoreNotebook(notebook.id)}>Unarchive</Button>} />
        </Card>)}
      </View>}
      {(section === 'trash' && trashedNotebooks.some((notebook) => !notebook.parentId)) && <View style={{ paddingHorizontal: theme.spacing[4], paddingBottom: theme.spacing[2], gap: theme.spacing[2] }}>
        {trashedNotebooks.filter((notebook) => !notebook.parentId).map((notebook) => <Card key={notebook.id} mode="outlined"
          accessibilityLabel={`Deleted notebook ${notebook.name}`}>
          <Card.Title title={notebook.name || 'Untitled notebook'} titleVariant="titleMedium"
            subtitle="Notebook · deleted" left={(props) => <List.Icon {...props} icon="notebook-outline" />}
            right={() => <View style={{ flexDirection: 'row' }}>
              <Button compact onPress={() => { void trashNotebook(notebook.id, false).then(refreshMeta).catch(() => setError('Could not restore the notebook.')); }}>Restore</Button>
              <Button compact textColor={theme.colors.error} onPress={() => deleteNotebook(notebook)}>Delete permanently</Button>
            </View>} />
        </Card>)}
      </View>}
      <View ref={gridRef} style={styles.grid} onLayout={(event) => {
        setGridWidth(event.nativeEvent.layout.width);
        layoutChanged();
      }}>
      {loading ? <ActivityIndicator accessibilityLabel="Loading notes" /> : gridWidth > 0 && (
        <FlashList
           data={displayNotes} keyExtractor={(note) => note.uuid}
          numColumns={grid.columns}
           masonry={grid.masonry}
           optimizeItemArrangement={false}
          scrollEnabled={!dragging}
          alwaysBounceVertical
          maintainVisibleContentPosition={{ disabled: true }}
          contentContainerStyle={{ padding: theme.spacing[2], paddingBottom: 100 }}
          onScroll={layoutChanged}
          extraData={cardDisplay}
           renderItem={({ item }) => {
             const shared = !!item.sharedId;
             return <NoteCard note={item} label={item.labelId ? labelsById.get(item.labelId) : undefined}
             width={grid.cardWidth} displayMode={displayMode} onOpen={openNote} onFlag={changeFlag} onMove={reorder}
             onDrop={drop} onHover={animateHover} onCancel={cancel} onRegister={register} reducedMotion={reducedMotion}
             canMove={canMove && !shared} onTrash={onTrash}
            insertAt={!shared && preview?.target === item.uuid ? (preview.after ? 'bottom' : 'top') : undefined}
            dragShift={!shared && item.uuid === dragId ? dragShift : undefined}
            selected={selectedSet.has(item.uuid)} selectionMode={selectionMode && !shared} onSelectToggle={shared ? undefined : toggleSelect} />;
           }}
          ListEmptyComponent={<Text variant="bodyLarge">
             {search || labelId ? 'No matching notes.' : section === 'trash' ? 'Trash is empty.' :
               section === 'archive' ? 'No archived notes.' : 'A little space for your thoughts. Create your first note.'}
          </Text>}
          ListFooterComponent={hasMore ? <Button onPress={() => void loadMore()}>Load more</Button> : null}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        />
      )}
      </View>
       {Platform.OS !== 'web' && section !== 'trash' && <AddNoteActions expanded={adding} onToggle={() => setAdding(!adding)} onAdd={(kind) => {
         setAdding(false);
         router.push({ pathname: '/note', params: { kind, workspace, ...(labelId ? { labelId } : {}) } });
       }} />}
       </>}
       </View>
       </View>
      </SafeAreaView>
      {overlayDrawer && <Animated.View pointerEvents={menu ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, { zIndex: 10, opacity: drawerScrimOpacity }]}
        {...androidResponder}>
        <StatusBar style={menu ? 'light' : undefined} />
        <Pressable accessibilityLabel="Close navigation menu" accessibilityRole="button"
          onPress={closeDrawer} style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.backdrop }]} />
      </Animated.View>}
      {overlayDrawer && <View pointerEvents={menu ? 'auto' : 'none'} style={[styles.overlay, { width: drawerWidthPx, zIndex: 12 }]}
        {...androidResponder}>
        {drawer}
      </View>}
      <Portal>
         <Dialog visible={addingLabel} dismissable={!savingLabel} onDismiss={() => setAddingLabel(false)}>
           <Dialog.Title>New label</Dialog.Title>
           <Dialog.Content>
             <AutoDismissTextInput label="Name" value={labelName} onChangeText={setLabelName} maxLength={80} />
             <AutoDismissTextInput label="Color (#RRGGBB)" value={labelColor} onChangeText={setLabelColor} maxLength={7} autoCapitalize="none" />
             {!!labelError && <Text accessibilityLiveRegion="polite">{labelError}</Text>}
           </Dialog.Content>
           <Dialog.Actions>
             <Button disabled={savingLabel} onPress={() => setAddingLabel(false)}>Cancel</Button>
             <Button disabled={savingLabel} onPress={async () => {
               setSavingLabel(true);
               try {
                 Keyboard.dismiss();
                 await createLabel(labelName, labelColor);
                 setLabels(await getLabels());
                 setAddingLabel(false);
               }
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
         <Dialog visible={bulkErase} onDismiss={() => setBulkErase(false)}>
           <Dialog.Title>Delete permanently?</Dialog.Title>
           <Dialog.Content><Text>You can’t restore these notes after deleting them.</Text></Dialog.Content>
           <Dialog.Actions>
             <Button onPress={() => setBulkErase(false)}>Cancel</Button>
             <Button onPress={async () => {
               const ids = selectedIds;
               setBulkErase(false);
               clearSelection();
               try { await eraseTrashedNotes(ids); await refresh(); }
               catch { setError('Could not delete the notes. Try again.'); }
             }}>Delete permanently</Button>
           </Dialog.Actions>
         </Dialog>
         <Dialog visible={projectToErase !== null} onDismiss={() => setProjectToErase(null)}>
           <Dialog.Title>Delete project permanently?</Dialog.Title>
           <Dialog.Content><Text>This also permanently deletes its phases, requirements and notes. You can’t restore it after deleting.</Text></Dialog.Content>
           <Dialog.Actions>
             <Button onPress={() => setProjectToErase(null)}>Cancel</Button>
             <Button onPress={() => {
               const project = projectToErase;
               setProjectToErase(null);
               if (project) void eraseProject(project.id).then(refreshMeta).catch(() => setError('Could not delete the project. Try again.'));
             }}>Delete permanently</Button>
           </Dialog.Actions>
         </Dialog>
         <Dialog visible={notebookToErase !== null} onDismiss={() => setNotebookToErase(null)}>
           <Dialog.Title>Delete notebook permanently?</Dialog.Title>
           <Dialog.Content><Text>This also permanently deletes its sections and notes. You can’t restore it after deleting.</Text></Dialog.Content>
           <Dialog.Actions>
             <Button onPress={() => setNotebookToErase(null)}>Cancel</Button>
             <Button onPress={() => {
               const notebook = notebookToErase;
               setNotebookToErase(null);
               if (notebook) void eraseNotebook(notebook.id).then(refreshMeta).catch(() => setError('Could not delete the notebook. Try again.'));
             }}>Delete permanently</Button>
           </Dialog.Actions>
         </Dialog>
         <Dialog visible={addingProject} onDismiss={() => setAddingProject(false)}>
           <Dialog.Title>New project</Dialog.Title>
           <Dialog.Content>
             <AutoDismissTextInput label="Name" value={projectName} onChangeText={setProjectName} maxLength={120} />
             {!!projectError && <Text accessibilityLiveRegion="polite">{projectError}</Text>}
           </Dialog.Content>
           <Dialog.Actions>
             <Button onPress={() => setAddingProject(false)}>Cancel</Button>
             <Button onPress={async () => {
               try {
                 Keyboard.dismiss();
                 const id = await createProject(projectName);
                 await refreshMeta();
                 setAddingProject(false);
                 if (overlayDrawer) setMenu(false);
                 setSection(`project:${id}`);
               }
               catch (e) { setProjectError(e instanceof Error ? e.message : 'Could not create project.'); }
             }}>Create</Button>
           </Dialog.Actions>
         </Dialog>
         <Dialog visible={addingNotebook} onDismiss={() => setAddingNotebook(false)}>
           <Dialog.Title>New notebook</Dialog.Title>
           <Dialog.Content>
             <AutoDismissTextInput label="Name" value={notebookName} onChangeText={setNotebookName} maxLength={120} />
             {!!notebookError && <Text accessibilityLiveRegion="polite">{notebookError}</Text>}
           </Dialog.Content>
           <Dialog.Actions>
             <Button onPress={() => setAddingNotebook(false)}>Cancel</Button>
             <Button onPress={async () => {
               try {
                 Keyboard.dismiss();
                 const id = await createNotebook(notebookName);
                 await refreshMeta();
                 setAddingNotebook(false);
                 if (overlayDrawer) setMenu(false);
                 setSection(`notebook:${id}`);
               }
               catch (e) { setNotebookError(e instanceof Error ? e.message : 'Could not create notebook.'); }
             }}>Create</Button>
           </Dialog.Actions>
         </Dialog>
       </Portal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  workspace: { flex: 1, flexDirection: 'row', overflow: 'hidden' },
  main: { flex: 1, minWidth: 0, overflow: 'hidden' },
  grid: { flex: 1 },
  overlay: { position: 'absolute', top: 0, bottom: 0, left: 0 },
});
