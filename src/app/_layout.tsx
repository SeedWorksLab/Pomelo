import { useEffect } from 'react';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { PaperProvider } from 'react-native-paper';
import { useSystemTheme } from '../theme';
import { PreferencesProvider } from '../theme/preferences';
import { CloudProvider } from '../cloud/provider';

export default function RootLayout() {
  return <PreferencesProvider><CloudProvider><AppLayout /></CloudProvider></PreferencesProvider>;
}

function AppLayout() {
  const theme = useSystemTheme();
  useEffect(() => { void SplashScreen.hideAsync(); }, []);

  return (
    <PaperProvider theme={theme}>
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
      <Stack screenOptions={{
        contentStyle: { backgroundColor: theme.colors.background },
        headerStyle: { backgroundColor: theme.colors.surface },
        headerTintColor: theme.colors.onSurface,
      }}>
        <Stack.Screen name="index" options={{ title: 'Pomelo', headerShown: false }} />
        <Stack.Screen name="note" options={{ title: 'Note', gestureEnabled: false }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      </Stack>
    </PaperProvider>
  );
}
