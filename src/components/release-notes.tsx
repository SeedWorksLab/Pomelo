import { useEffect, useState } from 'react';
import { ActivityIndicator, Button, List, SegmentedButtons, Text } from 'react-native-paper';
import { fetchReleaseNotes } from '../integrations/github-releases';
import type { ReleaseEntry, ReleaseRepo } from '../services/release-policy';

export function ReleaseNotes() {
  const [repo, setRepo] = useState<ReleaseRepo>('Pomelo');
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ repo: ReleaseRepo; entries: ReleaseEntry[] | null; attempt: number } | null>(null);
  const current = result?.repo === repo && result.attempt === attempt ? result : null;
  useEffect(() => {
    const controller = new AbortController();
    void fetchReleaseNotes(repo, controller.signal).then((entries) => {
      if (!controller.signal.aborted) setResult({ repo, entries, attempt });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ repo, entries: null, attempt });
    });
    return () => controller.abort();
  }, [repo, attempt]);
  return <>
    <Text variant="titleLarge">Release notes</Text>
    <Text>Public release notes from SeedWorks Lab on GitHub.</Text>
    <SegmentedButtons value={repo} onValueChange={(value) => { if (value === 'Pomelo' || value === 'Grape') setRepo(value); }}
      buttons={[{ value: 'Pomelo', label: 'Pomelo' }, { value: 'Grape', label: 'Grape' }]} />
    {!current && <ActivityIndicator accessibilityLabel="Loading release notes" />}
    {current && !current.entries && <>
      <Text accessibilityLiveRegion="polite">Could not load release notes. Check your connection and try again.</Text>
      <Button onPress={() => setAttempt(attempt + 1)}>Retry</Button>
    </>}
    {current?.entries?.length === 0 && <Text>No published releases yet.</Text>}
    {current?.entries?.map(({ tag, preview, notes }, index) => <List.Accordion key={tag}
      title={`${tag}${preview ? ' (preview)' : ''}`} id={tag} left={(props) => <List.Icon {...props} icon={index === 0 ? 'tag' : 'tag-outline'} />}>
      <Text selectable>{notes || 'No release notes were provided.'}</Text>
    </List.Accordion>)}
  </>;
}
