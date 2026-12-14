import { useEffect, useState } from 'react';
import { Keyboard, ScrollView, View } from 'react-native';
import { Button, Dialog, SegmentedButtons, Text } from 'react-native-paper';
import { AutoDismissTextInput } from './auto-dismiss-text-input';
import { parseShares, type ShareEntry, type ShareRole } from '../cloud/collaboration';
import { useCloud } from '../cloud/provider';
import { publishSharedStyle } from '../database/notes';
import { useLanguage } from '../theme/language';

export function CollaboratorsDialog({ uuid, onClose }: { uuid: string; onClose: () => void }) {
  const { client } = useCloud();
  const { t } = useLanguage();
  const [members, setMembers] = useState<ShareEntry[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<ShareRole>('viewer');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void client.collaborate('members', { uuid }).then(parseShares).then((list) => { if (active) setMembers(list); })
      .catch(() => { if (active) setError('Could not load collaborators.'); });
    return () => { active = false; };
  }, [client, uuid]);
  const mutate = async (action: string, fields: Record<string, unknown>, prepare?: () => Promise<void>) => {
    if (busy) return;
    if (action === 'invite') Keyboard.dismiss();
    setBusy(true);
    setError('');
    try {
      await prepare?.();
      await client.collaborate(action, { uuid, ...fields });
      setMembers(parseShares(await client.collaborate('members', { uuid })));
      if (action === 'invite') setEmail('');
    } catch { setError('Could not update sharing. Check your connection, the Seed account email, and whether the note finished syncing.'); }
    finally { setBusy(false); }
  };
  return <Dialog visible onDismiss={onClose}>
    <Dialog.Title>{t('collaborators')}</Dialog.Title>
    <Dialog.ScrollArea style={{ maxHeight: 420 }}>
      <ScrollView keyboardShouldPersistTaps="handled">
        <Text>People must accept their invite. Viewers can read this note; editors can also change the text and styling. Local pictures and labels aren’t shared.</Text>
        <AutoDismissTextInput label="Seed account email" autoCapitalize="none" keyboardType="email-address" autoCorrect={false}
          value={email} onChangeText={setEmail} maxLength={254} />
        <SegmentedButtons value={role} onValueChange={(value) => { if (value === 'viewer' || value === 'editor') setRole(value); }}
          buttons={[{ value: 'viewer', label: 'Viewer' }, { value: 'editor', label: 'Editor' }]} />
        <Button mode="contained" disabled={busy || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())} onPress={() => {
          void mutate('invite', { email: email.trim(), role }, async () => { await publishSharedStyle(uuid); await client.sync(); });
        }}>Send invite</Button>
        {members.map((member) => <View key={member.id}>
          <Text>{member.email}{member.accepted ? '' : ' · Invitation pending'}</Text>
          <SegmentedButtons value={member.role} onValueChange={(value) => void mutate('role', { id: member.id, role: value })}
            buttons={[{ value: 'viewer', label: 'Viewer', disabled: busy }, { value: 'editor', label: 'Editor', disabled: busy }]} />
          <Button disabled={busy} onPress={() => void mutate('remove', { id: member.id })}>Remove access</Button>
        </View>)}
        {!!error && <Text accessibilityLiveRegion="polite">{error}</Text>}
      </ScrollView>
    </Dialog.ScrollArea>
    <Dialog.Actions><Button onPress={onClose}>Close</Button></Dialog.Actions>
  </Dialog>;
}
