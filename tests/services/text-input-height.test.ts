import { nextInputHeight } from '../../src/services/text-input-height';

describe('wrapping text input height', () => {
  it('grows to the measured content height', () => {
    expect(nextInputHeight(null, 24)).toBe(24);
    expect(nextInputHeight(24, 48)).toBe(48);
    expect(nextInputHeight(48, 24)).toBe(24);
  });

  it('keeps the current height for unchanged or invalid measurements', () => {
    expect(nextInputHeight(24, 24)).toBe(24);
    expect(nextInputHeight(24, 0)).toBe(24);
    expect(nextInputHeight(24, Number.NaN)).toBe(24);
    expect(nextInputHeight(null, -1)).toBeNull();
  });
});
