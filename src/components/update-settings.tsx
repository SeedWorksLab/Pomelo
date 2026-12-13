import { Platform } from 'react-native';
import { Button, List, ProgressBar, Switch, Text } from 'react-native-paper';
import { openURL } from 'expo-linking';
import { GITHUB_REPO_URL } from '../config/repository';
import { useUpdates } from '../integrations/update-provider';

export function UpdateSettings() {
  const updates = useUpdates();
  if (Platform.OS !== 'android') return <Text>In-app updates are available only in the Android app.</Text>;
  const { capability, controller, phase, message, enabled, progress, release } = updates;
  const supported = capability?.enabled === true;
  return <>
    <Text variant="titleLarge">Android updates</Text>
    {capability?.version ? <Text>Installed version: {capability.version}</Text>
      : capability ? null : <Text accessibilityLiveRegion="polite">Checking whether this build supports in-app updates…</Text>}
    <List.Item title="Look for updates"
      description="Check GitHub when Pomelo opens and show an in-app notice when a new version is available."
      right={() => <Switch accessibilityLabel="Look for updates" value={enabled} disabled={!supported}
        onValueChange={(value) => void controller.enable(value)} />} />
    {capability && !supported && <>
      <Text>This build cannot install in-app updates. Install an official production-signed Pomelo build to update from inside the app.</Text>
      <Button mode="outlined" onPress={() => void openURL(`${GITHUB_REPO_URL}/releases`).catch(() => undefined)}>Open downloads</Button>
    </>}
    {supported && !capability.notifications &&
      <Button onPress={() => void controller.requestNotifications()}>Turn on download progress notifications</Button>}
    {supported && (phase === 'idle' || phase === 'available') &&
      <Button mode="outlined" onPress={() => void controller.checkNow()}>Check for updates</Button>}
    {phase === 'available' && release && <Button mode="contained" onPress={() => void controller.download()}>Download and install {release.version}</Button>}
    {(phase === 'checking' || phase === 'downloading') && <>
      {phase === 'downloading' && <ProgressBar progress={progress} accessibilityLabel="Update download progress" />}
      <Button onPress={() => controller.cancel()}>Cancel</Button>
    </>}
    {phase === 'ready' && <Button mode="contained" onPress={() => void controller.install()}>Install update</Button>}
    <Text accessibilityLiveRegion="polite">{message}</Text>
  </>;
}
