-- RLS isolation test for `public.transaction_sets`, copied from `rls_isolation_fixture.test.sql`: user B can't read,
-- change, delete or forge user A's sets. Runs with `npm run test:db`; everything is rolled back.

begin;

create extension if not exists pgtap with schema extensions;

select plan(9);

-- ---------------------------------------------------------------------------------------------------------------
-- KEEP: privileges after the explicit grant.
-- ---------------------------------------------------------------------------------------------------------------

select table_privs_are(
  'public', 'transaction_sets', 'authenticated', array['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
  'authenticated has exactly select, insert, update and delete on public.transaction_sets'
);
select table_privs_are(
  'public', 'transaction_sets', 'anon', array[]::text[],
  'anon still has no privileges on public.transaction_sets'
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
  $$ insert into public.transaction_sets (name) values ('set by A') $$,
  'as A, inserting an own row succeeds'
);

select results_eq(
  $$ select user_id, name from public.transaction_sets $$,
  $$ values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 'set by A'::text) $$,
  'as A, the own row is visible and owned by A'
);

-- ---------------------------------------------------------------------------------------------------------------
-- KEEP: as B, A's row can't be read, changed, deleted or forged.
-- ---------------------------------------------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);

select is_empty(
  $$ select * from public.transaction_sets $$,
  'as B, select returns none of A''s rows'
);

select is_empty(
  $$
    update public.transaction_sets set name = 'changed by B'
    where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    returning id
  $$,
  'as B, updating A''s row affects 0 rows'
);

select is_empty(
  $$
    delete from public.transaction_sets
    where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    returning id
  $$,
  'as B, deleting A''s row affects 0 rows'
);

select throws_ok(
  $$ insert into public.transaction_sets (user_id, name) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'forged by B') $$,
  '42501',
  'new row violates row-level security policy for table "transaction_sets"',
  'as B, inserting a row owned by A is rejected by RLS'
);

-- ---------------------------------------------------------------------------------------------------------------
-- KEEP: as A, the row is unchanged and nothing was added.
-- ---------------------------------------------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);

select results_eq(
  $$ select user_id, name from public.transaction_sets $$,
  $$ values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 'set by A'::text) $$,
  'as A, the own row is unchanged and no forged row exists'
);

select * from finish();

rollback;
