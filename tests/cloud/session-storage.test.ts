import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { readRefreshToken, removeRefreshToken, storeRefreshToken } from '../../src/cloud/session-storage';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn(),
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only-unlocked',
}));
afterEach(() => { jest.restoreAllMocks(); jest.clearAllMocks(); });
it('never stores browser credentials persistently', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  await storeRefreshToken('test-refresh');
  expect(await readRefreshToken()).toBeNull();
  await removeRefreshToken();
  expect(SecureStore.getItemAsync).not.toHaveBeenCalled();
  expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
});
it('stores only the native refresh token with device-only keychain accessibility', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.mocked(SecureStore.getItemAsync).mockResolvedValue('test-refresh');
  await storeRefreshToken('test-refresh');
  expect(await readRefreshToken()).toBe('test-refresh');
  await removeRefreshToken();
  const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
  expect(SecureStore.setItemAsync).toHaveBeenCalledWith('pomelo.seed-cloud.refresh', 'test-refresh', options);
  expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('pomelo.seed-cloud.refresh', options);
});
it('reports secure-storage failure instead of falling back to SQLite or browser storage', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('keychain unavailable'));
  await expect(storeRefreshToken('test-refresh')).rejects.toThrow('keychain unavailable');
});
