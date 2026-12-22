![Pomelo banner](assets/pomelo-new-banner.jpg)

# Pomelo

Private, local-first notes and checklists from **SeedWorks Lab**. A minimal,
Google-free alternative to Keep, with room for future playful features.

Android downloads: [GitHub Releases](https://github.com/SeedWorksLab/Pomelo/releases).
The [Pomelo download page on SeedWorks](https://seedworkslab.de/apps/pomelo/#downloads)
is pending publication; use GitHub Releases until it is live.

## Getting started

Node.js 22.13+ and npm are required (repository tests use Node's built-in SQLite).
Android builds also need the Android SDK and JDK 21 (`JAVA_HOME` must point to it).

```sh
npm ci
npm run start
npm run android
# Or:
npm run web
```

Stack: Expo SDK 57, React Native, strict TypeScript, Expo Router, React Native
Paper (Material 3), SQLite. No mandatory account or cloud dependency.

## Version 0.1.0

Create/edit text notes and checklists, search, pin and archive locally. Long press
and drag cards to reorder them, or use their accessible move buttons. Completed
checklist items live in a collapsed Done section; note options can uncheck or
delete them together. Edits save automatically to SQLite as you type. Use the
back arrow to return to your notes, or click outside the editor on web.

Use the collapsible sidebar for the archive and settings: system/light/dark appearance
and preview cutoff. Notes support pastel colors, bundled Pomelo artwork, and
images imported into private local storage. The supplied logo is the app icon.
The feed uses FlashList's virtualized masonry layout; drag onto another card to
change its position within the loaded notes and pinned/unpinned group.

Optional Seed Cloud sign-in/sync and sidebar profiles are implemented on the
client, pending backend deployment and release verification. See
[setup and merge behavior](docs/seed-cloud.md) and the
[backend SQL handoff](release-plans/seed-cloud-backend.md).
Cross-app exchange and sharing are not implemented. A signed-in Seed account
records the connection and aggregate notebook size in the SeedWorks account
portal, as Coconut and Banana do; note content is never part of that report.
Custom Supabase servers never receive it. There is no third-party analytics,
arbitrary remote asset loading or Google API use. Settings supports optional
[custom Supabase sync](docs/seed-cloud.md#set-up-your-own-supabase-instance),
GitHub release notes, and [in-app updates](docs/android-updates.md) in official
production-signed Android builds. See the [privacy policy](docs/privacy.md) for
what is sent.
SQLite is not encrypted by Pomelo; this is an early foundation, not a production
security guarantee or a backup system.

```sh
npm run check
npm run export:web
```

Web SQLite requires `SharedArrayBuffer`: serve with
`Cross-Origin-Opener-Policy: same-origin` and
`Cross-Origin-Embedder-Policy: require-corp`. Browser data may be evicted.
An export compiling successfully is not proof of browser/device functionality.

## Release workflow

Pomelo is discoverable in SeedWorks Release Studio (`seed ui`) through
`.seedworks/release.toml`. Install dependencies with `npm ci`, put the shared
`Dev/bin/seed` on `PATH`, and install JDK 21, the Android SDK, NDK
`27.1.12297006` and CMake `3.22.1`. GitHub drafts also require an authenticated
`gh` CLI. For optional cloud configuration, see [Seed Cloud setup](docs/seed-cloud.md).

```sh
npm run release -- patch --dry-run          # Preview the next version and build plan
npm run release -- 0.1.0 --skip-git        # Build only (use the current app.json version)
```

For a GitHub draft, review and commit the changes and `release-notes/<version>.md`
first, then run `npm run release -- <version> --github --agent-notes` with the
actual version. This bumps the Expo version and Android build number, runs the
checks and web export, regenerates `android/`, builds the APK, and commits,
tags and pushes the release. `seed` stages the versioned APK, checksums and
notes under `build/releases/`. Review the draft before publishing.

The universal APK supports manual sideloading and builds SQLite from source for
the included Android architectures. Unconfigured builds use Expo’s debug
signing key and can only update other builds signed with that same key.
[Configure production signing](docs/android-updates.md#release-maintainer-setup)
for official builds that support in-app updates. Release builds use the SeedWorks R8 minification, resource
shrinking and compressed native-library settings, persisted through Expo prebuild
by `plugins/with-small-apks.js`. They produce one universal APK (no ABI splits);
the release workflow rejects APKs of 100 MB (100,000,000 bytes) or larger.

See [product scope](PRODUCT.md), [privacy boundaries](docs/privacy.md),
[cloud roadmap](docs/seed-cloud.md), [theme rules](theme.md), and
[development conventions](AGENTS.md).
