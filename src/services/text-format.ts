import type { TextFormat } from '../models/note';
import type { TextStyle } from 'react-native';

export function textFormatStyle(format: TextFormat | undefined, color: string, done = false): TextStyle {
  return {
    color: format?.color ?? color,
    ...(format?.heading ? { fontSize: format.heading === 1 ? 28 : 22 } : {}),
    ...(format?.bold || format?.heading ? { fontWeight: 'bold' } : {}),
    ...(format?.italic ? { fontStyle: 'italic' } : {}),
    textDecorationLine: format?.underline ? (done ? 'underline line-through' : 'underline') : (done ? 'line-through' : 'none'),
  };
}

export function isTextColor(color: string) { return /^#[0-9a-f]{6}$/i.test(color); }
