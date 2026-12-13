import { useColorScheme } from 'react-native';
import { MD3DarkTheme, MD3LightTheme, useTheme } from 'react-native-paper';
import { colorSchemes, type ColorSchemeId, type ThemePalette } from './tokens/colors';
import { radii } from './tokens/radii';
import { spacing } from './tokens/spacing';
import { usePreferences } from './preferences';

export const lightTheme = {
  ...MD3LightTheme, colors: { ...MD3LightTheme.colors, ...colorSchemes.pomelo.light }, spacing, radii,
};
export const darkTheme = {
  ...MD3DarkTheme, colors: { ...MD3DarkTheme.colors, ...colorSchemes.pomelo.dark }, spacing, radii,
};
export type PomeloTheme = typeof lightTheme;

const themes = new Map<string, PomeloTheme>();

export function schemeTheme(scheme: ColorSchemeId, dark: boolean): PomeloTheme {
  const key = `${scheme}:${dark ? 'dark' : 'light'}`;
  const cached = themes.get(key);
  if (cached) return cached;
  const palette: ThemePalette = (colorSchemes[scheme] ?? colorSchemes.pomelo)[dark ? 'dark' : 'light'];
  const base = dark ? MD3DarkTheme : MD3LightTheme;
  const theme = { ...base, colors: { ...base.colors, ...palette }, spacing, radii };
  themes.set(key, theme);
  return theme;
}

export function useSystemTheme(): PomeloTheme {
  const system = useColorScheme();
  const { preferences } = usePreferences();
  const dark = (preferences.mode === 'system' ? system : preferences.mode) === 'dark';
  return schemeTheme(preferences.scheme ?? 'pomelo', dark);
}

export function useAppTheme(): PomeloTheme {
  return useTheme<PomeloTheme>();
}
