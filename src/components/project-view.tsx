import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Keyboard, LayoutAnimation, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { router, useNavigation } from 'expo-router';
import {
  ActivityIndicator, Button, Card, Checkbox, Dialog, Divider, IconButton, List, Menu,
  Portal, ProgressBar, SegmentedButtons, Text,
} from 'react-native-paper';
import { AddNoteActions } from './add-note-actions';
import { QuickNoteComposer } from './quick-note-composer';
import { AutoDismissTextInput } from './auto-dismiss-text-input';
import { NoteCard } from './note-card';
import { useNoteDropPreview } from './use-note-drop-preview';
import { useReducedMotion } from './use-reduced-motion';
import { useAppTheme } from '../theme';
import {
  archiveProject, createPhase, createRequirement, deletePhase, deleteRequirement, getPhases,
  getProject, getProjectStats, getRequirements, renameProject, setProjectStatus, trashProject,
  updatePhase, updateRequirement,
} from '../database/projects';
import { getNotes, moveNote, setNotesFlag, setNotesTrashed } from '../database/notes';
import { onNotesChanged } from '../services/note-events';
import { planNoteMove } from '../services/note-order';
import { getNoteGridLayout } from '../services/note-grid';
import { formatEur } from '../services/project-progress';
import type { Project, ProjectPhase, ProjectRequirement, ProjectStats, ProjectStatus } from '../models/project';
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

interface ProjectData {
  project: Project;
  phases: ProjectPhase[];
  requirements: ProjectRequirement[];
  stats: ProjectStats;
}

interface Props {
  projectId: string;
  search: string;
  displayMode: NoteDisplayMode;
  onClose: () => void;
  onChanged?: () => void;
}

const EMPTY_NOTES: NotePreview[] = [];
const ignoreFlag = () => undefined;
const ignoreTrash = () => undefined;

async function readProject(id: string): Promise<ProjectData | null> {
  const project = await getProject(id);
  if (!project) return null;
  const [phases, requirements, stats] = await Promise.all([
    getPhases(id), getRequirements(id), getProjectStats(id),
  ]);
  return { project, phases, requirements, stats };
}

