import { Alert, Image, StyleSheet, View } from 'react-native';
import { List, Text } from 'react-native-paper';
import { openURL } from 'expo-linking';
import { releaseInfo } from '../config/release-info';
import { GITHUB_REPO_URL, SEEDWORKS_URL } from '../config/repository';
import { useAppTheme } from '../theme';

const releasedLabel = (value: string) => {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return 'Not yet released';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(date);
};

export function About() {
  const theme = useAppTheme();
  const open = (url: string) => { void openURL(url).catch(() => Alert.alert('Could not open the link.')); };
  return <View style={{ gap: theme.spacing[2] }}>
    <View style={styles.identity}>
      <Image source={require('../../assets/pomelo-icon-new.png')} accessibilityLabel="Pomelo logo"
        style={[styles.logo, { borderRadius: theme.radii.large }]} />
      <Text variant="titleLarge">Pomelo</Text>
      <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
        Private notes and checklists
      </Text>
    </View>
    <List.Section>
      <List.Item title="Developer" description="Henrik Kerezsi"
        left={(props) => <List.Icon {...props} icon="account-outline" />} />
      <List.Item title="Version" description={`${releaseInfo.version} (build ${releaseInfo.versionCode})`}
        left={(props) => <List.Icon {...props} icon="tag-outline" />} />
      <List.Item title="Released" description={releasedLabel(releaseInfo.releasedAt)}
        left={(props) => <List.Icon {...props} icon="clock-outline" />} />
      <List.Item title="GitHub" description={GITHUB_REPO_URL}
        left={(props) => <List.Icon {...props} icon="github" color={theme.colors.primary} />}
        right={(props) => <List.Icon {...props} icon="open-in-new" />}
        onPress={() => open(GITHUB_REPO_URL)} />
      <List.Item title="SeedWorks" description={SEEDWORKS_URL}
        left={(props) => <List.Icon {...props} icon="web" color={theme.colors.primary} />}
        right={(props) => <List.Icon {...props} icon="open-in-new" />}
        onPress={() => open(SEEDWORKS_URL)} />
    </List.Section>
    <Text variant="bodySmall" style={[styles.description, { color: theme.colors.onSurfaceVariant }]}>
      Pomelo keeps your notes on this device, and an account is optional. Signing in to a Seed
      account records this platform’s connection and the aggregate size of your notebook in the
      SeedWorks account portal. Note text and titles are never included.
    </Text>
  </View>;
}

const styles = StyleSheet.create({
  identity: { alignItems: 'center', gap: 4, paddingTop: 8 },
  logo: { width: 72, height: 72, marginBottom: 4 },
  description: { textAlign: 'center', paddingHorizontal: 16, paddingBottom: 8 },
});
