# Pomelo development conventions

Read `PRODUCT.md`, `theme.md`, and `docs/privacy.md` before changing the app.
Sibling repositories are read-only references, never targets of this repo's work.

## Stack and structure

- Expo SDK 57 / React Native, strict TypeScript, Expo Router, React Native Paper
  (Material 3), expo-sqlite. Android first; keep web buildable.
- `src/app/`: routing and screens. `src/components/`: presentational UI.
  `src/database/`: all SQL and numbered migrations. `src/models/`: domain types.
  `src/services/`: pure TypeScript. `src/cloud/`: future Seed Cloud boundary.
  `src/integrations/`: explicit cross-app contracts. `src/theme/`: design tokens.
- Use kebab-case filenames, PascalCase components/types, camelCase functions.
  No `any`, ignored type errors, state-management frameworks, or unnecessary dependencies.
- Use Paper and theme tokens, system fonts, accessible labels, virtualized lists,
  bound queries, small previews and explicit save/error states.
- SQLite is authoritative. Use stable UUIDs, ISO UTC timestamps, additive migrations,
  transactions for multi-row writes and soft deletion. Never modify shipped migrations.
- Keep business logic pure and tested. No SQL or network calls in UI.

## Privacy and safety

- No ads, third-party analytics, third-party telemetry, crash reporting, Google
  SDKs, AI providers, URL previews or arbitrary internet access. Note content
  and user-selected note background images may be uploaded only to the selected
  sync server after explicit sync opt-in; no other remote note assets or remote
  media loads are allowed. The sole telemetry is the Seed Cloud account usage
  report sent only after Seed account sign-in, containing only the platform
  connection label, non-deleted note count, serialized byte count and report time
  — never note content, titles, labels, images, search terms or credentials.
- Permitted connections: optional Seed Cloud or an explicitly configured
  Supabase instance for sync (including note sync RPCs and user-owned
  background-image object storage on that same server); scoped GitHub
  release-note reads for Pomelo; and optional Android updates from official
  Pomelo releases. See `docs/privacy.md` for consent, isolation, and release
  verification requirements.
- Network adapters must enforce exact HTTPS origins and paths, bounded time and
  size, and credential isolation. Do not follow redirects automatically; only
  vetted GitHub APK asset hops may be validated and followed explicitly. Lint
  restrictions are guardrails, not an OS firewall.
- Do not log note content, credentials or tokens. Never put tokens in SQLite,
  public Expo configuration, backups or source control. Never ship service keys.
- Cross-app integration is opt-in, minimal and revocable. No reading sibling
  databases or cloud schemas directly. Validate untrusted payloads before import.
- Never modify deployed cloud resources without a separate explicit request.
  Remote migrations belong in `../Supabase`, not here.
- Never wipe/reset an emulator, uninstall apps, or clear existing app data.
- Do not commit, tag, push or publish without an explicit request.

## Verification

Run `npm run check` and `npm run export:web`. Add deterministic tests for changed
logic and database behavior; tests must never call a live service. Verify UI on
an Android device/emulator separately. Report unavailable checks honestly.
Web export alone does not prove SQLite browser persistence works.
