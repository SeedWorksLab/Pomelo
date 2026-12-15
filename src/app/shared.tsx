import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { KeyboardAwareScrollView } from '../components/keyboard-aware-scroll-view';
import { router } from 'expo-router';
import { Button, List, Text } from 'react-native-paper';
import { useCloud } from '../cloud/provider';
import { parseShares, type ShareEntry } from '../cloud/collaboration';
import { useAppTheme } from '../theme';
import { useLanguage } from '../theme/language';

export default function SharedNotesScreen() {
  const cloud = useCloud();
  const client = cloud.client;
  const enabled = client.canShare;
  const theme = useAppTheme();
  const { t } = useLanguage();
  const [entries, setEntries] = useState<ShareEntry[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true, loading = false;
    const load = async () => {
      if (loading) return;
      loading = true;
      try {
        const rows = parseShares(await client.collaborate('inbox'));
        if (active) { setEntries(rows); setError(''); }
      } catch { if (active) setError('Could not refresh shared notes.'); }
      finally { loading = false; }
    };
    void load();
    const timer = setInterval(() => { void load(); }, 12_000);
    return () => { active = false; clearInterval(timer); };
  }, [client, enabled, refresh]);
  const change = async (id: string, action: 'accept' | 'leave') => {
    if (busy) return;
    setBusy(true);
    try { await client.collaborate(action, { id }); setRefresh((value) => value + 1); }
    catch { setError('Could not update the invitation. Please try again.'); }
    finally { setBusy(false); }
  };
  return <KeyboardAwareScrollView keyboardBottomOffset={32} contentContainerStyle={{ padding: theme.spacing[4], gap: theme.spacing[2], paddingBottom: theme.spacing[10] + theme.spacing[7] }}>
    <Text variant="titleLarge">{t('shared')}</Text>
    {!enabled ? <Text>Sign in to Seed Cloud to use sharing.</Text> : <>
      {entries.length === 0 && <Text>No shared notes or invitations.</Text>}
      {entries.map((entry) => <View key={entry.id}>
        <List.Item title={entry.accepted ? entry.title || 'Untitled note' : 'Invitation to collaborate'}
          description={`${entry.email} · ${entry.role === 'viewer' ? 'Viewer' : 'Editor'}`}
          onPress={entry.accepted ? () => router.push({ pathname: '/note', params: { shared: entry.id } }) : undefined} />
        {!entry.accepted && <Button disabled={busy} onPress={() => void change(entry.id, 'accept')}>Accept</Button>}
        <Button disabled={busy} onPress={() => void change(entry.id, 'leave')}>{entry.accepted ? 'Leave shared note' : 'Decline'}</Button>
      </View>)}
      {!!error && <Text accessibilityLiveRegion="polite">{error}</Text>}
    </>}
  </KeyboardAwareScrollView>;
}
