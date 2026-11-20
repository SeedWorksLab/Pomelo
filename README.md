# Pomelo

Private, local-first notes from **SeedWorks Lab**. A minimal, Google-free
alternative to Keep, with room for future playful features.

## Getting started

Node.js 22.13+ and npm are required (repository tests use Node's built-in SQLite).
Android builds also need the Android SDK/JDK
used by the sibling SeedWorks apps.

```sh
npm ci
npm run start
npm run android
# Or:
npm run web
```

Stack: Expo SDK 57, React Native, strict TypeScript, Expo Router, React Native
Paper (Material 3), SQLite. No mandatory account or cloud dependency.

## Foundation

Create/edit text notes, search, pin and archive locally. Light and dark themes
follow system appearance. Cloud sync and cross-app exchange are **planned, not
connected**. No analytics, remote assets, Google APIs or app update checks.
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

See [product scope](PRODUCT.md), [privacy boundaries](docs/privacy.md),
[cloud roadmap](docs/seed-cloud.md), [theme rules](theme.md), and
[development conventions](AGENTS.md).