export function ProjectView({ projectId, search, displayMode, onClose, onChanged }: Props) {
  const theme = useAppTheme();
  const navigation = useNavigation();

  const [data, setData] = useState<ProjectData | null>(null);
  const [missing, setMissing] = useState(false);
  const [revision, setRevision] = useState(0);
  const [phaseId, setPhaseId] = useState<string | null>(null);
  const [notes, setNotes] = useState<{ phaseId: string; rows: NotePreview[] } | null>(null);
  const [menu, setMenu] = useState(false);
  const [rename, setRename] = useState<string | null>(null);
  const [phaseMenu, setPhaseMenu] = useState(false);
  const [newPhase, setNewPhase] = useState('');
  const [newRequirement, setNewRequirement] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [gridWidth, setGridWidth] = useState(0);
  const moving = useRef(false);
  const reducedMotion = useReducedMotion();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectionKey = `${projectId}\0${phaseId ?? ''}\0${search}`;
  const [prevSelectionKey, setPrevSelectionKey] = useState(selectionKey);
  if (selectionKey !== prevSelectionKey) {
    setPrevSelectionKey(selectionKey);
    setSelectedIds([]);
  }

  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    let live = true;
    readProject(projectId).then((next) => {
      if (!live) return;
      if (!next) { setMissing(true); setData(null); return; }
      setData(next);
      setMissing(false);
      setError('');
    }).catch(() => { if (live) { setMissing(true); setData(null); } });
    return () => { live = false; };
  }, [projectId, revision]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', refresh);
    return unsubscribe;
  }, [navigation, refresh]);

  useEffect(() => onNotesChanged(() => refresh()), [refresh]);

  const current = data && data.project.id === projectId ? data : null;
  const phase = current?.phases.find((item) => item.id === phaseId) ?? current?.phases[0] ?? null;
  const phaseIndex = phase ? (current?.phases.findIndex((item) => item.id === phase.id) ?? -1) : -1;

  useEffect(() => {
    const active = phase?.id;
    if (!active) return;
    let live = true;
    getNotes({ projectPhaseId: active }, search).then((rows) => {
      if (live) setNotes({ phaseId: active, rows });
    }).catch(() => { if (live) setError('Could not load this phase’s notes. Try again.'); });
    return () => { live = false; };
  }, [phase?.id, revision, search]);

  const phaseNotes = notes && notes.phaseId === phase?.id ? notes.rows : EMPTY_NOTES;
  const { gridRef, register, hover, layoutChanged, cancel, release, preview, dragging, dragId } = useNoteDropPreview(phaseNotes);
  const grid = getNoteGridLayout(gridWidth, theme.spacing[2], theme.spacing[1], displayMode);
  const selectionMode = selectedIds.length > 0;
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const cardDisplay = useMemo(() => ({ width: grid.cardWidth, preview, reducedMotion, displayMode, selectionMode, selectedIds }),
    [grid.cardWidth, preview, reducedMotion, displayMode, selectionMode, selectedIds]);
  const displayNotes = preview && dragId ? planNoteMove(phaseNotes, dragId, preview.direction)?.notes ?? phaseNotes : phaseNotes;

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
    const active = phase?.id;
    if (moving.current || !active) return;
    const plan = planNoteMove(phaseNotes, uuid, direction);
    if (!plan) return;
    moving.current = true;
    const previous = phaseNotes;
    if (!reducedMotion) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setNotes({ phaseId: active, rows: plan.notes });
    try {
      await moveNote(uuid, plan.target, plan.after);
    } catch {
      setNotes({ phaseId: active, rows: previous });
      setError('Could not save note order. Try again.');
    } finally {
      moving.current = false;
    }
  }, [phaseNotes, phase?.id, reducedMotion]);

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

  const addPhase = async (project: Project) => {
    const name = newPhase.trim();
    if (!name || saving) return;
    Keyboard.dismiss();
    setSaving(true);
    setError('');
    try {
      const created = await createPhase(project.id, name);
      setNewPhase('');
      setPhaseId(created);
      refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not add the phase. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const removePhase = (phaseToRemove: ProjectPhase) => {
    if (saving) return;
    confirmAction('Delete phase?', 'This phase and its requirements will be removed.', 'Delete', () => { void (async () => {
      setSaving(true);
      setError('');
      try {
        await deletePhase(phaseToRemove.id);
        if (phaseToRemove.id === phase?.id) setPhaseId(null);
        setPhaseMenu(false);
        refresh();
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Could not delete the phase. Try again.');
      } finally {
        setSaving(false);
      }
    })(); });
  };

  const setArchived = async (project: Project, archived: boolean) => {
    setSaving(true);
    setError('');
    try {
      await archiveProject(project.id, archived);
      onChanged?.();
      if (archived) onClose(); else refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not archive the project. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const removeProject = async (project: Project) => {
    setSaving(true);
    setError('');
    try {
      await trashProject(project.id, true);
      onChanged?.();
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not delete the project. Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (!current) return <View style={{ flex: 1, padding: theme.spacing[4], gap: theme.spacing[3] }}>
    {missing ? <>
      <Text accessibilityLiveRegion="polite">Could not open this project. Try another one.</Text>
      <Button mode="contained" style={{ alignSelf: 'flex-start' }} onPress={onClose}>Back to notes</Button>
    </> : <ActivityIndicator accessibilityLabel="Opening project" />}
  </View>;

  const { project, phases, requirements, stats } = current;
  const archived = project.archived;

  return <View style={styles.screen}>
    <View style={{ paddingHorizontal: theme.spacing[4], paddingTop: theme.spacing[2], paddingBottom: theme.spacing[2], gap: theme.spacing[2] }}>
      {archived && <Card mode="contained" style={{ backgroundColor: theme.colors.secondaryContainer }}>
        <Card.Content style={{ gap: theme.spacing[1], paddingVertical: theme.spacing[2] }}>
          <Text variant="bodyMedium" style={{ color: theme.colors.onSecondaryContainer }}>
            This project is archived. Unarchive it to keep working.
          </Text>
          <Button compact textColor={theme.colors.onSecondaryContainer} style={{ alignSelf: 'flex-start' }}
            onPress={() => void setArchived(project, false)}>Unarchive</Button>
        </Card.Content>
      </Card>}
      {selectionMode ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing[1], backgroundColor: theme.colors.secondaryContainer, borderRadius: theme.radii.medium, paddingHorizontal: theme.spacing[1] }}>
        <IconButton icon="close" accessibilityLabel="Clear selection" onPress={clearSelection} />
        <Text variant="titleMedium" style={{ flex: 1 }}>{selectedIds.length} selected</Text>
        <IconButton icon="pin-outline" accessibilityLabel="Pin selected notes" onPress={() => void bulkPin()} />
        <IconButton icon="archive-outline" accessibilityLabel="Archive selected notes" onPress={() => void bulkArchive()} />
        <IconButton icon="delete-outline" accessibilityLabel="Move selected notes to trash" onPress={() => void bulkTrash()} />
      </View> : <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing[1] }}>
        <Text variant="titleLarge" numberOfLines={1} style={{ flex: 1 }}>{project.name || 'Untitled project'}</Text>
        <Menu visible={menu} onDismiss={() => setMenu(false)}
          anchor={<IconButton icon="dots-vertical" accessibilityLabel="Project options" onPress={() => setMenu(true)} />}>
          <Menu.Item title="Rename project" onPress={() => { setMenu(false); setRename(project.name); }} />
          <Menu.Item title={archived ? 'Unarchive project' : 'Archive project'} onPress={() => {
            setMenu(false);
            void setArchived(project, !archived);
          }} />
          <Menu.Item title="Move to trash" onPress={() => {
            setMenu(false);
            confirmAction('Move project to trash?', 'You can restore this project from Trash for 30 days.', 'Move to trash', () => { void removeProject(project); });
          }} />
        </Menu>
      </View>}
      <SegmentedButtons value={project.status} onValueChange={(value) => void guard(setProjectStatus(project.id, value as ProjectStatus))}
        density="small"
        buttons={[
          { value: 'active', label: 'Active', disabled: saving },
          { value: 'parked', label: 'Parked', disabled: saving },
          { value: 'finished', label: 'Finished', disabled: saving },
        ]} />
      <Card mode="outlined" onPress={() => setPhaseMenu(true)}
        accessibilityLabel={phase ? `Phase ${phase.name}. Open phases and requirements` : 'Add a phase'}>
        <Card.Title
          title={phase?.name ?? 'No phase yet'}
          titleVariant="titleMedium"
          subtitle={phase ? `Phase ${phaseIndex + 1} of ${phases.length} · ${stats.percentDone}% complete` : 'Tap to add your first phase'}
          left={(props) => <List.Icon {...props} icon="map-outline" />}
          right={(props) => <List.Icon {...props} icon="chevron-down" />}
        />
      </Card>
    </View>

    {!!error && <Text accessibilityLiveRegion="polite" style={{ color: theme.colors.error, paddingHorizontal: theme.spacing[4], paddingBottom: theme.spacing[2] }}>{error}</Text>}

    {Platform.OS === 'web' && phase && <View style={{ paddingHorizontal: theme.spacing[4], paddingTop: theme.spacing[3], paddingBottom: theme.spacing[2] }}>
      <QuickNoteComposer workspace="work" projectPhaseId={phase.id} onCreated={() => { void refresh(); }} onError={setError} />
    </View>}

    <View ref={gridRef} style={styles.grid} onLayout={(event) => {
      setGridWidth(event.nativeEvent.layout.width);
      layoutChanged();
    }}>
      {!phase ? <Text variant="bodyMedium" style={{ padding: theme.spacing[4], color: theme.colors.onSurfaceVariant }}>
        Add a phase to start collecting notes for this project.
      </Text> : notes?.phaseId !== phase.id ? <ActivityIndicator accessibilityLabel="Loading phase notes" style={{ marginTop: theme.spacing[4] }} />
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
            {search ? 'No matching notes.' : `No notes in ${phase.name} yet. Add one below.`}
          </Text>}
        />}
    </View>

    {Platform.OS !== 'web' && phase && <AddNoteActions expanded={adding} onToggle={() => setAdding(!adding)} onAdd={(kind) => {
      setAdding(false);
      router.push({ pathname: '/note', params: { kind, workspace: 'work', projectPhaseId: phase.id } });
    }} />}

    <Portal>
      <Dialog visible={rename !== null} onDismiss={() => setRename(null)}>
        <Dialog.Title>Rename project</Dialog.Title>
        <Dialog.Content>
          <AutoDismissTextInput label="Project name" value={rename ?? ''} onChangeText={setRename} maxLength={120} autoFocus />
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={() => setRename(null)}>Cancel</Button>
          <Button disabled={saving || !rename?.trim()} onPress={() => {
            const name = rename ?? '';
            setRename(null);
            void guard(renameProject(project.id, name)).then(() => onChanged?.());
          }}>Save</Button>
        </Dialog.Actions>
      </Dialog>

      <Dialog visible={phaseMenu} onDismiss={() => setPhaseMenu(false)} style={{ maxHeight: '88%' }}>
        <Dialog.Title>Phases and requirements</Dialog.Title>
        <Dialog.ScrollArea style={{ paddingHorizontal: 0 }}>
          <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: theme.spacing[4], paddingBottom: theme.spacing[2], gap: theme.spacing[3] }}>
            <View style={{ gap: theme.spacing[2] }}>
              <Text variant="titleSmall">Switch phase</Text>
              {phases.map((item, index) => <Card key={item.id} mode={item.id === phase?.id ? 'contained' : 'outlined'}
                onPress={() => setPhaseId(item.id)}
                accessibilityLabel={`${item.name}, phase ${index + 1} of ${phases.length}${item.id === phase?.id ? ', current' : ''}`}>
                <Card.Content style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing[2], paddingVertical: theme.spacing[2] }}>
                  <View style={{ flex: 1 }}>
                    <Text variant="titleSmall">{index + 1}. {item.name}</Text>
                    <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                      {formatEur(item.budgetEur)} budget · {formatEur(item.spendEur)} spent
                    </Text>
                  </View>
                  {item.id === phase?.id && <Text variant="labelSmall">Current</Text>}
                </Card.Content>
              </Card>)}
              <View style={{ flexDirection: 'row', gap: theme.spacing[2] }}>
                <Button mode="outlined" compact disabled={saving || phaseIndex <= 0}
                  onPress={() => setPhaseId(phases[phaseIndex - 1]?.id ?? null)}>Back</Button>
                <Button mode="contained" compact disabled={saving || phaseIndex < 0 || phaseIndex >= phases.length - 1}
                  onPress={() => setPhaseId(phases[phaseIndex + 1]?.id ?? null)}>Next phase</Button>
              </View>
              <View style={{ flexDirection: 'row', gap: theme.spacing[2], alignItems: 'flex-end' }}>
                <AutoDismissTextInput style={{ flex: 1 }} mode="outlined" dense label="New phase name" value={newPhase}
                  onChangeText={setNewPhase} maxLength={80} disabled={saving} />
                <Button mode="contained" disabled={saving || !newPhase.trim()} onPress={() => void addPhase(project)}>Add</Button>
              </View>
            </View>

            {phase && <PhaseFields key={`${phase.id}:${phase.updatedAt}`} phase={phase} disabled={saving}
              onSave={(patch) => void guard(updatePhase(phase.id, patch))}
              onDelete={phases.length > 1 ? () => removePhase(phase) : undefined} />}

            <Divider />

            <View style={{ gap: theme.spacing[2] }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text variant="titleSmall" style={{ flex: 1 }}>Requirements</Text>
                <Text variant="labelMedium" style={{ color: theme.colors.onSurfaceVariant }}>{stats.percentDone}%</Text>
              </View>
              <ProgressBar progress={stats.percentDone / 100} color={theme.colors.primary} />
              <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                {stats.doneCount} of {stats.requirementCount} implemented · {formatEur(stats.totalSpendEur)} spent of {formatEur(stats.totalBudgetEur)}
              </Text>
              <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                Delivered value {stats.doneValue} of {stats.totalValue}. Value and difficulty are rated 1–10.
              </Text>
              {requirements.length === 0 && <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>No requirements yet.</Text>}
              {requirements.map((requirement) => <RequirementCard key={`${requirement.id}:${requirement.updatedAt}`}
                requirement={requirement} disabled={saving}
                onChange={(patch) => void guard(updateRequirement(requirement.id, patch))}
                onDelete={() => {
                  confirmAction('Delete requirement?', 'This requirement will be removed from the phase.', 'Delete', () => { void guard(deleteRequirement(requirement.id)); });
                }} />)}
              <View style={{ flexDirection: 'row', gap: theme.spacing[2], alignItems: 'center' }}>
                <AutoDismissTextInput style={{ flex: 1 }} mode="outlined" dense label="New requirement" value={newRequirement}
                  onChangeText={setNewRequirement} maxLength={200} disabled={saving} />
                <Button mode="contained" disabled={saving || !newRequirement.trim()} onPress={() => {
                  const title = newRequirement.trim();
                  if (!title) return;
                  Keyboard.dismiss();
                  setNewRequirement('');
                  void guard(createRequirement(project.id, title));
                }}>Add</Button>
              </View>
            </View>
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions><Button onPress={() => setPhaseMenu(false)}>Done</Button></Dialog.Actions>
      </Dialog>
    </Portal>
  </View>;
}

