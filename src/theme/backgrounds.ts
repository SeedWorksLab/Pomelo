import { lightColors, pastelColors } from './tokens/colors';
import { isTextColor } from '../services/text-format';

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
  return Object.hasOwn(backgrounds, value) ? backgrounds[value as keyof typeof backgrounds].color :
    isTextColor(value) ? value : undefined;
}

export const defaultImageOpacity = 0.14;
export const isLocalImage = (value: string) => value.startsWith('file:') || value.startsWith('blob:');
export function withImageOpacity(uri: string, percent: number) {
  return `local-image:${Math.round(Math.max(0, Math.min(100, percent)))}:${uri}`;
}

export function localImageOptions(value: string) {
  if (isLocalImage(value)) return { uri: value, opacity: defaultImageOpacity };
  const match = /^local-image:(100|[1-9]?\d):(file:.*|blob:.*)$/.exec(value);
  return match ? { uri: match[2], opacity: Number(match[1]) / 100 } : undefined;
}

export function backgroundImage(value: string) {
  if (Object.hasOwn(imageBackgrounds, value)) return imageBackgrounds[value as keyof typeof imageBackgrounds];
  const local = localImageOptions(value);
  return local ? { uri: local.uri } : undefined;
}
