-- `public.save_transaction_set`: a save is exact and all-or-nothing, names are unique per user ignoring case, and `anon`
-- can't call it. Runs with `npm run test:db`; everything is rolled back.

begin;

create extension if not exists pgtap with schema extensions;

select plan(14);

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'rls-user-a@example.com'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'rls-user-b@example.com');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);

-- ---------------------------------------------------------------------------------------------------------------
-- Exact content and order.
-- ---------------------------------------------------------------------------------------------------------------

select lives_ok(
  $$
    select public.save_transaction_set(
      'a5e70000-0000-4000-8000-000000000001',
      'Łódź Maj',
      jsonb_build_array(
        jsonb_build_object('date', '2026-05-31', 'title', ' Two  spaces ', 'amount', 0,
          'details', E'first line\nsecond  line\r\n', 'category', 'Inne', 'type', 'EXPENSE'),
        jsonb_build_object('date', '2026-05-01', 'title', 'Large', 'amount', -999999999999.99,
          'details', '', 'category', 'Inne', 'type', 'INTERNAL_TRANSFER'),
        jsonb_build_object('date', '2026-05-15', 'title', 'Same', 'amount', -123.45,
          'details', 'same', 'category', 'Inne', 'type', 'EXPENSE'),
        jsonb_build_object('date', '2026-05-15', 'title', 'Same', 'amount', -123.45,
          'details', 'same', 'category', 'Inne', 'type', 'EXPENSE')
      )
    )
  $$,
  'saving a set succeeds'
);

select results_eq(
  $$
    select position, date, title, amount, details, category, type
    from public.transaction_records
    where set_id = 'a5e70000-0000-4000-8000-000000000001'
    order by position
  $$,
  $$
    values
      (1, '2026-05-31'::date, ' Two  spaces '::text, 0.00::numeric(14, 2), E'first line\nsecond  line\r\n'::text,
        'Inne'::text, 'EXPENSE'::public.transaction_type),
      (2, '2026-05-01'::date, 'Large'::text, -999999999999.99::numeric(14, 2), ''::text, 'Inne'::text, 'INTERNAL_TRANSFER'::public.transaction_type),
      (3, '2026-05-15'::date, 'Same'::text, -123.45::numeric(14, 2), 'same'::text, 'Inne'::text, 'EXPENSE'::public.transaction_type),
      (4, '2026-05-15'::date, 'Same'::text, -123.45::numeric(14, 2), 'same'::text, 'Inne'::text, 'EXPENSE'::public.transaction_type)
  $$,
  'records are stored exactly as sent, in order, identical ones included'
);

select results_eq(
  $$
    select name, record_count, first_date, last_date
    from public.transaction_set_summaries
    where id = 'a5e70000-0000-4000-8000-000000000001'
  $$,
  $$ values ('Łódź Maj'::text, 4, '2026-05-01'::date, '2026-05-31'::date) $$,
  'the summary shows the name, record count and date range'
);

-- ---------------------------------------------------------------------------------------------------------------
-- All or nothing.
-- ---------------------------------------------------------------------------------------------------------------

select throws_ok(
  $$
    select public.save_transaction_set(
      'a5e70000-0000-4000-8000-000000000002',
      'bad second record',
      jsonb_build_array(
        jsonb_build_object('date', '2026-05-01', 'title', 'Good', 'amount', -0.01,
          'details', '', 'category', 'Inne', 'type', 'EXPENSE'),
        jsonb_build_object('date', '2026-02-30', 'title', 'Bad', 'amount', -0.01,
          'details', '', 'category', 'Inne', 'type', 'EXPENSE')
      )
    )
  $$,
  '22008',
  null,
  'a bad second record fails the save'
);

select is_empty(
  $$ select 1 from public.transaction_sets where id = 'a5e70000-0000-4000-8000-000000000002' $$,
  'the failed save leaves no set'
);

select throws_ok(
  $$ select public.save_transaction_set('a5e70000-0000-4000-8000-000000000003', 'empty', '[]') $$,
  '22023',
  'p_records must hold 1 to 500 records',
  'an empty list is rejected'
);

select throws_ok(
  $$ select public.save_transaction_set('a5e70000-0000-4000-8000-000000000004', 'not a list', '{}') $$,
  '22023',
  'p_records must be an array',
  'a value that is not an array is rejected'
);

select throws_ok(
  $$
    select public.save_transaction_set(
      'a5e70000-0000-4000-8000-000000000005',
      'too many',
      (
        select jsonb_agg(jsonb_build_object('date', '2026-05-01', 'title', 'Row', 'amount', -0.01,
          'details', '', 'category', 'Inne', 'type', 'EXPENSE'))
        from generate_series(1, 501)
      )
    )
  $$,
  '22023',
  'p_records must hold 1 to 500 records',
  '501 records are rejected'
);

select lives_ok(
  $$
    select public.save_transaction_set(
      'a5e70000-0000-4000-8000-000000000006',
      'full',
      (
        select jsonb_agg(jsonb_build_object('date', '2026-05-01', 'title', 'Row', 'amount', -0.01,
          'details', '', 'category', 'Inne', 'type', 'EXPENSE'))
        from generate_series(1, 500)
      )
    )
  $$,
  '500 records are accepted'
);

-- ---------------------------------------------------------------------------------------------------------------
-- Names are unique per user, ignoring case.
-- ---------------------------------------------------------------------------------------------------------------

select throws_ok(
  $$
    select public.save_transaction_set(
      'a5e70000-0000-4000-8000-000000000007',
      'łÓDŹ maj',
      '[{"date":"2026-05-01","title":"Row","amount":-0.01,"details":"","category":"Inne","type":"EXPENSE"}]'
    )
  $$,
  '23505',
  'duplicate key value violates unique constraint "transaction_sets_user_id_lower_name_key"',
  'the same name in other capitals is rejected'
);

select results_eq(
  $$ select name from public.transaction_sets order by name collate "C" $$,
  $$ values ('full'::text), ('Łódź Maj'::text) $$,
  'only the two successful saves are stored'
);

select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);

select lives_ok(
  $$
    select public.save_transaction_set(
      'b5e70000-0000-4000-8000-000000000001',
      'Łódź Maj',
      '[{"date":"2026-05-01","title":"Row","amount":-0.01,"details":"","category":"Inne","type":"EXPENSE"}]'
    )
  $$,
  'another user may use the same name'
);

-- ---------------------------------------------------------------------------------------------------------------
-- `anon` can't execute it.
-- ---------------------------------------------------------------------------------------------------------------

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select throws_ok(
  $$ select public.save_transaction_set('c5e70000-0000-4000-8000-000000000001', 'by anon', '[]') $$,
  '42501',
  'permission denied for function save_transaction_set',
  'anon cannot execute save_transaction_set'
);

reset role;

select function_privs_are(
  'public', 'save_transaction_set', array['uuid', 'text', 'jsonb'], 'anon', array[]::text[],
  'anon has no privileges on save_transaction_set'
);

select * from finish();

rollback;
