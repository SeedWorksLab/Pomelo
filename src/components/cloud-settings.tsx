import { useState } from 'react';
import { Platform, View } from 'react-native';
import { Button, Checkbox, Text, TextInput } from 'react-native-paper';
import { useCloud } from '../cloud/provider';
import { cloudConfigured } from '../cloud/transport';
import { useAppTheme } from '../theme';

export function CloudSettings() {
  const theme = useAppTheme();
  const cloud = useCloud();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const signIn = async () => {
    setError('');
    const secret = password;
    setPassword('');
    try { await cloud.client.signIn(email, secret, consent); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not sign in.'); }
  };
  return <View style={{ gap: theme.spacing[3] }}>
    <Text variant="titleMedium">Seed Cloud</Text>
    <Text>Optional sync for note titles, text, checklists, pin/archive state, ordering and built-in backgrounds. Imported images stay on this device.</Text>
    <Text>Cloud content is not end-to-end encrypted. Conflicting text edits are kept as “conflict copy” notes; independent checklist items merge. Sharing is not enabled.</Text>
    {!cloudConfigured() && <Text>Seed Cloud is not configured in this build. Local notes remain available.</Text>}
    {cloud.signedIn ? <>
      <Text>Signed in as {cloud.username}</Text>
      {cloud.lastSyncedAt && <Text>Last synced: {new Date(cloud.lastSyncedAt).toLocaleString()}</Text>}
      <Button mode="outlined" icon="sync" onPress={() => void cloud.client.sync()} loading={cloud.busy} disabled={cloud.busy}>Sync now</Button>
      <Button onPress={() => void cloud.client.signOut()}>Sign out and stop sync</Button>
      <Text>Sign-out retains local notes and pending edits. This notebook remains bound to this Seed account to prevent accidental uploads to another account.</Text>
    </> : <>
      <TextInput label="Seed account email" accessibilityLabel="Seed account email" value={email} onChangeText={setEmail}
        autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" disabled={cloud.busy} />
      <TextInput label="Password" accessibilityLabel="Seed account password" value={password} onChangeText={setPassword}
        secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="current-password" disabled={cloud.busy} />
      <Checkbox.Item label="Enable Seed Cloud and upload this notebook to my account"
        accessibilityLabel="Consent to Seed Cloud sync" status={consent ? 'checked' : 'unchecked'}
        onPress={() => setConsent(!consent)} disabled={cloud.busy} />
      <Button mode="contained" onPress={() => void signIn()} loading={cloud.busy}
        disabled={!cloudConfigured() || !consent || cloud.busy || !email.trim() || !password}>Sign in and sync</Button>
      {cloud.busy && <Button onPress={() => void cloud.client.signOut()}>Cancel sign-in</Button>}
      {!cloud.busy && cloud.error && <Button onPress={() => void cloud.client.signOut()}>Clear saved sign-in</Button>}
    </>}
    {Platform.OS === 'web' && <Text>Browser sessions are memory-only. Sign in again after reloading.</Text>}
    <Text accessibilityLiveRegion="polite" style={{ color: cloud.error || error ? theme.colors.error : theme.colors.onSurface }}>
      {error || cloud.error || cloud.message}
    </Text>
  </View>;
}
