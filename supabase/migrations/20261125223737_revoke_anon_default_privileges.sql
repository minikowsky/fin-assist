-- Revoke anon's and authenticated's default privileges on future public tables and sequences.
--
-- Defense in depth: tables and sequences that later migrations create in `public` (owned by `postgres`)
-- start with no privileges for `anon` or `authenticated`. The app reads data only as `authenticated`, and
-- each table migration grants it `select, insert, update, delete` explicitly. RLS stays the per-row gate.
-- This changes default privileges only; it creates no objects and does not touch existing grants.
-- On hosted Supabase the anon revoke matches the post-2026-10-30 default.
-- Any future public-read feature must grant to `anon` explicitly in its own migration.

alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke all on tables from authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from authenticated;
