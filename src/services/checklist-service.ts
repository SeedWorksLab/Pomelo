import type { ChecklistItem } from '../models/note';

export function updateItem(items: ChecklistItem[], id: string, change: Partial<Pick<ChecklistItem, 'done' | 'text' | 'indented'>>): ChecklistItem[] {
  return items.map((item) => item.id === id ? { ...item, ...change } : item);
}

export function uncheckAll(items: ChecklistItem[]): ChecklistItem[] {
  return items.map((item) => ({ ...item, done: false }));
}

export function deleteCompleted(items: ChecklistItem[]): ChecklistItem[] {
  return items.filter((item) => !item.done);
}

export function moveItem(items: ChecklistItem[], id: string, direction: number): ChecklistItem[] {
  const index = items.findIndex((item) => item.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= items.length) return items;
  const next = [...items];
  next.splice(target, 0, ...next.splice(index, 1));
  return next;
}

export function insertItemAfter(items: ChecklistItem[], id: string, newId: string): ChecklistItem[] {
  if (items.length >= 500) return items;
  const index = items.findIndex((item) => item.id === id);
  if (index < 0) return items;
  const next = [...items];
  next.splice(index + 1, 0, { id: newId, text: '', done: false, indented: items[index].indented });
  return next;
}
