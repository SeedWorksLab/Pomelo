# Privacy and network boundaries

Pomelo is local-first. The network policy permits only the sync, release-note
and update connections described below. Permission in this policy does not
mean a feature is available in the current app.

## Current behavior

Pomelo stores notes locally by default. It contacts the selected sync server
after opt-in, GitHub when the user opens release notes or manually checks for
updates, and GitHub automatically only if Android updates are enabled.
Sync requires the compatible backend described in `docs/seed-cloud.md`.
In-app updates require an official production-signed build. There are no
analytics, crash uploaders or remote fonts.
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

## Optional sync: Seed Cloud or your own Supabase

Users may choose Seed Cloud or provide the HTTPS origin of a compatible
Supabase instance they trust. Using either service requires explicit consent
before the first connection. Before sign-in or upload, show the selected host
and explain that it receives the credentials or session material used to sign
in there and the note data chosen for sync. The server operator can read synced
notes; Pomelo does not provide end-to-end encryption.

A custom instance must provide compatible Pomelo sync endpoints and per-user
access controls. Accept a public publishable key, never a service-role key.
Allow only the confirmed HTTPS origin and the required Auth and Pomelo RPC
paths. A server setting is not permission to contact arbitrary URLs. Do not
follow redirects. Bind sessions and sync state to the exact origin and account;
never send Seed Cloud credentials or tokens to a custom host or reuse a custom
session with another server. A notebook stays bound to its first server and
account even after sign-out. The app does not transfer it to another server.
Users can turn sync off without losing their local notes.

### Sync transport

`src/cloud/network-policy.ts` permits only the exact official or user-confirmed
HTTPS origin, narrow Auth endpoints, and the Pomelo RPCs. It rejects URL
credentials, alternate ports/hosts, fragments, unknown paths and queries other
than exact Auth grant/local-logout parameters. `src/cloud/transport.ts` is the
sole sync transport. The Seed account profile RPC is not used for custom servers.

The transport requires explicit opt-in, validates every request, uses Expo's
streaming fetch, rejects redirects (`redirect: 'error'`), omits ambient cookies,
and enforces a 15-second timeout and 2 MB streamed response limit. It never logs
payloads. Avatars are own-account processed PNG data, not remotely loaded URLs.
Native refresh tokens use SecureStore. The official hosted app stores only its
verified Seed OAuth session in the initiating browser tab’s `sessionStorage` to
reopen notes on reload. Other browser sessions remain memory-only. Sign-out
clears the session and prevents the hosted app from displaying the retained local
notebook until sign-in. Browser storage is not encrypted by Pomelo.
OS-level egress isolation is not supplied by Expo or Android's INTERNET
permission; platform enforcement and traffic inspection remain release work.
ESLint restrictions deter accidental fetch/WebSocket usage but cannot police
native dependencies, indirect access or malicious code.

Seed sign-in uses a public Pomelo OAuth client with PKCE and an exact callback.
Existing email/password sessions have platform-wide authority and are not OAuth app isolation. Credential
storage, refresh, redirect/egress behavior and disabling access require staging
and release-device verification before shipping.
Do not send notes, usage counts or device details just because the shared
platform supports reporting them. Any such reporting needs a specific purpose
and explicit consent; it is not part of this scaffold.

Remote Pomelo tables need per-user RLS, narrowly granted RPCs, registration in
`public.seed_apps`, and schema exposure in the central `../Supabase` repository.
The SQL handoff is `release-plans/seed-cloud-backend.md`. This change does not
modify or deploy that backend. No E2EE is implemented; cloud plaintext access is
disclosed before opt-in. Imported images, device preferences, labels and
recoverable Trash are not synced. Supported formatting and indentation sync
only for notes deliberately shared with collaborators. Permanent
deletion uses the existing sync tombstone when sync is enabled.

## Shared notes

Invitations look up another confirmed Seed account by email. The recipient
must accept in Pomelo before receiving note content. Owners can change roles or
remove access; recipients can leave. The server checks authorization for every
read and edit. Personal labels and local pictures remain on the device.
Revocation prevents further reads through Pomelo; it cannot erase content a
recipient has already seen or copied. Usage statistics are not uploaded.

## GitHub release notes and Android updates

- **Release notes.** When a user opens a release-notes view, Pomelo may fetch
  public release metadata and notes for the official `SeedWorksLab/Pomelo`
  and `SeedWorksLab/Grape` repositories through GitHub’s HTTPS releases API.
  Treat release text as untrusted; do not load images, embeds or arbitrary links
  from it automatically. Grape is a read-only release-notes source, not a source
  of Pomelo updates.
- **Automatic updates.** Users may opt in separately to periodic checks,
  automatic download and installation handoff for newer official Pomelo Android
  APKs. Show download and install progress in the app or a system notification.
  Users can cancel a download, disable future automatic checks, and decline
  Android’s installation prompts. Respect Android permissions and confirmation;
  never bypass its installer checks. No Seed account is required.
- **Trusted packages only.** Pin the Pomelo release repository, the expected
  Android package (`lab.seedworks.pomelo`) and a trusted production signer.
  Verify the package, signer and newer version before handing it to Android.
  A public or debug signing key is not a trusted production signer. Allow only
  the official HTTPS release and approved GitHub asset hosts; validate each
  necessary asset redirect explicitly. Bound check frequency, download size,
  timeouts and retries. Do not install APKs from a user-supplied URL.
- **No notebook or account data goes to GitHub.** Requests contain only what is
  needed to look up public releases or download the APK. No GitHub token,
  cookies, Seed or Supabase credentials, note data, or stable device identifiers
  are sent by Pomelo. GitHub receives ordinary connection information such as
  the request’s IP address.

## Cross-app exchange

See `src/integrations/contracts.ts`: a versioned contract only, not an active
receiver. Use explicit user selection/confirmation, bounded input validation and
stable provenance. Never put note contents or tokens in deep-link query strings.
Never read other apps' private storage or grant cross-schema table access.
Future cloud exchanges require narrow, authorized functions/views with
revocable grants; a shared login alone is not consent.
