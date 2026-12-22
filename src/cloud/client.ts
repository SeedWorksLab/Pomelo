import { applyRemoteNotebookPage, applyRemotePage, applyRemoteProjectPage, bindCloudOwner, getBoundOrigin, getCloudState, getPendingNotes, getPendingNotebookEntities, getPendingProjectEntities, hasPendingNotes, hasPendingNotebookEntities, hasPendingProjectEntities, setCloudEnabled } from '../database/cloud-sync';
import { notifyNotesChanged } from '../services/note-events';
import { CloudHttpError, CloudResponseLimitError, cloudRequest, isCloudOfflineError } from './transport';
import { backgroundAssetPath, contentTypeForExt, MAX_BACKGROUND_BYTES, readBackgroundAssetBytes, localBackgroundFile } from './background-assets';
import { parseCloudImageBackground } from '../theme/backgrounds';
import { isRecord, parseRemoteNote, UUID } from './validation';
import { parseRemoteEntity } from './project-validation';
import { parseRemoteNotebookEntity } from './notebook-validation';
import type { PendingEntity, RemoteEntity } from './project-sync-model';
import type { PendingNotebookEntity, RemoteNotebookEntity } from './notebook-sync-model';
import { readCustomSession, readRefreshToken, removeCustomSession, removeRefreshToken, storeCustomSession, storeRefreshToken } from './session-storage';
import type { PendingNote, RemoteNote } from './sync-model';
import { parseCustomCloud, SEED_CLOUD_ORIGIN, type CustomCloud } from './network-policy';
import { oauthClientId, verifyOAuthClaims } from './oauth-policy';
import * as sessionStorage from './session-storage';
import { prepareSeedUsageReport } from './usage';
import { parseSeedProfile } from './profile-validation';
import { readCachedProfile, removeCachedProfile, storeCachedProfile } from './profile-cache';

interface Session { accessToken: string; refreshToken: string; owner: string; expiresAt: number }
export interface CloudStatus {
  signedIn: boolean; busy: boolean; offline: boolean; username: string; picture: string | null;
  message: string; error: string; lastSyncedAt: string | null;
  continuing: boolean;
  server: string | null;
  owner?: string;
}
const initial: CloudStatus = {
  signedIn: false, busy: false, offline: false, username: '', picture: null,
  message: 'Cloud sync is off. Notes are saved locally.', error: '', lastSyncedAt: null,
  continuing: false, server: null,
};

/** Connectivity is a normal state, not a sync failure to show in Account settings. */
function cloudFailure(error: unknown): Pick<CloudStatus, 'offline' | 'error' | 'message'> {
  if (isCloudOfflineError(error)) return {
    offline: true, error: '', message: 'Offline. Local notes are safe and sync resumes automatically.',
  };
  return {
    offline: false, error: error instanceof Error ? error.message : String(error),
    message: 'Local saving is still available.',
  };
}

function parseSession(value: unknown): Session {
  if (!isRecord(value) || !isRecord(value.user) || typeof value.user.id !== 'string' || !UUID.test(value.user.id)
    || typeof value.access_token !== 'string' || !value.access_token || value.access_token.length > 16_000 || /[\r\n]/.test(value.access_token)
    || typeof value.refresh_token !== 'string' || !value.refresh_token || value.refresh_token.length > 1800 || /[\r\n]/.test(value.refresh_token)
    || typeof value.expires_in !== 'number' || !Number.isFinite(value.expires_in) || value.expires_in < 1 || value.expires_in > 86_400) {
    throw new Error('Invalid Seed account session.');
  }
  return {
    accessToken: value.access_token, refreshToken: value.refresh_token, owner: value.user.id,
    expiresAt: Date.now() + value.expires_in * 1000,
  };
}

