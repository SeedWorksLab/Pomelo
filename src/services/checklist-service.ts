import type { ChecklistItem } from '../models/note';

export function updateItem(items: ChecklistItem[], id: string, change: Partial<Pick<ChecklistItem, 'done' | 'text' | 'indented'>>): ChecklistItem[] {
  return items.map((item) => item.id === id ? { ...item, ...change } : item);
}

export function uncheckAll(items: ChecklistItem[]): ChecklistItem[] {
  return items.map((item) => ({ ...item, done: false }));
}

export function deleteCompleted(items: ChecklistItem[]): ChecklistItem[] {
  let retainedParent = false;
  const kept: ChecklistItem[] = [];
  for (const item of items) {
    if (!item.indented) retainedParent = false;
    if (item.done) continue;
    kept.push(item.indented && !retainedParent ? { ...item, indented: false } : item);
    retainedParent = true;
  }
  return kept;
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
  const hasChildren = !items[index].indented && !!items[index + 1]?.indented;
  const child = items[index].indented || hasChildren;
  const next = [...items];
  const at = child ? index + 1 : checklistGroupEnd(items, index);
  next.splice(at, 0, { id: newId, text: '', done: false, indented: child });
  return next;
}

export function checklistGroupEnd(items: ChecklistItem[], index: number): number {
  let end = index + 1;
  while (items[end]?.indented) end++;
  return end;
}

function parentIndex(items: ChecklistItem[], index: number): number {
  while (index >= 0 && items[index].indented) index--;
  return index;
}

export function setGroupDone(items: ChecklistItem[], id: string, done: boolean): ChecklistItem[] {
  const index = items.findIndex((item) => item.id === id);
  if (index < 0) return items;
  const end = items[index].indented ? index + 1 : checklistGroupEnd(items, index);
  return items.map((item, i) => i >= index && i < end ? { ...item, done } : item);
}

export function splitChecklist(items: ChecklistItem[]) {
  const active: ChecklistItem[] = [], done: ChecklistItem[] = [];
  let target = active;
  for (const [index, item] of items.entries()) {
    if (!item.indented || index === 0) target = item.done ? done : active;
    else if (item.done !== (target === done)) target = item.done ? done : active;
    target.push(item);
  }
  return { active, done };
}

export function changeIndent(items: ChecklistItem[], id: string, indented: boolean): ChecklistItem[] {
  const index = items.findIndex((item) => item.id === id);
  if (index < 0 || !!items[index].indented === indented) return items;
  if (indented) {
    if (index === 0 || parentIndex(items, index - 1) < 0) return items;
    const parent = items[parentIndex(items, index - 1)];
    if (parent.done !== items[index].done) return items;
    const end = checklistGroupEnd(items, index);
    return items.map((item, i) => i >= index && i < end ? { ...item, indented: true } : item);
  }
  const next = [...items];
  next[index] = { ...items[index], indented: false };
  return next;
}

export function moveChecklistGroup(items: ChecklistItem[], id: string, targetId: string): ChecklistItem[] {
  const from = items.findIndex((item) => item.id === id);
  const target = items.findIndex((item) => item.id === targetId);
  if (from < 0 || target < 0 || from === target) return items;
  const source = items[from];
  if (source.indented) {
    const anchor = items[target].indented ? parentIndex(items, target) : target;
    if (anchor < 0 || items[anchor].done !== source.done) return items;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    const anchorIndex = next.findIndex((item) => item.id === items[anchor].id);
    if (targetId === items[anchor].id) {
      next.splice(anchorIndex + 1, 0, { ...moved, indented: true });
      return next;
    }
    const targetIndex = next.findIndex((item) => item.id === targetId);
    const insertAt = from < target ? targetIndex + 1 : targetIndex;
    next.splice(insertAt, 0, { ...moved, indented: true });
    return next;
  }
  const anchor = parentIndex(items, target);
  if (anchor < 0 || anchor === from || items[anchor].done !== source.done) return items;
  const end = checklistGroupEnd(items, from);
  const next = [...items];
  const group = next.splice(from, end - from);
  if (items[target].indented && group.length === 1) {
    const targetIndex = next.findIndex((item) => item.id === targetId);
    const insertAt = from < target ? targetIndex + 1 : targetIndex;
    next.splice(insertAt, 0, { ...group[0], indented: true });
    return next;
  }
  const insertAt = anchor < from ? anchor : checklistGroupEnd(items, anchor) - group.length;
  next.splice(insertAt, 0, ...group);
  return next;
}

export function removeChecklistItem(items: ChecklistItem[], id: string): ChecklistItem[] {
  const index = items.findIndex((item) => item.id === id);
  if (index < 0) return items;
  return items.flatMap((item, i) => i === index ? [] :
    [i === index + 1 && !items[index].indented && item.indented ? { ...item, indented: false } : item]);
}

/** Backspace on an already-empty item removes it and reports the row above, or null for the title. */
export function backspaceEmptyChecklistItem(items: ChecklistItem[], id: string): { items: ChecklistItem[]; previousId: string | null } | null {
  const index = items.findIndex((item) => item.id === id);
  if (index < 0 || items[index].text.length > 0) return null;
  const next = removeChecklistItem(items, id);
  if (next === items) return null;
  return { items: next, previousId: items[index - 1]?.id ?? null };
}