function PhaseFields({ phase, disabled, onSave, onDelete }: {
  phase: ProjectPhase;
  disabled: boolean;
  onSave: (patch: Partial<Pick<ProjectPhase, 'name' | 'prerequisites' | 'budgetEur' | 'spendEur'>>) => void;
  onDelete?: () => void;
}) {
  const theme = useAppTheme();
  const [name, setName] = useState(phase.name);
  const [prerequisites, setPrerequisites] = useState(phase.prerequisites);
  const [budget, setBudget] = useState(String(phase.budgetEur));
  const [spend, setSpend] = useState(String(phase.spendEur));

  const commitName = () => {
    const next = name.trim();
    if (!next) { setName(phase.name); return; }
    if (next !== phase.name) onSave({ name: next });
  };
  const commitNumber = (field: 'budgetEur' | 'spendEur', value: string, reset: (value: string) => void) => {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) { reset(String(phase[field])); return; }
    if (number !== phase[field]) onSave({ [field]: number });
  };

  return <View style={{ gap: theme.spacing[2] }}>
    <AutoDismissTextInput mode="outlined" dense label="Phase name" value={name} onChangeText={setName} maxLength={80}
      disabled={disabled} onBlur={commitName} />
    <AutoDismissTextInput mode="outlined" dense label="Prerequisites" value={prerequisites} onChangeText={setPrerequisites}
      maxLength={300} multiline disabled={disabled} onBlur={() => {
        if (prerequisites !== phase.prerequisites) onSave({ prerequisites });
      }} />
    <View style={{ flexDirection: 'row', gap: theme.spacing[2] }}>
      <AutoDismissTextInput style={{ flex: 1 }} mode="outlined" dense label="Budget €" keyboardType="decimal-pad" value={budget}
        onChangeText={setBudget} maxLength={10} disabled={disabled} onBlur={() => commitNumber('budgetEur', budget, setBudget)} />
      <AutoDismissTextInput style={{ flex: 1 }} mode="outlined" dense label="Spent €" keyboardType="decimal-pad" value={spend}
        onChangeText={setSpend} maxLength={10} disabled={disabled} onBlur={() => commitNumber('spendEur', spend, setSpend)} />
    </View>
    {onDelete && <Button compact icon="trash-can-outline" textColor={theme.colors.error} disabled={disabled}
      style={{ alignSelf: 'flex-start' }} onPress={onDelete}>Delete phase</Button>}
  </View>;
}

