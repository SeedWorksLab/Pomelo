import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, BackHandler, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { ActivityIndicator, Button, Checkbox, Dialog, IconButton, Menu, Portal, Text } from 'react-native-paper';
import { NoteEditorFrame } from '../components/note-editor-frame';
import { getNote, saveNoteDraft, setNoteTrashed } from '../database/notes';
import { getLabels } from '../database/labels';
import { NOTE_LIMITS, type ChecklistItem, type Label, type Note, type NoteInput, type TextFormat } from '../models/note';
import { NoteAutosave, type SaveStatus } from '../services/note-autosave';
import { useAppTheme } from '../theme';
import { backgroundColor, backgroundImage, defaultImageOpacity, localImageOptions, withImageOpacity } from '../theme/backgrounds';
import { importBackground } from '../integrations/local-images';
import { changeIndent, checklistGroupEnd, deleteCompleted, insertItemAfter, moveChecklistGroup, removeChecklistItem, setGroupDone, splitChecklist, uncheckAll, updateItem } from '../services/checklist-service';
import { ChecklistDragHandle } from '../components/checklist-drag-handle';
import { textFormatStyle } from '../services/text-format';
import { prefersLightInk } from '../services/color-picker';
import { lightColors } from '../theme/tokens/colors';
import { paragraphFormat } from '../services/note-paragraphs';
import { NoteParagraphEditor } from '../components/note-paragraph-editor';
import { NoteBackgroundPicker } from '../components/note-background-picker';
import { NoteColorPicker } from '../components/note-color-picker';
import { asEditorNote, readSharedNote, SharedEditSession, type SharedNote } from '../cloud/collaboration';
import { useCloud } from '../cloud/provider';
import { CollaboratorsDialog } from '../components/collaborators-dialog';
import { useLanguage } from '../theme/language';
import { onNotesChanged } from '../services/note-events';
import { NoteLabelBadge } from '../components/note-label-badge';

