import { Platform, type ViewStyle } from 'react-native';

// React Native Web handles this CSS property, but native ViewStyle may not declare it.
export const dragTouchStyle: ViewStyle & { touchAction?: 'none' } =
  Platform.OS === 'web' ? { touchAction: 'none' } : {};
