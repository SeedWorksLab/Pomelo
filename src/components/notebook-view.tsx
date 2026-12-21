import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Keyboard, LayoutAnimation, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { router, useNavigation } from 'expo-router';
import {
  ActivityIndicator, Button, Card, Dialog, Divider, IconButton, List, Menu, Portal, Text,
} from 'react-native-paper';
import { AddNoteActions } from './add-note-actions';
import { QuickNoteComposer } from './quick-note-composer';
import { AutoDismissTextInput } from './auto-dismiss-text-input';
import { NoteCard } from './note-card';
import { NoteColorPicker } from './note-color-picker';
import { useNoteDropPreview } from './use-note-drop-preview';
import { useReducedMotion } from './use-reduced-motion';
import { useAppTheme } from '../theme';
import {
  archiveNotebook, createSection, DEFAULT_SECTION_COLOR, deleteSection, getNotebook,
  getSections, renameNotebook, trashNotebook, updateSection,
} from '../database/notebooks';
import { getNotes, moveNote, setNotesFlag, setNotesTrashed } from '../database/notes';
import { onNotesChanged } from '../services/note-events';
import { planNoteMove } from '../services/note-order';
import { getNoteGridLayout } from '../services/note-grid';
import type { Notebook, NotebookSection } from '../models/notebook';
import type { NoteDisplayMode, NotePreview } from '../models/note';

function confirmAction(title: string, message: string, confirmText: string, onConfirm: () => void) {
  if (Platform.OS === 'web') {
    // Defer so menu/overlay state settles before the blocking browser dialog.
    setTimeout(() => {
      const g = typeof globalThis !== 'undefined' ? (globalThis as any) : undefined;
      const confirmFn = g && typeof g.confirm === 'function' ? g.confirm.bind(g) : undefined;
      const confirmed = confirmFn ? confirmFn(`${title}\n\n${message}`) : false;
      if (confirmed) onConfirm();
    }, 50);
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: confirmText, style: 'destructive', onPress: onConfirm },
  ]);
}

interface NotebookData { notebook: Notebook; sections: NotebookSection[] }

interface Props {
  notebookId: string;
  search: string;
  displayMode: NoteDisplayMode;
  onClose: () => void;
  onChanged?: () => void;
}

const EMPTY_NOTES: NotePreview[] = [];
const ignoreFlag = () => undefined;
const ignoreTrash = () => undefined;

async function readNotebook(id: string): Promise<NotebookData | null> {
  const notebook = await getNotebook(id);
  if (!notebook) return null;
  return { notebook, sections: await getSections(id) };
}

function swatch(color: string, theme: ReturnType<typeof useAppTheme>) {
  return <View style={{ width: 24, height: 24, borderRadius: theme.radii.pill, backgroundColor: color,
    borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.outline }} />;
}

