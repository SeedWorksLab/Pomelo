import { escapeSearchQuery, validateNote } from '../../src/services/note-service';

describe('note validation', () => {
  it('rejects empty and whitespace-only notes', () => {
    expect(validateNote({ title: ' \n', body: '\t' })).not.toBeNull();
  });

  it('accepts a title-only or body-only note without rewriting user text', () => {
    expect(validateNote({ title: 'A thought', body: '' })).toBeNull();
    expect(validateNote({ title: '', body: '  A thought\n' })).toBeNull();
  });

  it('checks exact limits', () => {
    expect(validateNote({ title: 'a'.repeat(200), body: 'b'.repeat(100_000) })).toBeNull();
    expect(validateNote({ title: 'a'.repeat(201), body: '' })).not.toBeNull();
    expect(validateNote({ title: '', body: 'b'.repeat(100_001) })).not.toBeNull();
  });
});

describe('literal search patterns', () => {
  it.each([
    [' hello ', 'hello'],
    ['100%_done\\', '100\\%\\_done\\\\'],
    ["' OR 1=1 --", "' OR 1=1 --"],
    ['', ''],
  ])('escapes %s', (input, expected) => {
    expect(escapeSearchQuery(input)).toBe(expected);
  });
});
