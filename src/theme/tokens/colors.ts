export interface ThemePalette {
  primary: string; onPrimary: string;
  primaryContainer: string; onPrimaryContainer: string;
  secondary: string; onSecondary: string;
  secondaryContainer: string; onSecondaryContainer: string;
  background: string; onBackground: string;
  surface: string; onSurface: string;
  surfaceVariant: string; onSurfaceVariant: string;
  outline: string; outlineVariant: string;
  error: string; onError: string;
  errorContainer: string; onErrorContainer: string;
}

export const colorSchemeIds = ['pomelo', 'lagoon', 'berry', 'ember', 'indigo'] as const;
export type ColorSchemeId = (typeof colorSchemeIds)[number];

export interface ColorScheme {
  label: string;
  description: string;
  light: ThemePalette;
  dark: ThemePalette;
}

const sharedError = {
  light: { error: '#A83232', onError: '#FFFFFF', errorContainer: '#FFDAD6', onErrorContainer: '#410002' },
  dark: { error: '#FFB4AB', onError: '#690005', errorContainer: '#93000A', onErrorContainer: '#FFDAD6' },
} as const;

const pomeloLight: ThemePalette = {
  primary: '#47652D', onPrimary: '#FFFFFF',
  primaryContainer: '#D9E9C5', onPrimaryContainer: '#233516',
  secondary: '#785600', onSecondary: '#FFFFFF',
  secondaryContainer: '#F6E5B2', onSecondaryContainer: '#392B00',
  background: '#F8F6ED', onBackground: '#25271F',
  surface: '#FDFBF4', onSurface: '#25271F',
  surfaceVariant: '#E7E7D9', onSurfaceVariant: '#45483C',
  outline: '#737769', outlineVariant: '#C4C8B7',
  ...sharedError.light,
};

const pomeloDark: ThemePalette = {
  primary: '#B5D393', onPrimary: '#21360D',
  primaryContainer: '#344D1E', onPrimaryContainer: '#D9E9C5',
  secondary: '#E8C469', onSecondary: '#3F2E00',
  secondaryContainer: '#5A4300', onSecondaryContainer: '#F6E5B2',
  background: '#1A1D16', onBackground: '#E5E6DA',
  surface: '#20231C', onSurface: '#E5E6DA',
  surfaceVariant: '#414638', onSurfaceVariant: '#C4C8B7',
  outline: '#8E9482', outlineVariant: '#414638',
  ...sharedError.dark,
};

const lagoonLight: ThemePalette = {
  primary: '#00696B', onPrimary: '#FFFFFF',
  primaryContainer: '#A6EFEF', onPrimaryContainer: '#002020',
  secondary: '#4A6363', onSecondary: '#FFFFFF',
  secondaryContainer: '#CCE8E7', onSecondaryContainer: '#051F1F',
  background: '#F2F7F6', onBackground: '#1B2725',
  surface: '#FBFDFC', onSurface: '#1B2725',
  surfaceVariant: '#DBE5E3', onSurfaceVariant: '#3F4948',
  outline: '#6F7978', outlineVariant: '#BEC9C7',
  ...sharedError.light,
};

const lagoonDark: ThemePalette = {
  primary: '#82D5D5', onPrimary: '#003737',
  primaryContainer: '#005050', onPrimaryContainer: '#A6EFEF',
  secondary: '#B0CCCB', onSecondary: '#1B3534',
  secondaryContainer: '#324B4A', onSecondaryContainer: '#CCE8E7',
  background: '#0F1414', onBackground: '#DEE4E3',
  surface: '#161D1C', onSurface: '#DEE4E3',
  surfaceVariant: '#3F4948', onSurfaceVariant: '#BEC9C7',
  outline: '#889391', outlineVariant: '#3F4948',
  ...sharedError.dark,
};

const berryLight: ThemePalette = {
  primary: '#8E2C63', onPrimary: '#FFFFFF',
  primaryContainer: '#FFD8E7', onPrimaryContainer: '#3B0524',
  secondary: '#72566A', onSecondary: '#FFFFFF',
  secondaryContainer: '#F2DAE8', onSecondaryContainer: '#291624',
  background: '#FBF4F7', onBackground: '#2A1A22',
  surface: '#FFF8FA', onSurface: '#2A1A22',
  surfaceVariant: '#EFDDE5', onSurfaceVariant: '#4D3F46',
  outline: '#7F7278', outlineVariant: '#D2C2CA',
  ...sharedError.light,
};

