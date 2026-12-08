# Official Android updates

In **Settings → Android updates**, opt in to checking and downloading releases.
Pomelo checks on launch/resume and periodically while foregrounded, at most
once per day automatically. You can cancel downloads or turn updates off. A
verified APK opens the Android installer when Pomelo is foregrounded and has
permission. Android still requires confirmation. Progress is shown in Settings
and in an Android notification when permission is granted.

## Release maintainer setup

Production builds must be signed with a SeedWorks-controlled key. Provide these
environment variables to the Android build (and keep the keystore and passwords
outside the repository):

- `POMELO_RELEASE_KEYSTORE`: absolute path to the production keystore.
- `POMELO_RELEASE_STORE_PASSWORD`, `POMELO_RELEASE_KEY_ALIAS`, and
  `POMELO_RELEASE_KEY_PASSWORD`: signing credentials and alias.
- `POMELO_UPDATE_SIGNER_SHA256`: SHA-256 fingerprint of that signing
  certificate, as 64 hex digits with no separators.

The prebuild plugin configures release signing from those variables. An
unconfigured build stays on debug signing and cannot use the updater; a
certificate mismatch also disables it. Do not reuse the debug key as a
production key. Existing debug-signed installs cannot be upgraded in place
with a new production signer; installing a fresh copy may lose local notes.
Do not uninstall an existing copy as part of testing or release verification.

Publish `v<version>` stable releases in `SeedWorksLab/Pomelo` with exactly one
`pomelo-<version>.apk` below 100 MB. Increase both the app version and Android
version code. A release must have the official package ID and trusted signer;
when GitHub supplies an asset digest it is also checked. GitHub API traffic is
read-only and does not include credentials or note data. Verify pinned signing,
the download and cancellation flow, and Android’s install prompts using two
production-signed test builds before publishing.
