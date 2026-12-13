import { useState } from 'react';
import { Platform } from 'react-native';
import { Portal, Snackbar } from 'react-native-paper';
import { useUpdates } from '../integrations/update-provider';

export function UpdateNotice() {
  const { controller, phase, release, progress } = useUpdates();
  const [dismissed, setDismissed] = useState<string | null>(null);
  const version = release?.version ?? '';
  if (Platform.OS !== 'android' || !release
    || (phase !== 'available' && phase !== 'downloading' && phase !== 'ready' && phase !== 'installing')) return null;
  if (dismissed === version && phase !== 'downloading') return null;
  const text = phase === 'available' ? `Pomelo ${version} is available.`
    : phase === 'downloading' ? `Downloading Pomelo ${version}… ${Math.round(progress * 100)}%`
      : phase === 'ready' ? `Pomelo ${version} is ready to install.`
        : 'Confirm the update in Android’s installer.';
  const action = phase === 'available' ? { label: 'Update', onPress: () => void controller.download() }
    : phase === 'downloading' ? { label: 'Cancel', onPress: () => controller.cancel() }
      : phase === 'ready' ? { label: 'Install', onPress: () => void controller.install() } : undefined;
  return <Portal><Snackbar visible onDismiss={() => setDismissed(version)} duration={60_000}
    action={action}>{text}</Snackbar></Portal>;
}
