import { useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import { Button, SegmentedButtons, Text } from 'react-native-paper';
import { usePreferences } from '../theme/preferences';
import { useAppTheme } from '../theme';
import type { Preferences } from '../database/preferences';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CloudSettings } from '../components/cloud-settings';

export default function SettingsScreen() {
  const { preferences, error: loadError, update } = usePreferences();
  const theme = useAppTheme();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const lock = useRef(false);
  const save = async (value: Preferences) => {
    if (lock.current) return;
    lock.current = true;
    setSaving(true);
    setError('');
    setStatus('');
    try { await update(value); setStatus('Settings saved on this device.'); }
    catch { setError('Could not save settings. Please try again.'); }
    finally { lock.current = false; setSaving(false); }
  };
  return <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1 }}>
  <ScrollView contentContainerStyle={{ padding: theme.spacing[4], gap: theme.spacing[4] }}>
    <CloudSettings />
    <Text variant="titleMedium">Appearance</Text>
    <SegmentedButtons value={preferences.mode} onValueChange={(mode) => void save({ ...preferences, mode: mode as Preferences['mode'] })}
      buttons={['system', 'light', 'dark'].map((value) => ({ value, label: value, disabled: saving }))} />
    <Text variant="titleMedium">Note preview cutoff</Text>
    <SegmentedButtons value={String(preferences.cutoff)} onValueChange={(value) => void save({ ...preferences, cutoff: Number(value) })}
      buttons={[3, 5, 8].map((value) => ({ value: String(value), label: `${value} lines`, disabled: saving }))} />
    <Text>Long press a note to drag it. Notes stay within their pinned or unpinned group. Use the arrow controls to move notes without dragging.</Text>
    <Text>SQLite remains the local source of truth, and accounts are optional. Device storage is not encrypted by Pomelo. Keep another copy of important notes.</Text>
    <Text accessibilityLiveRegion="polite" style={{ color: error || loadError ? theme.colors.error : theme.colors.onSurface }}>
      {error || loadError || status}
    </Text>
    {saving && <Button loading>Saving settings</Button>}
    <Text variant="labelMedium">Pomelo 0.1.0 · SeedWorks Lab</Text>
  </ScrollView>
  </SafeAreaView>;
}
