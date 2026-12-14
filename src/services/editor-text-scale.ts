import type { TextStyle } from 'react-native';

export const EDITOR_TEXT_SCALE = 0.9;

type EditorTextStyle = TextStyle | false | null | undefined;

/** Shrinks only the note-writing text so more fits on the same edit screen. */
export function editorTextStyle(style: EditorTextStyle | EditorTextStyle[]): TextStyle {
  const flattened: TextStyle = {};
  for (const entry of Array.isArray(style) ? style : [style]) Object.assign(flattened, entry ?? {});
  const size = typeof flattened.fontSize === 'number' ? flattened.fontSize : 16;
  return { fontSize: size * EDITOR_TEXT_SCALE };
}