function closeEditor() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export default function NoteScreen() {
  const { uuid, kind: requestedKind, labelId, shared, workspace, projectPhaseId } = useLocalSearchParams<{ uuid?: string; kind?: string; labelId?: string; shared?: string; workspace?: string; projectPhaseId?: string }>();
  if (shared) return <SharedEditorLoader key={shared} id={shared} />;
  return <EditorLoader key={uuid ?? requestedKind ?? 'new'} uuid={uuid} labelId={labelId}
    kind={requestedKind === 'checklist' ? 'checklist' : 'text'} workspace={workspace === 'work' ? 'work' : 'personal'} projectPhaseId={projectPhaseId} />;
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

function EditorLoader({ uuid, kind, labelId, workspace, projectPhaseId }: { uuid?: string; kind: Note['kind']; labelId?: string; workspace: 'personal' | 'work'; projectPhaseId?: string }) {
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
  return <NoteEditor note={note} newKind={kind} initialLabelId={labelId} initialWorkspace={workspace} projectPhaseId={projectPhaseId} />;
}

function NoteEditor({ note, newKind, initialLabelId, initialWorkspace, projectPhaseId, shared }: {
  note: Note | null; newKind: Note['kind']; initialLabelId?: string; initialWorkspace?: 'personal' | 'work'; projectPhaseId?: string; shared?: { id: string; initial: SharedNote };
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
  }));
  const [isPinned, setIsPinned] = useState(note?.pinned ?? false);
  const [isArchived, setIsArchived] = useState(note?.archived ?? false);
  const latest = useRef(draft);
  const { title, body, kind, items, background } = draft;
  const [doneOpen, setDoneOpen] = useState(false);
  const [focusItem, setFocusItem] = useState<string | null>(null);
  const [field, setField] = useState(newKind === 'checklist' || note?.kind === 'checklist' ? 'title' : 'paragraph:0');
  const [formatOpen, setFormatOpen] = useState(false);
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
  const [itemMenu, setItemMenu] = useState<string | null>(null);
  const [dragItem, setDragItem] = useState<string | null>(null);
  const [dragOffset] = useState(() => new Animated.ValueXY());
  const itemLayouts = useRef(new Map<string, { y: number; height: number }>());
  const [menu, setMenu] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [action, setAction] = useState<'items' | 'note' | null>(null);
  const [status, setStatus] = useState<SaveStatus>(note ? 'saved' : 'idle');
  const [error, setError] = useState<string | null>(null);
  const [savingExit, setDisabled] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [shareRole, setShareRole] = useState(shared?.initial.role);
  const [shareUnavailable, setShareUnavailable] = useState(false);
  const [sharedSession] = useState(() => shared ? new SharedEditSession(client, shared.id, shared.initial.record) : null);
  const disabled = savingExit || !!shared && (shareRole !== 'editor' || shareUnavailable);
  const leaving = useRef(false);
  const allowExit = useRef(false);
  const [autosave] = useState(() => new NoteAutosave(note, sharedSession ? (input) => sharedSession.save(input) : saveNoteDraft, (next, message) => {
    setStatus(next);
    setError(shared && next === 'error' ? 'Could not save your shared edit. Another edit or a connection problem may have interrupted it. Your unsaved text is still here.' : message ?? null);
  }));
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
          workspace: current.workspace ?? 'personal', projectPhaseId: current.projectPhaseId ?? null, projectDefault: current.projectDefault ?? false };
        latest.current = fields as Required<NoteInput>;
        setDraft(fields as Required<NoteInput>);
      } catch { if (live) setShareUnavailable(true); }
      finally { polling = false; }
    }, 5000);
    return () => { live = false; clearInterval(timer); };
  }, [client, shareId, sharedSession, autosave]);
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
          workspace: current.workspace ?? 'personal', projectPhaseId: current.projectPhaseId ?? null, projectDefault: current.projectDefault ?? false };
        latest.current = fields as Required<NoteInput>;
        setDraft(fields as Required<NoteInput>);
      }).catch(() => undefined);
    });
    return () => { live = false; off(); };
  }, [ownedId, autosave]);
  const edit = (changes: Partial<Required<NoteInput>>) => {
    if (leaving.current || disabled) return;
    latest.current = { ...latest.current, ...changes };
    setDraft(latest.current);
    autosave.edit(latest.current);
  };
  const setItems = (change: (current: ChecklistItem[]) => ChecklistItem[]) => {
    const items = change(latest.current.items);
    if (items === latest.current.items) return;
    const ids = new Set(items.map((item) => `item:${item.id}`));
    const formats = Object.fromEntries(Object.entries(latest.current.formats)
      .filter(([key]) => !key.startsWith('item:') || ids.has(key)));
    if (field.startsWith('item:') && !ids.has(field)) setField('title');
    edit({ items, formats });
  };
  const setBackground = (value: string) => edit({ background: value });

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
    const back = BackHandler.addEventListener('hardwareBackPress', () => { leave(); return true; });
    const app = AppState.addEventListener('change', (state) => { if (state !== 'active') void autosave.flush(); });
    const hide = () => { void autosave.flush(); };
    if (Platform.OS === 'web') window.addEventListener('pagehide', hide);
    return () => {
      back.remove(); app.remove();
      if (Platform.OS === 'web') window.removeEventListener('pagehide', hide);
      hide();
    };
  }, [autosave, leave]);
  const pickImage = async () => {
    if (shared) { setError('Personal pictures aren’t uploaded to shared notes. Choose a built-in picture instead.'); return; }
    try {
      const uri = await importBackground();
      if (uri) setBackground(uri);
    } catch { setError('Could not import image. Choose a local image smaller than 20 MB.'); }
  };
  const image = backgroundImage(background);
  const customImage = localImageOptions(background);
  const surface = (background !== 'default' && !image ? backgroundColor(background) : undefined) ?? theme.colors.surface;
  const lightIcons = prefersLightInk(surface);
  const ink = lightIcons ? lightColors.onPrimary : lightColors.onSurface;
  const hint = ink;
  const format = field.startsWith('paragraph:') ? paragraphFormat(draft.formats, Number(field.slice(10))) : draft.formats[field];
  const setFormat = (change: Partial<TextFormat>) => {
    edit({ formats: { ...latest.current.formats, [field]: { ...format, ...change } } });
  };
  const { active, done } = splitChecklist(items);
  const selectedLabel = labels.find((label) => label.id === assignedLabelId);
  const labelBadge = selectedLabel ? <NoteLabelBadge label={selectedLabel} /> : undefined;
  const groups = useMemo(() => new Map(items.map((item, index) => [item.id, index])), [items]);
  const dragStart = dragItem === null ? -1 : groups.get(dragItem) ?? -1;
  const dragEnd = dragStart < 0 ? -1 : items[dragStart].indented ? dragStart + 1 : checklistGroupEnd(items, dragStart);
  const itemKey = (id: string) => `item:${id}`;
  const moveInGroup = (item: ChecklistItem, section: ChecklistItem[], direction: number) => {
    const index = section.findIndex((entry) => entry.id === item.id);
    const target = direction === 1 && !item.indented ? checklistGroupEnd(section, index) : index + direction;
    if (section[target]) setItems((previous) => moveChecklistGroup(previous, item.id, section[target].id));
  };
  const renderItem = (item: ChecklistItem, section: ChecklistItem[]) => {
    const index = groups.get(item.id) ?? -1;
    const dragging = index >= dragStart && index < dragEnd;
    return <Animated.View key={item.id}
    onLayout={({ nativeEvent: { layout } }) => itemLayouts.current.set(item.id, layout)}
    style={[styles.row,
      dragging && { zIndex: 2, backgroundColor: surface, transform: dragOffset.getTranslateTransform() }]}>
    <ChecklistDragHandle disabled={disabled} color={hint} indented={!!item.indented}
      offset={dragOffset} onStart={() => setDragItem(item.id)} onEnd={(delta) => {
        setDragItem(null);
        const horizontal = Math.abs(delta.x) >= 24 && Math.abs(delta.x) > Math.abs(delta.y) * 1.2;
        if (horizontal) {
          if (delta.x > 0 && !item.indented) setItems((previous) => changeIndent(previous, item.id, true));
          if (delta.x < 0 && item.indented) setItems((previous) => changeIndent(previous, item.id, false));
          return;
        }
        const index = section.findIndex((entry) => entry.id === item.id);
        const start = itemLayouts.current.get(item.id);
        if (!start || index < 0 || Math.abs(delta.y) < 8) return;
        const y = start.y + start.height / 2 + delta.y;
        let closest = index;
        let distance = Math.abs(delta.y);
        section.forEach((entry, target) => {
          const layout = itemLayouts.current.get(entry.id);
          if (!layout) return;
          const gap = Math.abs(y - layout.y - layout.height / 2);
          if (gap < distance) { distance = gap; closest = target; }
        });
        if (closest !== index) setItems((previous) => moveChecklistGroup(previous, item.id, section[closest].id));
      }} />
    <Checkbox.Android status={item.done ? 'checked' : 'unchecked'} disabled={disabled} color={ink} uncheckedColor={hint}
      accessibilityLabel={`${item.done ? 'Uncheck' : 'Check'} ${item.text || 'empty item'}`}
       onPress={() => setItems((previous) => setGroupDone(previous, item.id, !item.done))} />
    <TextInput placeholder="List item" accessibilityLabel="Checklist item" underlineColorAndroid="transparent"
      autoFocus={focusItem === item.id} onFocus={() => { setFocusItem(null); setField(itemKey(item.id)); }}
      onSubmitEditing={() => {
        if (latest.current.items.length >= 500) return;
        const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        setItems((previous) => insertItemAfter(previous, item.id, id));
        setFocusItem(id);
      }} submitBehavior="submit" returnKeyType="next"
      placeholderTextColor={hint} value={item.text} maxLength={1000} editable={!disabled}
      onChangeText={(text) => setItems((previous) => updateItem(previous, item.id, { text }))}
       style={[theme.fonts.bodyLarge, styles.item, textFormatStyle(draft.formats[itemKey(item.id)], ink, item.done)]} />
    <Menu visible={itemMenu === item.id} onDismiss={() => setItemMenu(null)} anchor={
      <IconButton icon="dots-vertical" iconColor={hint} accessibilityLabel={`Options for ${item.text || 'empty item'}`}
        disabled={disabled} onPress={() => setItemMenu(item.id)} />
    }>
      <Menu.Item title={item.indented ? 'Outdent item' : 'Indent item'} onPress={() => {
        setItemMenu(null);
         setItems((previous) => changeIndent(previous, item.id, !item.indented));
      }} />
       <Menu.Item title="Move item up" onPress={() => { setItemMenu(null); moveInGroup(item, section, -1); }} />
       <Menu.Item title="Move item down" onPress={() => { setItemMenu(null); moveInGroup(item, section, 1); }} />
      <Menu.Item title="Delete item" onPress={() => {
        setItemMenu(null);
         setItems((previous) => removeChecklistItem(previous, item.id));
      }} />
    </Menu>
   </Animated.View>;
  };

  if (shared && shareUnavailable) return <NoteEditorFrame onClose={() => {
    if (!autosave.busy) leave();
  }}>
    <Text>Shared access could not be verified. Your view will return if access is restored.</Text>
    {!autosave.busy && <Button onPress={leave}>{t('back')}</Button>}
    {autosave.busy && <Button onPress={() => { autosave.discardPending(); leave(); }}>Discard unsaved edit and close</Button>}
  </NoteEditorFrame>;
  return (
     <NoteEditorFrame color={surface} image={image} opacity={customImage?.opacity ?? defaultImageOpacity} lightIcons={lightIcons} onClose={() => {
       if (action) setAction(null);
       else if (menu) setMenu(false);
       else leave();
     }}>
        <View style={[styles.row, { paddingHorizontal: theme.spacing[2], paddingVertical: theme.spacing[1], gap: theme.spacing[1] }]}>
          <IconButton icon="arrow-left" iconColor={ink} accessibilityLabel={t('back')} disabled={savingExit} onPress={leave} />
          <View style={styles.fill} />
          {!shared && autosave.uuid && <IconButton icon={isPinned ? 'pin' : 'pin-outline'} iconColor={ink} accessibilityLabel={isPinned ? 'Unpin note' : 'Pin note'}
            disabled={disabled} onPress={async () => { try { const { setNoteFlag } = await import('../database/notes'); await setNoteFlag(autosave.uuid!, 'pinned', !isPinned); setIsPinned(!isPinned); } catch { setError('Could not update pin.'); } }} style={styles.roundedSquare} />}
          {!shared && cloud.client.canShare && <IconButton icon="account-multiple-plus-outline" iconColor={ink}
            accessibilityLabel={t('collaborators')} disabled={disabled || !autosave.uuid} onPress={async () => { if (await autosave.flush()) setMembersOpen(true); }}
            style={styles.roundedSquare} />}
          {!shared && autosave.uuid && <IconButton icon="archive-outline" iconColor={ink} accessibilityLabel={isArchived ? 'Unarchive note' : 'Archive note'}
            disabled={disabled} onPress={async () => { try { const { setNoteFlag } = await import('../database/notes'); await setNoteFlag(autosave.uuid!, 'archived', !isArchived); setIsArchived(!isArchived); } catch { setError('Could not update archive.'); } }} style={styles.roundedSquare} />}
       </View>
       <View style={{ paddingHorizontal: theme.spacing[4], marginTop: theme.spacing[7] }}>
         <TextInput placeholder={t('title')} accessibilityLabel={t('title')} underlineColorAndroid="transparent"
             onFocus={() => setField('title')}
             placeholderTextColor={hint} style={[theme.fonts.headlineSmall, styles.field, textFormatStyle(draft.formats.title, ink)]}
            value={title} onChangeText={(text) => edit({ title: text })} maxLength={NOTE_LIMITS.title} editable={!disabled} />
       </View>
       <View style={styles.fill}>
          {kind === 'checklist' ?
          <ScrollView scrollEnabled={!dragItem} keyboardShouldPersistTaps="always" contentContainerStyle={{
            flexGrow: 1, paddingHorizontal: theme.spacing[3], paddingVertical: theme.spacing[2], gap: theme.spacing[3],
         }}>
              <View>{active.map((item) => renderItem(item, active))}</View>
            <Button icon="plus" textColor={ink} style={styles.start} disabled={disabled || items.length >= 500} onPress={() => setItems((previous) => [
              ...previous, { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, text: '', done: false },
             ])}>{t('addItem')}</Button>
            {items.some((item) => item.done) && <Button textColor={ink} style={styles.start} icon={doneOpen ? 'chevron-up' : 'chevron-down'} accessibilityLabel="Toggle done items"
              onPress={() => setDoneOpen(!doneOpen)}>Done ({items.filter((item) => item.done).length})</Button>}
              {doneOpen && <View>{done.map((item) => renderItem(item, done))}</View>}
              {labelBadge}
          </ScrollView> : <NoteParagraphEditor body={body} formats={draft.formats} ink={ink} hint={hint} disabled={disabled}
             footer={labelBadge} onFocus={setField} onEdit={(body, formats) => edit({ body, formats })} />}
       </View>
       {appearanceOpen && <NoteBackgroundPicker value={background} disabled={disabled} onSelect={setBackground}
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
        <View style={[styles.row, { paddingHorizontal: theme.spacing[3], paddingBottom: theme.spacing[5], paddingTop: theme.spacing[2], gap: theme.spacing[1] }]}>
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
         {(autosave.uuid || kind === 'checklist') && <IconButton icon="dots-vertical" iconColor={theme.colors.onPrimaryContainer} accessibilityLabel="More options" disabled={disabled} onPress={() => setMoreOpen(true)} style={[styles.roundIcon, { backgroundColor: theme.colors.primaryContainer, borderColor: theme.colors.outlineVariant }]} />}
       </View>
        <Portal>
          {membersOpen && autosave.uuid && <CollaboratorsDialog uuid={autosave.uuid} onClose={() => setMembersOpen(false)} />}
         <Dialog visible={labelsOpen} onDismiss={() => setLabelsOpen(false)}>
           <Dialog.Title>Choose a label</Dialog.Title>
           <Dialog.ScrollArea style={{ maxHeight: 300 }}><ScrollView>
             <Button onPress={() => { edit({ labelId: null }); setLabelsOpen(false); }}>No label</Button>
             {labels.map((label) => <Button key={label.id} icon={draft.labelId === label.id ? 'check' : 'label-outline'}
               onPress={() => { edit({ labelId: label.id }); setLabelsOpen(false); }}>{label.name}</Button>)}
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
            <Dialog.Content><TextInput accessibilityLabel="Picture opacity, 0 to 100 percent" placeholder="0–100%"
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
        <Dialog visible={action !== null} onDismiss={() => setAction(null)}>
           <Dialog.Title>{action === 'items' ? 'Delete checked items?' : 'Move note to trash?'}</Dialog.Title>
           <Dialog.Content><Text>{action === 'items' ? 'These items will be removed from the checklist.' : 'You can restore this note from Trash for 30 days.'}</Text></Dialog.Content>
          <Dialog.Actions>
            <Button disabled={disabled} onPress={() => setAction(null)}>Cancel</Button>
            <Button disabled={disabled} onPress={() => {
              if (action === 'items') { setItems(deleteCompleted); setAction(null); }
              else { setAction(null); void finish(closeEditor, true); }
             }}>{action === 'items' ? 'Delete' : 'Move to trash'}</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
        <Modal visible={moreOpen} transparent animationType="slide" onRequestClose={() => setMoreOpen(false)}>
          <Pressable style={styles.sheetBackdrop} onPress={() => setMoreOpen(false)} />
          <View style={[styles.sheet, { backgroundColor: theme.colors.surface, paddingBottom: (theme.spacing[6] || 24) + 16 }]}>
            <View style={styles.sheetHandle} />
            <Text style={{ paddingHorizontal: theme.spacing[4], paddingTop: theme.spacing[2], paddingBottom: theme.spacing[3], color: theme.colors.onSurfaceVariant }}>
              {(() => {
                const ts = (note as any)?.updatedAt || (note as any)?.createdAt;
                return ts ? `Last edited: ${new Date(ts).toLocaleString()}` : '';
              })()}
            </Text>
            {kind === 'checklist' && <Button mode="text" icon="checkbox-marked-circle-outline" onPress={() => { setItems(uncheckAll); setMoreOpen(false); }}>Uncheck all items</Button>}
            {kind === 'checklist' && <Button mode="text" icon="delete-sweep-outline" onPress={() => { setAction('items'); setMoreOpen(false); }}>Delete checked items</Button>}
            {!shared && !draft.projectPhaseId && <Button mode="text" icon="swap-horizontal" onPress={() => { edit({ workspace: draft.workspace === 'work' ? 'personal' : 'work' }); setMoreOpen(false); }}>{`${t('moveTo')} ${t(draft.workspace === 'work' ? 'personal' : 'work')}`}</Button>}
            {autosave.uuid && !shared && <Button mode="text" icon="delete-outline" onPress={() => { setAction('note'); setMoreOpen(false); }}>Delete note</Button>}
            <Button mode="text" icon="magnify" onPress={() => { setMoreOpen(false); setError('Search in note is not available yet.'); }}>Search in note</Button>
          </View>
        </Modal>
    </NoteEditorFrame>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  field: { padding: 0, outlineWidth: 0 },
  item: { flex: 1, minWidth: 0, paddingVertical: 0, outlineWidth: 0 },
  start: { alignSelf: 'flex-start' },
  palette: { flexGrow: 0, maxHeight: 144 },
  roundedSquare: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, borderColor: 'rgba(128,128,128,0.5)' },
  roundIcon: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, borderColor: 'rgba(128,128,128,0.45)' },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(0,0,0,0.2)', marginTop: 10, marginBottom: 6 },
});