export class SeedCloudClient {
  private status: CloudStatus = { ...initial };
  private listeners = new Set<() => void>();
  private controller = new AbortController();
  private session: Session | null = null;
  private consent = false;
  private generation = 0;
  private running: Promise<void> | null = null;
  private authenticating = false;
  private again = false;
  private refreshRunning: Promise<void> | null = null;
  private profileAt = 0;
  private profileRunning: Promise<void> | null = null;
  private restorationDisabled = false;
  private signingOut = false;
  private pushLimit = 16;
  private custom?: CustomCloud;
  private oauth?: string;
  readonly getSnapshot = () => this.status;
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private update(change: Partial<CloudStatus>) {
    this.status = { ...this.status, ...change };
    for (const listener of this.listeners) listener();
  }
  private active(generation: number) { return this.consent && this.generation === generation; }
  private request(path: string, body: unknown, token: string | null = this.session?.accessToken ?? null, options: Parameters<typeof cloudRequest>[7] = {}) {
    return cloudRequest(path, body, token, this.controller.signal, this.consent, this.custom, !!this.oauth, { owner: this.session?.owner ?? null, ...options });
  }
  private saveCredential(token: string) {
    if (this.oauth) return sessionStorage.writeOAuthRefresh(this.oauth, token);
    return this.custom ? storeCustomSession(this.custom, token) : storeRefreshToken(token);
  }
  private clearCredential() {
    if (this.oauth) return sessionStorage.removeOAuthRefresh();
    return this.custom ? removeCustomSession() : removeRefreshToken();
  }
  async restore(): Promise<void> {
    if (this.restorationDisabled || this.authenticating || this.signingOut || this.session) return;
    const savedState = await getCloudState();
    if (!savedState.enabled) return;
    if (savedState.owner) await this.restoreCachedProfile(savedState.owner);
    const origin = await getBoundOrigin();
    if (!origin) return;
    if (origin && origin !== SEED_CLOUD_ORIGIN) {
      const saved = await readCustomSession();
      if (!saved || saved.origin !== origin || this.restorationDisabled || this.authenticating || this.signingOut || this.session) return;
      const { refreshToken, ...custom } = saved;
      await this.authenticate({ refresh_token: refreshToken }, 'refresh_token', custom);
      return;
    }
    const clientId = oauthClientId();
    const oauthToken = clientId ? await sessionStorage.readOAuthRefresh(clientId) : null;
    if (clientId && oauthToken && !this.restorationDisabled && !this.authenticating && !this.session) {
      try {
        const cached = savedState.owner ? sessionStorage.readOAuthAccess(clientId, savedState.owner) : null;
        if (cached) {
          verifyOAuthClaims(cached.accessToken, clientId, cached.owner);
          this.oauth = clientId;
          this.custom = undefined;
          this.consent = true;
          this.controller = new AbortController();
          ++this.generation;
          this.session = { ...cached, refreshToken: oauthToken };
          this.update({
            signedIn: true, owner: cached.owner,
            username: this.status.username || 'Seed account', picture: this.status.picture,
            server: SEED_CLOUD_ORIGIN, message: 'Checking for changes…',
          });
          void this.sync();
          return;
        }
      } catch { /* Fall back to an authenticated refresh instead of trusting a malformed cache. */ }
      await this.authenticate({ grant_type: 'refresh_token', refresh_token: oauthToken }, 'refresh_token', undefined, clientId);
      return;
    }
    const token = await readRefreshToken();
    if (!token || this.restorationDisabled || this.authenticating || this.session) return;
    await this.authenticate({ refresh_token: token }, 'refresh_token');
  }
  async signIn(email: string, password: string, consent: boolean, custom?: CustomCloud): Promise<void> {
    if (!consent) throw new Error('Enable sync only after reviewing the upload notice.');
    if (!email.trim() || !password) throw new Error('Enter the email and password for this server.');
    if (custom) custom = parseCustomCloud(custom.origin, custom.publishableKey);
    this.restorationDisabled = false;
    await this.authenticate({ email: email.trim(), password }, 'password', custom);
  }
  async signInWithSeed(fields: Record<string, string>) {
    const clientId = oauthClientId();
    if (!clientId) throw new Error('Seed sign-in is not configured in this build.');
    this.restorationDisabled = false;
    await this.authenticate(fields, 'authorization_code', undefined, clientId);
  }
  private async exchangeOAuth(fields: Record<string, string>, clientId: string, generation: number): Promise<Session> {
    const tokens = await this.request('/auth/v1/oauth/token', new URLSearchParams({ ...fields, client_id: clientId }), null);
    if (!isRecord(tokens) || typeof tokens.access_token !== 'string' || !tokens.access_token
      || tokens.access_token.length > 16_000 || /[\r\n]/.test(tokens.access_token)
      || typeof tokens.token_type !== 'string' || tokens.token_type.toLowerCase() !== 'bearer') throw new Error('Invalid Seed token.');
    if (!this.active(generation)) throw new Error('Cloud access stopped.');
    const user = await this.request('/auth/v1/user', null, tokens.access_token);
    const result = parseSession({ ...tokens, user, refresh_token: tokens.refresh_token ?? fields.refresh_token });
    verifyOAuthClaims(result.accessToken, clientId, result.owner);
    return result;
  }
  private async authenticate(body: unknown, grant: string, custom?: CustomCloud, oauth?: string) {
    if (this.authenticating || this.signingOut || this.session) return;
    this.authenticating = true;
    this.custom = custom;
    this.oauth = oauth;
    this.consent = true;
    this.controller = new AbortController();
    const generation = ++this.generation;
    const origin = custom?.origin ?? SEED_CLOUD_ORIGIN;
    this.update({ busy: true, error: '', message: 'Signing in…', server: origin });
    try {
      const bound = await getBoundOrigin();
      if (!this.active(generation)) return;
      if (bound && bound !== origin) throw new Error('This notebook is already linked to a different server. Sign in on the original server.');
      const next = oauth ? await this.exchangeOAuth(body as Record<string, string>, oauth, generation)
        : parseSession(await this.request(`/auth/v1/token?grant_type=${grant}`, body, null));
      if (!this.active(generation)) return;
      if (custom) await bindCloudOwner(next.owner, origin);
      else await bindCloudOwner(next.owner);
      if (!this.active(generation)) return;
      await this.saveCredential(next.refreshToken);
      if (!this.active(generation)) { await this.clearCredential(); return; }
      await setCloudEnabled(true);
      if (!this.active(generation)) { await setCloudEnabled(false); await this.clearCredential(); return; }
      this.session = next;
      if (oauth) sessionStorage.cacheOAuthAccess(oauth, next);
      this.update({
        signedIn: true, owner: next.owner,
        username: custom ? new URL(origin).host : (this.status.username || 'Seed account'),
        message: 'Signed in. Syncing local notes…',
      });
      // Profile latency is independent of notebook size; never block note sync.
      if (!custom) {
        void this.loadProfile().catch(() => undefined);
        // Record this sign-in and the current aggregate notebook size once.
        void this.reportUsage(true).catch(() => undefined);
      }
    } catch (error) {
      if (!this.active(generation)) return;
      if (!isCloudOfflineError(error)) this.consent = false;
      if (error instanceof CloudHttpError && [400, 401, 403].includes(error.status)) await this.clearCredential();
      if (this.generation !== generation) return;
      const failure = cloudFailure(error);
      this.update({ ...failure, message: failure.offline ? failure.message : 'Your local notes have not been removed.' });
    } finally {
      this.authenticating = false;
      if (this.generation === generation) this.update({ busy: false });
    }
    if (this.session) await this.sync();
  }
  private async refresh() {
    if (this.refreshRunning) return this.refreshRunning;
    const session = this.session;
    if (!session) throw new Error('Sign in to Seed Cloud again.');
    const generation = this.generation;
    this.refreshRunning = (async () => {
      const next = this.oauth ? await this.exchangeOAuth({ grant_type: 'refresh_token', refresh_token: session.refreshToken }, this.oauth, generation)
        : parseSession(await this.request('/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refreshToken }, null));
      if (!this.active(generation)) throw new Error('Cloud access stopped.');
      if (next.owner !== session.owner) throw new Error('Seed account changed unexpectedly.');
      await this.saveCredential(next.refreshToken);
      if (!this.active(generation)) { await this.clearCredential(); throw new Error('Cloud access stopped.'); }
      this.session = next;
      if (this.oauth) sessionStorage.cacheOAuthAccess(this.oauth, next);
    })().finally(() => { this.refreshRunning = null; });
    return this.refreshRunning;
  }
  private async authorized(path: string, body: unknown, options: Parameters<typeof cloudRequest>[7] = {}): Promise<unknown> {
    const generation = this.generation;
    if (!this.session || !this.active(generation)) throw new Error('Sign in to sync again.');
    if (this.session.expiresAt < Date.now() + 60_000) await this.refresh();
    if (!this.active(generation)) throw new Error('Sync stopped.');
    try { return await this.request(path, body, this.session?.accessToken ?? null, options); }
    catch (error) {
      if (!(error instanceof CloudHttpError) || error.status !== 401) throw error;
      if (!this.active(generation)) throw new Error('Sync stopped.');
      await this.refresh();
      if (!this.active(generation)) throw new Error('Sync stopped.');
      return this.request(path, body, this.session?.accessToken ?? null, options);
    }
  }
  get canShare() { return this.status.signedIn && !this.custom; }
  async collaborate(action: string, data: Record<string, unknown> = {}) {
    if (!this.status.signedIn || this.custom) throw new Error('Collaboration requires a Seed account.');
    const generation = this.generation;
    const result = await this.authorized('/rest/v1/rpc/pomelo_collaborate', { p_action: action, p_data: data });
    if (!this.active(generation)) throw new Error('Cloud access stopped.');
    return result;
  }
  private async uploadBackgroundAsset(value: string): Promise<void> {
    const parsed = readBackgroundAssetBytes(value);
    const data = await parsed;
    if (!data) return;
    const { asset, bytes, contentType } = data;
    const path = `/storage/v1/object/${backgroundAssetPath(this.session!.owner, asset)}`;
    try {
      await this.authorized(path, null, { method: 'POST', rawBody: bytes as unknown as BodyInit, contentType, responseLimit: 4096 });
    } catch (error) {
      // Idempotent sync: object may already exist from this or another device.
      if (error instanceof CloudHttpError && (error.status === 400 || error.status === 409)) return;
      throw error;
    }
  }

  async ensureBackgroundAsset(value: string): Promise<string | undefined> {
    const asset = parseCloudImageBackground(value);
    if (!asset || !this.session || !this.consent) return undefined;
    const file = localBackgroundFile(asset);
    if (file.exists) return file.uri;
    const path = `/storage/v1/object/${backgroundAssetPath(this.session.owner, asset)}`;
    const bytes = await this.authorized(path, null, { method: 'GET', binary: true, responseLimit: MAX_BACKGROUND_BYTES, accept: contentTypeForExt(asset.ext) ?? '*/*' }) as Uint8Array;
    if (!(bytes instanceof Uint8Array) || !bytes.byteLength || bytes.byteLength > MAX_BACKGROUND_BYTES) throw new Error('Invalid background image.');
    // Write atomically-ish by writing then returning file URI.
    file.write(bytes);
    return file.uri;
  }

  private async syncBackgroundAssets(): Promise<void> {
    const pending = await getPendingNotes();
    const seen = new Set<string>();
    for (const entry of pending) {
      const bg = entry.note.background;
      const ref = parseCloudImageBackground(bg);
      if (!ref || seen.has(ref.value)) continue;
      seen.add(ref.value);
      await this.uploadBackgroundAsset(ref.value);
    }
  }

  /** Sends only the aggregate notebook size and this platform’s connection label. */
  private async reportUsage(force: boolean): Promise<void> {
    if (!this.session || this.custom || !this.consent) return;
    const generation = this.generation;
    const report = await prepareSeedUsageReport(force);
    if (!report || !this.active(generation)) return;
    await this.authorized('/rest/v1/rpc/seed_report_app_usage', report);
  }
  private loadProfile(): Promise<void> {
    if (this.profileRunning) return this.profileRunning;
    this.profileRunning = this.readProfile().finally(() => { this.profileRunning = null; });
    return this.profileRunning;
  }
  private async restoreCachedProfile(owner: string) {
    const cached = await readCachedProfile(owner).catch(() => null);
    if (!cached) return;
    this.update({ username: cached.username ?? 'Seed account', picture: cached.picture });
  }

  private async readProfile() {
    const generation = this.generation;
    const value = await this.authorized('/rest/v1/rpc/pomelo_profile', {});
    const profile = parseSeedProfile(value);
    if (!this.active(generation)) return;
    const owner = this.session?.owner;
    const display = owner ? await storeCachedProfile(owner, profile).catch(() => profile) : profile;
    if (!this.active(generation)) return;
    this.update({ username: display.username ?? 'Seed account', picture: display.picture });
    this.profileAt = Date.now();
  }
  sync(): Promise<void> {
    if (!this.session || !this.consent) return Promise.resolve();
    if (this.running) { this.again = true; return this.running; }
    const generation = this.generation;
    const owner = this.session.owner;
    const allowed = () => this.active(generation);
    this.update({
      busy: true, continuing: false, error: '', offline: false,
      message: this.status.offline ? 'Reconnecting… Local saves remain available.' : 'Syncing… Local saves remain available.',
    });
    this.running = (async () => {
      // Bound one run so a large notebook cannot monopolize the JS thread.
      let projectSyncAvailable = true;
      let notebookSyncAvailable = true;
      for (let round = 0; round < 64 && allowed(); round++) {
        this.again = false;
        // Sync notebook structure first so note.notebookSectionId references resolve.
        // Older servers may not have these RPCs; keep note sync working and surface
        // the exact failure in Account settings until the backend is upgraded.
        if (notebookSyncAvailable) try {
          const pendingNotebooks = (await getPendingNotebookEntities()).slice(0, this.pushLimit);
          if (!allowed()) return;
          if (pendingNotebooks.length) {
            let value: unknown;
            try {
              value = await this.authorized('/rest/v1/rpc/pomelo_notebook_sync_push', {
                p_changes: pendingNotebooks.map((entry) => ({ expected_revision: entry.baseRevision, entity: entry.entity })),
              });
            } catch (error) {
              if (error instanceof CloudHttpError && error.status === 404) {
                notebookSyncAvailable = false;
                this.update({ error: error.message });
                throw error;
              }
              if (error instanceof CloudResponseLimitError && this.pushLimit > 1) {
                this.pushLimit = Math.max(1, Math.floor(this.pushLimit / 2));
                continue;
              }
              throw error;
            }
            if (!Array.isArray(value) || value.length !== pendingNotebooks.length) throw new Error('Invalid notebook sync acknowledgement.');
            const seenN = new Set<string>();
            const acknowledgedN: PendingNotebookEntity[] = [];
            const recordsN: RemoteNotebookEntity[] = [];
            for (const entry of value as unknown[]) {
              if (!isRecord(entry) || typeof entry.accepted !== 'boolean') throw new Error('Invalid notebook sync acknowledgement.');
              if (entry.accepted) {
                if (typeof entry.uuid !== 'string' || !UUID.test(entry.uuid) || typeof entry.kind !== 'string'
                  || !Number.isSafeInteger(entry.revision) || Number(entry.revision) < 1 || seenN.has(`${entry.kind}:${entry.uuid}`)) {
                  throw new Error('Invalid notebook sync acknowledgement.');
                }
                seenN.add(`${entry.kind}:${entry.uuid}`);
                const pendingEntry = pendingNotebooks.find((c) => c.entity.uuid === entry.uuid && c.entity.kind === entry.kind);
                if (!pendingEntry) throw new Error('Invalid notebook sync acknowledgement.');
                // Accepted writes must be applied like remote records so the local
                // sync journal advances past them; otherwise they stay dirty and
                // the next pass pushes the same batch forever.
                recordsN.push({ revision: Number(entry.revision), entity: pendingEntry.entity });
                acknowledgedN.push(pendingEntry);
              } else {
                const record = parseRemoteNotebookEntity(entry.record);
                const key = `${record.entity.kind}:${record.entity.uuid}`;
                if (seenN.has(key) || !pendingNotebooks.some((c) => c.entity.uuid === record.entity.uuid && c.entity.kind === record.entity.kind)) {
                  throw new Error('Invalid notebook sync acknowledgement.');
                }
                seenN.add(key);
                recordsN.push(record);
              }
            }
            if (seenN.size !== pendingNotebooks.length) throw new Error('Invalid notebook sync acknowledgement.');
            if (await applyRemoteNotebookPage(owner, recordsN, undefined, acknowledgedN, allowed)) notifyNotesChanged('cloud');
            if (!allowed()) return;
            if (acknowledgedN.length < pendingNotebooks.length || await hasPendingNotebookEntities()) this.again = true;
            continue;
          }
          const notebookState = await getCloudState();
          if (!allowed()) return;
          if (notebookState.owner !== owner) throw new Error('Cloud access changed. Sync stopped.');
          let notebookPage: unknown;
          try {
            notebookPage = await this.authorized('/rest/v1/rpc/pomelo_notebook_sync_pull', { p_cursor: notebookState.notebookCursor ?? 0 });
          } catch (error) {
            if (error instanceof CloudHttpError && error.status === 404) {
              notebookSyncAvailable = false;
              this.update({ error: error.message });
              throw error;
            }
            throw error;
          }
          if (!isRecord(notebookPage) || !Array.isArray(notebookPage.records) || notebookPage.records.length > 32
            || !Number.isSafeInteger(notebookPage.cursor) || Number(notebookPage.cursor) < (notebookState.notebookCursor ?? 0)
            || typeof notebookPage.more !== 'boolean') throw new Error('Invalid notebook sync page.');
          const notebookRecords: RemoteNotebookEntity[] = (notebookPage.records as unknown[]).map(parseRemoteNotebookEntity);
          const seenNotebookIds = new Set<string>();
          let previousNotebook = notebookState.notebookCursor ?? 0;
          for (const record of notebookRecords) {
            const key = `${record.entity.kind}:${record.entity.uuid}`;
            if (record.revision <= previousNotebook || record.revision > Number(notebookPage.cursor) || seenNotebookIds.has(key)) {
              throw new Error('Invalid notebook sync ordering.');
            }
            seenNotebookIds.add(key);
            previousNotebook = record.revision;
          }
          if (notebookPage.more && (!notebookRecords.length || Number(notebookPage.cursor) <= (notebookState.notebookCursor ?? 0))) {
            throw new Error('Invalid notebook sync cursor.');
          }
          if (!allowed()) return;
          if (await applyRemoteNotebookPage(owner, notebookRecords, Number(notebookPage.cursor), [], allowed)) notifyNotesChanged('cloud');
          if (!allowed()) return;
          if (notebookPage.more || this.again || await hasPendingNotebookEntities()) { this.again = true; continue; }
        } catch (error) {
          if (!(error instanceof CloudHttpError && !notebookSyncAvailable && error.status === 404)) throw error;
        }
        // Sync project structure first so note.projectPhaseId references resolve.
        // Project sync RPCs may be absent on servers that haven't applied the project migration yet;
        // skip project sync in that case so note sync still works.
        if (projectSyncAvailable) try {
          const pendingProjects = (await getPendingProjectEntities()).slice(0, this.pushLimit);
          if (!allowed()) return;
          if (pendingProjects.length) {
            let value: unknown;
            try {
              value = await this.authorized('/rest/v1/rpc/pomelo_project_sync_push', {
                p_changes: pendingProjects.map((entry) => ({ expected_revision: entry.baseRevision, entity: entry.entity })),
              });
            } catch (error) {
              if (error instanceof CloudHttpError && error.status === 404) { projectSyncAvailable = false; throw error; }
              if (error instanceof CloudResponseLimitError && this.pushLimit > 1) { this.pushLimit = Math.max(1, Math.floor(this.pushLimit / 2)); continue; }
              throw error;
            }
            if (!Array.isArray(value) || value.length !== pendingProjects.length) throw new Error('Invalid project sync acknowledgement.');
            const seenP = new Set<string>();
            const acknowledgedP: PendingEntity[] = [];
            const recordsP: RemoteEntity[] = [];
            for (const entry of value as unknown[]) {
              if (!isRecord(entry) || typeof entry.accepted !== 'boolean') throw new Error('Invalid project sync acknowledgement.');
              if (entry.accepted) {
                if (typeof entry.uuid !== 'string' || !UUID.test(entry.uuid) || typeof entry.kind !== 'string' || !Number.isSafeInteger(entry.revision) || (entry.revision as number) < 1
                  || seenP.has(`${entry.kind}:${entry.uuid}`)) throw new Error('Invalid project sync acknowledgement.');
                seenP.add(`${entry.kind}:${entry.uuid}`);
                const pendingEntry = pendingProjects.find((c) => c.entity.uuid === entry.uuid && c.entity.kind === entry.kind);
                if (!pendingEntry) throw new Error('Invalid project sync acknowledgement.');
                // Accepted writes must advance the local journal just like remote
                // records; otherwise they remain pending in every later pass.
                recordsP.push({ revision: Number(entry.revision), entity: pendingEntry.entity });
                acknowledgedP.push(pendingEntry);
              } else {
                const record = parseRemoteEntity(entry.record);
                const key = `${record.entity.kind}:${record.entity.uuid}`;
                if (seenP.has(key) || !pendingProjects.some((c) => c.entity.uuid === record.entity.uuid && c.entity.kind === record.entity.kind)) throw new Error('Invalid project sync acknowledgement.');
                seenP.add(key);
                recordsP.push(record);
              }
            }
            if (seenP.size !== pendingProjects.length) throw new Error('Invalid project sync acknowledgement.');
            if (await applyRemoteProjectPage(owner, recordsP, undefined, acknowledgedP, allowed)) notifyNotesChanged('cloud');
            if (!allowed()) return;
            if (acknowledgedP.length < pendingProjects.length || await hasPendingProjectEntities()) this.again = true;
            continue;
          }
          const projectState = await getCloudState();
          if (!allowed()) return;
          if (projectState.owner !== owner) throw new Error('Cloud access changed. Sync stopped.');
          let projectPage: unknown;
          try {
            projectPage = await this.authorized('/rest/v1/rpc/pomelo_project_sync_pull', { p_cursor: projectState.projectCursor ?? 0 });
          } catch (error) {
            if (error instanceof CloudHttpError && error.status === 404) { projectSyncAvailable = false; throw error; }
            throw error;
          }
          if (!isRecord(projectPage) || !Array.isArray(projectPage.records) || projectPage.records.length > 32
            || !Number.isSafeInteger(projectPage.cursor) || Number(projectPage.cursor) < (projectState.projectCursor ?? 0) || typeof projectPage.more !== 'boolean') {
            throw new Error('Invalid project sync page.');
          }
          const projectRecords: RemoteEntity[] = (projectPage.records as unknown[]).map(parseRemoteEntity);
          const seenProjectIds = new Set<string>();
          let previousProject = projectState.projectCursor ?? 0;
          for (const record of projectRecords) {
            const key = `${record.entity.kind}:${record.entity.uuid}`;
            if (record.revision <= previousProject || record.revision > Number(projectPage.cursor) || seenProjectIds.has(key)) throw new Error('Invalid project sync ordering.');
            seenProjectIds.add(key);
            previousProject = record.revision;
          }
          if (projectPage.more && (!projectRecords.length || Number(projectPage.cursor) <= (projectState.projectCursor ?? 0))) throw new Error('Invalid project sync cursor.');
          if (!allowed()) return;
          if (await applyRemoteProjectPage(owner, projectRecords, Number(projectPage.cursor), [], allowed)) notifyNotesChanged('cloud');
          if (!allowed()) return;
          if (projectPage.more || this.again || await hasPendingProjectEntities()) { this.again = true; continue; }
        } catch (error) {
          // Missing project RPC means the server predates project sync; continue with note sync.
          if (!(error instanceof CloudHttpError && !projectSyncAvailable && error.status === 404)) throw error;
        }

        const pending = (await getPendingNotes()).slice(0, this.pushLimit);
        if (!allowed()) return;
        if (pending.length) {
          const seenBg = new Set<string>();
          for (const entry of pending) {
            const ref = parseCloudImageBackground(entry.note.background);
            if (!ref || seenBg.has(ref.value)) continue;
            seenBg.add(ref.value);
            await this.uploadBackgroundAsset(ref.value);
            if (!allowed()) return;
          }
          let value: unknown;
          try {
            value = await this.authorized('/rest/v1/rpc/pomelo_sync_push', {
              p_changes: pending.map((entry) => ({ expected_revision: entry.baseRevision, note: entry.note })),
            });
          } catch (error) {
            // Many large competing remote versions can exceed a bounded response
            // even when the outgoing batch is tiny. Retry smaller, idempotently.
            if (error instanceof CloudResponseLimitError && this.pushLimit > 1) {
              this.pushLimit = Math.max(1, Math.floor(this.pushLimit / 2));
              continue;
            }
            if (error instanceof CloudHttpError && /Invalid note or revision/i.test(error.message)) {
              const details = pending.map((entry) => {
                const n = entry.note;
                const bg = n.background.startsWith('cloud-image:') ? 'cloud-image' : n.background.startsWith('#') ? 'hex' : n.background;
                return `${n.uuid} kind=${n.kind} bg=${bg} shared=${n.sharedStyle ? 1 : 0} trashed=${n.trashedAt ? 1 : 0} rev=${entry.baseRevision}`;
              }).join('; ');
              throw new Error(`Invalid note or revision [${details}]`);
            }
            throw error;
          }
          if (!Array.isArray(value) || value.length !== pending.length) throw new Error('Invalid sync acknowledgement.');
          const seen = new Set<string>();
          const acknowledged: PendingNote[] = [];
          const records: RemoteNote[] = [];
          for (const entry of value as unknown[]) {
            if (!isRecord(entry) || typeof entry.accepted !== 'boolean') throw new Error('Invalid sync acknowledgement.');
            const acceptedSent = entry.accepted ? pending.find((p) => p.note.uuid === entry.uuid) : undefined;
            const record = entry.accepted
              ? parseRemoteNote({ revision: entry.revision, note: acceptedSent?.note })
              : parseRemoteNote(entry.record);
            const sent = pending.find((p) => p.note.uuid === record.note.uuid);
            if (!sent || seen.has(record.note.uuid)
              || record.revision < sent.baseRevision
              || (!entry.accepted && record.revision <= sent.baseRevision)) throw new Error('Unexpected sync acknowledgement.');
            seen.add(record.note.uuid);
            records.push(record);
            if (entry.accepted) acknowledged.push(sent);
          }
          if (!allowed()) return;
          // One durable transaction and one list invalidation per batch, not per note.
          if (await applyRemotePage(owner, records, undefined, acknowledged, allowed)) notifyNotesChanged('cloud');
        }
        if (!allowed()) return;
        const state = await getCloudState();
        if (!allowed()) return;
        const page = await this.authorized('/rest/v1/rpc/pomelo_sync_pull', { p_cursor: state.cursor });
        if (!isRecord(page) || !Array.isArray(page.records) || page.records.length > 16
          || !Number.isSafeInteger(page.cursor) || Number(page.cursor) < state.cursor || typeof page.more !== 'boolean') {
          throw new Error('Invalid sync page.');
        }
        const records: RemoteNote[] = page.records.map(parseRemoteNote);
        const ids = new Set<string>();
        let previous = state.cursor;
        for (const record of records) {
          if (record.revision <= previous || record.revision > Number(page.cursor) || ids.has(record.note.uuid)) throw new Error('Invalid sync ordering.');
          ids.add(record.note.uuid);
          previous = record.revision;
        }
        if (page.more && (!records.length || Number(page.cursor) <= state.cursor)) throw new Error('Invalid sync cursor.');
        if (!allowed()) return;
        if (await applyRemotePage(owner, records, Number(page.cursor), [], allowed)) notifyNotesChanged('cloud');
        if (!page.more && !this.again && !(await hasPendingNotes())
          && (!notebookSyncAvailable || !(await hasPendingNotebookEntities()))) {
          if (!this.custom && Date.now() - this.profileAt > 300_000) await this.loadProfile();
          if (this.again) continue;
          this.pushLimit = 16;
          if (allowed()) this.update({ lastSyncedAt: new Date().toISOString(), offline: false, message: this.custom ? 'Synced with your Supabase server.' : 'Synced with Seed Cloud.' });
          // Informational only: fire and forget so a portal outage cannot fail sync.
          if (!this.custom) void this.reportUsage(false).catch(() => undefined);
          return;
        }
      }
      if (allowed()) this.update({ continuing: true, message: 'Sync is continuing in the next pass. All saved edits are safe locally.' });
    })().catch((error: unknown) => {
      if (!allowed()) return;
      this.update(cloudFailure(error));
    }).finally(() => {
      this.running = null;
      if (allowed()) this.update({ busy: false });
    });
    return this.running;
  }
  async signOut(): Promise<void> {
    if (this.signingOut) return;
    this.signingOut = true;
    // Disable first, before any await. Abort both transport and pending DB application.
    const token = this.session?.accessToken;
    const custom = this.custom;
    this.consent = false;
    this.restorationDisabled = true;
    ++this.generation;
    this.controller.abort();
    this.session = null;
    this.profileAt = 0;
    this.update({ ...initial, owner: undefined, busy: true, message: 'Signing out. Local notes and unsynced edits are retained.' });
    try {
      await setCloudEnabled(false);
      // Finish an aborted refresh before erasing its credential and permitting a
      // new sign-in, so a late keychain write cannot replace the new session.
      await this.refreshRunning?.catch(() => undefined);
      await removeRefreshToken();
      await removeCustomSession();
      await sessionStorage.removeOAuthRefresh?.();
      await removeCachedProfile();
    }
    catch {
      this.signingOut = false;
      this.update({ busy: false, error: 'Could not erase the saved session. Retry sign-out before closing the app.' });
      return;
    }
    // User-initiated revocation only; this cannot upload notes or follow redirects.
    if (token) {
      const controller = new AbortController();
       try { await cloudRequest('/auth/v1/logout?scope=local', {}, token, controller.signal, true, custom); }
      catch { this.update({ error: 'Signed out locally. Server revocation could not be confirmed; local notes are retained.' }); }
    }
    this.signingOut = false;
    this.update({ busy: false, message: 'Signed out. Local notes and unsynced edits are retained.' });
  }
}