export function NotebookView({ notebookId, search, displayMode, onClose, onChanged }: Props) {
  const theme = useAppTheme();
  const navigation = useNavigation();

  const [data, setData] = useState<NotebookData | null>(null);
  const [missing, setMissing] = useState(false);
  const [revision, setRevision] = useState(0);
  const [sectionId, setSectionId] = useState<string | null>(null);
  const [notes, setNotes] = useState<{ sectionId: string; rows: NotePreview[] } | null>(null);
  const [menu, setMenu] = useState(false);
  const [rename, setRename] = useState<string | null>(null);
  const [sectionMenu, setSectionMenu] = useState(false);
  const [newSection, setNewSection] = useState('');
  const [newColor, setNewColor] = useState(DEFAULT_SECTION_COLOR);
  const [colorTarget, setColorTarget] = useState<'new' | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [gridWidth, setGridWidth] = useState(0);
  const moving = useRef(false);
  const reducedMotion = useReducedMotion();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectionKey = `${notebookId}\0${sectionId ?? ''}\0${search}`;
  const [prevSelectionKey, setPrevSelectionKey] = useState(selectionKey);
  if (selectionKey !== prevSelectionKey) {
    setPrevSelectionKey(selectionKey);
    setSelectedIds([]);
  }

  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    let live = true;
    readNotebook(notebookId).then((next) => {
      if (!live) return;
      if (!next) { setMissing(true); setData(null); return; }
      setData(next);
      setMissing(false);
      setError('');
    }).catch(() => { if (live) { setMissing(true); setData(null); } });
    return () => { live = false; };
  }, [notebookId, revision]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', refresh);
    return unsubscribe;
  }, [navigation, refresh]);

  useEffect(() => onNotesChanged(() => refresh()), [refresh]);

  const current = data && data.notebook.id === notebookId ? data : null;
  const section = current?.sections.find((item) => item.id === sectionId) ?? current?.sections[0] ?? null;
  const sectionIndex = section ? (current?.sections.findIndex((item) => item.id === section.id) ?? -1) : -1;

  useEffect(() => {
    const active = section?.id;
    if (!active) return;
    let live = true;
    getNotes({ notebookSectionId: active }, search).then((rows) => {
      if (live) setNotes({ sectionId: active, rows });
    }).catch(() => { if (live) setError('Could not load this section’s notes. Try again.'); });
    return () => { live = false; };
  }, [section?.id, revision, search]);

  const sectionNotes = notes && notes.sectionId === section?.id ? notes.rows : EMPTY_NOTES;
  const { gridRef, register, hover, layoutChanged, cancel, release, preview, dragging, dragId } = useNoteDropPreview(sectionNotes);
  const grid = getNoteGridLayout(gridWidth, theme.spacing[2], theme.spacing[1], displayMode);
  const selectionMode = selectedIds.length > 0;
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const cardDisplay = useMemo(() => ({ width: grid.cardWidth, preview, reducedMotion, displayMode, selectionMode, selectedIds }),
    [grid.cardWidth, preview, reducedMotion, displayMode, selectionMode, selectedIds]);
  const displayNotes = preview && dragId ? planNoteMove(sectionNotes, dragId, preview.direction)?.notes ?? sectionNotes : sectionNotes;

  const guard = useCallback((work: Promise<unknown>) => {
    setSaving(true);
    setError('');
    return work.then(() => refresh())
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Something went wrong. Try again.'))
      .finally(() => setSaving(false));
  }, [refresh]);

  const openNote = useCallback((uuid: string) => {
    router.push({ pathname: '/note', params: { uuid } });
  }, []);

  const reorder = useCallback(async (uuid: string, direction: number) => {
    const active = section?.id;
    if (moving.current || !active) return;
    const plan = planNoteMove(sectionNotes, uuid, direction);
    if (!plan) return;
    moving.current = true;
    const previous = sectionNotes;
    if (!reducedMotion) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setNotes({ sectionId: active, rows: plan.notes });
    try {
      await moveNote(uuid, plan.target, plan.after);
    } catch {
      setNotes({ sectionId: active, rows: previous });
      setError('Could not save note order. Try again.');
    } finally {
      moving.current = false;
    }
  }, [sectionNotes, section?.id, reducedMotion]);

  const dropNote = useCallback(async (uuid: string, x: number, y: number) => {
    const destination = release(uuid, x, y);
    if (destination) await reorder(uuid, destination.direction);
  }, [release, reorder]);

  const animateHover = useCallback((uuid: string, x: number, y: number) => {
    hover(uuid, x, y, !reducedMotion);
  }, [hover, reducedMotion]);

  const toggleSelect = useCallback((uuid: string) => {
    setSelectedIds((prev) => prev.includes(uuid) ? prev.filter((id) => id !== uuid) : [...prev, uuid]);
  }, []);
  const clearSelection = useCallback(() => setSelectedIds([]), []);
  const bulkPin = useCallback(async () => {
    if (!selectedIds.length) return;
    try { await setNotesFlag(selectedIds, 'pinned', true); clearSelection(); refresh(); }
    catch { setError('Could not update the notes. Please try again.'); }
  }, [selectedIds, clearSelection, refresh]);
  const bulkArchive = useCallback(async () => {
    if (!selectedIds.length) return;
    try { await setNotesFlag(selectedIds, 'archived', true); clearSelection(); refresh(); }
    catch { setError('Could not update the notes. Please try again.'); }
  }, [selectedIds, clearSelection, refresh]);
  const bulkTrash = useCallback(async () => {
    if (!selectedIds.length) return;
    try { await setNotesTrashed(selectedIds, true); clearSelection(); refresh(); }
    catch { setError('Could not update trash. Try again.'); }
  }, [selectedIds, clearSelection, refresh]);

  const addSection = async (notebook: Notebook) => {
    const name = newSection.trim();
    if (!name || saving) return;
    Keyboard.dismiss();
    setSaving(true);
    setError('');
    try {
      const created = await createSection(notebook.id, name, newColor);
      setNewSection('');
      setNewColor(DEFAULT_SECTION_COLOR);
      setSectionId(created);
      refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not add the section. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const removeSection = (item: NotebookSection) => {
    if (saving) return;
    confirmAction('Delete section?', 'This section will be removed. Notes in it will stay in the notebook.', 'Delete', () => { void (async () => {
      setSaving(true);
      setError('');
      try {
        await deleteSection(item.id);
        if (item.id === section?.id) setSectionId(null);
        setSectionMenu(false);
        refresh();
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Could not delete the section. Try again.');
      } finally {
        setSaving(false);
      }
    })(); });
  };

  const setArchived = async (notebook: Notebook, archived: boolean) => {
    setSaving(true);
    setError('');
    try {
      await archiveNotebook(notebook.id, archived);
      onChanged?.();
      if (archived) onClose(); else refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not archive the notebook. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const removeNotebook = async (notebook: Notebook) => {
    setSaving(true);
    setError('');
    try {
      await trashNotebook(notebook.id, true);
      onChanged?.();
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not delete the notebook. Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (!current) return <View style={{ flex: 1, padding: theme.spacing[4], gap: theme.spacing[3] }}>
    {missing ? <>
      <Text accessibilityLiveRegion="polite">Could not open this notebook. Try another one.</Text>
      <Button mode="contained" style={{ alignSelf: 'flex-start' }} onPress={onClose}>Back to notes</Button>
    </> : <ActivityIndicator accessibilityLabel="Opening notebook" />}
  </View>;

  const { notebook, sections } = current;
  const archived = notebook.archived;

  return <View style={styles.screen}>
    <View style={{ paddingHorizontal: theme.spacing[4], paddingTop: theme.spacing[2], paddingBottom: theme.spacing[2], gap: theme.spacing[2] }}>
      {archived && <Card mode="contained" style={{ backgroundColor: theme.colors.secondaryContainer }}>
        <Card.Content style={{ gap: theme.spacing[1], paddingVertical: theme.spacing[2] }}>
          <Text variant="bodyMedium" style={{ color: theme.colors.onSecondaryContainer }}>
            This notebook is archived. Unarchive it to keep working.
          </Text>
          <Button compact textColor={theme.colors.onSecondaryContainer} style={{ alignSelf: 'flex-start' }}
            onPress={() => void setArchived(notebook, false)}>Unarchive</Button>
        </Card.Content>
      </Card>}
      {selectionMode ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing[1], backgroundColor: theme.colors.secondaryContainer, borderRadius: theme.radii.medium, paddingHorizontal: theme.spacing[1] }}>
        <IconButton icon="close" accessibilityLabel="Clear selection" onPress={clearSelection} />
        <Text variant="titleMedium" style={{ flex: 1 }}>{selectedIds.length} selected</Text>
        <IconButton icon="pin-outline" accessibilityLabel="Pin selected notes" onPress={() => void bulkPin()} />
        <IconButton icon="archive-outline" accessibilityLabel="Archive selected notes" onPress={() => void bulkArchive()} />
        <IconButton icon="delete-outline" accessibilityLabel="Move selected notes to trash" onPress={() => void bulkTrash()} />
      </View> : <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing[1] }}>
        <Text variant="titleLarge" numberOfLines={1} style={{ flex: 1 }}>{notebook.name || 'Untitled notebook'}</Text>
        <Menu visible={menu} onDismiss={() => setMenu(false)}
          anchor={<IconButton icon="dots-vertical" accessibilityLabel="Notebook options" onPress={() => setMenu(true)} />}>
          <Menu.Item title="Rename notebook" onPress={() => { setMenu(false); setRename(notebook.name); }} />
          <Menu.Item title={archived ? 'Unarchive notebook' : 'Archive notebook'} onPress={() => {
            setMenu(false);
            void setArchived(notebook, !archived);
          }} />
          <Menu.Item title="Move to trash" onPress={() => {
            setMenu(false);
            confirmAction('Move notebook to trash?', 'You can restore this notebook from Trash for 30 days.', 'Move to trash', () => { void removeNotebook(notebook); });
          }} />
        </Menu>
      </View>}
      <Card mode="outlined" onPress={() => setSectionMenu(true)}
        accessibilityLabel={section ? `${section.name}, section ${sectionIndex + 1} of ${sections.length}. Open sections` : 'Add a section'}>
        <Card.Title
          title={section?.name ?? 'No sections yet'}
          titleVariant="titleMedium"
          subtitle={section ? `Section ${sectionIndex + 1} of ${sections.length} · switch or add sections` : 'Tap to add your first section'}
          left={() => swatch(section?.color ?? theme.colors.outlineVariant, theme)}
          right={(props) => <List.Icon {...props} icon="chevron-down" />}
        />
      </Card>
    </View>

    {!!error && <Text accessibilityLiveRegion="polite" style={{ color: theme.colors.error, paddingHorizontal: theme.spacing[4], paddingBottom: theme.spacing[2] }}>{error}</Text>}

    {Platform.OS === 'web' && section && <View style={{ paddingHorizontal: theme.spacing[4], paddingTop: theme.spacing[3], paddingBottom: theme.spacing[2] }}>
      <QuickNoteComposer notebookSectionId={section.id} onCreated={() => { void refresh(); }} onError={setError} />
    </View>}

    <View ref={gridRef} style={styles.grid} onLayout={(event) => {
      setGridWidth(event.nativeEvent.layout.width);
      layoutChanged();
    }}>
      {!section ? <Text variant="bodyMedium" style={{ padding: theme.spacing[4], color: theme.colors.onSurfaceVariant }}>
        Add a section to start collecting notes for this notebook.
      </Text> : notes?.sectionId !== section.id ? <ActivityIndicator accessibilityLabel="Loading section notes" style={{ marginTop: theme.spacing[4] }} />
        : gridWidth > 0 && <FlashList
          data={displayNotes}
          keyExtractor={(note) => note.uuid}
          numColumns={grid.columns}
          masonry={grid.masonry}
          optimizeItemArrangement={false}
          scrollEnabled={!dragging}
          alwaysBounceVertical
          maintainVisibleContentPosition={{ disabled: true }}
          contentContainerStyle={{ padding: theme.spacing[2], paddingBottom: 100 }}
          onScroll={layoutChanged}
          extraData={cardDisplay}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => <NoteCard note={item} width={grid.cardWidth} displayMode={displayMode} onOpen={openNote}
            onFlag={ignoreFlag} onMove={reorder} onDrop={dropNote} onHover={animateHover} onCancel={cancel}
            onRegister={register} reducedMotion={reducedMotion} canMove onTrash={ignoreTrash}
            insertAt={preview?.target === item.uuid ? (preview.after ? 'bottom' : 'top') : undefined}
            selected={selectedSet.has(item.uuid)} selectionMode={selectionMode} onSelectToggle={toggleSelect} />}
          ListEmptyComponent={<Text variant="bodyLarge" style={{ padding: theme.spacing[4], color: theme.colors.onSurfaceVariant }}>
            {search ? 'No matching notes.' : `No notes in ${section.name} yet. Add one below.`}
          </Text>}
        />}
    </View>

    {Platform.OS !== 'web' && section && <AddNoteActions expanded={adding} onToggle={() => setAdding(!adding)} onAdd={(kind) => {
      setAdding(false);
      router.push({ pathname: '/note', params: { kind, notebookSectionId: section.id } });
    }} />}

    <Portal>
      <Dialog visible={rename !== null} onDismiss={() => setRename(null)}>
        <Dialog.Title>Rename notebook</Dialog.Title>
        <Dialog.Content>
          <AutoDismissTextInput label="Notebook name" value={rename ?? ''} onChangeText={setRename} maxLength={120} autoFocus />
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={() => setRename(null)}>Cancel</Button>
          <Button disabled={saving || !rename?.trim()} onPress={() => {
            const name = rename ?? '';
            setRename(null);
            void guard(renameNotebook(notebook.id, name)).then(() => onChanged?.());
          }}>Save</Button>
        </Dialog.Actions>
      </Dialog>

      <Dialog visible={sectionMenu} onDismiss={() => setSectionMenu(false)} style={{ maxHeight: '88%' }}>
        <Dialog.Title>Sections</Dialog.Title>
        <Dialog.ScrollArea style={{ paddingHorizontal: 0 }}>
          <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: theme.spacing[4], paddingBottom: theme.spacing[2], gap: theme.spacing[3] }}>
            <View style={{ gap: theme.spacing[2] }}>
              <Text variant="titleSmall">Switch section</Text>
              {sections.map((item, index) => <Card key={item.id} mode={item.id === section?.id ? 'contained' : 'outlined'}
                onPress={() => setSectionId(item.id)}
                accessibilityLabel={`${item.name}, section ${index + 1} of ${sections.length}${item.id === section?.id ? ', current' : ''}`}>
                <Card.Content style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing[2], paddingVertical: theme.spacing[2] }}>
                  {swatch(item.color, theme)}
                  <View style={{ flex: 1 }}>
                    <Text variant="titleSmall">{index + 1}. {item.name}</Text>
                  </View>
                  {item.id === section?.id && <Text variant="labelSmall">Current</Text>}
                </Card.Content>
              </Card>)}
              <View style={{ flexDirection: 'row', gap: theme.spacing[2] }}>
                <Button mode="outlined" compact disabled={saving || sectionIndex <= 0}
                  onPress={() => setSectionId(sections[sectionIndex - 1]?.id ?? null)}>Back</Button>
                <Button mode="contained" compact disabled={saving || sectionIndex < 0 || sectionIndex >= sections.length - 1}
                  onPress={() => setSectionId(sections[sectionIndex + 1]?.id ?? null)}>Next section</Button>
              </View>
            </View>

            {section && <SectionFields key={`${section.id}:${section.updatedAt}`} section={section} disabled={saving}
              onSave={(patch) => void guard(updateSection(section.id, patch))}
              onDelete={() => void removeSection(section)} />}

            <Divider />

            <View style={{ gap: theme.spacing[2] }}>
              <Text variant="titleSmall">Add a section</Text>
              <View style={{ flexDirection: 'row', gap: theme.spacing[2], alignItems: 'center' }}>
                <AutoDismissTextInput style={{ flex: 1 }} mode="outlined" dense label="Section name" value={newSection}
                  onChangeText={setNewSection} maxLength={80} disabled={saving} />
                <IconButton icon="palette" accessibilityLabel={`New section color ${newColor}`} disabled={saving}
                  onPress={() => setColorTarget('new')} />
              </View>
              <Button mode="contained" disabled={saving || !newSection.trim()} onPress={() => void addSection(notebook)}>Add section</Button>
            </View>
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions><Button onPress={() => setSectionMenu(false)}>Done</Button></Dialog.Actions>
      </Dialog>

      {colorTarget === 'new' && <NoteColorPicker title="New section color" initial={newColor}
        onApply={(color) => { setNewColor(color); setColorTarget(null); }} onClose={() => setColorTarget(null)} />}
    </Portal>
  </View>;
}

