# Official Android updates

In **Settings → Android updates**, enable **Look for updates**. Pomelo then
checks GitHub when it opens and periodically while it stays open, at most once
every 15 minutes. When a newer release is found, an in-app notice offers a
single **Update** action that downloads, verifies and opens Android's installer.
You can also check manually, cancel a download, or turn checks off. Android
still asks you to confirm installation, and you may need to allow Pomelo to
install unknown apps the first time.

While an APK downloads, Pomelo asks for notification permission (on Android 13
and newer) and shows progress in Settings and in a system notification. Decline
notifications and the in-app progress still works.

## How verification works

Pomelo accepts exactly one APK asset on a stable `v<version>` release in
`SeedWorksLab/Pomelo`. `pomelo-<version>.apk` is preferred, but a release made
before the naming convention existed (for example 0.4.0's `app-release.apk`) is
also accepted. The download must come from the official release URL, stay below
100 MB, match the release size and, when GitHub provides one, its SHA-256
digest.

The downloaded APK must have the official package ID, a higher version code and
the same signing certificate as the installed app. Release builds must be
non-debuggable. `POMELO_UPDATE_SIGNER_SHA256` is an optional extra pin; when set,
the installed certificate must also match it.

A debug-signed release build can only install future builds signed with that
same debug key. For real users, sign releases with the SeedWorks production key
so future production releases can update in place.

## Release maintainer setup

Production builds must be signed with a SeedWorks-controlled key. Provide these
environment variables to the Android build (and keep the keystore and passwords
outside the repository):

- `POMELO_RELEASE_KEYSTORE`: absolute path to the production keystore.
- `POMELO_RELEASE_STORE_PASSWORD`, `POMELO_RELEASE_KEY_ALIAS`, and
  `POMELO_RELEASE_KEY_PASSWORD`: signing credentials and alias.
- `POMELO_UPDATE_SIGNER_SHA256` (optional): SHA-256 fingerprint of that signing
  certificate, as 64 hex digits with no separators.

The prebuild plugin configures release signing from those variables. An
unconfigured build stays on debug signing and cannot be updated to a
production-signed build; a certificate mismatch also disables it. Do not reuse
the debug key as a production key. Existing debug-signed installs cannot be
upgraded in place with a new production signer; installing a fresh copy may lose
local notes. Do not uninstall an existing copy as part of testing or release
verification.

Publish `v<version>` stable releases in `SeedWorksLab/Pomelo` with exactly one
`.apk` below 100 MB. The `seed release` flow names it `pomelo-<version>.apk` and
uploads `SHA256SUMS.txt`. Increase both the app version and Android version
code. A release must have the official package ID and trusted signer. GitHub API
traffic is read-only and does not include credentials or note data. Verify
pinned signing, the download and cancellation flow, progress notifications, and
Android's install prompts using two production-signed test builds before
publishing.

If an installed build was signed with a different key, updating it in place is
impossible by Android design. Install the new production-signed build once
manually; later releases update from inside the app.