function RequirementCard({ requirement, disabled, onChange, onDelete }: {
  requirement: ProjectRequirement; disabled: boolean;
  onChange: (patch: Partial<Pick<ProjectRequirement, 'title' | 'done' | 'value' | 'difficulty' | 'priceEur'>>) => void;
  onDelete: () => void;
}) {
  const theme = useAppTheme();
  const [title, setTitle] = useState(requirement.title);
  const [value, setValue] = useState(String(requirement.value));
  const [difficulty, setDifficulty] = useState(String(requirement.difficulty));
  const [price, setPrice] = useState(String(requirement.priceEur));
  const commit = (field: 'title' | 'value' | 'difficulty' | 'priceEur', next: string) => {
    if (field === 'title') { if (next.trim() && next !== requirement.title) onChange({ title: next }); return; }
    if (next === String(requirement[field])) return;
    const number = Number(next);
    if (!Number.isFinite(number)) return;
    onChange(field === 'priceEur' ? { priceEur: Math.max(0, number) } : { [field]: Math.max(1, Math.min(10, Math.round(number))) });
  };
  return <Card mode="outlined">
    <Card.Content style={{ gap: theme.spacing[2], paddingVertical: theme.spacing[2] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing[1] }}>
        <Checkbox.Android status={requirement.done ? 'checked' : 'unchecked'} disabled={disabled}
          accessibilityLabel={`${requirement.done ? 'Mark not implemented' : 'Mark implemented'}: ${requirement.title}`}
          onPress={() => onChange({ done: !requirement.done })} />
        <AutoDismissTextInput style={{ flex: 1 }} dense mode="flat" value={title} onChangeText={setTitle}
          onBlur={() => commit('title', title)} maxLength={200} disabled={disabled}
          accessibilityLabel="Requirement title" />
        <IconButton icon="delete-outline" accessibilityLabel={`Delete requirement ${requirement.title}`} disabled={disabled} onPress={onDelete} />
      </View>
      <View style={{ flexDirection: 'row', gap: theme.spacing[2] }}>
        <AutoDismissTextInput style={{ flex: 1 }} dense mode="outlined" label="Value" keyboardType="number-pad" value={value}
          onChangeText={setValue} onBlur={() => commit('value', value)} maxLength={2} disabled={disabled} />
        <AutoDismissTextInput style={{ flex: 1 }} dense mode="outlined" label="Difficulty" keyboardType="number-pad" value={difficulty}
          onChangeText={setDifficulty} onBlur={() => commit('difficulty', difficulty)} maxLength={2} disabled={disabled} />
        <AutoDismissTextInput style={{ flex: 1 }} dense mode="outlined" label="Price €" keyboardType="decimal-pad" value={price}
          onChangeText={setPrice} onBlur={() => commit('priceEur', price)} maxLength={10} disabled={disabled} />
      </View>
    </Card.Content>
  </Card>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  grid: { flex: 1 },
});
