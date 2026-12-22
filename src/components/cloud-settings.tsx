import { useEffect, useState } from 'react';
import { Keyboard, Platform, View } from 'react-native';
import { Button, Checkbox, SegmentedButtons, Text } from 'react-native-paper';
import { AutoDismissTextInput } from './auto-dismiss-text-input';
import { useCloud } from '../cloud/provider';
import { cloudConfigured, isCloudOfflineError } from '../cloud/transport';
import { useAppTheme } from '../theme';
import { parseCustomCloud, SEED_CLOUD_ORIGIN, type CustomCloud } from '../cloud/network-policy';
import { getBoundOrigin } from '../database/cloud-sync';
import { beginSeedLogin, hostedWeb } from '../cloud/seed-login';
import { oauthClientId } from '../cloud/oauth-policy';
import { useLanguage } from '../theme/language';

export function CloudSettings() {
  const theme = useAppTheme();
  const { t } = useLanguage();
  const cloud = useCloud();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [provider, setProvider] = useState('seed');
  const [origin, setOrigin] = useState('');
  const [publishableKey, setPublishableKey] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    void getBoundOrigin().then((bound) => {
      if (active && bound && bound !== SEED_CLOUD_ORIGIN) { setProvider('custom'); setOrigin(bound); }
    }).catch(() => { if (active) setError('Could not read the notebook’s sync settings.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  let custom: CustomCloud | undefined;
  if (provider === 'custom') {
    try { custom = parseCustomCloud(origin, publishableKey); } catch { /* Show requirements before consent. */ }
  }
  const host = provider === 'custom' ? custom?.origin : SEED_CLOUD_ORIGIN;
  const showFailure = (failure: unknown) => {
    // Connectivity is shown by the cached account badge and the offline notice, not as a form error.
    if (!isCloudOfflineError(failure)) setError(failure instanceof Error ? failure.message : String(failure));
  };
  const signIn = async () => {
    setError('');
    const secret = password;
    Keyboard.dismiss();
    setPassword('');
    try {
      const selected = provider === 'custom' ? parseCustomCloud(origin, publishableKey) : undefined;
      await cloud.client.signIn(email, secret, consent, selected);
    }
    catch (failure) { showFailure(failure); }
  };
  return <View style={{ gap: theme.spacing[3] }}>
    <Text variant="titleMedium">Note sync</Text>
    <Text>Optional sync for note titles, text, checklists, pin/archive state, ordering and built-in backgrounds. If you choose a custom note background image, that image file is uploaded only to the selected sync server after consent so your other signed-in devices can show it.</Text>
    <Text>Cloud content is not end-to-end encrypted. Conflicting text edits are kept as “conflict copy” notes; independent checklist items merge. Sharing is not enabled.</Text>
    {cloud.signedIn ? <>
      <Text>Signed in as {cloud.username}</Text>
      {cloud.server && <Text>Sync server: {cloud.server}</Text>}
      {cloud.lastSyncedAt && <Text>Last synced: {new Date(cloud.lastSyncedAt).toLocaleString()}</Text>}
      <Button mode="outlined" icon="sync" onPress={() => void cloud.client.sync()} loading={cloud.busy} disabled={cloud.busy}>Sync now</Button>
      <Button onPress={() => void cloud.client.signOut()}>Sign out and stop sync</Button>
      <Text>Sign-out keeps your notes on this device. This notebook stays linked to its original server and account.</Text>
    </> : <>
      {provider === 'seed' && oauthClientId() && <Button mode="contained" disabled={!consent || cloud.busy || loading}
        onPress={async () => {
          try { const fields = await beginSeedLogin(); if (fields) await cloud.client.signInWithSeed(fields); }
          catch (failure) { showFailure(failure); }
        }}>{t('signIn')}</Button>}
      <SegmentedButtons value={provider} onValueChange={(value) => {
        setProvider(value); setEmail(''); setPassword(''); setConsent(false); setError('');
      }} buttons={[
        { value: 'seed', label: 'Seed Cloud', disabled: loading || cloud.busy },
        { value: 'custom', label: 'Custom Supabase', disabled: loading || cloud.busy },
      ]} />
      {provider === 'seed' && !cloudConfigured() && <Text>Seed Cloud is not configured in this build. Local notes remain available.</Text>}
      {provider === 'custom' && <>
        <Text>Use a trusted Supabase server with the Pomelo sync backend installed. Use credentials for that server, not your Seed account.</Text>
        <AutoDismissTextInput label="Supabase HTTPS origin" placeholder="https://project.supabase.co" value={origin}
          autoCapitalize="none" autoCorrect={false} keyboardType="url" disabled={cloud.busy || loading}
          onChangeText={(text) => { setOrigin(text); setPublishableKey(''); setPassword(''); setConsent(false); }} />
        <AutoDismissTextInput label="Publishable key (sb_publishable_…)" value={publishableKey}
          autoCapitalize="none" autoCorrect={false} disabled={cloud.busy || loading}
          onChangeText={(text) => { setPublishableKey(text); setConsent(false); }} />
      </>}
      {host && <Text>Your sign-in details and synced notes will be sent to {host}. Its operator can read synced notes.</Text>}
      {provider === 'seed' && <Text>
        Signing in to a Seed account also records this platform’s connection and
        your notebook’s note count and size in the SeedWorks account portal. Note
        text, titles, labels and images are not included.
      </Text>}
      <AutoDismissTextInput label="Account email" value={email} onChangeText={setEmail}
        autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" disabled={cloud.busy} />
      <AutoDismissTextInput label="Password" accessibilityLabel="Seed account password" value={password} onChangeText={setPassword}
        secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="current-password" disabled={cloud.busy} />
      <Checkbox.Item label="Allow sync and upload this notebook and selected background images to the selected server"
        accessibilityLabel="Consent to sync" status={consent ? 'checked' : 'unchecked'}
        onPress={() => setConsent(!consent)} disabled={!host || cloud.busy || loading} />
      <Button mode="contained" onPress={() => void signIn()} loading={cloud.busy}
        disabled={loading || (provider === 'custom' ? !custom : !cloudConfigured()) || !consent || cloud.busy || !email.trim() || !password}>Sign in and sync</Button>
      {cloud.busy && <Button onPress={() => void cloud.client.signOut()}>Cancel sign-in</Button>}
      {!cloud.busy && cloud.error && <Button onPress={() => void cloud.client.signOut()}>Clear saved sign-in</Button>}
    </>}
    {Platform.OS === 'web' && !hostedWeb() && <Text>Browser sessions are memory-only. Sign in again after reloading.</Text>}
    {cloud.error ? <Text accessibilityLiveRegion="polite" style={{ color: theme.colors.error }}>Sync error: {cloud.error}</Text>
      : cloud.offline ? <Text accessibilityLiveRegion="polite">{t('offlineLocal')}</Text> : null}
    <Text accessibilityLiveRegion="polite" style={{ color: error ? theme.colors.error : theme.colors.onSurface }}>
      {error || (cloud.offline ? '' : cloud.message)}
    </Text>
  </View>;
}
