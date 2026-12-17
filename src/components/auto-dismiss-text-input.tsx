import type { ComponentProps } from 'react';
import { TextInput } from 'react-native-paper';

type PaperInputProps = ComponentProps<typeof TextInput>;

/**
 * Plain TextInput wrapper kept as the app's text input component.
 * Keyboard visibility is handled by the screen/scroll containers.
 */
export function AutoDismissTextInput(props: PaperInputProps) {
  return <TextInput {...props} />;
}
