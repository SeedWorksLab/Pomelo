import { showChecklistItemActions } from '../../src/services/checklist-item-actions';

describe('checklist item action visibility', () => {
  it('shows the X only while the item field is focused on native', () => {
    expect(showChecklistItemActions('item:a', null, 'a', false)).toBe(true);
    expect(showChecklistItemActions('item:b', 'a', 'a', false)).toBe(false);
    expect(showChecklistItemActions('title', 'a', 'a', false)).toBe(false);
  });

  it('also shows the X on hover for web', () => {
    expect(showChecklistItemActions('title', 'a', 'a', true)).toBe(true);
    expect(showChecklistItemActions('item:a', 'b', 'a', true)).toBe(true);
    expect(showChecklistItemActions('title', 'b', 'a', true)).toBe(false);
  });
});
