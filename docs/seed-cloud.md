# Seed Cloud implementation gate

This repository does not connect to or modify Seed Cloud yet.

The shared ecosystem contract lives in `../Supabase/README.md`. Before enabling:

- Register `pomelo` in `public.seed_apps`; create/expose the isolated `pomelo`
  schema through the central repository. Never add remote migrations here.
- Use the shared Seed Auth users. Protect every exposed note row with per-user
  RLS; test unauthenticated access and access across two different accounts.
- Define encryption, key custody/recovery, secure credential persistence and
  deletion/export behavior. No service-role keys in clients.
- Add explicit opt-in and a real disabled state, plus tested network transport
  enforcing the policy. Extend allowed paths deliberately as Auth/sync contracts
  are finalized; do not weaken the origin boundary.
- Implement durable outbox, soft-delete propagation, bounded batch sync,
  conflict preservation and recovery from interrupted requests.
- Make disabling cloud stop requests/token refresh immediately; keep local notes.
- Do not call `seed_report_app_usage` or other platform reporting automatically.
- Cross-app integration must use explicit permissioned APIs/functions, not
  direct table reads across schemas. Shared account is not shared consent.

No publishable key or user credential is needed to develop the offline app.
