import { keyboardScrollDelta } from '../../src/components/keyboard-aware-scroll-view';

describe('keyboardScrollDelta', () => {
  it('returns 0 when field is already above the keyboard', () => {
    expect(keyboardScrollDelta(300, 500, 24)).toBe(0);
  });

  it('returns the amount needed to bring a covered field above the keyboard', () => {
    expect(keyboardScrollDelta(520, 500, 24)).toBe(44);
  });

  it('includes the offset margin', () => {
    expect(keyboardScrollDelta(480, 500, 24)).toBe(4);
  });
});
