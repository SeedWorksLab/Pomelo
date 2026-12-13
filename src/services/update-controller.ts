import { readUpdatePreferences, writeUpdatePreferences, type UpdatePreferences } from '../database/update-preferences';
import { androidUpdater, type AndroidUpdater, type UpdateCapability } from '../integrations/android-updates';
import { checkForApk } from '../integrations/github-releases';
import type { ApkRelease } from './release-policy';

type Phase = 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'installing';
interface UpdateState {
  capability: UpdateCapability | null;
  enabled: boolean;
  phase: Phase;
  progress: number;
  release: ApkRelease | null;
  message: string;
}
const CHECK_INTERVAL = 15 * 60_000;
const MANUAL_INTERVAL = 60_000;

export class UpdateController {
  private listeners = new Set<() => void>();
  private preferences: UpdatePreferences = { enabled: false, checkedAt: 0 };
  private state: UpdateState = { capability: null, enabled: false, phase: 'idle', progress: 0, release: null, message: '' };
  private work: AbortController | null = null;
  private initialized = false;
  private toggling = false;
  private cancelled = false;
  private prompted = false;
  private loading: Promise<UpdatePreferences> | null = null;
  constructor(
    private readonly native: AndroidUpdater | null = androidUpdater,
    private readonly check = checkForApk,
    private readonly load = readUpdatePreferences,
    private readonly save = writeUpdatePreferences,
    private readonly foreground = () => true,
  ) {
    if (!native) this.state = {
      ...this.state,
      capability: { enabled: false, version: '', mayInstall: false, notifications: false },
    };
  }

  readonly snapshot = () => this.state;
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private update(change: Partial<UpdateState>) {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }
  attach() {
    const subscription = this.native?.addListener('progress', ({ percent }) => {
      if (this.state.phase === 'downloading' && Number.isFinite(percent)) this.update({ progress: Math.max(0, Math.min(1, percent / 100)) });
    });
    return () => { subscription?.remove(); this.cancel(); };
  }
  async resume(force = false) {
    if (!this.native || !this.foreground()) return;
    try {
      if (!this.initialized) {
        this.loading ??= this.load().finally(() => { this.loading = null; });
        this.preferences = await this.loading;
        this.initialized = true;
      }
      const capability = await this.native.capability();
      this.update({ capability, enabled: capability.enabled && this.preferences.enabled });
      if (this.state.enabled) {
        if (this.state.phase === 'ready') await this.install(false);
        else await this.checkNow(true, force);
      }
    } catch { this.update({ message: 'Could not load Android update settings.' }); }
  }
  async enable(enabled: boolean) {
    if (this.toggling || !this.state.capability?.enabled) return;
    this.toggling = true;
    if (!enabled) this.cancel();
    const next = { ...this.preferences, enabled };
    try {
      await this.save(next);
      this.preferences = next;
      this.update({ enabled, message: enabled ? 'Checked for updates when Pomelo opens.' : 'Update checks are off.' });
    } catch { this.update({ message: 'Could not save your update preference.' }); }
    finally { this.toggling = false; }
    if (this.state.enabled) {
      if (!this.state.capability?.notifications) await this.native?.requestNotifications().catch(() => undefined);
      if (this.state.phase === 'ready') await this.install(false);
      else await this.checkNow(true);
    }
  }
  async checkNow(automatic = false, force = false) {
    const capability = this.state.capability;
    if (!capability?.enabled || this.work || this.toggling || this.state.phase === 'installing' || !this.foreground()) return;
    if (automatic && (!this.state.enabled || this.state.phase === 'ready')) return;
    if (this.state.phase === 'ready' || this.state.phase === 'downloading') return;
    const now = Date.now();
    const elapsed = now - this.preferences.checkedAt;
    if (!force && elapsed >= 0 && elapsed < (automatic ? CHECK_INTERVAL : MANUAL_INTERVAL)) {
      if (!automatic) this.update({ message: 'Recently checked. Try again in a minute.' });
      return;
    }
    const controller = new AbortController();
    this.work = controller;
    this.update({ phase: 'checking', message: 'Checking GitHub for updates…' });
    try {
      const next = { ...this.preferences, checkedAt: now };
      this.preferences = next;
      await this.save(next);
      if (controller.signal.aborted) return;
      const release = await this.check(capability.version, controller.signal);
      if (controller.signal.aborted) return;
      this.update({
        phase: release ? 'available' : 'idle', release,
        message: release ? `Pomelo ${release.version} is available.` : 'Pomelo is up to date.',
      });
    } catch {
      if (!controller.signal.aborted) this.update({ phase: 'idle', release: null, message: 'Could not check for updates. Try again later.' });
    } finally { this.work = null; }
  }
  async download() {
    const { release, capability } = this.state;
    if (!this.native || !release || !capability?.enabled || this.work || this.toggling || this.state.phase !== 'available' || !this.foreground()) return;
    if (!capability.notifications) await this.native.requestNotifications().catch(() => undefined);
    this.work = new AbortController();
    this.cancelled = false;
    this.prompted = false;
    this.update({ phase: 'downloading', progress: 0, message: `Downloading Pomelo ${release.version}…` });
    try {
      await this.native.download(release.version, release.size, release.digest ?? '', release.assetName);
      if (!this.cancelled) this.update({ phase: 'ready', progress: 1, message: 'Update verified and ready to install.' });
      else this.update({ phase: 'available', message: 'Update cancelled.' });
    } catch {
      this.update({ phase: 'available', message: this.cancelled ? 'Update cancelled.' : 'Could not download or verify the APK. Try again later.' });
    } finally { this.work = null; }
    if (!this.cancelled && this.state.enabled && this.foreground()) await this.install(false);
  }
  cancel() {
    if (this.state.phase === 'downloading') {
      this.cancelled = true;
      this.native?.cancel();
    } else if (this.state.phase === 'checking') {
      this.work?.abort();
      this.update({ phase: 'idle', release: null, message: 'Update check cancelled.' });
    } else if (this.state.phase === 'installing') {
      this.cancelled = true;
      this.native?.cancel();
    }
  }
  async install(interactive = true) {
    if (!this.native || this.state.phase !== 'ready' || this.toggling || !this.foreground() || (!interactive && this.prompted)) return;
    this.cancelled = false;
    this.update({ phase: 'installing' });
    try {
      const capability = await this.native.capability();
      if (this.cancelled || !this.foreground() || (!interactive && !this.state.enabled)) return;
      this.update({ capability });
      if (!capability.mayInstall) {
        if (interactive) await this.native.allowInstalls();
        this.update({ message: 'Allow Pomelo to install apps in Android settings, then tap Install update.' });
        return;
      }
      this.prompted = true;
      await this.native.install();
      this.update({ message: 'Confirm the update in Android’s installer.' });
    } catch { this.update({ message: 'Could not open Android’s installer. Try again.' }); }
    finally { this.update({ phase: 'ready' }); }
  }
  async requestNotifications() {
    try {
      await this.native?.requestNotifications();
      const capability = await this.native?.capability();
      if (capability) this.update({ capability });
    } catch { this.update({ message: 'Could not open the notification permission prompt.' }); }
  }
}
