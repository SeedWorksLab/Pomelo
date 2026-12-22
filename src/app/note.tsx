import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, BackHandler, Keyboard, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { ActivityIndicator, Button, Checkbox, Dialog, IconButton, Portal, Text } from 'react-native-paper';
import { NoteEditorFrame } from '../components/note-editor-frame';
import { AutoDismissTextInput } from '../components/auto-dismiss-text-input';
import { WrappingTextInput } from '../components/wrapping-text-input';
import { getNote, moveNoteToMain, moveNoteToPhase, moveNoteToSection, publishSharedStyle, saveNoteDraft, setNoteTrashed } from '../database/notes';
import { getLabels } from '../database/labels';
import { getPhases, getProjects } from '../database/projects';
import { getNotebooks, getSections } from '../database/notebooks';
import { NOTE_LIMITS, type ChecklistItem, type Label, type Note, type NoteInput, type TextFormat } from '../models/note';
import { NoteAutosave, type SaveStatus } from '../services/note-autosave';
import { NoteHistory, type EditorDraft } from '../services/note-history';
import { useAppTheme } from '../theme';
import { backgroundColor, backgroundImage, defaultImageOpacity, localImageOptions, parseCloudImageBackground, withImageOpacity } from '../theme/backgrounds';
import { localUriForBackgroundAsset } from '../cloud/background-assets';
import { importBackground } from '../integrations/local-images';
import { backspaceEmptyChecklistItem, changeIndent, checklistGroupEnd, deleteCompleted, insertItemAfter, moveChecklistGroup, removeChecklistItem, setGroupDone, splitChecklist, uncheckAll, updateItem } from '../services/checklist-service';
import { checklistAutoScrollStep, checklistDropTarget, idleDrag, type ChecklistDragState, type Point } from '../services/checklist-drag';
import { dragTouchStyle } from '../components/drag-touch-style';
import { showChecklistItemActions } from '../services/checklist-item-actions';
import { ChecklistDragHandle } from '../components/checklist-drag-handle';
import { textFormatStyle } from '../services/text-format';
import { editorTextStyle } from '../services/editor-text-scale';
import { prefersLightInk } from '../services/color-picker';
import { lightColors } from '../theme/tokens/colors';
import { paragraphFormat } from '../services/note-paragraphs';
import { NoteParagraphEditor } from '../components/note-paragraph-editor';
import { CanvasNoteEditor } from '../components/canvas-note-editor';
import { emptyCanvas } from '../services/canvas-doc';
import { NoteBackgroundPicker } from '../components/note-background-picker';
import { NoteColorPicker } from '../components/note-color-picker';
import { asEditorNote, readSharedNote, SharedEditSession, type SharedNote } from '../cloud/collaboration';
import { useCloud } from '../cloud/provider';
import { CollaboratorsDialog } from '../components/collaborators-dialog';
import { useLanguage } from '../theme/language';
import { onNotesChanged } from '../services/note-events';
import { NoteLabelBadge } from '../components/note-label-badge';
import { KeyboardAwareScrollView } from '../components/keyboard-aware-scroll-view';

function closeEditor() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

interface ChecklistDragGeometry {
  id: string;
  startCenter: number;
  targets: { id: string; center: number }[];
}

export default function NoteScreen() {
  const { uuid, kind: requestedKind, labelId, shared, workspace, projectPhaseId, notebookSectionId } = useLocalSearchParams<{ uuid?: string; kind?: string; labelId?: string; shared?: string; workspace?: string; projectPhaseId?: string; notebookSectionId?: string }>();
  if (shared) return <SharedEditorLoader key={shared} id={shared} />;
  const kind = requestedKind === 'checklist' ? 'checklist' : requestedKind === 'canvas' ? 'canvas' : 'text';
  return <EditorLoader key={uuid ?? requestedKind ?? 'new'} uuid={uuid} labelId={labelId}
    kind={kind} workspace={workspace === 'work' ? 'work' : 'personal'}
    projectPhaseId={projectPhaseId} notebookSectionId={notebookSectionId} />;
}

