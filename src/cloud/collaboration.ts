import type { SeedCloudClient } from './client';
import { isRecord, parseRemoteNote, UUID } from './validation';
import type { NoteInput, Note } from '../models/note';
import { noteBody, validateNote } from '../services/note-service';
import { buildSharedStyle } from './shared-style';
import { mergeNotes, type RemoteNote, type SyncNote } from './sync-model';

export type ShareRole = 'viewer' | 'editor';
export interface ShareEntry { id: string; role: ShareRole; accepted: boolean; title: string; email: string }
export interface SharedNote { role: ShareRole; record: RemoteNote }
type CollaborationClient = Pick<SeedCloudClient, 'collaborate'>;

export function parseShares(value: unknown): ShareEntry[] {
  if (!Array.isArray(value) || value.length > 100) throw new Error('Invalid collaboration list.');
  return value.map((entry: unknown) => {
    if (!isRecord(entry) || typeof entry.id !== 'string' || !UUID.test(entry.id)
      || (entry.role !== 'editor' && entry.role !== 'viewer') || typeof entry.accepted !== 'boolean'
      || typeof entry.title !== 'string' || entry.title.length > 200 || typeof entry.email !== 'string' || entry.email.length > 254) {
      throw new Error('Invalid collaborator.');
    }
    return { id: entry.id, role: entry.role, accepted: entry.accepted, title: entry.title, email: entry.email };
  });
}
export async function readSharedNote(client: CollaborationClient, id: string): Promise<SharedNote> {
  if (!UUID.test(id)) throw new Error('Invalid shared note.');
  const value = await client.collaborate('read', { id });
  if (!isRecord(value) || (value.role !== 'viewer' && value.role !== 'editor')) throw new Error('This note is no longer shared with you.');
  return { role: value.role, record: parseRemoteNote(value.record) };
}
export function asEditorNote(note: SyncNote): Note {
  const style = note.sharedStyle;
  return { ...note, formats: style?.formats, background: style?.color ?? note.background,
    items: note.items.map((item) => ({ ...item, indented: style?.indentation.includes(item.id) ?? false })) };
}
export function sharedEdit(note: SyncNote, input: NoteInput): SyncNote {
  const issue = validateNote(input, true);
  if (issue) throw new Error(issue);
  const background = input.background ?? 'default';
  const kind = input.kind ?? note.kind;
  return { uuid: note.uuid, createdAt: note.createdAt, deletedAt: note.deletedAt, archived: note.archived,
    pinned: note.pinned, position: note.position, updatedAt: new Date().toISOString(),
    title: input.title, body: noteBody(input), kind,
    items: (input.items ?? []).map(({ id, text, done }) => ({ id, text, done })),
    background: ['default', 'peach', 'mint', 'lavender', 'lemon', 'pomelo', 'citrus', 'background1', 'background2', 'background3'].includes(background) ? background : 'default',
    ...(kind === 'canvas' ? { canvas: (input.canvas ?? note.canvas ?? { version: 1 as const, strokes: [], texts: [] }) } : {}),
    sharedStyle: buildSharedStyle(input) };
}

/** Separate the server revision from what the editor last displayed. */
export class SharedEditSession {
  private visible: SyncNote;
  constructor(private readonly client: CollaborationClient, readonly id: string, private server: RemoteNote) {
    this.visible = server.note;
  }
  get revision() { return this.server.revision; }
  replace(record: RemoteNote) { this.server = record; this.visible = record.note; }
  async save(input: NoteInput): Promise<Note> {
    const mine = sharedEdit(this.visible, input);
    const send = async (target: RemoteNote) => {
      const merged = mergeNotes(this.visible, mine, target.note);
      if (merged.conflict) throw new Error('Two people changed the same part of this shared note.');
      return this.client.collaborate('save', { id: this.id, revision: target.revision, note: merged.note });
    };
    let response: unknown;
    try { response = await send(this.server); }
    catch (error) {
      const current = await readSharedNote(this.client, this.id);
      if (current.role !== 'editor' || current.record.revision <= this.server.revision) throw error;
      response = await send(current.record);
    }
    if (!isRecord(response) || response.role !== 'editor') throw new Error('This note is read only.');
    this.server = parseRemoteNote(response.record);
    this.visible = mine;
    return asEditorNote(this.server.note);
  }
}