function SectionFields({ section, disabled, onSave, onDelete }: {
  section: NotebookSection;
  disabled: boolean;
  onSave: (patch: Partial<Pick<NotebookSection, 'name' | 'color'>>) => void;
  onDelete: () => void;
}) {
  const theme = useAppTheme();
  const [name, setName] = useState(section.name);
  const [color, setColor] = useState(section.color);
  const [picker, setPicker] = useState(false);

  const commitName = () => {
    const next = name.trim();
    if (!next) { setName(section.name); return; }
    if (next !== section.name) onSave({ name: next });
  };

  return <View style={{ gap: theme.spacing[2] }}>
    <Text variant="titleSmall">Current section</Text>
    <AutoDismissTextInput mode="outlined" dense label="Section name" value={name} onChangeText={setName} maxLength={80}
      disabled={disabled} onBlur={commitName} />
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing[2] }}>
      {swatch(color, theme)}
      <Text variant="bodyMedium" style={{ flex: 1 }}>{color}</Text>
      <Button compact mode="outlined" disabled={disabled} accessibilityLabel={`Change color of ${section.name}`}
        onPress={() => setPicker(true)}>Change color</Button>
    </View>
    <Button compact icon="trash-can-outline" textColor={theme.colors.error} disabled={disabled}
      style={{ alignSelf: 'flex-start' }} onPress={onDelete}>Delete section</Button>
    {picker && <NoteColorPicker title="Section color" initial={color}
      onApply={(next) => { setColor(next); setPicker(false); onSave({ color: next }); }}
      onClose={() => setPicker(false)} />}
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  grid: { flex: 1 },
});
