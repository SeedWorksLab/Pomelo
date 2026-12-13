import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

export interface UpdateCapability { enabled: boolean; version: string; mayInstall: boolean; notifications: boolean }
export interface AndroidUpdater {
  capability(): Promise<UpdateCapability>;
  requestNotifications(): Promise<void>;
  allowInstalls(): Promise<void>;
  download(version: string, size: number, digest: string, assetName: string): Promise<void>;
  install(): Promise<void>;
  cancel(): void;
  addListener(event: 'progress', listener: (event: { percent: number }) => void): { remove(): void };
}
export const androidUpdater = Platform.OS === 'android' ? requireOptionalNativeModule<AndroidUpdater>('PomeloUpdate') : null;
