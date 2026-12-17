import { Platform } from 'react-native';
import type * as DragStyle from '../../src/components/drag-touch-style';

afterEach(() => jest.restoreAllMocks());

it.each(['web', 'android'] as const)('sets the browser touch behavior only on %s', (platform) => {
  jest.isolateModules(() => {
    // Load both modules in the same isolated registry so the platform override is visible.
    const native = require('react-native') as { Platform: typeof Platform };
    jest.replaceProperty(native.Platform, 'OS', platform);
    const { dragTouchStyle } = require('../../src/components/drag-touch-style') as typeof DragStyle;
    expect(dragTouchStyle).toEqual(platform === 'web'
      ? { touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' }
      : {});
  });
});