function SharedEditorLoader({ id }: { id: string }) {
  const { client, signedIn } = useCloud();
  const [record, setRecord] = useState<SharedNote | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    void readSharedNote(client, id).then((value) => { if (active) setRecord(value); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [client, id, signedIn]);
  if (!signedIn || failed || !record) return <NoteEditorFrame onClose={closeEditor}>
    <IconButton icon="arrow-left" accessibilityLabel="Back to notes" onPress={closeEditor} />
    {!signedIn || failed ? <Text>This shared note isn’t available.</Text> : <ActivityIndicator accessibilityLabel="Opening shared note" />}
  </NoteEditorFrame>;
  return <NoteEditor note={asEditorNote(record.record.note)} newKind={record.record.note.kind} shared={{ id, initial: record }} />;
}

function EditorLoader({ uuid, kind, labelId, workspace, projectPhaseId, notebookSectionId }: { uuid?: string; kind: Note['kind']; labelId?: string; workspace: 'personal' | 'work'; projectPhaseId?: string; notebookSectionId?: string }) {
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
  return <NoteEditor note={note} newKind={kind} initialLabelId={labelId} initialWorkspace={workspace} projectPhaseId={projectPhaseId} notebookSectionId={notebookSectionId} />;
}

function NoteEditor({ note, newKind, initialLabelId, initialWorkspace, projectPhaseId, notebookSectionId, shared }: {
  note: Note | null; newKind: Note['kind']; initialLabelId?: string; initialWorkspace?: 'personal' | 'work'; projectPhaseId?: string; notebookSectionId?: string; shared?: { id: string; initial: SharedNote };
}) {
  const theme = useAppTheme();
  const { t } = useLanguage();
  const cloud = useCloud();
  const client = cloud.client;
  const navigation = useNavigation();
  const [draft, setDraft] = useState<Required<NoteInput>>(() => ({
    title: note?.title ?? '', body: note?.kind === 'text' ? note.body : '',
     items: note?.items ?? [], kind: note?.kind ?? newKind, background: note?.background ?? 'default',
    labelId: note?.labelId ?? initialLabelId ?? null, formats: note?.formats ?? {},
    workspace: note?.workspace ?? initialWorkspace ?? 'personal',
    projectPhaseId: note?.projectPhaseId ?? projectPhaseId ?? null,
    projectDefault: note?.projectDefault ?? false,
    notebookSectionId: note?.notebookSectionId ?? notebookSectionId ?? null,
    canvas: note?.canvas ?? emptyCanvas(),
  }));
  const [isPinned, setIsPinned] = useState(note?.pinned ?? false);
  const [isArchived, setIsArchived] = useState(note?.archived ?? false);
  const latest = useRef(draft);
  const { title, body, kind, items, background } = draft;
  const [doneOpen, setDoneOpen] = useState(false);
  const [focusItem, setFocusItem] = useState<string | null>(null);
  const [hoverItem, setHoverItem] = useState<string | null>(null);
  const actionItem = useRef<string | null>(null);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const itemInputs = useRef(new Map<string, TextInput>());
  const titleInput = useRef<TextInput>(null);
  const [field, setField] = useState(newKind === 'checklist' || note?.kind === 'checklist' ? 'title' : 'paragraph:0');

  const focusAtEnd = useCallback((input: TextInput | null | undefined, column: number) => {
    if (!input) return;
    input.focus();
    if (Platform.OS === 'web' && 'setSelectionRange' in input && typeof input.setSelectionRange === 'function') {
      input.setSelectionRange(column, column);
    } else input.setSelection?.(column, column);
  }, []);
  const focusTitle = useCallback(() => {
    requestAnimationFrame(() => focusAtEnd(titleInput.current, latest.current.title.length));
  }, [focusAtEnd]);
  useEffect(() => {
    if (!focusItem) return;
    let cancelled = false;
    const tryFocus = (tries: number) => {
      if (cancelled) return;
      const input = itemInputs.current.get(focusItem);
      if (input) {
        focusAtEnd(input, latest.current.items.find((entry) => entry.id === focusItem)?.text.length ?? 0);
        return;
      }
      if (tries < 20) setTimeout(() => requestAnimationFrame(() => tryFocus(tries + 1)), 16);
    };
    requestAnimationFrame(() => tryFocus(0));
    return () => { cancelled = true; };
  }, [focusItem, focusAtEnd]);
  const [formatOpen, setFormatOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [colorOpen, setColorOpen] = useState<'text' | 'background' | null>(null);
  const [opacityInput, setOpacityInput] = useState<string | null>(null);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [labels, setLabels] = useState<Label[]>([]);
  const assignedLabelId = draft.labelId;
  useEffect(() => {
    if (!assignedLabelId) return;
    let active = true;
    void getLabels().then((rows) => { if (active) setLabels(rows); }).catch(() => undefined);
    return () => { active = false; };
  }, [assignedLabelId]);
  const [dragItem, setDragItem] = useState<string | null>(null);
  const dragItemRef = useRef<string | null>(null);
  const [dragOffset] = useState(() => new Animated.ValueXY());
  const itemLayouts = useRef(new Map<string, { y: number; height: number }>());
  const [rowOffsets] = useState(() => new Map<string, Animated.Value>());
  const checklistScroll = useRef<ScrollView>(null);
  const scrollYRef = useRef(0);
  const contentHeightRef = useRef(0);
  const viewportRef = useRef<{ top: number; height: number } | null>(null);
  const scrollAdjustRef = useRef(0);
  const geometryRef = useRef<ChecklistDragGeometry | null>(null);
  const dragPointRef = useRef<Point | null>(null);
  const dragStateRef = useRef<ChecklistDragState>(idleDrag);
  const projectedTargetRef = useRef<string | null>(null);
  const autoScrollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopAutoScroll = useCallback(() => {
    if (autoScrollRef.current) clearInterval(autoScrollRef.current);
    autoScrollRef.current = null;
  }, []);
  useEffect(() => stopAutoScroll, [stopAutoScroll]);
  const [moreMounted, setMoreMounted] = useState(false);
  const [moreOverlayOpacity] = useState(() => new Animated.Value(0));
  const [moreSheetOffset] = useState(() => new Animated.Value(320));
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveLoading, setMoveLoading] = useState(false);
  const [moveTargets, setMoveTargets] = useState<{ projects: { id: string; name: string; phases: { id: string; name: string }[] }[]; notebooks: { id: string; name: string; sections: { id: string; name: string; color: string }[] }[] }>({ projects: [], notebooks: [] });
  const openMore = useCallback(() => {
    setMoreMounted(true);
    moreOverlayOpacity.setValue(0);
    moreSheetOffset.setValue(320);
    Animated.parallel([
      Animated.timing(moreOverlayOpacity, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.timing(moreSheetOffset, { toValue: 0, duration: 220, useNativeDriver: true }),
    ]).start();
  }, [moreOverlayOpacity, moreSheetOffset]);
  const closeMore = useCallback(() => {
    Animated.parallel([
      Animated.timing(moreOverlayOpacity, { toValue: 0, duration: 160, useNativeDriver: true }),
      Animated.timing(moreSheetOffset, { toValue: 320, duration: 180, useNativeDriver: true }),
    ]).start(({ finished }) => { if (finished) setMoreMounted(false); });
  }, [moreOverlayOpacity, moreSheetOffset]);

  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [action, setAction] = useState<'items' | 'note' | null>(null);
  const [status, setStatus] = useState<SaveStatus>(note ? 'saved' : 'idle');
  const [error, setError] = useState<string | null>(null);
  const [savingExit, setDisabled] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareEmail, setShareEmail] = useState('');
  const [shareBusy, setShareBusy] = useState(false);
  const [shareError, setShareError] = useState('');
  const [shareRole, setShareRole] = useState(shared?.initial.role);
  const [shareUnavailable, setShareUnavailable] = useState(false);
  const [sharedSession] = useState(() => shared ? new SharedEditSession(client, shared.id, shared.initial.record) : null);

  const loadMoveTargets = useCallback(async () => {
    setMoveLoading(true);
    try {
      const [projects, notebooks] = await Promise.all([getProjects(), getNotebooks()]);
      const [projectPhases, notebookSections] = await Promise.all([
        Promise.all(projects.map((project) => getPhases(project.id))),
        Promise.all(notebooks.map((notebook) => getSections(notebook.id))),
      ]);
      setMoveTargets({
        projects: projects.map((project, index) => ({ id: project.id, name: project.name || 'Untitled project', phases: projectPhases[index].map((phase) => ({ id: phase.id, name: phase.name || 'Phase' })) })),
        notebooks: notebooks.map((notebook, index) => ({ id: notebook.id, name: notebook.name || 'Untitled notebook', sections: notebookSections[index].map((section) => ({ id: section.id, name: section.name || 'Section', color: section.color })) })),
      });
    } catch {
      setError('Could not load move destinations. Try again.');
    } finally {
      setMoveLoading(false);
    }
  }, [setError]);

  const openMove = useCallback(() => {
    closeMore();
    setMoveOpen(true);
    void loadMoveTargets();
  }, [closeMore, loadMoveTargets, setMoveOpen]);
  const disabled = savingExit || !!shared && (shareRole !== 'editor' || shareUnavailable);
  const leaving = useRef(false);
  const allowExit = useRef(false);
  const [autosave] = useState(() => new NoteAutosave(note, sharedSession ? (input) => sharedSession.save(input) : saveNoteDraft, (next, message) => {
    setStatus(next);
    setError(shared && next === 'error' ? 'Could not save your shared edit. Another edit or a connection problem may have interrupted it. Your unsaved text is still here.' : message ?? null);
  }));
  const [history] = useState(() => new NoteHistory());
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const syncHistory = useCallback(() => {
    setCanUndo(history.canUndo);
    setCanRedo(history.canRedo);
  }, [history]);



  const shareId = shared?.id;
  useEffect(() => {
    if (!shareId || !sharedSession) return;
    let live = true;
    let polling = false;
    const timer = setInterval(async () => {
      if (polling || AppState.currentState === 'background') return;
      polling = true;
      try {
        const next = await readSharedNote(client, shareId);
        if (!live) return;
        setShareRole(next.role);
        setShareUnavailable(false);
        if (next.record.revision < sharedSession.revision) return;
        const current = asEditorNote(next.record.note);
        if (!autosave.replaceBase(current)) return;
        sharedSession.replace(next.record);
        const fields = { title: current.title, body: current.kind === 'text' ? current.body : '', kind: current.kind,
          items: current.items, background: current.background, formats: current.formats ?? {}, labelId: null,
          workspace: current.workspace ?? 'personal', projectPhaseId: current.projectPhaseId ?? null, projectDefault: current.projectDefault ?? false,
          notebookSectionId: current.notebookSectionId ?? null };
        latest.current = fields as Required<NoteInput>;
        setDraft(fields as Required<NoteInput>);
        history.reset();
        syncHistory();
      } catch { if (live) setShareUnavailable(true); }
      finally { polling = false; }
    }, 5000);
    return () => { live = false; clearInterval(timer); };
  }, [client, shareId, sharedSession, autosave, history, syncHistory]);
  const ownedId = !shared ? note?.uuid : undefined;
  useEffect(() => {
    if (!ownedId) return;
    let live = true;
    const off = onNotesChanged((source) => {
      if (source !== 'cloud' || autosave.busy) return;
      void getNote(ownedId).then((current) => {
        if (!live || !current || !autosave.replaceBase(current)) return;
        const fields = { title: current.title, body: current.kind === 'text' ? current.body : '', kind: current.kind,
          items: current.items, background: current.background, formats: current.formats ?? {}, labelId: current.labelId ?? null,
          workspace: current.workspace ?? 'personal', projectPhaseId: current.projectPhaseId ?? null, projectDefault: current.projectDefault ?? false,
          notebookSectionId: current.notebookSectionId ?? null };
        latest.current = fields as Required<NoteInput>;
        setDraft(fields as Required<NoteInput>);
        history.reset();
        syncHistory();
      }).catch(() => undefined);
    });
    return () => { live = false; off(); };
  }, [ownedId, autosave, history, syncHistory]);
  const edit = (changes: Partial<Required<NoteInput>>, key = 'edit', group = false) => {
    if (leaving.current || disabled) return;
    history.record(latest.current, key, group);
    latest.current = { ...latest.current, ...changes };
    setDraft(latest.current);
    autosave.edit(latest.current);
    syncHistory();
  };
  const applyRevision = (next: EditorDraft | null) => {
    if (!next || leaving.current || disabled) return;
    Keyboard.dismiss();
    latest.current = next;
    setDraft(next);
    autosave.edit(next);
    syncHistory();
  };
  const undoEdit = () => {
    if (leaving.current || disabled) return;
    applyRevision(history.undo(latest.current));
  };
  const redoEdit = () => {
    if (leaving.current || disabled) return;
    applyRevision(history.redo(latest.current));
  };

  const applyMove = useCallback(async (work: (uuid: string) => Promise<void>, draftChanges?: Partial<Required<NoteInput>>) => {
    setMoveLoading(true);
    setError(null);
    try {
      const flushed = await autosave.flush();
      if (!flushed) throw new Error('Could not save the note before moving it. Try again.');
      const id = autosave.uuid;
      if (!id) {
        // Unsaved empty note: keep the destination in draft so first save lands there.
        if (draftChanges) edit(draftChanges, 'move');
        setMoveOpen(false);
        return;
      }
      await work(id);
      const current = await getNote(id);
      if (current) {
        autosave.replaceBase(current);
        const fields = { title: current.title, body: current.kind === 'text' ? current.body : '', kind: current.kind,
          items: current.items, background: current.background, formats: current.formats ?? {}, labelId: current.labelId ?? null,
          workspace: current.workspace ?? 'personal', projectPhaseId: current.projectPhaseId ?? null, projectDefault: current.projectDefault ?? false,
          notebookSectionId: current.notebookSectionId ?? null, canvas: current.canvas ?? emptyCanvas() };
        latest.current = fields as Required<NoteInput>;
        setDraft(fields as Required<NoteInput>);
      } else if (draftChanges) {
        // Move succeeded but note isn't readable in this view; keep local draft aligned.
        latest.current = { ...latest.current, ...draftChanges };
        setDraft(latest.current);
      }
      history.reset();
      syncHistory();
      setMoveOpen(false);
    } catch (e) {
      setMoveOpen(false);
      setError(e instanceof Error && e.message ? e.message : 'Could not move this note. Try again.');
    } finally {
      setMoveLoading(false);
    }
  }, [autosave, edit, history, syncHistory, setError, setMoveOpen]);

  const setItems = (change: (current: ChecklistItem[]) => ChecklistItem[], key = 'items', group = false) => {
    const items = change(latest.current.items);
    if (items === latest.current.items) return;
    const ids = new Set(items.map((item) => `item:${item.id}`));
    const formats = Object.fromEntries(Object.entries(latest.current.formats)
      .filter(([key]) => !key.startsWith('item:') || ids.has(key)));
    if (field.startsWith('item:') && !ids.has(field)) setField('title');
    edit({ items, formats }, key, group);
  };
  useEffect(() => {
    let changed = false;
    items.forEach((item) => {
      if (!rowOffsets.has(item.id)) { rowOffsets.set(item.id, new Animated.Value(0)); changed = true; }
    });
    if (changed) {
      // keep map stable; values are read by render
    }
  }, [items, rowOffsets]);

  const rowOffset = useCallback((id: string) => rowOffsets.get(id) ?? new Animated.Value(0), [rowOffsets]);

  const clearChecklistPreview = useCallback((animated = true) => {
    rowOffsets.forEach((value) => {
      value.stopAnimation();
      if (animated) Animated.timing(value, { toValue: 0, duration: 140, useNativeDriver: true }).start();
      else value.setValue(0);
    });
    projectedTargetRef.current = null;
  }, [rowOffsets]);

  const updateChecklistPreview = useCallback((state: ChecklistDragState) => {
    const geometry = geometryRef.current;
    if (!geometry || state.axis !== 'vertical') {
      clearChecklistPreview();
      return;
    }
    const fingerCenter = geometry.startCenter + state.offset.y;
    const target = checklistDropTarget(geometry.targets, fingerCenter, geometry.id);
    if (projectedTargetRef.current === target) return;
    projectedTargetRef.current = target;

    const sourceItems = latest.current.items;
    const projected = moveChecklistGroup(sourceItems, geometry.id, target);
    if (projected === sourceItems) { clearChecklistPreview(); return; }

    const tops = new Map<string, number>();
    let top = 0;
    for (const item of sourceItems) {
      tops.set(item.id, top);
      top += itemLayouts.current.get(item.id)?.height ?? 0;
    }
    let projectedTop = 0;
    const projectedTops = new Map<string, number>();
    for (const item of projected) {
      projectedTops.set(item.id, projectedTop);
      projectedTop += itemLayouts.current.get(item.id)?.height ?? 0;
    }

    const from = sourceItems.findIndex((item) => item.id === geometry.id);
    const source = sourceItems[from];
    const end = source && !source.indented ? checklistGroupEnd(sourceItems, from) : from + 1;
    const movingIds = new Set(sourceItems.slice(Math.max(0, from), Math.max(from + 1, end)).map((item) => item.id));

    sourceItems.forEach((item) => {
      const value = rowOffset(item.id);
      const next = movingIds.has(item.id) ? 0 : (projectedTops.get(item.id) ?? tops.get(item.id) ?? 0) - (tops.get(item.id) ?? 0);
      value.stopAnimation();
      Animated.timing(value, { toValue: next, duration: 140, useNativeDriver: true }).start();
    });
  }, [clearChecklistPreview, rowOffset]);

  // Drop targets are captured at drag start: their measured centers never move
  // under the finger while the row is being dragged or the view auto-scrolls.
  const applyChecklistDrop = (state: ChecklistDragState) => {
    const geometry = geometryRef.current;
    if (!geometry || state.axis !== 'vertical') return;
    const target = projectedTargetRef.current ?? checklistDropTarget(geometry.targets, geometry.startCenter + state.offset.y, geometry.id);
    if (target === geometry.id) return;
    setItems((previous) => moveChecklistGroup(previous, geometry.id, target), `move:${geometry.id}`);
  };
  const beginDrag = (id: string, point: Point, section: ChecklistItem[]) => {
    Keyboard.dismiss();
    clearChecklistPreview(false);
    const targets = section.flatMap((entry) => {
      const layout = itemLayouts.current.get(entry.id);
      if (!layout) return [];
      return [{ id: entry.id, center: layout.y + layout.height / 2 }];
    });
    const startCenter = targets.find((entry) => entry.id === id)?.center ?? 0;
    geometryRef.current = { id, startCenter, targets };
    dragItemRef.current = id;
    dragPointRef.current = point;
    dragStateRef.current = idleDrag;
    projectedTargetRef.current = id;
    scrollAdjustRef.current = 0;
    (checklistScroll.current as unknown as View | null)?.measureInWindow((_x: number, y: number, _width: number, height: number) => {
      viewportRef.current = { top: y, height };
    });
    stopAutoScroll();
    autoScrollRef.current = setInterval(() => {
      const pointer = dragPointRef.current;
      const viewport = viewportRef.current;
      if (!dragItemRef.current || !pointer || !viewport || dragStateRef.current.axis !== 'vertical') return;
      const step = checklistAutoScrollStep(pointer.y, viewport.top, viewport.height);
      if (!step) return;
      const max = Math.max(0, contentHeightRef.current - viewport.height);
      const y = Math.min(max, Math.max(0, scrollYRef.current + step));
      const applied = y - scrollYRef.current;
      if (!applied) return;
      scrollYRef.current = y;
      scrollAdjustRef.current += applied;
      checklistScroll.current?.scrollTo({ y, animated: false });
      const current = dragStateRef.current;
      const next = { ...current, offset: { ...current.offset, y: current.offset.y + applied } };
      dragStateRef.current = next;
      dragOffset.setValue(next.offset);
      updateChecklistPreview(next);
    }, 16);
    setDragItem(id);
  };
  const endDrag = (state: ChecklistDragState) => {
    applyChecklistDrop(state);
    stopAutoScroll();
    clearChecklistPreview(false);
    geometryRef.current = null;
    dragItemRef.current = null;
    dragPointRef.current = null;
    dragStateRef.current = idleDrag;
    scrollAdjustRef.current = 0;
    setDragItem(null);
  };
  const setBackground = (value: string, key = 'background') => edit({ background: value }, key);

  const finish = useCallback(async (exit: () => void, remove = false) => {
    if (leaving.current) return;
    leaving.current = true;
    setDisabled(true);
    try {
      if (!await autosave.flush()) return;
       if (remove && autosave.uuid) await setNoteTrashed(autosave.uuid, true);
      allowExit.current = true;
      exit();
    } catch {
      setError('Could not remove this note. Please try again.');
    } finally {
      if (!allowExit.current) { leaving.current = false; setDisabled(false); }
    }
  }, [autosave, setError]);
  const leave = useCallback(() => { void finish(closeEditor); }, [finish]);

  useEffect(() => navigation.addListener('beforeRemove', (event) => {
    if (allowExit.current || (!autosave.busy && !leaving.current)) return;
    event.preventDefault();
    void finish(() => navigation.dispatch(event.data.action));
  }), [autosave, finish, navigation]);
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (moreMounted) { closeMore(); return true; }
      leave();
      return true;
    });
    const app = AppState.addEventListener('change', (state) => { if (state !== 'active') void autosave.flush(); });
    const hide = () => { void autosave.flush(); };
    if (Platform.OS === 'web') window.addEventListener('pagehide', hide);
    return () => {
      back.remove(); app.remove();
      if (blurTimer.current) clearTimeout(blurTimer.current);
      if (hoverTimer.current) clearTimeout(hoverTimer.current);
      if (Platform.OS === 'web') window.removeEventListener('pagehide', hide);
      hide();
    };
  }, [autosave, closeMore, leave, moreMounted]);
  const [downloadedBackgroundUri, setDownloadedBackgroundUri] = useState<string | undefined>();
  const localBackgroundUri = localUriForBackgroundAsset(background);
  const resolvedBackgroundUri = localBackgroundUri ?? downloadedBackgroundUri;
  useEffect(() => {
    let active = true;
    const asset = parseCloudImageBackground(background);
    if (!asset || localUriForBackgroundAsset(background) || !cloud.signedIn) return () => { active = false; };
    void cloud.client.ensureBackgroundAsset(background).then((uri) => { if (active) setDownloadedBackgroundUri(uri); }).catch(() => undefined);
    return () => { active = false; };
  }, [background, cloud.client, cloud.signedIn]);

  const pickImage = async () => {
    if (shared) { setError('Background images can’t be attached to shared notes. Choose a built-in picture instead.'); return; }
    try {
      const uri = await importBackground();
      if (uri) setBackground(uri);
    } catch { setError('Could not import image. Choose a local image smaller than 20 MB.'); }
  };
  const customImage = localImageOptions(background, resolvedBackgroundUri);
  const image = customImage?.pending ? undefined : backgroundImage(background, resolvedBackgroundUri);
  const surface = (background !== 'default' && !image ? backgroundColor(background) : undefined) ?? theme.colors.surface;
  const lightIcons = prefersLightInk(surface);
  const ink = lightIcons ? lightColors.onPrimary : lightColors.onSurface;
  const hint = ink;
  const format = field.startsWith('paragraph:') ? paragraphFormat(draft.formats, Number(field.slice(10))) : draft.formats[field];
  const setFormat = (change: Partial<TextFormat>) => {
    edit({ formats: { ...latest.current.formats, [field]: { ...format, ...change } } }, `format:${field}`);
  };
  const { active, done } = splitChecklist(items);
  const selectedLabel = labels.find((label) => label.id === assignedLabelId);
  const labelBadge = selectedLabel ? <NoteLabelBadge label={selectedLabel} /> : undefined;
  const groups = useMemo(() => new Map(items.map((item, index) => [item.id, index])), [items]);
  const dragStart = dragItem === null ? -1 : groups.get(dragItem) ?? -1;
  const dragEnd = dragStart < 0 ? -1 : items[dragStart].indented ? dragStart + 1 : checklistGroupEnd(items, dragStart);
  const itemKey = (id: string) => `item:${id}`;
  const handleItemBackspace = (item: ChecklistItem) => {
    if (disabled) return false;
    const target = backspaceEmptyChecklistItem(latest.current.items, item.id);
    if (!target) return false;
    setItems(() => target.items, `delete:${item.id}`);
    if (target.previousId) setFocusItem(target.previousId);
    else {
      setFocusItem(null);
      setField('title');
      focusTitle();
    }
    return true;
  };
  const renderItem = (item: ChecklistItem, section: ChecklistItem[]) => {
    const index = groups.get(item.id) ?? -1;
    const dragging = index >= dragStart && index < dragEnd;
    const actionsVisible = showChecklistItemActions(field, hoverItem, item.id, Platform.OS === 'web');
    return <View key={item.id}
      onLayout={({ nativeEvent: { layout } }) => itemLayouts.current.set(item.id, layout)}
      {...(Platform.OS === 'web' ? {
        onPointerEnter: () => {
        if (hoverTimer.current) clearTimeout(hoverTimer.current);
        hoverTimer.current = null;
        setHoverItem(item.id);
      },
      onPointerLeave: () => {
        if (hoverTimer.current) clearTimeout(hoverTimer.current);
        hoverTimer.current = setTimeout(() => {
          setHoverItem((current) => current === item.id ? null : current);
        }, 120);
      },
    } : {})}>
    <Animated.View
    style={[styles.itemRow,
      { transform: [...(dragging ? dragOffset.getTranslateTransform() : []), { translateY: dragging ? 0 : rowOffset(item.id) }], zIndex: dragging ? 2 : 0 },
      dragging && { backgroundColor: surface, shadowColor: ink, shadowOpacity: 0.12, shadowRadius: 8, elevation: 2 }]}>
    <View style={styles.itemControl}>
      <ChecklistDragHandle disabled={disabled} color={hint} indented={!!item.indented}
        getLimits={() => ({ indent: theme.spacing[8], canIndent: !item.indented, canOutdent: !!item.indented })}
        getVisualAdjustment={() => scrollAdjustRef.current} offset={dragOffset}
        onStart={(point) => beginDrag(item.id, point, section)}
        onMove={(next, point) => {
          dragStateRef.current = next;
          dragPointRef.current = point;
          updateChecklistPreview(next);
        }}
        onEnd={(state) => {
          endDrag(state);
          if (state.axis === 'horizontal') {
            if (state.offset.x > 0) setItems((previous) => changeIndent(previous, item.id, true), `indent:${item.id}`);
            if (state.offset.x < 0) setItems((previous) => changeIndent(previous, item.id, false), `outdent:${item.id}`);
          }
        }} />
    </View>
    <View style={styles.itemControl}>
      <Checkbox.Android status={item.done ? 'checked' : 'unchecked'} disabled={disabled} color={ink} uncheckedColor={hint}
        accessibilityLabel={`${item.done ? 'Uncheck' : 'Check'} ${item.text || 'empty item'}`}
        onPress={() => setItems((previous) => setGroupDone(previous, item.id, !item.done), `check:${item.id}`)} />
    </View>
    <WrappingTextInput ref={(input) => { if (input) itemInputs.current.set(item.id, input); else itemInputs.current.delete(item.id); }}
      placeholder="List item" accessibilityLabel="Checklist item" underlineColorAndroid="transparent"
      autoFocus={focusItem === item.id} onFocus={() => {
        if (blurTimer.current) clearTimeout(blurTimer.current);
        blurTimer.current = null;
        setFocusItem(null); setField(itemKey(item.id));
        const layout = itemLayouts.current.get(item.id);
        if (Platform.OS !== 'web' && layout) checklistScroll.current?.scrollTo({ y: Math.max(0, layout.y - theme.spacing[8]), animated: true });
      }}
      onBlur={() => {
        const key = itemKey(item.id);
        if (blurTimer.current) clearTimeout(blurTimer.current);
        blurTimer.current = setTimeout(() => {
          if (actionItem.current === item.id) return;
          setField((current) => current === key ? 'title' : current);
        }, 100);
      }}
      onSubmitEditing={() => {
        if (latest.current.items.length >= 500) return;
        const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        setItems((previous) => insertItemAfter(previous, item.id, id), `add:${item.id}`);
        setFocusItem(id);
      }} submitBehavior="submit" returnKeyType="next"
      onKeyPress={(event) => {
        if (event.nativeEvent.key !== 'Backspace') return;
        if (handleItemBackspace(item)) event.preventDefault();
      }}
      placeholderTextColor={hint} value={item.text} maxLength={1000} editable={!disabled}
      onChangeText={(text) => setItems((previous) => updateItem(previous, item.id, { text }), itemKey(item.id), true)}
       style={[theme.fonts.bodyLarge, styles.item, textFormatStyle(draft.formats[itemKey(item.id)], ink, item.done),
         editorTextStyle([theme.fonts.bodyLarge, textFormatStyle(draft.formats[itemKey(item.id)], ink, item.done)])]} />
    <View style={styles.itemAction}>
      <IconButton icon="close" iconColor={hint} accessibilityLabel={`Delete item ${item.text || 'empty item'}`}
        disabled={disabled || !actionsVisible}
        style={{ opacity: actionsVisible ? 1 : 0 }}
        {...(Platform.OS === 'web' ? {
          onPointerEnter: () => {
            if (hoverTimer.current) clearTimeout(hoverTimer.current);
            hoverTimer.current = null;
            setHoverItem(item.id);
          },
        } : {})}
        onPressIn={() => {
          if (blurTimer.current) clearTimeout(blurTimer.current);
          actionItem.current = item.id;
        }} onPress={() => {
          actionItem.current = null;
          Keyboard.dismiss();
          setItems((previous) => removeChecklistItem(previous, item.id), `delete:${item.id}`);
          setField('title');
        }} />
    </View>
   </Animated.View>
    </View>;
  };

  if (shared && shareUnavailable) return <NoteEditorFrame onClose={() => {
    if (!autosave.busy) leave();
  }}>
    <Text>Shared access could not be verified. Your view will return if access is restored.</Text>
    {!autosave.busy && <Button onPress={leave}>{t('back')}</Button>}
    {autosave.busy && <Button onPress={() => { autosave.discardPending(); leave(); }}>Discard unsaved edit and close</Button>}
  </NoteEditorFrame>;
  return (
     <NoteEditorFrame color={surface} image={image} opacity={customImage?.opacity ?? defaultImageOpacity} lightIcons={lightIcons} fullscreen={Platform.OS === 'web' && fullscreen} onClose={() => {
       if (action) setAction(null);
       else if (moreMounted) closeMore();
       else leave();
     }}>
        <View style={[styles.row, { paddingHorizontal: theme.spacing[2], paddingVertical: theme.spacing[1], gap: theme.spacing[1] }]}>
          <IconButton icon="arrow-left" iconColor={ink} accessibilityLabel={t('back')} disabled={savingExit} onPress={leave} />
          {Platform.OS === 'web' && <IconButton icon={fullscreen ? 'arrow-collapse' : 'arrow-expand'} iconColor={ink}
            accessibilityLabel={fullscreen ? t('exitFullscreen') : t('fullscreen')}
            onPress={() => setFullscreen((value) => !value)} style={styles.roundedSquare} />}
          <View style={styles.fill} />
          {!shared && autosave.uuid && <IconButton icon={isPinned ? 'pin' : 'pin-outline'} iconColor={ink} accessibilityLabel={isPinned ? 'Unpin note' : 'Pin note'}
            disabled={disabled} onPress={async () => { try { const { setNoteFlag } = await import('../database/notes'); await setNoteFlag(autosave.uuid!, 'pinned', !isPinned); setIsPinned(!isPinned); } catch { setError('Could not update pin.'); } }} style={styles.roundedSquare} />}
          {!shared && autosave.uuid && <IconButton icon="share-variant-outline" iconColor={ink} accessibilityLabel="Share note"
            disabled={disabled} onPress={() => {
              if (!cloud.client.canShare) { setShareError('Sign in to a Seed account to share notes.'); setShareOpen(true); return; }
              setShareError(''); setShareOpen(true);
            }} style={styles.roundedSquare} />}
          {!shared && autosave.uuid && <IconButton icon="archive-outline" iconColor={ink} accessibilityLabel={isArchived ? 'Unarchive note' : 'Archive note'}
            disabled={disabled} onPress={async () => { try { const { setNoteFlag } = await import('../database/notes'); await setNoteFlag(autosave.uuid!, 'archived', !isArchived); setIsArchived(!isArchived); } catch { setError('Could not update archive.'); } }} style={styles.roundedSquare} />}
       </View>
       {kind !== 'canvas' && <View style={{ paddingHorizontal: theme.spacing[4], marginTop: theme.spacing[4] }}>
         <TextInput ref={titleInput} placeholder={t('title')} accessibilityLabel={t('title')} underlineColorAndroid="transparent"
             onFocus={() => setField('title')}
             placeholderTextColor={hint} style={[theme.fonts.headlineSmall, styles.field, textFormatStyle(draft.formats.title, ink),
                editorTextStyle([theme.fonts.headlineSmall, textFormatStyle(draft.formats.title, ink)])]}
            value={title} onChangeText={(text) => edit({ title: text }, 'title', true)} maxLength={NOTE_LIMITS.title} editable={!disabled} />
       </View>}
       <View style={styles.fill}>
          {kind === 'checklist' ?
          <KeyboardAwareScrollView ref={checklistScroll} scrollEnabled={!dragItem} keyboardBottomOffset={32}
            onScroll={({ nativeEvent }) => { scrollYRef.current = nativeEvent.contentOffset.y; }}
            onContentSizeChange={(_width, height) => { contentHeightRef.current = height; }}
            contentContainerStyle={[
              { flexGrow: 1, paddingHorizontal: theme.spacing[3], paddingVertical: theme.spacing[2], gap: theme.spacing[3] },
              dragItem && dragTouchStyle,
            ]}>
              <View style={{ gap: theme.spacing[6] * 0.75 }}>{active.map((item) => renderItem(item, active))}</View>
            <Button icon="plus" textColor={ink} style={styles.start} disabled={disabled || items.length >= 500} onPress={() => setItems((previous) => [
              ...previous, { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, text: '', done: false },
             ], 'add-item')}>{t('addItem')}</Button>
            {items.some((item) => item.done) && <Button textColor={ink} style={styles.start} icon={doneOpen ? 'chevron-up' : 'chevron-down'} accessibilityLabel="Toggle done items"
              onPress={() => setDoneOpen(!doneOpen)}>Done ({items.filter((item) => item.done).length})</Button>}
              {doneOpen && <View style={{ gap: theme.spacing[6] * 0.75 }}>{done.map((item) => renderItem(item, done))}</View>}
              {labelBadge}
          </KeyboardAwareScrollView> : kind === 'canvas' ? <CanvasNoteEditor
            doc={draft.canvas} disabled={disabled} onChange={(canvas) => edit({ canvas }, 'canvas')}
            title={title} ink={ink} hint={hint} onTitleChange={(value) => edit({ title: value }, 'title', true)}
            canUndo={canUndo} canRedo={canRedo} onUndo={undoEdit} onRedo={redoEdit}
            onMore={autosave.uuid ? openMore : undefined}
            labelName={selectedLabel?.name ?? ''} onLabel={() => void (async () => {
              try { setLabels(await getLabels()); setLabelsOpen(true); }
              catch { setError('Could not load labels. Try again.'); }
            })()}
            backgroundValue={background} backgroundActive={appearanceOpen} onBackgroundToggle={() => { setFormatOpen(false); setAppearanceOpen(!appearanceOpen); }}
            onBackgroundColor={(color) => setBackground(color ?? 'default')} onBackgroundImage={() => void pickImage()}
            backgroundPicker={appearanceOpen ? <NoteBackgroundPicker value={background} disabled={disabled} onSelect={setBackground}
              onColor={() => setColorOpen('background')} onImage={() => void pickImage()}
              onOpacity={() => setOpacityInput(String(Math.round((customImage?.opacity ?? defaultImageOpacity) * 100)))} /> : undefined} /> : <NoteParagraphEditor body={body} formats={draft.formats} ink={ink} hint={hint} disabled={disabled}
             footer={labelBadge} onFocus={setField} onEdit={(body, formats) => edit({ body, formats }, field, true)} />}
       </View>
       {appearanceOpen && kind !== 'canvas' && <NoteBackgroundPicker value={background} disabled={disabled} onSelect={setBackground}
         onColor={() => setColorOpen('background')} onImage={() => void pickImage()}
         onOpacity={() => setOpacityInput(String(Math.round((customImage?.opacity ?? defaultImageOpacity) * 100)))} />}
        {formatOpen && <ScrollView horizontal keyboardShouldPersistTaps="always" style={styles.palette}
          contentContainerStyle={{ alignItems: 'center', paddingHorizontal: theme.spacing[2], backgroundColor: theme.colors.surface }}>
          <Text>{field === 'title' ? 'Title' : field.startsWith('paragraph:') ? 'Paragraph' : 'Checklist item'}</Text>
         <Button compact onPress={() => setFormat({ heading: undefined })}>Body</Button>
         <Button compact mode={format?.heading === 1 ? 'contained' : 'text'} onPress={() => setFormat({ heading: 1 })}>H1</Button>
         <Button compact mode={format?.heading === 2 ? 'contained' : 'text'} onPress={() => setFormat({ heading: 2 })}>H2</Button>
         {(['bold', 'italic', 'underline'] as const).map((style) => <IconButton key={style} icon={`format-${style}`}
           accessibilityLabel={style} selected={!!format?.[style]} onPress={() => setFormat({ [style]: !format?.[style] })} />)}
          <Button compact onPress={() => setColorOpen('text')}>Text color</Button>
       </ScrollView>}
       {(error || shareUnavailable) && <View style={[styles.row, { paddingHorizontal: theme.spacing[4] }]}>
         <Text accessibilityLiveRegion="polite" style={[styles.fill, { color: theme.colors.error }]}>
           {error || 'Shared access could not be verified. Editing is paused.'}
         </Text>
         {status === 'error' && <Button onPress={() => void autosave.flush()}>Retry</Button>}
         {shared && status === 'error' && <Button onPress={() => { autosave.discardPending(); leave(); }}>Discard and close</Button>}
      </View>}
        {kind !== 'canvas' && <View style={[styles.row, { paddingHorizontal: theme.spacing[3], paddingBottom: theme.spacing[5], paddingTop: theme.spacing[2], gap: theme.spacing[1] }]}>
          <IconButton icon="palette-outline" iconColor={theme.colors.onPrimaryContainer} accessibilityLabel="Note background" accessibilityState={{ expanded: appearanceOpen }}
            disabled={disabled} onPress={() => { setFormatOpen(false); setAppearanceOpen(!appearanceOpen); }} style={[styles.roundIcon, { backgroundColor: theme.colors.primaryContainer, borderColor: theme.colors.outlineVariant }]} />
          <IconButton icon="format-text" iconColor={theme.colors.onPrimaryContainer} accessibilityLabel="Text formatting" accessibilityState={{ expanded: formatOpen }}
            disabled={disabled} onPress={() => {
              setAppearanceOpen(false);
              setFormatOpen(!formatOpen);
            }} style={[styles.roundIcon, { backgroundColor: theme.colors.primaryContainer, borderColor: theme.colors.outlineVariant }]} />
          {!shared && <IconButton icon="label-outline" iconColor={theme.colors.onPrimaryContainer} accessibilityLabel="Choose label" disabled={disabled} onPress={async () => {
            try { setLabels(await getLabels()); setLabelsOpen(true); }
            catch { setError('Could not load labels. Try again.'); }
          }} style={[styles.roundIcon, { backgroundColor: theme.colors.primaryContainer, borderColor: theme.colors.outlineVariant }]} />}
          <View style={styles.fill} />
          <IconButton icon="undo" iconColor={theme.colors.onPrimaryContainer} accessibilityLabel="Undo last edit"
            disabled={disabled || !canUndo} onPress={undoEdit} style={[styles.roundIcon, { backgroundColor: theme.colors.primaryContainer, borderColor: theme.colors.outlineVariant }]} />
          <IconButton icon="redo" iconColor={theme.colors.onPrimaryContainer} accessibilityLabel="Redo undone edit"
            disabled={disabled || !canRedo} onPress={redoEdit} style={[styles.roundIcon, { backgroundColor: theme.colors.primaryContainer, borderColor: theme.colors.outlineVariant }]} />
          {autosave.uuid && <IconButton icon="dots-vertical" iconColor={theme.colors.onPrimaryContainer} accessibilityLabel="More options" disabled={disabled} onPress={openMore} style={[styles.roundIcon, { backgroundColor: theme.colors.primaryContainer, borderColor: theme.colors.outlineVariant }]} />}
        </View>}
        <Portal>
          {membersOpen && autosave.uuid && <CollaboratorsDialog uuid={autosave.uuid} onClose={() => setMembersOpen(false)} />}
          <Dialog visible={shareOpen} onDismiss={() => { if (!shareBusy) { setShareOpen(false); setShareError(''); } }}>
            <Dialog.Title>Share note</Dialog.Title>
            <Dialog.Content style={{ gap: 8 }}>
              <Text>Enter a Seed account email. They will get an in-app invite and can accept or reject it.</Text>
              <AutoDismissTextInput label="Email address" autoCapitalize="none" keyboardType="email-address" autoCorrect={false}
                value={shareEmail} onChangeText={setShareEmail} maxLength={254} disabled={shareBusy} />
              {!!shareError && <Text accessibilityLiveRegion="polite" style={{ color: theme.colors.error }}>{shareError}</Text>}
            </Dialog.Content>
            <Dialog.Actions>
              <Button disabled={shareBusy} onPress={() => { setShareOpen(false); setShareError(''); }}>Cancel</Button>
              <Button loading={shareBusy} disabled={shareBusy || !cloud.client.canShare || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(shareEmail.trim())}
                onPress={() => {
                  const id = autosave.uuid;
                  if (!id) return;
                  setShareBusy(true); setShareError('');
                  void (async () => {
                    try {
                      await publishSharedStyle(id);
                      await client.sync();
                      await client.collaborate('invite', { uuid: id, email: shareEmail.trim(), role: 'editor' });
                      setShareEmail('');
                      setShareOpen(false);
                    } catch (e) {
                      setShareError(e instanceof Error && e.message ? e.message : 'Could not share this note. Check the email, your connection, and that sync is signed in.');
                    } finally { setShareBusy(false); }
                  })();
                }}>Share</Button>
            </Dialog.Actions>
          </Dialog>
         <Dialog visible={labelsOpen} onDismiss={() => setLabelsOpen(false)}>
           <Dialog.Title>Choose a label</Dialog.Title>
           <Dialog.ScrollArea style={{ maxHeight: 300 }}><ScrollView>
             <Button onPress={() => { edit({ labelId: null }, 'label:none'); setLabelsOpen(false); }}>No label</Button>
             {labels.map((label) => <Button key={label.id} icon={draft.labelId === label.id ? 'check' : 'label-outline'}
               onPress={() => { edit({ labelId: label.id }, `label:${label.id}`); setLabelsOpen(false); }}>{label.name}</Button>)}
           </ScrollView></Dialog.ScrollArea>
         </Dialog>
          {colorOpen && <NoteColorPicker key={colorOpen} title={colorOpen === 'text' ? 'Text color' : 'Background color'}
            initial={colorOpen === 'text' ? format?.color ?? '' : backgroundColor(background) ?? surface}
            onClose={() => setColorOpen(null)} onDefault={() => {
              if (colorOpen === 'text') setFormat({ color: undefined });
              else setBackground('default');
              setColorOpen(null);
            }} onApply={(hex) => {
              if (colorOpen === 'text') setFormat({ color: hex });
              else setBackground(hex);
              setColorOpen(null);
            }} />}
          <Dialog visible={opacityInput !== null} onDismiss={() => setOpacityInput(null)}>
            <Dialog.Title>Picture opacity</Dialog.Title>
            <Dialog.Content><AutoDismissTextInput accessibilityLabel="Picture opacity, 0 to 100 percent" placeholder="0–100%"
              keyboardType="number-pad" value={opacityInput ?? ''} maxLength={3}
              onChangeText={(value) => setOpacityInput(value.replace(/\D/g, ''))} /></Dialog.Content>
            <Dialog.Actions>
              <Button onPress={() => setOpacityInput(null)}>Cancel</Button>
              <Button disabled={!opacityInput || Number(opacityInput) > 100} onPress={() => {
                if (customImage && opacityInput !== null) setBackground(withImageOpacity(customImage.uri, Number(opacityInput)));
                setOpacityInput(null);
              }}>Apply</Button>
           </Dialog.Actions>
         </Dialog>
         <Dialog visible={moveOpen} onDismiss={() => { if (!moveLoading) setMoveOpen(false); }}>
           <Dialog.Title>Move note</Dialog.Title>
           <Dialog.ScrollArea style={{ maxHeight: 420 }}>
             <ScrollView keyboardShouldPersistTaps="handled">
               {moveLoading && <View style={{ paddingVertical: theme.spacing[4] }}><ActivityIndicator accessibilityLabel="Loading destinations" /></View>}
               <Text variant="labelLarge" style={{ paddingHorizontal: theme.spacing[4], paddingTop: theme.spacing[2], paddingBottom: theme.spacing[1] }}>Main notes</Text>
               {(['personal', 'work'] as const).map((workspace) => {
                 const selected = !draft.projectPhaseId && !draft.notebookSectionId && draft.workspace === workspace;
                 return <Button key={workspace} mode="text" icon={selected ? 'check' : (workspace === 'work' ? 'briefcase-outline' : 'home-outline')}
                   disabled={moveLoading} style={styles.moveItem}
                   onPress={() => void applyMove((id) => moveNoteToMain(id, workspace), { workspace, projectPhaseId: null, projectDefault: false, notebookSectionId: null })}>
                   {t(workspace)}
                 </Button>;
               })}
               {moveTargets.projects.length > 0 && <Text variant="labelLarge" style={{ paddingHorizontal: theme.spacing[4], paddingTop: theme.spacing[3], paddingBottom: theme.spacing[1] }}>Projects</Text>}
               {moveTargets.projects.map((project) => <View key={project.id}>
                 <Text variant="bodyMedium" style={{ paddingHorizontal: theme.spacing[4], paddingTop: theme.spacing[2], color: theme.colors.onSurfaceVariant }}>{project.name}</Text>
                 {project.phases.map((phase) => {
                   const selected = draft.projectPhaseId === phase.id;
                   return <Button key={phase.id} mode="text" icon={selected ? 'check' : 'folder-outline'} disabled={moveLoading} style={styles.moveItem}
                     onPress={() => void applyMove((id) => moveNoteToPhase(id, phase.id), { workspace: 'work', projectPhaseId: phase.id, projectDefault: false, notebookSectionId: null })}>
                     {phase.name}
                   </Button>;
                 })}
               </View>)}
               {moveTargets.notebooks.length > 0 && <Text variant="labelLarge" style={{ paddingHorizontal: theme.spacing[4], paddingTop: theme.spacing[3], paddingBottom: theme.spacing[1] }}>Notebooks</Text>}
               {moveTargets.notebooks.map((notebook) => <View key={notebook.id}>
                 <Text variant="bodyMedium" style={{ paddingHorizontal: theme.spacing[4], paddingTop: theme.spacing[2], color: theme.colors.onSurfaceVariant }}>{notebook.name}</Text>
                 {notebook.sections.map((section) => {
                   const selected = draft.notebookSectionId === section.id;
                   return <Button key={section.id} mode="text" icon={selected ? 'check' : 'book-outline'} disabled={moveLoading} style={styles.moveItem}
                     onPress={() => void applyMove((id) => moveNoteToSection(id, section.id), { projectPhaseId: null, projectDefault: false, notebookSectionId: section.id })}>
                     {section.name}
                   </Button>;
                 })}
               </View>)}
               {!moveLoading && moveTargets.projects.length === 0 && moveTargets.notebooks.length === 0 && <Text style={{ paddingHorizontal: theme.spacing[4], paddingVertical: theme.spacing[2], color: theme.colors.onSurfaceVariant }}>No projects or notebooks yet.</Text>}
             </ScrollView>
           </Dialog.ScrollArea>
           <Dialog.Actions>
             <Button onPress={() => setMoveOpen(false)} disabled={moveLoading}>Cancel</Button>
           </Dialog.Actions>
         </Dialog>
        <Dialog visible={action !== null} onDismiss={() => setAction(null)}>
           <Dialog.Title>{action === 'items' ? 'Delete checked items?' : 'Move note to trash?'}</Dialog.Title>
           <Dialog.Content><Text>{action === 'items' ? 'These items will be removed from the checklist.' : 'You can restore this note from Trash for 30 days.'}</Text></Dialog.Content>
          <Dialog.Actions>
            <Button disabled={disabled} onPress={() => setAction(null)}>Cancel</Button>
            <Button disabled={disabled} onPress={() => {
              if (action === 'items') { setItems(deleteCompleted, 'delete-completed'); setAction(null); }
              else { setAction(null); void finish(closeEditor, true); }
             }}>{action === 'items' ? 'Delete' : 'Move to trash'}</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
        {moreMounted && <View style={StyleSheet.absoluteFill}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: moreOverlayOpacity }]}>
            <View style={styles.sheetBackdrop} />
          </Animated.View>
          <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Close menu" onPress={closeMore} />
          <View pointerEvents="box-none" style={styles.sheetRoot}>
            <Animated.View style={[styles.sheet, { backgroundColor: theme.colors.surface, paddingBottom: (theme.spacing[6] || 24) + 16, transform: [{ translateY: moreSheetOffset }] }]}>
              <View style={[styles.sheetHandle, { backgroundColor: theme.colors.outlineVariant }]} />
              <Text style={{ paddingHorizontal: theme.spacing[4], paddingTop: theme.spacing[2], paddingBottom: theme.spacing[3], color: theme.colors.onSurfaceVariant }}>
                {(() => {
                  const ts = (note as any)?.updatedAt || (note as any)?.createdAt;
                  return ts ? `Last edited: ${new Date(ts).toLocaleString()}` : '';
                })()}
              </Text>
              {kind === 'checklist' && <Button mode="text" icon="checkbox-marked-circle-outline" onPress={() => { closeMore(); setItems(uncheckAll, 'uncheck-all'); }}>Uncheck all items</Button>}
              {kind === 'checklist' && <Button mode="text" icon="delete-sweep-outline" onPress={() => { closeMore(); setAction('items'); }}>Delete checked items</Button>}
              {!shared && <Button mode="text" icon="folder-arrow-right-outline" onPress={openMove}>Move</Button>}
              {autosave.uuid && !shared && <Button mode="text" icon="delete-outline" onPress={() => { closeMore(); setAction('note'); }}>Move to trash</Button>}
              <Button mode="text" icon="magnify" onPress={() => { closeMore(); setError('Search in note is not available yet.'); }}>Search in note</Button>
            </Animated.View>
          </View>
        </View>}
    </NoteEditorFrame>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  itemRow: { flexDirection: 'row', alignItems: 'flex-start' },
  itemControl: { height: 24, justifyContent: 'center' },
  itemAction: { width: 40, height: 24, justifyContent: 'center' },
  field: { padding: 0, outlineWidth: 0 },
  item: { flex: 1, minWidth: 0, paddingVertical: 0, outlineWidth: 0 },
  start: { alignSelf: 'flex-start' },
  palette: { flexGrow: 0, maxHeight: 144 },
  roundedSquare: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, borderColor: 'rgba(128,128,128,0.5)' },
  roundIcon: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, borderColor: 'rgba(128,128,128,0.45)' },
  sheetRoot: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'flex-end' },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginTop: 10, marginBottom: 6 },
  moveItem: { justifyContent: 'flex-start' },
});
