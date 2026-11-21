import type { ChecklistItem } from '../models/note';

export function updateItem(items: ChecklistItem[], id: string, change: Partial<Pick<ChecklistItem, 'done' | 'text'>>): ChecklistItem[] {
  return items.map((item) => item.id === id ? { ...item, ...change } : item);
}

export function uncheckAll(items: ChecklistItem[]): ChecklistItem[] {
  return items.map((item) => ({ ...item, done: false }));
}

export function deleteCompleted(items: ChecklistItem[]): ChecklistItem[] {
  return items.filter((item) => !item.done);
}
