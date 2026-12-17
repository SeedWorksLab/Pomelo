import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Keyboard, Platform, StyleSheet, TextInput } from 'react-native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { NOTE_LIMITS, type NoteFormats } from '../models/note';
import { paragraphFormat, paragraphKey, spliceParagraphs } from '../services/note-paragraphs';
import { textFormatStyle } from '../services/text-format';
import { editorTextStyle } from '../services/editor-text-scale';
import { useAppTheme } from '../theme';
import { useLanguage } from '../theme/language';

export function NoteParagraphEditor({ body, formats, ink, hint, disabled, onFocus, onEdit, footer }: {
  body: string; formats: NoteFormats; ink: string; hint: string; disabled: boolean;
  onFocus: (field: string) => void; onEdit: (body: string, formats: NoteFormats) => void;
  footer?: ReactElement;
}) {
  const theme = useAppTheme();
  const { t } = useLanguage();
  const lines = useMemo(() => body.split('\n'), [body]);
  const inputs = useRef(new Map<number, TextInput>());
  const list = useRef<FlashListRef<string>>(null);
  const caret = useRef({ start: -1, end: -1 });
  const focusedIndexRef = useRef(-1);
  const [focus, setFocus] = useState<{ index: number; column: number } | null>(null);
  const scrollToParagraph = useCallback((index: number) => {
    if (Platform.OS === 'web') return;
    try { list.current?.scrollToIndex({ index, animated: true, viewPosition: 0.25 }); } catch { /* item may not be measured yet */ }
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const show = Keyboard.addListener('keyboardDidShow', () => {
      // Re-scroll focused paragraph after resize/keyboard animation settles.
      requestAnimationFrame(() => {
        const idx = focusedIndexRef.current;
        if (idx >= 0) scrollToParagraph(idx);
      });
      setTimeout(() => {
        const idx = focusedIndexRef.current;
        if (idx >= 0) scrollToParagraph(idx);
      }, 120);
    });
    return () => { show.remove(); };
  }, [scrollToParagraph]);

  useEffect(() => {
    if (!focus) return;
    if (!inputs.current.has(focus.index)) scrollToParagraph(focus.index);
    const timer = requestAnimationFrame(() => {
      const input = inputs.current.get(focus.index);
      input?.focus();
      if (Platform.OS === 'web' && input && 'setSelectionRange' in input && typeof input.setSelectionRange === 'function') {
        input.setSelectionRange(focus.column, focus.column);
      } else input?.setSelection?.(focus.column, focus.column);
    });
    return () => cancelAnimationFrame(timer);
  }, [focus, scrollToParagraph]);

  return <FlashList ref={list} data={lines} keyExtractor={(_, index) => String(index)} extraData={formats} ListFooterComponent={footer}
    keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
    contentContainerStyle={{ paddingHorizontal: theme.spacing[3], paddingVertical: theme.spacing[2], paddingBottom: theme.spacing[10] + theme.spacing[7] }}
    renderItem={({ item: value, index }) => <TextInput
      ref={(input) => { if (input) inputs.current.set(index, input); else inputs.current.delete(index); }}
      placeholder={lines.length === 1 ? t('paragraph') : undefined}
      accessibilityLabel={`Note paragraph ${index + 1}`}
      multiline underlineColorAndroid="transparent" placeholderTextColor={hint}
      style={[theme.fonts.bodyLarge, styles.paragraph, textFormatStyle(paragraphFormat(formats, index), ink),
         editorTextStyle([theme.fonts.bodyLarge, textFormatStyle(paragraphFormat(formats, index), ink)])]}
      editable={!disabled} value={value}
      maxLength={NOTE_LIMITS.body - body.length + value.length}
      onFocus={() => {
        caret.current = { start: -1, end: -1 };
        focusedIndexRef.current = index;
        onFocus(paragraphKey(index));
        requestAnimationFrame(() => scrollToParagraph(index));
        setTimeout(() => scrollToParagraph(index), 120);
      }}
      onSelectionChange={({ nativeEvent: { selection } }) => { caret.current = selection; }}
      onKeyPress={(event) => {
        if (event.nativeEvent.key !== 'Backspace' || index < 1 || caret.current.start !== 0 || caret.current.end !== 0) return;
        event.preventDefault();
        const next = [...lines];
        const previous = lines[index - 1];
        next.splice(index - 1, 2, previous + value);
        onEdit(next.join('\n'), spliceParagraphs(formats, index - 1, 2, 1));
        setFocus({ index: index - 1, column: previous.length });
      }}
      onChangeText={(text) => {
        const parts = text.replace(/\r\n?/g, '\n').split('\n');
        const next = [...lines];
        next.splice(index, 1, ...parts);
        const updated = next.join('\n');
        if (updated.length > NOTE_LIMITS.body) return;
        const split = parts.length > 1;
        onEdit(updated, split ? spliceParagraphs(formats, index, 1, parts.length) : formats);
        if (split) {
          const suffix = caret.current.start < 0 ? '' : value.slice(caret.current.end);
          const last = parts[parts.length - 1];
          setFocus({ index: index + parts.length - 1, column: last.endsWith(suffix) ? last.length - suffix.length : last.length });
        }
      }}
    />} />;
}

const styles = StyleSheet.create({
  paragraph: { padding: 0, outlineWidth: 0, textAlignVertical: 'top' },
});
