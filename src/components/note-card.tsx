import { memo } from 'react';
import { Card, IconButton, Text } from 'react-native-paper';
import { StyleSheet, View } from 'react-native';
import type { NotePreview } from '../models/note';
import { useAppTheme } from '../theme';

interface Props {
  note: NotePreview;
  onOpen: (uuid: string) => void;
  onFlag: (uuid: string, flag: 'pinned' | 'archived', value: boolean) => void;
}

export const NoteCard = memo(function NoteCard({ note, onOpen, onFlag }: Props) {
  const theme = useAppTheme();
  return (
    <Card mode="outlined" style={{ marginBottom: theme.spacing[3] }}>
      <Card.Content>
        <View style={styles.heading}>
          <Text variant="titleMedium" numberOfLines={2} style={styles.title}>
            {note.title || 'Untitled note'}
          </Text>
          {note.pinned && <Text accessibilityLabel="Pinned note">Pinned</Text>}
        </View>
        {!!note.preview && <Text variant="bodyMedium" numberOfLines={5}>{note.preview}</Text>}
      </Card.Content>
      <Card.Actions>
        <IconButton
          icon="pencil-outline" accessibilityLabel={`Edit ${note.title || 'untitled note'}`}
          onPress={() => onOpen(note.uuid)}
        />
        <IconButton
          icon={note.pinned ? 'pin-off-outline' : 'pin-outline'}
          accessibilityLabel={note.pinned ? 'Unpin note' : 'Pin note'}
          onPress={() => onFlag(note.uuid, 'pinned', !note.pinned)}
        />
        <IconButton
          icon={note.archived ? 'archive-arrow-up-outline' : 'archive-outline'}
          accessibilityLabel={note.archived ? 'Restore from archive' : 'Archive note'}
          onPress={() => onFlag(note.uuid, 'archived', !note.archived)}
        />
      </Card.Actions>
    </Card>
  );
});

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1 },
});
