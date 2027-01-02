-- RLS isolation test for `public.transaction_records`, copied from `rls_isolation_fixture.test.sql`: user B can't read,
-- change, delete or forge user A's records, can't attach a record to A's set, and sees nothing of A's through
-- `transaction_set_summaries`. Runs with `npm run test:db`; everything is rolled back.

begin;

create extension if not exists pgtap with schema extensions;

select plan(11);

-- ---------------------------------------------------------------------------------------------------------------
-- KEEP: privileges after the explicit grant.
-- ---------------------------------------------------------------------------------------------------------------

select table_privs_are(
  'public', 'transaction_records', 'authenticated', array['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
  'authenticated has exactly select, insert, update and delete on public.transaction_records'
);
select table_privs_are(
  'public', 'transaction_records', 'anon', array[]::text[],
  'anon still has no privileges on public.transaction_records'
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

-- The parent set, inserted as A.
insert into public.transaction_sets (id, name) values ('a5e70000-0000-4000-8000-000000000001', 'set by A');

select lives_ok(
  $$
    insert into public.transaction_records (set_id, position, date, title, amount, details, category, type)
    values ('a5e70000-0000-4000-8000-000000000001', 1, '2026-05-01', 'record by A', -1.00, '', 'Inne', 'EXPENSE')
  $$,
  'as A, inserting an own row succeeds'
);

select results_eq(
  $$ select user_id, title from public.transaction_records $$,
  $$ values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 'record by A'::text) $$,
  'as A, the own row is visible and owned by A'
);

-- ---------------------------------------------------------------------------------------------------------------
-- KEEP: as B, A's row can't be read, changed, deleted or forged.
-- ---------------------------------------------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);

select is_empty(
  $$ select * from public.transaction_records $$,
  'as B, select returns none of A''s rows'
);

select is_empty(
  $$
    update public.transaction_records set title = 'changed by B'
    where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    returning id
  $$,
  'as B, updating A''s row affects 0 rows'
);

select is_empty(
  $$
    delete from public.transaction_records
    where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    returning id
  $$,
  'as B, deleting A''s row affects 0 rows'
);

select throws_ok(
  $$
    insert into public.transaction_records (user_id, set_id, position, date, title, amount, details, category, type)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a5e70000-0000-4000-8000-000000000001', 2, '2026-05-01', 'forged by B', -1.00, '', 'Inne', 'EXPENSE')
  $$,
  '42501',
  'new row violates row-level security policy for table "transaction_records"',
  'as B, inserting a row owned by A is rejected by RLS'
);

-- Passes RLS (the row is B's own), so only the composite foreign key keeps it out of A's set.
select throws_ok(
  $$
    insert into public.transaction_records (set_id, position, date, title, amount, details, category, type)
    values ('a5e70000-0000-4000-8000-000000000001', 2, '2026-05-01', 'attached by B', -1.00, '', 'Inne', 'EXPENSE')
  $$,
  '23503',
  'insert or update on table "transaction_records" violates foreign key constraint "transaction_records_set_fkey"',
  'as B, attaching an own record to A''s set is rejected'
);

select is_empty(
  $$ select * from public.transaction_set_summaries $$,
  'as B, the summaries view returns none of A''s sets'
);

-- ---------------------------------------------------------------------------------------------------------------
-- KEEP: as A, the row is unchanged and nothing was added.
-- ---------------------------------------------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);

select results_eq(
  $$ select user_id, title from public.transaction_records $$,
  $$ values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 'record by A'::text) $$,
  'as A, the own row is unchanged and no forged row exists'
);

select * from finish();

rollback;
