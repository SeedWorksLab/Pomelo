# Privacy and network boundaries

## Current behavior

The app stays local unless the user explicitly enables Seed Cloud in Settings.
The client implements Seed account sign-in and foreground note sync, but requires
the separately deployed backend described in `docs/seed-cloud.md`. There are no
analytics, crash uploaders, third-party services, remote fonts or update feeds.
Notes remain in SQLite and opted-in note data is also uploaded to Seed Cloud.
User-selected background images are copied into private
app storage using the system image picker; they are never uploaded. Bundled
Pomelo artwork is local. Removing a background does not immediately erase its
local image file, so unsaved changes cannot invalidate another note's image.
The image picker does not request camera, microphone, or broad storage access.
Its optional Play Services picker-backport declaration is removed by a local
Expo configuration plugin; Android's system picker/fallback is used instead.
Android automatic backup is disabled; unnecessary
permissions are blocked. No Google service or API is part of the app.

This is **not a claim of encryption at rest or end-to-end encryption**. SQLite is
not encrypted by Pomelo; device security protects the app sandbox. Browser
storage can be cleared or evicted and web deployments need a separately reviewed
hosting policy. No export/backup UI exists yet. Do not use this early foundation
as the sole copy of important notes.

Development tools (npm and Expo/Metro) may use the network. Their traffic is not
application data traffic. Production privacy claims must be verified against a
release build, not Expo Go.

## Optional Seed Cloud access

`src/cloud/network-policy.ts` permits only the exact official Seed Cloud HTTPS
origin, three Pomelo RPCs and narrow Auth endpoints. It rejects URL credentials,
alternate ports/hosts, fragments, unknown paths and queries other than exact Auth
grant/local-logout parameters. `src/cloud/transport.ts` is the sole transport.

The transport requires explicit opt-in, validates every request, uses Expo's
streaming fetch, rejects redirects (`redirect: 'error'`), omits ambient cookies,
and enforces a 15-second timeout and 2 MB streamed response limit. It never logs
payloads. Avatars are own-account processed PNG data, not remotely loaded URLs.
Native refresh tokens use SecureStore; web sessions are memory-only. Sign-out
disables restoration and retains local notes. No arbitrary URL setting.
OS-level egress isolation is not supplied by Expo or Android's INTERNET
permission; platform enforcement and traffic inspection remain release work.
ESLint restrictions deter accidental fetch/WebSocket usage but cannot police
native dependencies, indirect access or malicious code.

Auth uses Seed email/password native sessions, not a third-party identity provider.
Their existing platform-wide authority is not OAuth app isolation. Credential
storage, refresh, redirect/egress behavior and disabling access require staging
and release-device verification before shipping.
Do not send notes, usage counts or device details just because the shared
platform supports reporting them. Any such reporting needs a specific purpose
and explicit consent; it is not part of this scaffold.

Remote Pomelo tables need per-user RLS, narrowly granted RPCs, registration in
`public.seed_apps`, and schema exposure in the central `../Supabase` repository.
The SQL handoff is `release-plans/seed-cloud-backend.md`. This change does not
modify or deploy that backend. No E2EE is implemented; cloud plaintext access is
disclosed before opt-in. Imported images, device preferences, labels, text
styles, checklist indentation and recoverable Trash are not synced. Permanent
deletion uses the existing sync tombstone when sync is enabled.

## Cross-app exchange

See `src/integrations/contracts.ts`: a versioned contract only, not an active
receiver. Use explicit user selection/confirmation, bounded input validation and
stable provenance. Never put note contents or tokens in deep-link query strings.
Never read other apps' private storage or grant cross-schema table access.
Future cloud exchanges require narrow, authorized functions/views with
revocable grants; a shared login alone is not consent.
