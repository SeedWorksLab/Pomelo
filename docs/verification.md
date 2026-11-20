# Foundation verification

Verified on Linux with Node 22.22.2:

| Check | Result |
| --- | --- |
| `npm ci --no-audit --no-fund` | Passed, lockfile reproducible |
| `npm run check` | TypeScript and lint passed; 44 tests in 4 suites passed |
| `npx expo install --check` | Dependencies match Expo SDK |
| `npm run export:web` | Passed |
| `npx expo export --platform android --output-dir dist-android` | Passed (JS/Hermes bundle, not an APK build) |
| `npm audit --omit=dev --audit-level=high` | Zero reported production dependency vulnerabilities |
| `git diff --check` | Passed |

Tests exercise real SQLite migrations and repository SQL using Node's in-memory
SQLite driver, literal search, pagination, note validation, network policy and
light/dark text contrast. They do not contact a live service.

Known tooling warnings: Node 22 marks SQLite experimental; npm reports upstream
deprecations in the test/build toolchain. A production-only audit is not a full
security assessment.

Not verified:

- Android runtime/UI, APK compilation and release-build traffic inspection: no
  connected Android device/emulator was available.
- Browser UI and SQLite persistence under the required isolation headers.
- Native navigation/discard confirmation and failure recovery on a device.
- Performance budgets on large notebooks or low-end devices.
- Seed Cloud auth/sync, encryption and cross-app exchange: not implemented.

No cloud resources or sibling repositories were changed. No release, commit,
tag, push or publication was performed.
