import { Platform } from 'react-native';
import { Button, ProgressBar, Switch, Text } from 'react-native-paper';
import { useUpdates } from '../integrations/update-provider';

export function UpdateSettings() {
  const updates = useUpdates();
  if (Platform.OS !== 'android') return <Text>In-app updates are available only in the Android app.</Text>;
  if (!updates.capability?.enabled) {
    return <Text>Automatic updates require an official production-signed Pomelo build. Use the official download page to update this build manually.</Text>;
  }
  const { controller, phase, message, enabled } = updates;
  return <>
    <Text variant="titleLarge">Android updates</Text>
    <Text>Installed version: {updates.capability.version}</Text>
    <Text>When enabled, Pomelo checks GitHub while the app is open. New releases download automatically, and Android asks you to confirm installation.</Text>
    <Switch accessibilityLabel="Automatic Android updates" value={enabled} onValueChange={(value) => void controller.enable(value)} />
    <Button onPress={() => void controller.requestNotifications()}>Enable progress notifications</Button>
    {phase === 'idle' || phase === 'available' ?
      <Button mode="outlined" onPress={() => void controller.checkNow()}>Check for updates</Button> : null}
    {phase === 'available' && <Button mode="contained" onPress={() => void controller.download()}>Download update</Button>}
    {(phase === 'checking' || phase === 'downloading') && <>
      {phase === 'downloading' && <ProgressBar progress={updates.progress} accessibilityLabel="Update download progress" />}
      <Button onPress={() => controller.cancel()}>Cancel</Button>
    </>}
    {phase === 'ready' && <Button mode="contained" onPress={() => void controller.install()}>Install update</Button>}
    <Text accessibilityLiveRegion="polite">{message}</Text>
  </>;
}