const berryDark: ThemePalette = {
  primary: '#FFAFD2', onPrimary: '#57123D',
  primaryContainer: '#72234F', onPrimaryContainer: '#FFD8E7',
  secondary: '#E0BDD1', onSecondary: '#402839',
  secondaryContainer: '#584051', onSecondaryContainer: '#F2DAE8',
  background: '#181114', onBackground: '#F0DEE5',
  surface: '#20171B', onSurface: '#F0DEE5',
  surfaceVariant: '#4D3F46', onSurfaceVariant: '#D2C2CA',
  outline: '#998A92', outlineVariant: '#4D3F46',
  ...sharedError.dark,
};

const emberLight: ThemePalette = {
  primary: '#9A4521', onPrimary: '#FFFFFF',
  primaryContainer: '#FFDBCB', onPrimaryContainer: '#391100',
  secondary: '#715A2E', onSecondary: '#FFFFFF',
  secondaryContainer: '#F8E3B4', onSecondaryContainer: '#291800',
  background: '#FBF5EE', onBackground: '#2B211A',
  surface: '#FFFAF4', onSurface: '#2B211A',
  surfaceVariant: '#EFE0D4', onSurfaceVariant: '#4F453C',
  outline: '#82756B', outlineVariant: '#D6C4B7',
  ...sharedError.light,
};

const emberDark: ThemePalette = {
  primary: '#FFB598', onPrimary: '#562000',
  primaryContainer: '#7A3412', onPrimaryContainer: '#FFDBCB',
  secondary: '#DEC48A', onSecondary: '#3E2E04',
  secondaryContainer: '#57441A', onSecondaryContainer: '#F8E3B4',
  background: '#181210', onBackground: '#EFE0D8',
  surface: '#211A16', onSurface: '#EFE0D8',
  surfaceVariant: '#4F453C', onSurfaceVariant: '#D6C4B7',
  outline: '#9F8D80', outlineVariant: '#4F453C',
  ...sharedError.dark,
};

const indigoLight: ThemePalette = {
  primary: '#4A5DA8', onPrimary: '#FFFFFF',
  primaryContainer: '#DDE1FF', onPrimaryContainer: '#00105C',
  secondary: '#5B5D72', onSecondary: '#FFFFFF',
  secondaryContainer: '#E0E0F9', onSecondaryContainer: '#181A2C',
  background: '#F5F6FC', onBackground: '#1B1B26',
  surface: '#FCFCFF', onSurface: '#1B1B26',
  surfaceVariant: '#E3E1EC', onSurfaceVariant: '#46464F',
  outline: '#767680', outlineVariant: '#C6C5D0',
  ...sharedError.light,
};

const indigoDark: ThemePalette = {
  primary: '#BBC3FF', onPrimary: '#19307A',
  primaryContainer: '#324792', onPrimaryContainer: '#DDE1FF',
  secondary: '#C4C5DD', onSecondary: '#2D2F42',
  secondaryContainer: '#434559', onSecondaryContainer: '#E0E0F9',
  background: '#121319', onBackground: '#E4E1E9',
  surface: '#1A1B21', onSurface: '#E4E1E9',
  surfaceVariant: '#46464F', onSurfaceVariant: '#C6C5D0',
  outline: '#90909A', outlineVariant: '#46464F',
  ...sharedError.dark,
};

export const colorSchemes: Record<ColorSchemeId, ColorScheme> = {
  pomelo: { label: 'Pomelo', description: 'Olive green on warm paper', light: pomeloLight, dark: pomeloDark },
  lagoon: { label: 'Lagoon', description: 'Teal and calm sea glass', light: lagoonLight, dark: lagoonDark },
  berry: { label: 'Berry', description: 'Plum and soft rose', light: berryLight, dark: berryDark },
  ember: { label: 'Ember', description: 'Terracotta and sand', light: emberLight, dark: emberDark },
  indigo: { label: 'Indigo', description: 'Deep blue and periwinkle', light: indigoLight, dark: indigoDark },
};

// Kept as named exports so existing callers and contrast tests stay simple.
export const lightColors = pomeloLight;
export const darkColors = pomeloDark;

export const pastelColors = {
  default: '#FFF8EF', peach: '#FFE1CF', mint: '#DCEEDC',
  lavender: '#EAE0F5', lemon: '#FFF0BD',
} as const;

export const syncBlue = { light: '#175FA9', dark: '#91C8FF' };
