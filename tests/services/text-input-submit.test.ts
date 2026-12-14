import { blurOnSubmitFor } from '../../src/services/text-input-submit';

describe('multiline submit behavior', () => {
  it('keeps plain Enter as a newline', () => {
    expect(blurOnSubmitFor(undefined)).toBe(false);
    expect(blurOnSubmitFor('newline')).toBe(false);
  });

  it('blurs on a submit so web does not insert a newline', () => {
    expect(blurOnSubmitFor('submit')).toBe(true);
    expect(blurOnSubmitFor('blurAndSubmit')).toBe(true);
  });
});
