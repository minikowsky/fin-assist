-- RLS catalog guard: every table and view in `public` follows the convention in CLAUDE.md ("Supabase migrations").
--
-- Runs with `npm run test:db` (`supabase test db`) against the local stack after every migration is applied,
-- locally and in CI. Each assertion selects the offending objects, so a failure lists them by name in the
-- pgTAP diagnostics. It passes vacuously while `public` has no tables or views.
--
-- This checks the structure only. Each table's own isolation test (copied from
-- `rls_isolation_fixture.test.sql`) proves that its policies actually keep users apart.

begin;

create extension if not exists pgtap with schema extensions;

select plan(6);

select is_empty(
  $$
    select format('%I.%I', n.nspname, c.relname) as table_without_rls
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and not c.relrowsecurity
  $$,
  'every public table has row level security enabled'
);

select is_empty(
  $$
    select format('%I.%I', n.nspname, c.relname) as table_without_policies
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    left join pg_catalog.pg_policies p on p.schemaname = n.nspname and p.tablename = c.relname
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
    group by n.nspname, c.relname
    having count(p.policyname) = 0
  $$,
  'every public table has at least one policy'
);

select is_empty(
  $$
    select format('%I on %I.%I', p.policyname, p.schemaname, p.tablename) as for_all_policy
    from pg_catalog.pg_policies p
    where p.schemaname = 'public'
      and p.cmd = 'ALL'
  $$,
  'no public policy uses FOR ALL (use separate select/insert/update/delete policies)'
);

select is_empty(
  $$
    select format('%I on %I.%I (to %s)', p.policyname, p.schemaname, p.tablename, array_to_string(p.roles, ', '))
      as anon_or_public_policy
    from pg_catalog.pg_policies p
    where p.schemaname = 'public'
      and p.roles && array['anon', 'public']::name[]
  $$,
  'no public policy applies to anon or public (use TO authenticated)'
);

-- `security_invoker` is read as a boolean, so `= true`, `= on` and a bare `security_invoker` all count.
select is_empty(
  $$
    select format('%I.%I', n.nspname, c.relname) as view_without_security_invoker
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'v'
      and not exists (
        select 1
        from pg_catalog.pg_options_to_table(c.reloptions) o
        where o.option_name = 'security_invoker'
          and o.option_value::boolean
      )
  $$,
  'every public view is created with (security_invoker = true)'
);

-- Grantee 0 is PUBLIC, which reaches anon and authenticated too.
select is_empty(
  $$
    select format(
      '%I.%I: %s granted to %s',
      n.nspname,
      c.relname,
      a.privilege_type,
      case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end
    ) as exposed_materialized_view
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    cross join lateral pg_catalog.aclexplode(c.relacl) a
    where n.nspname = 'public'
      and c.relkind = 'm'
      and a.grantee in (0, 'anon'::regrole::oid, 'authenticated'::regrole::oid)
  $$,
  'no public materialized view is granted to anon or authenticated'
);

select * from finish();

rollback;
