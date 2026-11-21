import { lightColors, pastelColors } from './tokens/colors';

export const pastelInk = lightColors.onSurface;
export const backgrounds = {
  default: { label: 'Default', color: pastelColors.default },
  peach: { label: 'Peach', color: pastelColors.peach },
  mint: { label: 'Mint', color: pastelColors.mint },
  lavender: { label: 'Lavender', color: pastelColors.lavender },
  lemon: { label: 'Lemon', color: pastelColors.lemon },
} as const;

export const imageBackgrounds = {
  pomelo: require('../../assets/pomelo-logo.jpg'),
  citrus: require('../../assets/pomelo-banner.png'),
};

export function backgroundColor(value: string): string | undefined {
  return value in backgrounds ? backgrounds[value as keyof typeof backgrounds].color : undefined;
}

export function backgroundImage(value: string) {
  if (value in imageBackgrounds) return imageBackgrounds[value as keyof typeof imageBackgrounds];
  return value.startsWith('file:') || value.startsWith('blob:') ? { uri: value } : undefined;
}
