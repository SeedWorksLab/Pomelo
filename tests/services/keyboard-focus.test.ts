import {
  blurField, emptyKeyboardFocus, focusField, releaseField, settleBlur,
} from '../../src/services/keyboard-focus';

describe('keyboard focus transitions', () => {
  it('dismisses after a focused field blurs with no replacement', () => {
    const blurred = blurField(focusField(emptyKeyboardFocus, 'a'), 'a');
    const result = settleBlur(blurred);
    expect(result.dismiss).toBe(true);
    expect(result.state).toEqual(emptyKeyboardFocus);
  });

  it('keeps the keyboard open when focus moves to another field', () => {
    const moved = focusField(blurField(focusField(emptyKeyboardFocus, 'a'), 'a'), 'b');
    const result = settleBlur(moved);
    expect(result.dismiss).toBe(false);
    expect(result.state).toEqual({ activeId: 'b', pendingBlurId: null });
  });

  it('ignores a blur from a field that is not active', () => {
    const state = focusField(emptyKeyboardFocus, 'a');
    expect(blurField(state, 'b')).toBe(state);
    expect(settleBlur(state).dismiss).toBe(false);
  });

  it('dismisses when the focused field is removed', () => {
    const result = releaseField(focusField(emptyKeyboardFocus, 'a'), 'a');
    expect(result.dismiss).toBe(true);
    expect(result.state).toEqual(emptyKeyboardFocus);
  });

  it('does not dismiss when an unfocused field is removed', () => {
    const state = focusField(emptyKeyboardFocus, 'a');
    const result = releaseField(state, 'b');
    expect(result.dismiss).toBe(false);
    expect(result.state).toBe(state);
  });

  it('does not dismiss twice when a blurred field unmounts before settling', () => {
    const blurred = blurField(focusField(emptyKeyboardFocus, 'a'), 'a');
    const unmounted = releaseField(blurred, 'a');
    expect(unmounted.dismiss).toBe(true);
    expect(settleBlur(unmounted.state).dismiss).toBe(false);
  });
});
