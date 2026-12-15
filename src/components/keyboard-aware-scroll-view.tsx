import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import {
  Keyboard,
  Platform,
  ScrollView,
  TextInput,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
} from 'react-native';

export interface KeyboardAwareScrollViewProps extends ScrollViewProps {
  /** Extra space to keep between the focused field and the keyboard top. */
  keyboardBottomOffset?: number;
}

interface Measurable {
  measureInWindow(callback: (x: number, y: number, width: number, height: number) => void): void;
}

export function keyboardScrollDelta(fieldBottomY: number, keyboardTopY: number, offset: number): number {
  const coveredBy = fieldBottomY + offset - keyboardTopY;
  return coveredBy > 0 ? coveredBy : 0;
}

/**
 * ScrollView that keeps the focused text input visible when the soft keyboard opens.
 *
 * Pomelo uses Android `softwareKeyboardLayoutMode: resize`, so the window already
 * shrinks above the keyboard. We only scroll to reveal the focused field; we do NOT
 * add keyboard-height padding (that would double-count and push content away).
 */
export const KeyboardAwareScrollView = forwardRef<ScrollView, KeyboardAwareScrollViewProps>(function KeyboardAwareScrollView({
  keyboardBottomOffset = 24,
  onScroll,
  children,
  ...rest
}, ref) {
  const scrollViewRef = useRef<ScrollView>(null);
  useImperativeHandle(ref, () => scrollViewRef.current as ScrollView);
  const keyboardTopRef = useRef<number | null>(null);
  const scrollOffsetRef = useRef(0);

  const scrollFocusedFieldIntoView = useCallback(() => {
    if (Platform.OS === 'web') return;
    const scrollView = scrollViewRef.current;
    const focused = TextInput.State.currentlyFocusedInput() as unknown as Measurable | null;
    const keyboardTop = keyboardTopRef.current;
    if (scrollView === null || focused == null || keyboardTop == null) return;

    focused.measureInWindow((_x, y, _width, height) => {
      // If the field is below the keyboard top (or too close), scroll it up.
      const delta = keyboardScrollDelta(y + height, keyboardTop, keyboardBottomOffset);
      if (delta > 0) {
        scrollView.scrollTo({ y: scrollOffsetRef.current + delta, animated: true });
        return;
      }
      // If the field is far above the visible area (e.g. after a big jump), nudge down a bit.
      // Leave a small top margin so the field isn't glued to the top edge.
      const topMargin = 24;
      if (y < topMargin) {
        scrollView.scrollTo({ y: Math.max(0, scrollOffsetRef.current + y - topMargin), animated: true });
      }
    });
  }, [keyboardBottomOffset]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const show = Keyboard.addListener('keyboardDidShow', (event) => {
      keyboardTopRef.current = event.endCoordinates.screenY;
      // Wait a frame for resize/layout to settle, then ensure focus is visible.
      requestAnimationFrame(() => scrollFocusedFieldIntoView());
      // A second pass catches slower layout adjustments on some Android devices.
      setTimeout(() => scrollFocusedFieldIntoView(), 120);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      keyboardTopRef.current = null;
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [scrollFocusedFieldIntoView]);

  return (
    <ScrollView
      ref={scrollViewRef}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
        scrollOffsetRef.current = event.nativeEvent.contentOffset.y;
        onScroll?.(event);
      }}
      onFocus={() => {
        // When focus moves between inputs while keyboard is already open.
        if (keyboardTopRef.current != null) {
          requestAnimationFrame(() => scrollFocusedFieldIntoView());
        }
      }}
      {...rest}
    >
      {children}
    </ScrollView>
  );
});
