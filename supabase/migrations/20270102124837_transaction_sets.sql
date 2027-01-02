-- Saved transaction sets: a named set and its records, written together by `save_transaction_set`.
--
-- Record content is stored exactly as reviewed: no trimming, no length limit, no uniqueness, no non-zero amount check
-- and no category list here.

create table public.transaction_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  -- ASCII whitespace only, a subset of what the server's `trim()` removes, so a name it trimmed is never refused.
  constraint transaction_sets_name_trimmed check (name = btrim(name, E' \t\n\r\f\x0B')),
  constraint transaction_sets_name_length check (char_length(name) between 1 and 100),
  -- Target of the records' composite foreign key.
  constraint transaction_sets_id_user_id_key unique (id, user_id)
);

create unique index transaction_sets_user_id_lower_name_key on public.transaction_sets (user_id, lower(name));

-- More kinds can be added later with `alter type … add value`.
create type public.transaction_type as enum ('INCOME', 'EXPENSE', 'INTERNAL_TRANSFER', 'CASH_WITHDRAWAL');

create table public.transaction_records (
  id uuid primary key default gen_random_uuid(),
  set_id uuid not null,
  user_id uuid not null default auth.uid(),
  position integer not null,
  date date not null,
  title text not null,
  amount numeric(14, 2) not null,
  details text not null,
  category text not null,
  type public.transaction_type not null,
  constraint transaction_records_title_not_empty check (title <> ''),
  constraint transaction_records_category_not_empty check (category <> ''),
  constraint transaction_records_set_id_position_key unique (set_id, position),
  -- Composite on purpose: with `set_id` alone, a user could attach their own record to another user's set.
  constraint transaction_records_set_fkey foreign key (set_id, user_id)
    references public.transaction_sets (id, user_id) on delete cascade
);

comment on column public.transaction_records.amount is
  'Signed amount in PLN: negative is money out, positive is money in.';
comment on column public.transaction_records.type is
  'INCOME: categories Przychód and Zwrot. INTERNAL_TRANSFER: category Przelew własny, which also covers opening and closing a deposit (OTWARCIE LOKATY, ZERWANIE LOKATY, WYGAŚNIĘCIE LOKATY). CASH_WITHDRAWAL: category Wypłata gotówki. EXPENSE: everything else. Spending totals and charts count EXPENSE only.';

create index transaction_records_user_id_type_idx on public.transaction_records (user_id, type);

alter table public.transaction_sets enable row level security;
alter table public.transaction_records enable row level security;

grant select, insert, update, delete on public.transaction_sets to authenticated;
grant select, insert, update, delete on public.transaction_records to authenticated;

create policy transaction_sets_select_own on public.transaction_sets
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy transaction_sets_insert_own on public.transaction_sets
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy transaction_sets_update_own on public.transaction_sets
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy transaction_sets_delete_own on public.transaction_sets
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy transaction_records_select_own on public.transaction_records
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy transaction_records_insert_own on public.transaction_records
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy transaction_records_update_own on public.transaction_records
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy transaction_records_delete_own on public.transaction_records
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Computed on read, so editing records can't leave a stale date behind.
create view public.transaction_set_summaries
with (security_invoker = true) as
select
  s.id,
  s.name,
  s.created_at,
  count(r.id)::integer as record_count,
  min(r.date) as first_date,
  max(r.date) as last_date
from public.transaction_sets s
left join public.transaction_records r on r.set_id = s.id
group by s.id;

grant select on public.transaction_set_summaries to authenticated;

-- One call is one transaction: if any record fails, the set is not stored either. Security invoker, so RLS applies.
-- Each element of `p_records` has `date`, `title`, `amount` (PLN with its sign, e.g. -123.45), `details`,
-- `category` and `type`.
create function public.save_transaction_set(p_id uuid, p_name text, p_records jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_records is null or pg_catalog.jsonb_typeof(p_records) <> 'array' then
    raise exception 'p_records must be an array' using errcode = '22023';
  end if;
  if pg_catalog.jsonb_array_length(p_records) not between 1 and 500 then
    raise exception 'p_records must hold 1 to 500 records' using errcode = '22023';
  end if;

  insert into public.transaction_sets (id, name) values (p_id, p_name);

  insert into public.transaction_records (set_id, position, date, title, amount, details, category, type)
  select
    p_id,
    r.position,
    (r.record ->> 'date')::date,
    r.record ->> 'title',
    (r.record ->> 'amount')::numeric,
    r.record ->> 'details',
    r.record ->> 'category',
    (r.record ->> 'type')::public.transaction_type
  from pg_catalog.jsonb_array_elements(p_records) with ordinality as r (record, position);
end;
$$;

revoke execute on function public.save_transaction_set(uuid, text, jsonb) from public, anon;
grant execute on function public.save_transaction_set(uuid, text, jsonb) to authenticated;
