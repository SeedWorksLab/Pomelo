# Seed Cloud sync

## Availability and setup

The Pomelo client is implemented, but this change does **not** provision or deploy
Seed Cloud. Backend SQL and rollout requirements are in
[`release-plans/seed-cloud-backend.md`](../release-plans/seed-cloud-backend.md).
Move that SQL into the central Supabase repository in a separately authorized
backend task, test it, expose the `pomelo` schema, and deploy before enabling the
client in a release. For an already-deployed backend, apply the same additive SQL
as a new migration; it upgrades note validation and adds notebook sync without
replacing the existing note or project sync tables/RPCs.

Set `EXPO_PUBLIC_SEED_CLOUD_PUBLISHABLE_KEY` from `.env.example` and rebuild.
Only `sb_publishable_…` keys are accepted. This is a public API identifier, never
a service key or account token. The Seed Cloud option always uses the official
origin; the separate Custom Supabase option never uses Seed credentials. Rebuild native apps after installing
`expo-secure-store`; an old installed development binary lacks this module.

Settings provides explicit upload consent and Seed email/password sign-in using
the existing shared Seed Auth project. No third-party identity provider, account
creation, password recovery, OAuth registration or sharing is implemented.
Manage the account separately in the Seed account portal. After official Seed
Cloud sign-in, Pomelo reports the connection and aggregate notebook size through
the shared `seed_report_app_usage` RPC. Custom Supabase servers never receive
this report.

## Set up your own Supabase instance

1. Generate a standalone migration using `node scripts/export-custom-supabase.js`.
   Review it and apply it to a Supabase project you administer. The migration
   installs the same account-isolated sync RPCs without the Seed app registry
   and profile tables. No hosted resources are modified by this repository.
2. Expose `pomelo` in the project’s Data API schemas. Keep the migration’s RLS
   and grants intact. Allow the note, project and notebook RPC paths in the
   client network policy; the notebook paths are
   `/rest/v1/rpc/pomelo_notebook_sync_push` and
   `/rest/v1/rpc/pomelo_notebook_sync_pull`. Enable email/password Auth and
   provision your account.
3. In **Settings → Account → Custom Supabase**, enter the project’s HTTPS
   origin and its `sb_publishable_…` key. Do not enter a service-role key. Check
   the displayed server and upload notice before opting in, then sign in with
   the account from that project. Browser sync additionally needs the standard
   Data API/Auth CORS configuration for your Pomelo web origin.

A notebook already synced to Seed Cloud or another Supabase project cannot be
rebound in place. Sign-out keeps local notes but does not reset the sync journal
or transfer its history. Use a notebook that hasn’t been linked to another
server for first-time custom setup.

## Persistence and safety

- SQLite remains authoritative. A migration installs insert/update triggers and
  journals existing notes, including tombstones. A successful local save does
  not depend on network or authentication.
- The first successful server-and-account binding is permanent for this device notebook.
  Another server or account is refused, even after sign-out. Switching with separate
  notebooks/export is future work; no destructive reset control is provided.
- Native refresh tokens use SecureStore, with device-only/unlocked keychain
  accessibility. Access tokens stay in memory; passwords are not persisted.
  Browser tokens are memory-only. Consent and the account binding live in SQLite,
  not credentials. Browser reloads require sign-in.
- Opt-out immediately cancels requests and prevents application of late responses.
  It durably disables restoration before deleting the saved refresh token.
  Sign-out attempts local-session server revocation, but warns if offline.
  Revocation does not invalidate an already-issued access JWT before its expiry.
- Failed/aborted requests never acknowledge local versions. A newer local save
  during a request is reconciled against the sent snapshot, not marked synced.
- Cursor advancement, remote shadows, note updates and conflict copies commit
  in one SQLite transaction. Notes, projects and notebook entities keep separate
  cursors/revisions on the server, so syncing one kind cannot advance another.
  App readers and writers share a queue, including web, where Expo's exclusive
  transaction API is unavailable. Neither outgoing snapshots nor the UI can read
  an uncommitted draft/download.
- No at-rest encryption or end-to-end encryption is supplied. Seed Cloud can
  access synced plaintext; this is disclosed before upload. Existing server-side
  storage/backup protections are not an E2EE claim.

## Merge behavior

