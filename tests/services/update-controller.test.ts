import { UpdateController } from '../../src/services/update-controller';
import type { AndroidUpdater } from '../../src/integrations/android-updates';

jest.mock('../../src/integrations/android-updates', () => ({ androidUpdater: null }));
jest.mock('../../src/integrations/github-releases', () => ({ checkForApk: jest.fn() }));
jest.mock('../../src/database/update-preferences', () => ({ readUpdatePreferences: jest.fn(), writeUpdatePreferences: jest.fn() }));

const release = { version: '0.2.2', size: 100, digest: null, assetName: 'pomelo-0.2.2.apk' };
function fixture(enabled: boolean, mayInstall = true, notifications = true) {
  const native = {
    capability: jest.fn(async () => ({ version: '0.2.1', enabled: true, mayInstall, notifications })),
    download: jest.fn(async () => undefined), install: jest.fn(async () => undefined),
    cancel: jest.fn(), allowInstalls: jest.fn(async () => undefined), requestNotifications: jest.fn(async () => undefined),
    addListener: jest.fn(() => ({ remove: jest.fn() })),
  } satisfies AndroidUpdater;
  const check = jest.fn(async () => release);
  const save = jest.fn(async () => undefined);
  return { controller: new UpdateController(native, check, async () => ({ enabled, checkedAt: 0 }), save), check, save, native };
}

it('checks after opt-in, then downloads once the update action is used', async () => {
  const { controller, native, check } = fixture(false);
  await controller.resume();
  expect(check).not.toHaveBeenCalled();
  await controller.enable(true);
  expect(check).toHaveBeenCalledTimes(1);
  expect(controller.snapshot().phase).toBe('available');
  expect(native.download).not.toHaveBeenCalled();
  await controller.download();
  expect(native.download).toHaveBeenCalledWith('0.2.2', 100, '', 'pomelo-0.2.2.apk');
  expect(native.install).toHaveBeenCalledTimes(1);
  await controller.resume();
  expect(native.install).toHaveBeenCalledTimes(1);
});

it('requests progress notifications when the toggle is enabled', async () => {
  const { controller, native } = fixture(false, true, false);
  await controller.resume();
  await controller.enable(true);
  expect(native.requestNotifications).toHaveBeenCalledTimes(1);
});

it('requires a user action for install permission and refuses unsupported builds', async () => {
  const { controller, native, check } = fixture(true, false);
  await controller.resume();
  expect(native.download).not.toHaveBeenCalled();
  await controller.download();
  expect(native.download).toHaveBeenCalledTimes(1);
  expect(native.allowInstalls).not.toHaveBeenCalled();
  await controller.install();
  expect(native.allowInstalls).toHaveBeenCalledTimes(1);
  expect(native.install).not.toHaveBeenCalled();
  native.capability.mockResolvedValue({ enabled: false, version: '0.2.1', mayInstall: false, notifications: false });
  await controller.resume();
  await controller.checkNow();
  expect(check).toHaveBeenCalledTimes(1);
});

it('does not hand off a download after consent is revoked', async () => {
  const { controller, native } = fixture(false);
  let finish: () => void = () => undefined;
  native.download.mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve(undefined); }));
  await controller.resume();
  await controller.enable(true);
  const downloading = controller.download();
  for (let i = 0; i < 10 && !native.download.mock.calls.length; i++) await Promise.resolve();
  expect(native.download).toHaveBeenCalledTimes(1);
  await controller.enable(false);
  finish();
  await downloading;
  expect(native.cancel).toHaveBeenCalled();
  expect(native.install).not.toHaveBeenCalled();
});
