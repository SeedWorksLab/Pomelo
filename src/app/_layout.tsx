import { useEffect } from 'react';
import { Stack, usePathname } from 'expo-router';
import { Keyboard, Platform } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { PaperProvider } from 'react-native-paper';
import { useSystemTheme } from '../theme';
import { PreferencesProvider } from '../theme/preferences';
import { CloudProvider } from '../cloud/provider';
import { UpdateProvider } from '../integrations/update-provider';
import { LanguageProvider, useLanguage } from '../theme/language';
import { HostedSessionGate, HostedStorageGate } from '../components/hosted-gates';
import { UpdateNotice } from '../components/update-notice';

export const unstable_settings = { anchor: 'index' };

export default function RootLayout() {
  return <HostedStorageGate><LanguageProvider><PreferencesProvider><CloudProvider><UpdateProvider><AppLayout />
  </UpdateProvider></CloudProvider></PreferencesProvider></LanguageProvider></HostedStorageGate>;
}

function AppLayout() {
  const theme = useSystemTheme();
  const { t } = useLanguage();
  const pathname = usePathname();
  useEffect(() => { void SplashScreen.hideAsync(); }, []);
  useEffect(() => { Keyboard.dismiss(); }, [pathname]);

  return (
    <PaperProvider theme={theme}>
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
      <HostedSessionGate><Stack screenOptions={{
        contentStyle: { backgroundColor: theme.colors.background },
        headerStyle: { backgroundColor: theme.colors.surface },
        headerTintColor: theme.colors.onSurface,
      }}>
        <Stack.Screen name="index" options={{ title: 'Pomelo', headerShown: false }} />
        <Stack.Screen name="note" options={{
          title: 'Note', headerShown: false, gestureEnabled: false,
          presentation: Platform.OS === 'web' ? 'transparentModal' : 'fullScreenModal',
          contentStyle: { backgroundColor: Platform.OS === 'web' ? 'transparent' : theme.colors.surface },
        }} />
        <Stack.Screen name="settings" options={{ title: t('settings') }} />

      </Stack>
      </HostedSessionGate>
      <UpdateNotice />
    </PaperProvider>
  );
}
