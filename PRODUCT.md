# Pomelo

Pomelo is SeedWorks Lab's private, minimal, local-first notes and checklists app.
Think Google Keep's low-friction capture, without Google services, third-party
tracking or a compulsory account. Optional SeedWorks sync connects notes across
devices; the rest of the family's account, privacy and usage-reporting
conventions apply only after sign-in. Future playful features must not
compromise speed or privacy.

## Version 0.1.0

- Android-first Expo app with a buildable web target.
- Local SQLite text notes: create, edit, search, pin, archive and restore.
- Automatic local saving, paged previews and a virtualized list.
- Light/dark Material 3 styling using the SeedWorks spacing/radius conventions.
- Stable note UUIDs, timestamps and reserved soft-delete field for future sync.
- Documented, tested boundaries for Seed Cloud and cross-app integrations.
- Checklists with collapsed completed items and bulk uncheck/delete.
- Two-column masonry cards with drag/move ordering and bounded fading previews.
- Persistent theme/preview preferences, pastel backgrounds and local images.
- Supplied Pomelo logo/icon and README banner.

Optional foreground sync requires a compatible Pomelo backend. The 0.3.0
client adds Seed browser sign-in, shared notes, and an account-only hosted web
edition. See `docs/0.3.0-rollout.md` for the backend and hosting prerequisites.
Cross-app import/export, reminders, note attachments and encryption are not implemented.

## Design principles

1. Open, write, save. No onboarding wall, compulsory account or network dependency.
2. Local writes finish first. Network failure must never destroy an edit.
3. Quiet surfaces, restrained citrus accents, readable system type, large touch
   targets, accessible controls. No decorative animation in the critical path.
4. Load previews, not entire notebooks. Bound queries and measure before claiming
   performance targets. Avoid frameworks when existing platform tools suffice.
5. Note content is inert text: no WebView, embedded remote media, URL fetching,
   script execution or link unfurling.

## SeedWorks Cloud

Seed Cloud uses the shared Seed account and an isolated `pomelo` schema in the
central Supabase project. Users must explicitly enable cloud access. Shared Auth
does not authorize sharing data with other apps.

Signing in to a Seed account follows the same account convention as Coconut and
Banana: Pomelo records the connection and the aggregate size of the local
notebook in the SeedWorks account portal. The report contains the app slug,
platform-specific device label (`Pomelo (android)` or `Pomelo (web)`), non-deleted
note count, serialized UTF-8 byte count and the report time. It never contains note
text, titles, labels, images, search terms or credentials. It is sent immediately
after sign-in and at most once a day while signed in. Custom Supabase servers do
not receive it because they do not host the SeedWorks account registry.

The sync client uses secure native session storage, a durable local journal,
tombstones, bounded incremental pages/retries and three-way merging with conflict
copies, not silent last-write-wins. Cloud content is plaintext, not E2EE;
explicit upload consent discloses this. Backend RLS/RPC SQL and restore/release
requirements are documented in the cloud handoff. Backend rollout and device/
staging verification remain prerequisites; no hosted resources are deployed here.

Before cross-app exchange: agree versioned, validated, size-bounded contracts,
explicit consent and provenance with the receiving app. Start with user-selected
data, not automatic access to all notes. Integration must work without external
internet services and must never bypass either app's permissions.

Future fun features can include labels, local reminders and carefully
scoped SeedWorks connections; each needs its own request and design.
