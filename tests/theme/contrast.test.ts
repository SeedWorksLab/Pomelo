import { colorSchemes, lightColors, pastelColors, type ThemePalette } from '../../src/theme/tokens/colors';

function luminance(hex: string): number {
  const channels = hex.slice(1).match(/.{2}/g)!.map((channel) => {
    const value = parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
function contrast(a: string, b: string): number {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

const palettes = Object.entries(colorSchemes).flatMap(([name, scheme]) => [
  [`${name} light`, scheme.light] as const,
  [`${name} dark`, scheme.dark] as const,
]);

describe.each(palettes)('%s contrast', (_, colors: ThemePalette) => {
  it.each([
    ['onSurface', 'surface'], ['onBackground', 'background'],
    ['onSurfaceVariant', 'surfaceVariant'], ['onPrimary', 'primary'],
    ['onPrimaryContainer', 'primaryContainer'], ['onSecondary', 'secondary'],
    ['onSecondaryContainer', 'secondaryContainer'], ['onError', 'error'],
    ['onErrorContainer', 'errorContainer'],
  ] as const)('%s on %s meets AA', (foreground, background) => {
    expect(contrast(colors[foreground], colors[background])).toBeGreaterThanOrEqual(4.5);
  });
});

it('provides five distinct, complete schemes', () => {
  expect(Object.keys(colorSchemes)).toHaveLength(5);
  const primaries = new Set(Object.values(colorSchemes).map((scheme) => scheme.light.primary));
  const backgrounds = new Set(Object.values(colorSchemes).map((scheme) => scheme.light.background));
  expect(primaries.size).toBe(5);
  expect(backgrounds.size).toBe(5);
});

it.each(Object.entries(pastelColors))('keeps text readable on the %s pastel in either mode', (_, color) => {
  expect(contrast(lightColors.onSurface, color)).toBeGreaterThanOrEqual(4.5);
});
