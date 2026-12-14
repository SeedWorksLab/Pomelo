export type TextInputSubmitBehavior = 'newline' | 'submit' | 'blurAndSubmit';

/** React Native Web only prevents Enter's newline when blurOnSubmit is set. */
export function blurOnSubmitFor(behavior: TextInputSubmitBehavior | undefined): boolean {
  return behavior === 'submit' || behavior === 'blurAndSubmit';
}
