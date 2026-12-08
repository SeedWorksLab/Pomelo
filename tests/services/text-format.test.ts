import { isTextColor, textFormatStyle } from '../../src/services/text-format';

it('combines heading, emphasis, color and checklist completion', () => {
  expect(textFormatStyle({ heading: 2, color: '#123456', underline: true, italic: true }, 'black', true))
    .toMatchObject({ color: '#123456', fontSize: 22, fontWeight: 'bold', fontStyle: 'italic', textDecorationLine: 'underline line-through' });
  expect(textFormatStyle(undefined, 'black')).toEqual({ color: 'black', textDecorationLine: 'none' });
  expect(isTextColor('#ab12Cd')).toBe(true);
  expect(isTextColor('not a color')).toBe(false);
});
