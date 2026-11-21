# Privacy and network boundaries

## Current behavior

The app has no runtime HTTP transport, account flow, background sync, analytics,
crash uploader, remote image, remote font or update feed. Notes remain in the
app's SQLite database. User-selected background images are copied into private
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

## Future Seed Cloud access

`src/cloud/network-policy.ts` reserves only the exact official Seed Cloud HTTPS
origin. It rejects credentials, alternate ports/hosts, query strings and unknown
paths. It is a policy building block, **not an implemented transport or firewall**.
There are currently no requests to authorize.

A future transport must require explicit opt-in, call the validator on every
request, reject redirects (`redirect: 'error'`), send no ambient cookies, enforce
timeouts/response limits and avoid logging payloads. No arbitrary URL setting.
OS-level egress isolation is not supplied by Expo or Android's INTERNET
permission; platform enforcement and traffic inspection remain release work.
ESLint restrictions deter accidental fetch/WebSocket usage but cannot police
native dependencies, indirect access or malicious code.

Auth must use Seed accounts, not a third-party identity provider. Credential
storage, token refresh and disabling access need review before implementation.
Do not send notes, usage counts or device details just because the shared
platform supports reporting them. Any such reporting needs a specific purpose
and explicit consent; it is not part of this scaffold.

Remote Pomelo tables need per-user RLS and grants in the central `../Supabase`
repository. Pomelo must be registered in `public.seed_apps` and its schema
exposed before any account integration ships. This setup does not modify or
deploy that backend.

## Cross-app exchange

See `src/integrations/contracts.ts`: a versioned contract only, not an active
receiver. Use explicit user selection/confirmation, bounded input validation and
stable provenance. Never put note contents or tokens in deep-link query strings.
Never read other apps' private storage or grant cross-schema table access.
Future cloud exchanges require narrow, authorized functions/views with
revocable grants; a shared login alone is not consent.
