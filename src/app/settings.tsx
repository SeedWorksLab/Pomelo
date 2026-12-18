import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from '../components/keyboard-aware-scroll-view';
import { Button, List, SegmentedButtons, Text } from 'react-native-paper';
import { router, useLocalSearchParams } from 'expo-router';
import { usePreferences } from '../theme/preferences';
import { useAppTheme } from '../theme';
import { colorSchemeIds, colorSchemes } from '../theme/tokens/colors';
import { CutoffSlider } from '../components/cutoff-slider';
import type { Preferences } from '../database/preferences';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CloudSettings } from '../components/cloud-settings';
import { ReleaseNotes } from '../components/release-notes';
import { About } from '../components/about';
import { UpdateSettings } from '../components/update-settings';
import { languages, useLanguage, type Language } from '../theme/language';

export default function SettingsScreen() {
  const { preferences, error: loadError, update } = usePreferences();
  const { page } = useLocalSearchParams<{ page?: string }>();
  const theme = useAppTheme();
  const { t, language, set } = useLanguage();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [cutoffDraft, setCutoffDraft] = useState(preferences.cutoff);
  const lock = useRef(false);
  useEffect(() => { setCutoffDraft(preferences.cutoff); }, [preferences.cutoff]);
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
  <KeyboardAwareScrollView keyboardBottomOffset={32} contentContainerStyle={{ padding: theme.spacing[4], gap: theme.spacing[4], paddingBottom: theme.spacing[10] + theme.spacing[7] }}>
    {!page && (['account', 'appearance', 'language', 'releases', 'updates', 'about'] as const).map((section) => <List.Item key={section}
      title={t(section === 'releases' ? 'releaseNotes' : section)}
      right={(props) => <List.Icon {...props} icon="chevron-right" />}
      onPress={() => router.push({ pathname: '/settings', params: { page: section } })} />)}
    {page === 'account' && <CloudSettings />}
    {page === 'language' && <>
      <Text variant="titleLarge">{t('language')}</Text>
      {(Object.entries(languages) as [Language, string][]).map(([code, label]) => <List.Item key={code} title={label}
        accessibilityState={{ selected: language === code }} onPress={() => void set(code).catch(() => setError('Could not save your language.'))}
        right={language === code ? (props) => <List.Icon {...props} icon="check" /> : undefined} />)}
      {!!error && <Text accessibilityLiveRegion="polite">{error}</Text>}
    </>}
    {page === 'releases' && <ReleaseNotes />}
    {page === 'updates' && <UpdateSettings />}
    {page === 'appearance' && <>
    <Text variant="titleMedium">Theme</Text>
    <SegmentedButtons value={preferences.mode} onValueChange={(mode) => void save({ ...preferences, mode: mode as Preferences['mode'] })}
      buttons={['system', 'light', 'dark'].map((value) => ({ value, label: value, disabled: saving }))} />
    <Text variant="titleMedium">{t('colorScheme')}</Text>
    {colorSchemeIds.map((id) => {
      const scheme = colorSchemes[id];
      const preview = theme.dark ? scheme.dark : scheme.light;
      const selected = preferences.scheme === id;
      return <List.Item key={id} title={scheme.label} description={scheme.description} disabled={saving}
        accessibilityLabel={`${scheme.label} color scheme`} accessibilityState={{ selected }}
        left={() => <View style={{ justifyContent: 'center' }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: preview.background,
            borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.outlineVariant,
            alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: preview.primary }} />
          </View>
        </View>}
        right={selected ? (props) => <List.Icon {...props} icon="check" /> : undefined}
        onPress={() => void save({ ...preferences, scheme: id })} />;
    })}
    <Text variant="titleMedium">Note preview cutoff</Text>
    <CutoffSlider value={cutoffDraft} disabled={saving}
      onChange={setCutoffDraft}
      onCommit={(cutoff) => { setCutoffDraft(cutoff); if (cutoff !== preferences.cutoff) void save({ ...preferences, cutoff }); }} />
    <Text variant="titleMedium">{t('defaultWorkspace')}</Text>
    <SegmentedButtons value={preferences.defaultWorkspace} onValueChange={(value) => void save({ ...preferences, defaultWorkspace: value as 'personal' | 'work' })}
      buttons={[{ value: 'personal', label: t('personal'), disabled: saving }, { value: 'work', label: t('work'), disabled: saving }]} />
    <Text>Long press a note to drag it. Notes stay within their pinned or unpinned group. Use the arrow controls to move notes without dragging.</Text>
    <Text>SQLite remains the local source of truth, and accounts are optional. Device storage is not encrypted by Pomelo. Keep another copy of important notes.</Text>
    <Text accessibilityLiveRegion="polite" style={{ color: error || loadError ? theme.colors.error : theme.colors.onSurface }}>
      {error || loadError || status}
    </Text>
    {saving && <Button loading>Saving settings</Button>}
    </>}
    {page === 'about' && <About />}
  </KeyboardAwareScrollView>
  </SafeAreaView>;
}
