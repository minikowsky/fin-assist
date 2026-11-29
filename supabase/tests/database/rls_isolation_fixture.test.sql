-- RLS isolation test for a user-owned table. It is both a standing check and the template every new table copies.
--
-- What it proves: a table built by the convention in CLAUDE.md ("Supabase migrations") keeps user A's rows away
-- from user B for select, update, delete and insert-as-A. It also proves that the default privileges from migration
-- 20261125223737_revoke_anon_default_privileges give a new `public` table no grants for `anon` or `authenticated`
-- until the table grants `authenticated` explicitly.
--
-- How it runs: `npm run test:db` (`supabase test db`) against the local stack after every migration is applied,
-- locally and in CI. Everything happens in one transaction that is rolled back, so nothing persists. Users are
-- impersonated the way the Data API does it: `set local role authenticated`, plus JWT claims in
-- `request.jwt.claims`, whose `sub` is what `auth.uid()` returns.
--
-- Copying it for a real table (one file per table, e.g. `supabase/tests/database/<table>_isolation.test.sql`):
--   1. Copy this file and replace `public.rls_fixture` with the real table everywhere.
--   2. Delete the block marked FIXTURE ONLY. The real table, its RLS, grant and policies come from the slice's
--      migration, and the test must exercise those, not a copy of them. This also drops the two "before the grant"
--      assertions, so lower `plan(11)` to `plan(9)` (and adjust it again for any assertion you add).
--   3. Keep every block marked KEEP: the privilege assertions after the grant, users A and B, and every A-versus-B
--      assertion. Replace `note` with the table's own columns and fill every NOT NULL column without a default in
--      A's insert (insert any parent rows A needs first, as A). Leave `user_id` out of A's insert when the table
--      defaults it to `auth.uid()`; otherwise set it to A explicitly.
--   4. If ownership is not a direct `user_id` column (e.g. a child table whose policies check the parent row),
--      keep the same A-versus-B assertions and point the forged insert at a parent row owned by A.
--
-- `rls_catalog_guard.test.sql` checks the structure of every public table (RLS on, policies present, no FOR ALL,
-- no anon/public policies). This file proves the policies actually isolate rows.

begin;

create extension if not exists pgtap with schema extensions;

select plan(11);

-- ---------------------------------------------------------------------------------------------------------------
-- FIXTURE ONLY: delete this block in copies; the slice's migration creates the real table.
-- ---------------------------------------------------------------------------------------------------------------

-- `uuid default gen_random_uuid()` needs no sequence grant, and neither does `generated ... as identity`.
-- A `serial`/`bigserial` column would also need `grant usage on sequence ... to authenticated`.
create table public.rls_fixture (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id),
  note text
);

-- Local defaults match hosted: a new public table grants nothing to anon or authenticated.
select table_privs_are(
  'public', 'rls_fixture', 'anon', array[]::text[],
  'before the grant, anon has no privileges on public.rls_fixture'
);
select table_privs_are(
  'public', 'rls_fixture', 'authenticated', array[]::text[],
  'before the grant, authenticated has no privileges on public.rls_fixture'
);

alter table public.rls_fixture enable row level security;

grant select, insert, update, delete on public.rls_fixture to authenticated;

create policy rls_fixture_select_own on public.rls_fixture
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy rls_fixture_insert_own on public.rls_fixture
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy rls_fixture_update_own on public.rls_fixture
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy rls_fixture_delete_own on public.rls_fixture
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------------------------------------------
-- KEEP: privileges after the explicit grant.
-- ---------------------------------------------------------------------------------------------------------------

select table_privs_are(
  'public', 'rls_fixture', 'authenticated', array['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
  'authenticated has exactly select, insert, update and delete on public.rls_fixture'
);
select table_privs_are(
  'public', 'rls_fixture', 'anon', array[]::text[],
  'anon still has no privileges on public.rls_fixture'
);

-- ---------------------------------------------------------------------------------------------------------------
-- KEEP: users A and B.
-- ---------------------------------------------------------------------------------------------------------------

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'rls-user-a@example.com'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'rls-user-b@example.com');

-- ---------------------------------------------------------------------------------------------------------------
-- KEEP: as A, insert a row and see it.
-- ---------------------------------------------------------------------------------------------------------------

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);

select lives_ok(
  $$ insert into public.rls_fixture (note) values ('note by A') $$,
  'as A, inserting an own row succeeds'
);

select results_eq(
  $$ select user_id, note from public.rls_fixture $$,
  $$ values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 'note by A'::text) $$,
  'as A, the own row is visible and owned by A'
);

-- ---------------------------------------------------------------------------------------------------------------
-- KEEP: as B, A's row can't be read, changed, deleted or forged.
-- ---------------------------------------------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);

select is_empty(
  $$ select * from public.rls_fixture $$,
  'as B, select returns none of A''s rows'
);

select is_empty(
  $$
    update public.rls_fixture set note = 'changed by B'
    where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    returning id
  $$,
  'as B, updating A''s row affects 0 rows'
);

select is_empty(
  $$
    delete from public.rls_fixture
    where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    returning id
  $$,
  'as B, deleting A''s row affects 0 rows'
);

select throws_ok(
  $$ insert into public.rls_fixture (user_id, note) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'forged by B') $$,
  '42501',
  'new row violates row-level security policy for table "rls_fixture"',
  'as B, inserting a row owned by A is rejected by RLS'
);

-- ---------------------------------------------------------------------------------------------------------------
-- KEEP: as A, the row is unchanged and nothing was added.
-- ---------------------------------------------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);

select results_eq(
  $$ select user_id, note from public.rls_fixture $$,
  $$ values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 'note by A'::text) $$,
  'as A, the own row is unchanged and no forged row exists'
);

select * from finish();

rollback;
