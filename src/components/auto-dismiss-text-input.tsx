import { useEffect, useId, useRef, type ComponentProps } from 'react';
import { Keyboard } from 'react-native';
import { TextInput } from 'react-native-paper';
import {
  blurField, emptyKeyboardFocus, focusField, releaseField, settleBlur, type KeyboardFocusState,
} from '../services/keyboard-focus';

type PaperInputProps = ComponentProps<typeof TextInput>;
type FocusHandler = NonNullable<PaperInputProps['onFocus']>;
type BlurHandler = NonNullable<PaperInputProps['onBlur']>;

interface Props extends Omit<PaperInputProps, 'onFocus' | 'onBlur'> {
  onFocus?: FocusHandler;
  onBlur?: BlurHandler;
}

let focusState: KeyboardFocusState = emptyKeyboardFocus;

function apply(result: { state: KeyboardFocusState; dismiss: boolean }) {
  focusState = result.state;
  if (result.dismiss) Keyboard.dismiss();
}

export function AutoDismissTextInput({ onFocus, onBlur, disabled, ...props }: Props) {
  const id = useId();
  const focused = useRef(false);

  useEffect(() => () => {
    if (!focused.current) return;
    focused.current = false;
    apply(releaseField(focusState, id));
  }, [id]);

  useEffect(() => {
    if (!disabled || !focused.current) return;
    focused.current = false;
    apply(releaseField(focusState, id));
  }, [disabled, id]);

  const handleFocus: FocusHandler = (event) => {
    focused.current = true;
    focusState = focusField(focusState, id);
    onFocus?.(event);
  };

  const handleBlur: BlurHandler = (event) => {
    onBlur?.(event);
    if (!focused.current) return;
    focused.current = false;
    focusState = blurField(focusState, id);
    queueMicrotask(() => {
      const result = settleBlur(focusState);
      focusState = result.state;
      if (result.dismiss) Keyboard.dismiss();
    });
  };

  return <TextInput {...props} disabled={disabled} onFocus={handleFocus} onBlur={handleBlur} />;
}
