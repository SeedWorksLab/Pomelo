# Pomelo

Pomelo is SeedWorks Lab's private, minimal, local-first notetaking app. Think
Google Keep's low-friction notes, without Google services, tracking or an account
requirement. Future playful features must not compromise speed or privacy.

## Version 0.1.0

- Android-first Expo app with a buildable web target.
- Local SQLite text notes: create, edit, search, pin, archive and restore.
- Explicit saving, local-only storage, paged previews and a virtualized list.
- Light/dark Material 3 styling using the SeedWorks spacing/radius conventions.
- Stable note UUIDs, timestamps and reserved soft-delete field for future sync.
- Documented, tested boundaries for Seed Cloud and cross-app integrations.
- Checklists with collapsed completed items and bulk uncheck/delete.
- Two-column masonry cards with drag/move ordering and bounded fading previews.
- Persistent theme/preview preferences, pastel backgrounds and local images.
- Supplied Pomelo logo/icon and README banner.

No account, sync, sharing, cross-app import/export, note attachments,
labels, reminders or encryption layer is shipped in this release.
Do not display nonfunctional controls advertising these capabilities.

## Design principles

1. Open, write, save. No onboarding wall, compulsory account or network dependency.
2. Local writes finish first. Network failure must never destroy an edit.
3. Quiet surfaces, restrained citrus accents, readable system type, large touch
   targets, accessible controls. No decorative animation in the critical path.
4. Load previews, not entire notebooks. Bound queries and measure before claiming
   performance targets. Avoid frameworks when existing platform tools suffice.
5. Note content is inert text: no WebView, embedded remote media, URL fetching,
   script execution or link unfurling.

## SeedWorks roadmap (not implemented)

Seed Cloud uses the shared Seed account and an isolated `pomelo` schema in the
central Supabase project. Users must explicitly enable cloud access. Shared Auth
does not authorize sharing data with other apps.

Before sync: design encrypted-content handling and recovery, secure session
storage, per-user RLS, outbox/tombstones, deterministic conflict handling,
pagination, retries, deletion and a migration/restore strategy. Never substitute
last-write-wins silently for a user's conflicting note.

Before cross-app exchange: agree versioned, validated, size-bounded contracts,
explicit consent and provenance with the receiving app. Start with user-selected
data, not automatic access to all notes. Integration must work without external
internet services and must never bypass either app's permissions.

Future fun features can include labels, local reminders and carefully
scoped SeedWorks connections; each needs its own request and design.
