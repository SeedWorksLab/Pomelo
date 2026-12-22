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

const legacyImageBackgrounds = {
  pomelo: require('../../assets/pomelo-logo.jpg'),
  citrus: require('../../assets/pomelo-banner.png'),
} as const;

export const imageBackgrounds = {
  background1: require('../../assets/background1.jpg'),
  background2: require('../../assets/background2.jpg'),
  background3: require('../../assets/background3.jpg'),
} as const;

export function backgroundColor(value: string): string | undefined {
  return Object.hasOwn(backgrounds, value) ? backgrounds[value as keyof typeof backgrounds].color :
    isTextColor(value) ? value : undefined;
}

export const defaultImageOpacity = 0.14;
export const isLocalImage = (value: string) => value.startsWith('file:') || value.startsWith('blob:');
export const CLOUD_IMAGE_PREFIX = 'cloud-image:';
const CLOUD_IMAGE = /^cloud-image:(100|[1-9]?\d):([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.(jpg|jpeg|png|webp)$/i;
export type CloudBackgroundRef = { assetId: string; ext: 'jpg' | 'jpeg' | 'png' | 'webp'; opacity: number; value: string };
export function parseCloudImageBackground(value: string): CloudBackgroundRef | undefined {
  const match = CLOUD_IMAGE.exec(value);
  if (!match) return undefined;
  const ext = match[3].toLowerCase() as CloudBackgroundRef['ext'];
  return { assetId: match[2].toLowerCase(), ext, opacity: Number(match[1]) / 100, value: `cloud-image:${match[1]}:${match[2].toLowerCase()}.${ext}` };
}
export function cloudImageBackground(assetId: string, ext: CloudBackgroundRef['ext'], opacity = defaultImageOpacity): string {
  const pct = Math.round(Math.max(0, Math.min(100, opacity * 100)));
  return `cloud-image:${pct}:${assetId.toLowerCase()}.${ext.toLowerCase()}`;
}
export function isCloudImageBackground(value: string): boolean { return !!parseCloudImageBackground(value); }
export function withImageOpacity(uri: string, percent: number) {
  const pct = Math.round(Math.max(0, Math.min(100, percent)));
  const cloud = parseCloudImageBackground(uri);
  if (cloud) return cloudImageBackground(cloud.assetId, cloud.ext, pct / 100);
  return `local-image:${pct}:${uri}`;
}

export function localImageOptions(value: string, resolvedUri?: string) {
  const cloud = parseCloudImageBackground(value);
  if (cloud) return { uri: resolvedUri ?? '', opacity: cloud.opacity, pending: !resolvedUri };
  if (isLocalImage(value)) return { uri: value, opacity: defaultImageOpacity, pending: false };
  const match = /^local-image:(100|[1-9]?\d):(file:.*|blob:.*)$/.exec(value);
  return match ? { uri: match[2], opacity: Number(match[1]) / 100, pending: false } : undefined;
}

export function backgroundImage(value: string, resolvedUri?: string) {
  if (Object.hasOwn(imageBackgrounds, value)) return imageBackgrounds[value as keyof typeof imageBackgrounds];
  if (Object.hasOwn(legacyImageBackgrounds, value)) return legacyImageBackgrounds[value as keyof typeof legacyImageBackgrounds];
  const local = localImageOptions(value, resolvedUri);
  return local ? { uri: local.uri } : undefined;
}

export function isPortableBackground(value: string): boolean {
  return ['default', 'peach', 'mint', 'lavender', 'lemon', 'pomelo', 'citrus', 'background1', 'background2', 'background3'].includes(value)
    || isTextColor(value) || isCloudImageBackground(value);
}

export function sanitizeBackgroundForSync(value: string): string {
  return isPortableBackground(value) ? (parseCloudImageBackground(value)?.value ?? value) : 'default';
}
