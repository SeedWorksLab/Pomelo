import { useColorScheme } from 'react-native';
import { MD3DarkTheme, MD3LightTheme, useTheme } from 'react-native-paper';
import { darkColors, lightColors } from './tokens/colors';
import { radii } from './tokens/radii';
import { spacing } from './tokens/spacing';
import { usePreferences } from './preferences';

export const lightTheme = {
  ...MD3LightTheme, colors: { ...MD3LightTheme.colors, ...lightColors }, spacing, radii,
};
export const darkTheme = {
  ...MD3DarkTheme, colors: { ...MD3DarkTheme.colors, ...darkColors }, spacing, radii,
};
export type PomeloTheme = typeof lightTheme;

export function useSystemTheme(): PomeloTheme {
  const system = useColorScheme();
  const { preferences } = usePreferences();
  return (preferences.mode === 'system' ? system : preferences.mode) === 'dark' ? darkTheme : lightTheme;
}

export function useAppTheme(): PomeloTheme {
  return useTheme<PomeloTheme>();
}
