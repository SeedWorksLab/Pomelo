type Source = 'local' | 'cloud';
const listeners = new Set<(source: Source) => void>();
export function onNotesChanged(listener: (source: Source) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function notifyNotesChanged(source: Source = 'local'): void {
  for (const listener of listeners) listener(source);
}
