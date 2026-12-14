# Seed Cloud backend handoff — not deployed

This repository's instructions prohibit writing sibling repositories. Save the
SQL below as `../Supabase/supabase/migrations/20261123130000_pomelo_sync.sql`
in a separate backend task. Review/test it there before pushing.
Requires the existing Seed account/profile-picture migrations. Expose `pomelo`
in the hosted project's PostgREST schemas (and local `config.toml`).

The app uses existing Seed email/password **native sessions**, not OAuth SSO.
No OAuth client is registered or impersonated: all OAuth-client JWTs are denied
by these functions and restrictive RLS. A future Pomelo OAuth client requires
its own registration and central request-guard migration. Password/native
sessions have the existing platform-wide authority described by Supabase's README;
this is not an app-scoped authentication claim.

Only three RPCs are granted. Notes never carry an owner supplied by the caller.
All revisions are allocated under a per-account row lock, so a cursor cannot
skip a later-committing lower revision. Different accounts do not contend.
Push uses compare-and-swap; identical retries are acknowledged without a write.
Tombstones are retained indefinitely. Usage reporting uses the shared
`public.seed_report_app_usage` RPC; no Pomelo-specific usage table is added.

```sql
begin;

create schema pomelo;
revoke all on schema pomelo from public, anon, authenticated;
grant usage on schema pomelo to authenticated;

insert into public.seed_apps(slug, display_name, description, sort_order)
values ('pomelo', 'Pomelo', 'Private, local-first notes.', 40);

create table pomelo.sync_heads (
  owner uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 0 check (revision between 0 and 9007199254740991)
);
create table pomelo.notes (
  owner uuid not null references auth.users(id) on delete cascade,
  uuid uuid not null,
  revision bigint not null check (revision between 1 and 9007199254740991),
  note jsonb not null,
  primary key(owner, uuid),
  unique(owner, revision)
);
alter table pomelo.sync_heads enable row level security;
alter table pomelo.notes enable row level security;
create policy owner_only on pomelo.sync_heads to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy owner_only on pomelo.notes to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy native_sessions_only on pomelo.sync_heads as restrictive to authenticated
  using (not (auth.jwt() ? 'client_id')) with check (not (auth.jwt() ? 'client_id'));
create policy native_sessions_only on pomelo.notes as restrictive to authenticated
  using (not (auth.jwt() ? 'client_id')) with check (not (auth.jwt() ? 'client_id'));
revoke all on all tables in schema pomelo from public, anon, authenticated;

-- Security-definer entry points check identity explicitly and have no dynamic SQL
-- or caller-controlled search_path. Internal helpers are never API-executable.
create function pomelo.require_owner() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or auth.jwt() ? 'client_id' then
    raise insufficient_privilege using message = 'Seed native authentication required';
  end if;
  return auth.uid();
end;
$$;

create function pomelo.valid_note(n jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare i jsonb; ids text[] := '{}'; expected_body text := ''; stamp text;
begin
  if jsonb_typeof(n) is distinct from 'object'
    or not (n ?& array['uuid','title','body','pinned','archived','createdAt','updatedAt',
      'deletedAt','kind','items','background','position'])
    or (select count(*) from jsonb_object_keys(n)) not between 12 and 15
    or (n - array['uuid','title','body','pinned','archived','createdAt','updatedAt','deletedAt','kind','items','background','position','workspace','projectPhaseId','projectDefault'] <> '{}'::jsonb)
    or octet_length(n::text) > 1400000
    or jsonb_typeof(n->'uuid') <> 'string'
    or (n->>'uuid') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    or jsonb_typeof(n->'title') <> 'string' or length(n->>'title') > 200
    or jsonb_typeof(n->'body') <> 'string' or length(n->>'body') > 100000
    or jsonb_typeof(n->'pinned') <> 'boolean' or jsonb_typeof(n->'archived') <> 'boolean'
    or jsonb_typeof(n->'kind') <> 'string' or n->>'kind' not in ('text','checklist')
    or jsonb_typeof(n->'background') <> 'string'
    or n->>'background' not in ('default','peach','mint','lavender','lemon','pomelo','citrus')
    or jsonb_typeof(n->'position') <> 'number'
    or abs((n->>'position')::numeric) > 1e300
    or jsonb_typeof(n->'items') <> 'array' or jsonb_array_length(n->'items') > 500
    or ((n ? 'workspace') and (jsonb_typeof(n->'workspace') <> 'string' or n->>'workspace' not in ('personal','work')))
    or ((n ? 'projectPhaseId') and (n->'projectPhaseId' <> 'null'::jsonb and (jsonb_typeof(n->'projectPhaseId') <> 'string' or (n->>'projectPhaseId') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')))
    or ((n ? 'projectDefault') and jsonb_typeof(n->'projectDefault') <> 'boolean')
  then return false; end if;
  foreach stamp in array array['createdAt','updatedAt','deletedAt'] loop
    if stamp = 'deletedAt' and n->stamp = 'null'::jsonb then continue; end if;
    if jsonb_typeof(n->stamp) <> 'string' or length(n->>stamp) > 32
      or (n->>stamp) !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T.*Z$'
      or not isfinite((n->>stamp)::timestamptz) then return false; end if;
  end loop;
  for i in select value from jsonb_array_elements(n->'items') loop
    if jsonb_typeof(i) <> 'object' or not (i ?& array['id','text','done'])
      or (select count(*) from jsonb_object_keys(i)) <> 3
      or jsonb_typeof(i->'id') <> 'string' or length(i->>'id') not between 1 and 200
      or (i->>'id') = any(ids)
      or jsonb_typeof(i->'text') <> 'string' or length(i->>'text') > 1000
      or jsonb_typeof(i->'done') <> 'boolean' then return false; end if;
    ids := array_append(ids, i->>'id');
    expected_body := expected_body || case when cardinality(ids) > 1 then E'\n' else '' end
      || case when (i->>'done')::boolean then '☑' else '☐' end || ' ' || (i->>'text');
  end loop;
  return n->>'kind' <> 'checklist' or expected_body = n->>'body';
exception when others then return false;
end;
$$;
alter table pomelo.notes add constraint valid_note check (
  pomelo.valid_note(note) and (note->>'uuid')::uuid = uuid
);

create function pomelo.pomelo_sync_push(p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := pomelo.require_owner(); change jsonb; payload jsonb;
  existing pomelo.notes%rowtype; target uuid; expected bigint; next_revision bigint;
  result jsonb := '[]'; accepted boolean; ids uuid[] := '{}';
begin
  if jsonb_typeof(p_changes) is distinct from 'array'
    or jsonb_array_length(p_changes) not between 1 and 16
    or octet_length(p_changes::text) > 1800000 then
    raise invalid_parameter_value using message = 'Invalid sync batch';
  end if;
  insert into pomelo.sync_heads(owner) values (caller) on conflict do nothing;
  -- Held until COMMIT; never allocate a cursor before this per-owner lock.
  perform 1 from pomelo.sync_heads where owner = caller for update;
  for change in select value from jsonb_array_elements(p_changes) loop
    payload := change->'note';
    if not pomelo.valid_note(payload)
      or jsonb_typeof(change->'expected_revision') is distinct from 'number'
      or (change->>'expected_revision')::numeric < 0
      or (change->>'expected_revision')::numeric > 9007199254740991
      or trunc((change->>'expected_revision')::numeric) <> (change->>'expected_revision')::numeric
    then raise invalid_parameter_value using message = 'Invalid note or revision'; end if;
    target := (payload->>'uuid')::uuid;
    if target = any(ids) then raise invalid_parameter_value using message = 'Duplicate note'; end if;
    ids := array_append(ids, target);
    expected := (change->>'expected_revision')::bigint;
    select * into existing from pomelo.notes where owner = caller and uuid = target;
    if found and existing.note = payload then
      accepted := true; -- Retry after a lost acknowledgement, with no duplicate write.
    elsif coalesce(existing.revision, 0) = expected then
      update pomelo.sync_heads set revision = revision + 1 where owner = caller
        returning revision into next_revision;
      insert into pomelo.notes(owner, uuid, revision, note)
      values (caller, target, next_revision, payload)
      on conflict (owner, uuid) do update set revision = excluded.revision, note = excluded.note
      returning * into existing;
      accepted := true;
    else
      if existing.uuid is null then
        raise invalid_parameter_value using message = 'Remote history unavailable; restore requires review';
      end if;
      accepted := false;
    end if;
    -- Successful writes need only a compact acknowledgement, not echoed content.
    result := result || jsonb_build_array(case when accepted then
      jsonb_build_object('accepted', true, 'uuid', target, 'revision', existing.revision)
      else jsonb_build_object('accepted', false,
        'record', jsonb_build_object('revision', existing.revision, 'note', existing.note)) end);
  end loop;
  return result;
end;
$$;

create function pomelo.pomelo_sync_pull(p_cursor bigint default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := pomelo.require_owner(); head bigint; current_row pomelo.notes%rowtype;
  result jsonb := '[]'; cursor_value bigint := p_cursor; used_bytes integer := 0;
  has_more boolean := false; row_bytes integer;
begin
  -- A shared lock gives the whole response one commit-consistent watermark.
  select revision into head from pomelo.sync_heads where owner = caller for share;
  head := coalesce(head, 0);
  if p_cursor is null or p_cursor < 0 or p_cursor > head then
    raise invalid_parameter_value using message = 'Invalid cursor; restore requires review';
  end if;
  for current_row in select * from pomelo.notes
    where owner = caller and revision > p_cursor order by revision limit 17 loop
    row_bytes := octet_length(current_row.note::text) + 100;
    if jsonb_array_length(result) >= 16
      or (jsonb_array_length(result) > 0 and used_bytes + row_bytes > 1500000) then
      has_more := true; exit;
    end if;
    used_bytes := used_bytes + row_bytes;
    result := result || jsonb_build_array(jsonb_build_object(
      'revision', current_row.revision, 'note', current_row.note));
    cursor_value := current_row.revision;
  end loop;
  if not has_more then cursor_value := head; end if;
  return jsonb_build_object('records', result, 'cursor', cursor_value, 'more', has_more);
end;
$$;

create function pomelo.pomelo_profile() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare caller uuid := pomelo.require_owner();
begin
  return jsonb_build_object(
    'username', (select display_name from public.seed_profiles where id = caller),
    'picture', (select 'data:image/png;base64,' || replace(encode(png, 'base64'), E'\n', '')
      from public.seed_profile_pictures where user_id = caller)
  );
end;
$$;

revoke all on all functions in schema pomelo from public, anon, authenticated;
grant execute on function pomelo.pomelo_sync_push(jsonb) to authenticated;
grant execute on function pomelo.pomelo_sync_pull(bigint) to authenticated;
grant execute on function pomelo.pomelo_profile() to authenticated;
notify pgrst, 'reload schema';
commit;
```

## Backend acceptance checks (isolated local database only)

- Apply after existing migrations. Verify anon, null-identity, unknown OAuth and
  Coconut OAuth sessions cannot execute these RPCs or read/write Pomelo tables.
- As two different native users, verify UUID collisions remain account-isolated.
  Verify profile/picture reads are strictly own-user, including absent profiles.
- Submit malformed JSON, duplicate item/note IDs, oversize text/batches,
  negative/fractional revisions, arbitrary image URLs and invalid timestamps.
- Push at expected revision zero; repeat the identical request and verify no
  revision change. Compete at the same expected revision from two sessions:
  exactly one write succeeds; the other receives the current note.
- Delay one transaction before commit and exercise concurrent pull/push:
  a successful cursor must never skip a committed write. Test separate owners
  concurrently and verify there is no global serialization.
- Exercise multiple size-bounded pages, updates to previously paged notes,
  tombstones, lost acknowledgements, restore-with-regressed-cursor rejection,
  and auth-user deletion cascades.
- Verify PostgREST schema exposure/grants and the shared request guard through
  actual staging HTTP requests before publishing the app.
