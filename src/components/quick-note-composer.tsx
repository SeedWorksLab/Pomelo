import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, TextInput, View } from 'react-native';
import { Button, Checkbox, IconButton } from 'react-native-paper';
import { router } from 'expo-router';
import { saveNoteDraft } from '../database/notes';
import type { ChecklistItem, NoteInput, Workspace } from '../models/note';
import { backspaceEmptyChecklistItem } from '../services/checklist-service';
import { useAppTheme } from '../theme';
import { useLanguage } from '../theme/language';

type Props = {
  workspace?: Workspace;
  labelId?: string | null;
  projectPhaseId?: string | null;
  notebookSectionId?: string | null;
  onCreated?: () => void;
  onError?: (message: string) => void;
};

export function QuickNoteComposer({ workspace = 'personal', labelId = null, projectPhaseId = null, notebookSectionId = null, onCreated, onError }: Props) {
  const theme = useAppTheme();
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'text' | 'checklist'>('text');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [items, setItems] = useState<ChecklistItem[]>([{ id: 'q1', text: '', done: false, indented: false }]);
  const [saving, setSaving] = useState(false);
  const wrapRef = useRef<View>(null);
  const bodyRef = useRef<TextInput>(null);
  const titleRef = useRef<TextInput>(null);
  const itemRefs = useRef(new Map<string, TextInput>());
  const focusAtEnd = (input: TextInput | null | undefined, column: number) => {
    if (!input) return;
    input.focus();
    if ('setSelectionRange' in input && typeof input.setSelectionRange === 'function') {
      input.setSelectionRange(column, column);
    } else input.setSelection?.(column, column);
  };

  const reset = useCallback(() => {
    setOpen(false);
    setKind('text');
    setTitle('');
    setBody('');
    setItems([{ id: 'q1', text: '', done: false, indented: false }]);
  }, []);

  const openAs = useCallback((nextKind: 'text' | 'checklist' = 'text') => {
    if (saving) return;
    setKind(nextKind);
    setOpen(true);
  }, [saving]);

  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => {
      if (kind === 'checklist') itemRefs.current.get(items[0]?.id)?.focus();
      else bodyRef.current?.focus();
    }, 0);
    return () => clearTimeout(id);
  }, [open, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useCallback(async () => {
    if (saving || !open) return;
    const trimmedTitle = title.trim();
    const cleanItems = kind === 'checklist' ? items.filter((item) => item.text.trim().length > 0) : [];
    const hasContent = trimmedTitle.length > 0 || (kind === 'text' ? body.trim().length > 0 : cleanItems.length > 0);
    if (!hasContent) { reset(); return; }
    setSaving(true);
    try {
      const input: NoteInput = {
        title: trimmedTitle,
        body: kind === 'text' ? body : '',
        kind,
        items: cleanItems,
        background: 'default',
        labelId,
        formats: {},
        workspace,
        projectPhaseId,
        notebookSectionId,
      };
      await saveNoteDraft(input, null);
      reset();
      onCreated?.();
    } catch (e) {
      onError?.(e instanceof Error ? e.message : 'Could not save the note. Try again.');
    } finally {
      setSaving(false);
    }
  }, [saving, open, title, body, kind, items, labelId, workspace, projectPhaseId, notebookSectionId, reset, onCreated, onError]);

  const handleBlur = useCallback(() => {
    setTimeout(() => {
      const active = (globalThis as { document?: { activeElement?: unknown } }).document?.activeElement;
      const wrap = wrapRef.current as unknown as { contains?: (node: unknown) => boolean } | null;
      if (wrap?.contains?.(active)) return;
      void save();
    }, 0);
  }, [save]);

  const addItem = useCallback(() => {
    setItems((current) => [...current, { id: `q${Date.now()}-${current.length}`, text: '', done: false, indented: false }]);
  }, []);

  if (Platform.OS !== 'web') return null;

  return <View ref={wrapRef} style={{ alignSelf: 'center', width: '100%', maxWidth: 720 }}>
    <View style={{
      borderRadius: theme.radii.large, borderWidth: 1, borderColor: theme.colors.outlineVariant,
      backgroundColor: theme.colors.surface, paddingHorizontal: theme.spacing[2], paddingVertical: open ? theme.spacing[2] : 0,
      gap: open ? theme.spacing[2] : 0,
    }}>
      {!open ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 40 }}>
          <TextInput
            value=""
            onChangeText={(text) => { openAs('text'); setBody(text); }}
            onFocus={() => openAs('text')}
            placeholder={t('paragraph')}
            placeholderTextColor={theme.colors.onSurfaceVariant}
            accessibilityLabel={t('paragraph')}
            style={{ flex: 1, fontSize: 15, color: theme.colors.onSurface, minHeight: 40, paddingHorizontal: 4, paddingVertical: 8, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } as any : {}) }}
          />
          <IconButton size={20} style={{ margin: 0 }} icon="checkbox-marked-outline" accessibilityLabel={t('checklist')} onPress={() => openAs('checklist')} />
          <IconButton size={20} style={{ margin: 0 }} icon="gesture" accessibilityLabel={t('canvas')} onPress={() => {
            const params: Record<string, string> = { kind: 'canvas', workspace };
            if (labelId) params.labelId = labelId;
            if (projectPhaseId) params.projectPhaseId = projectPhaseId;
            if (notebookSectionId) params.notebookSectionId = notebookSectionId;
            router.push({ pathname: '/note', params });
          }} />
        </View>
      ) : (
        <View onStartShouldSetResponder={() => true}>
          <TextInput
            ref={titleRef}
            value={title}
            onChangeText={setTitle}
            placeholder={t('title')}
            placeholderTextColor={theme.colors.onSurfaceVariant}
            editable={!saving}
            onBlur={handleBlur}
            style={{ fontSize: 16, fontWeight: '600', color: theme.colors.onSurface, paddingVertical: 6, paddingHorizontal: 4, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } as any : {}) }}
          />
          {kind === 'text' ? (
            <TextInput
              ref={bodyRef}
              value={body}
              onChangeText={setBody}
              placeholder={t('paragraph')}
              placeholderTextColor={theme.colors.onSurfaceVariant}
              editable={!saving}
              multiline
              autoFocus
              onBlur={handleBlur}
              style={{ fontSize: 15, color: theme.colors.onSurface, paddingVertical: 6, paddingHorizontal: 4, minHeight: 44, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } as any : {}) }}
            />
          ) : (
            <View style={{ gap: 2 }}>
              {items.map((item, index) => (
                <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Checkbox status={item.done ? 'checked' : 'unchecked'}
                    onPress={() => setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, done: !entry.done } : entry))} />
                  <TextInput
                    ref={(ref) => { if (ref) itemRefs.current.set(item.id, ref); else itemRefs.current.delete(item.id); }}
                    value={item.text}
                    onChangeText={(text) => setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, text } : entry))}
                    placeholder={t('addItem')}
                    placeholderTextColor={theme.colors.onSurfaceVariant}
                    editable={!saving}
                    autoFocus={index === 0}
                    onKeyPress={(event) => {
                      if (event.nativeEvent.key !== 'Backspace') return;
                      const target = backspaceEmptyChecklistItem(items, item.id);
                      if (!target) return;
                      event.preventDefault();
                      setItems(target.items);
                      const previous = target.previousId;
                      setTimeout(() => {
                        if (previous) focusAtEnd(itemRefs.current.get(previous), target.items.find((entry) => entry.id === previous)?.text.length ?? 0);
                        else focusAtEnd(titleRef.current, title.length);
                      }, 0);
                    }}
                    onSubmitEditing={() => {
                      const next: ChecklistItem = { id: `q${Date.now()}-${items.length}`, text: '', done: false, indented: false };
                      setItems((current) => {
                        const i = current.findIndex((entry) => entry.id === item.id);
                        const copy = [...current];
                        copy.splice(i + 1, 0, next);
                        return copy;
                      });
                      setTimeout(() => itemRefs.current.get(next.id)?.focus(), 0);
                    }}
                    onBlur={handleBlur}
                    style={{ flex: 1, fontSize: 15, color: theme.colors.onSurface, paddingVertical: 6, paddingHorizontal: 4, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } as any : {}) }}
                  />
                </View>
              ))}
              <Button compact icon="plus" style={{ alignSelf: 'flex-start' }} onPress={addItem}>{t('addItem')}</Button>
            </View>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <IconButton
                icon={kind === 'checklist' ? 'text' : 'checkbox-marked-outline'}
                accessibilityLabel={kind === 'checklist' ? t('text') : t('checklist')}
                onPress={() => {
                  if (kind === 'text') {
                    const seeded = body.trim().length > 0
                      ? body.split(/\n+/).map((line, i) => ({ id: `q${Date.now()}-${i}`, text: line, done: false, indented: false } as ChecklistItem))
                      : [{ id: `q${Date.now()}`, text: '', done: false, indented: false } as ChecklistItem];
                    setItems(seeded);
                    setKind('checklist');
                    setTimeout(() => itemRefs.current.get(seeded[0]?.id)?.focus(), 0);
                  } else {
                    const joined = items.map((item) => item.text).filter((line) => line.length > 0).join('\n');
                    setBody(joined);
                    setKind('text');
                    setTimeout(() => bodyRef.current?.focus(), 0);
                  }
                }}
              />
              <IconButton icon="gesture" accessibilityLabel={t('canvas')} onPress={() => {
                const params: Record<string, string> = { kind: 'canvas', workspace };
                if (labelId) params.labelId = labelId;
                if (projectPhaseId) params.projectPhaseId = projectPhaseId;
                if (notebookSectionId) params.notebookSectionId = notebookSectionId;
                reset();
                router.push({ pathname: '/note', params });
              }} />
            </View>
            <Button compact loading={saving} onPress={() => void save()}>{t('save')}</Button>
          </View>
        </View>
      )}
    </View>
  </View>;
}
