import { useState, type ComponentProps } from 'react';
import { TextInput } from 'react-native';
import { nextInputHeight } from '../services/text-input-height';
import { blurOnSubmitFor } from '../services/text-input-submit';

type Props = ComponentProps<typeof TextInput>;

export function WrappingTextInput({ style, onContentSizeChange, submitBehavior, blurOnSubmit, numberOfLines, ...props }: Props) {
  const [height, setHeight] = useState<number | null>(null);
  return <TextInput
    {...props}
    multiline
    numberOfLines={numberOfLines ?? 1}
    submitBehavior={submitBehavior}
    blurOnSubmit={blurOnSubmit ?? blurOnSubmitFor(submitBehavior)}
    scrollEnabled={false}
    textAlignVertical="top"
    onContentSizeChange={(event) => {
      setHeight((current) => nextInputHeight(current, event.nativeEvent.contentSize.height));
      onContentSizeChange?.(event);
    }}
    style={[style, height !== null && { height }]}
  />;
}
