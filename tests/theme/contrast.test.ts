import { darkColors, lightColors, pastelColors } from '../../src/theme/tokens/colors';

function luminance(hex: string): number {
  const channels = hex.slice(1).match(/.{2}/g)!.map((channel) => {
    const value = parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

describe.each([['light', lightColors], ['dark', darkColors]] as const)('%s contrast', (_, colors) => {
  it.each([
    ['onSurface', 'surface'], ['onBackground', 'background'],
    ['onSurfaceVariant', 'surfaceVariant'], ['onPrimary', 'primary'],
    ['onPrimaryContainer', 'primaryContainer'], ['onSecondary', 'secondary'],
    ['onSecondaryContainer', 'secondaryContainer'], ['onError', 'error'],
    ['onErrorContainer', 'errorContainer'],
  ] as const)('%s on %s meets AA', (foreground, background) => {
    const a = luminance(colors[foreground]);
    const b = luminance(colors[background]);
    expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});

it.each(Object.entries(pastelColors))('keeps text readable on the %s pastel in either mode', (_, color) => {
  const foreground = luminance(lightColors.onSurface);
  const background = luminance(color);
  expect((background + 0.05) / (foreground + 0.05)).toBeGreaterThanOrEqual(4.5);
});