Three-way merging uses the last acknowledged remote shadow. Device clocks never
select a winning text edit.

- Different scalar fields merge independently.
- Checklist entries merge by stable item ID. Independent additions are unioned.
  Text and completion merge independently within each item. Removal of an
  unchanged item wins; removal versus modification retains the modified item
  and a conflict copy. Concurrent ordering changes prefer remote order, then add
  missing local entries deterministically.
- Competing title/text/item-text changes retain the remote value in the main note
  and preserve the entire local version in a new, visible “(conflict copy)” note.
- Delete versus edit retains a tombstone and recovers the live edit as a copy.
  Both-deleted versions do not resurrect notes.
- If a checklist union exceeds limits, both complete versions are preserved
  separately rather than truncating content.
- Notebook and section records use the same conservative three-way field merge.
  Note `notebookSectionId` membership is one more merged field; a missing remote
  section/notebook reference does not delete the local entity.
- The editor also merges against its opened snapshot when saving, so a remote
  download cannot be silently overwritten by an old open editor.

These rules are a conservative foundation, **not a collaborative text CRDT**.
Sharing needs separate authorization/membership/revocation design and likely
operation-level collaborative editing. It is not enabled by this release.

## Efficiency

Only dirty notes, project entities and notebook entities are pushed. Writes are
coalesced for 150 ms after a successful local save, with single-flight
foreground sync. Each note batch/page contains at most 16 notes; each notebook
batch/page contains at most 32 entities. Both are size-bounded. The backend
indexes `(owner, revision)` and keeps a per-account monotonic head locked through
commit for each sync kind; different owners do not share a global lock.
Compare-and-swap conflicts return current remote records.
Identical retries do not allocate revisions. Successful pushes return compact
UUID/revision acknowledgements instead of echoing note content. If many large
conflicting remote notes exceed a response limit, the client retries smaller
batches down to one note rather than getting stuck on the same oversized batch.

The app polls every 15 seconds while foregrounded to discover other-device edits.
Failures back off to 60 seconds; returning to foreground or saving tries sooner.
No full notebook scan, WebSocket, background service, or platform sync scheduler
is used. A run is bounded to 64 rounds before yielding briefly (150 ms) and
continuing, rather than waiting a full polling interval for a large notebook.
This is not a measured latency/throughput guarantee; benchmark on real notebooks
and Android devices before making performance claims.

Synced fields: UUID, title, text, checklist IDs/text/completion/order and
indentation, note kind, pin/archive/deletion state, timestamps, note order, built-in background choice
(including bundled image identifiers `background1`–`background3`) and optional
`notebookSectionId` membership. Notebooks sync their UUID, name,
one-level parent UUID, position, archived/trashed/deleted state and timestamps.
Sections sync their UUID, notebook UUID, name, `#RRGGBB` color, position,
deletion state and timestamps. Servers must accept the optional `sharedStyle`
field on every note (`20261221100000_pomelo_shared_style_all_notes.sql` in the
central Supabase repo) so checklist indentation reaches devices that never
shared the note. Imported images stay local; filesystem/blob URIs
are never sent. A local image is not erased merely because the remote portable
background is `default`. Theme, preview preferences and per-view display modes
stay device-local.

Username and the own-account processed PNG are fetched through a dedicated,
bounded Pomelo profile RPC, independently of initial notebook upload. No remote
avatar URL is rendered. Profile reads refresh at most every five minutes during
successful foreground sync.

## Required verification before release

Run `npm run check` and `npm run export:web`. Backend acceptance cases are in the
handoff. Exercise Android and actual PostgREST in staging, including two devices,
offline edits, expired sessions, process death/restart during push/pull, dropped
acknowledgements, rapid local saves, sign-out during requests, conflict copies,
large notebooks, notebook/section moves and deletions, note membership changes
and profile changes. Inspect release traffic for origin/redirect and cookie
enforcement, including the notebook RPC paths. Test SQLite browser persistence
separately with COOP/COEP.

Do not prune tombstones or remote shadows without a designed restore/retention
protocol. A server restore that regresses revisions fails closed; manual recovery
is required. Account deletion deletes server rows; local notes are not wiped or
remotely erased. Sync is not a substitute for independent backups, and no system
can promise zero loss under device/storage destruction.
