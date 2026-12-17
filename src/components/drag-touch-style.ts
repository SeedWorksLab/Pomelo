import { Platform, type ViewStyle } from 'react-native';

type WebDragStyle = {
  touchAction?: 'none';
  userSelect?: 'none';
  WebkitUserSelect?: 'none';
};

// React Native Web handles these CSS properties, but native ViewStyle may not declare them.
export const dragTouchStyle: ViewStyle & WebDragStyle =
  Platform.OS === 'web' ? { touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' } : {};
