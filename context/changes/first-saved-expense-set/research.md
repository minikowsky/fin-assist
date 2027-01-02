---
date: 2026-12-31T15:48:57+01:00
researcher: Claude (Opus 5.6) with minikowsky
git_commit: 257a0ac3f6352c62f5a4b97ba1caab09957e7a9d
branch: roadmap/plan_S-03_S-04
repository: minikowsky/fin-assist
topic: "S-03: atomic save, Worker CPU, child-record isolation and exactness for a named expense set"
tags: [research, codebase, supabase, rls, rpc, workers-cpu, validation, expense-sets]
status: complete
last_updated: 2026-12-31
last_updated_by: Claude (Opus 5.6)
---

# Research: Saving a reviewed import as a named expense set (S-03)

## Research Question

Roadmap S-03 (issue #4), limited to the four questions in `change.md`:

1. How are a set and its records saved together or not at all?
2. Can the Worker validate and save a realistic month on Workers Free (10 ms CPU)?
3. Do child records carry their own `user_id` or get access through the parent set?
4. Which validation and constraints protect the data without rejecting or altering a valid reviewed record?

## Summary

1. **Atomic save: two tables plus one `security invoker` Postgres function, called once with `supabase.rpc()`.** PostgREST runs a request in one transaction, and a local probe confirmed that a bad second record leaves no set behind. Records as JSON in the set's row are also atomic and simpler to save, but make S-08 edits and database checks weaker.
2. **CPU: a 93-record month is small; the plan's baseline is the problem.** On the development laptop, parsing and validating 93 records took about 3.3 ms on a first run and 0.6–0.8 ms warm. The 2,000-record import cap took about 24–26 ms first and 10 ms warm. Production requests on a fresh isolate already used 13–47 ms before this feature. No 1102 error is recorded in the inspected deployment notes. Production cost of the new endpoint is unmeasured.
3. **Isolation: give records their own `user_id`, and make the foreign key composite: `(set_id, user_id)` → `(id, user_id)`.** With a plain `set_id` foreign key, the probe let user B attach a record to user A's set. The existing catalog guard and template would not detect that.
4. **Exactness: validate strictly, never transform.** No `trim()`, no length cap based on the edit dialog, no uniqueness on record content, `bigint` grosze and an explicit `position`. Re-check masking on the server by comparing, not by rewriting.

## Detailed Findings

### 1. All-or-nothing save

**Facts**

- PostgREST: "every request to an API resource runs inside a transaction", and a database failure rolls it back ([transactions](https://docs.postgrest.org/en/stable/references/transactions.html)). The page covers functions called as RPC.
- A bulk insert into one table is a single `INSERT` ([tables and views](https://docs.postgrest.org/en/stable/references/api/tables_views.html)). That page documents no parent-and-child insert in one request, so two `supabase-js` inserts are two transactions.
- A function can take a `jsonb` argument ([functions](https://docs.postgrest.org/en/stable/references/api/functions.html)).
- **Probe** (local Postgres 17.11, rolled back): `save(name, records jsonb)` inserted the set, then its records with `jsonb_array_elements(...) with ordinality`. With `2026-02-30` in the second record the call failed, and 0 sets with that name remained. Saving 2,000 generated records took 32 ms in the database.

**Options**

|                            | Two tables + RPC                  | JSON in the set's row                                           | Two requests + clean-up           |
| -------------------------- | --------------------------------- | --------------------------------------------------------------- | --------------------------------- |
| Atomic                     | yes (probe)                       | yes (one insert)                                                | no: the clean-up can fail too     |
| Database checks per record | column types, `not null`, `check` | needs a custom check function                                   | column types, `not null`, `check` |
| S-07 totals                | SQL or in the page                | in the page, or by unpacking JSON                               | as RPC                            |
| S-08 edit one record       | update one row                    | rewrite the document; concurrent edits can overwrite each other | update one row                    |
| S-09 delete                | `on delete cascade` (probe)       | delete one row                                                  | `on delete cascade`               |
| Reading over 1,000 records | needs paging (below)              | not affected                                                    | needs paging                      |

**Recommendation:** two tables plus the RPC. The third option fails the required guarantee. JSON is viable, but it moves cost into S-08 and gives up typed columns for financial data.

**Consequences**

- **Function privileges:** the probe confirmed that a new `public` function is executable by `anon` locally. Production has the same default (`deployment-plan.md:235`). The migration should `revoke execute ... from public, anon` and grant it to `authenticated`.
- **Use `security invoker`** with `set search_path = ''` and schema-qualified names, so RLS still applies. Supabase recommends invoker ([functions guide](https://supabase.com/docs/guides/database/functions)). A definer function would bypass that protection.
- **Migration guard:** `on delete cascade` in a foreign key is allowed (`scripts/check-migrations.mjs`, `BLOCKED`). The function body needs no `delete from`, so no override marker is needed.
- **Row cap for later slices:** `supabase/config.toml:18` sets `max_rows = 1000`, while an import may hold 2,000 records (`src/lib/import/bank-file.ts`, `MAX_DATA_ROWS`). A plain select of a larger set would return only part of it. S-03's list doesn't read records, but S-07 and S-08 must page or aggregate. The production value was not checked.

### 2. Worker CPU

**Limits** ([Workers limits](https://developers.cloudflare.com/workers/platform/limits/)): Free allows 10 ms CPU and 50 subrequests per request. Waiting for the network doesn't count as CPU. Isolates tolerate infrequent overruns, but consistent ones are terminated (error 1102).

**Measurement:** the real import code on `test_anonymized_data.csv`, repeated to reach each size. Steps: `JSON.parse`, a zod schema, the masking check, `JSON.stringify` for the RPC. Node 22.14 on a Ryzen 7 7730U; "first" is the first run in a fresh process.

| Records               | Body   | First run    | Warm median |
| --------------------- | ------ | ------------ | ----------- |
| 93 (the sample month) | 28 KB  | 3.2–3.3 ms   | 0.6–0.8 ms  |
| 500                   | 148 KB | 8.0–8.2 ms   | 2.4–2.8 ms  |
| 2,000 (import cap)    | 594 KB | 23.9–25.9 ms | 9.9–10.0 ms |

This excludes Astro, the middleware's Supabase client, cookies and `supabase-js`. It is not a Workers measurement, so use it for proportions only.

**Production baseline** (`deployment-plan.md:164,242`): fresh-isolate requests 13–31 ms, with peaks of 46 ms on `/import` and 47 ms on `/auth/signin`. Warm API routes took 2–11 ms. Those checks recorded no 1102.

**Answer:** a month like the sample should be workable on Free, with the same lack of margin the app already has. A set near the 2,000 cap exceeds 10 ms even in this partial measurement, so it relies on Cloudflare's tolerance.

- The save must be one RPC call, not one request per record: the 50-subrequest cap rules that out (`infrastructure.md:86`).
- A killed request must not lose the review. The island should keep its state and allow a retry after any failure, including a non-JSON error response.
- Measure the endpoint with `wrangler tail` after deployment, with 93 and about 500 records. `astro dev` doesn't enforce the limit (`infrastructure.md:93`).

### 3. Isolation for child records

**Probe results** (A owns the set; B inserts a B-owned record that points to it):

| Design                                    | B's insert into A's set     |
| ----------------------------------------- | --------------------------- |
| Own `user_id`, plain `set_id` foreign key | **accepted**                |
| Own `user_id`, composite foreign key      | rejected by the foreign key |
| No `user_id`, policies check the parent   | rejected by RLS             |

In the first design A would not see B's row, because of RLS, but the row would sit in A's set and could block positions in it.

**Recommendation:** own `user_id` with the composite foreign key.

- It follows the `CLAUDE.md` policy convention, `(select auth.uid()) = user_id`, unchanged.
- It fits the pgTAP template directly. The parent-policy design is also supported (template step 4), but its policies depend on a second table.
- It needs `unique (id, user_id)` on the sets table as the foreign key's target.
- Reading 2,000 records took under 1 ms with either design, so speed doesn't decide it.

**Tests to add**

- The catalog guard checks RLS, policies, roles and views (`rls_catalog_guard.test.sql`), not foreign keys. It passes the unsafe design.
- The template's forged insert sets `user_id` to A, so it doesn't cover this case either. The records test needs one more assertion: **B inserts a B-owned record into A's set and is rejected.**
- Each table gets its own isolation test. A test for the function should cover rollback, the duplicate name and that `anon` can't execute it.
- Smoke: append A/B steps with a run-specific set name to the isolation block in `scripts/smoke.mjs`. It currently says S-03 adds them.

### 4. Exactness

The contract is `ImportedRecord` in `src/types.ts`: date, title, amountGrosze, details and category are saved; `id` and `line` are review-only.

| Trap                   | Evidence                                                                                                                    | Rule                                                                            |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Trimming               | 38 of 93 sample details contain a double space; the probe kept outer spaces, double spaces and line breaks                  | no `trim()` or normalising on records                                           |
| Length caps            | 200 and 2,000 characters are enforced only in the edit dialog (`review-state.ts`), not on import. Sample maxima: 31 and 228 | don't reuse them as server limits; choose a generous cap or limit the body size |
| Large amounts          | import accepts 12 digits plus 2 decimals; -99,999,999,999,999 grosze survived the probe                                     | `bigint`, and an integer check in zod                                           |
| Order                  | records are in file order and their ids aren't saved                                                                        | store `position`, unique per set                                                |
| Identical transactions | the sample has none, but two equal purchases are valid                                                                      | no unique constraint on record content                                          |
| Zero amounts           | `toGrosze` allows 0                                                                                                         | no `amount <> 0` check                                                          |
| Year 0000              | `isCalendarDate` accepts `0000-01-01`; Postgres rejects it                                                                  | reject it before the RPC                                                        |
| NUL character          | masking keeps it; Postgres `jsonb` text conversion rejects it                                                               | reject it in zod                                                                |
| Empty list             | the probe function saved a set with no records                                                                              | require at least 1 record, in zod and in the function                           |
| Masking                | the sample's 93 records are unchanged when masked again                                                                     | reject if `maskNumbers(x) !== x`; never rewrite silently                        |

**Who checks what**

- **zod in the endpoint:** shape, integer amounts, real dates, category in `DEFAULT_CATEGORIES`, 1–2,000 records, name, masking. This gives usable errors.
- **Database:** types, `not null`, non-empty name, `unique (user_id, name)`, foreign keys, RLS. A signed-in user can call the RPC directly, so rules that must hold belong here. Masking can't practically be enforced here; a direct call could only expose the caller's own numbers.
- **Don't put the category list in a database `check`:** S-06 makes it per-user.

**Set name:** the database constraint is the reliable check, because checking first and inserting later can race. Map Postgres error `23505` to a "name already used" message. The constraint also stops a double click from saving twice. After a lost response, though, a retry reports the name as used although the set was saved.

### Endpoint context

- The existing auth endpoints use `astro/zod` with `safeParse`, then redirect with an error code (`src/pages/api/auth/signin.ts`). S-03 is different: a redirect on error would discard the review held in memory, so the island needs a response it can handle in place.
- `PROTECTED_ROUTES` holds only `/dashboard` and `/import` (`src/middleware.ts`). The new endpoint must check `context.locals.user` itself and return 401.
- The leave warning is active while records exist (`useImportReview.ts`), so it must be cleared before the redirect to the dashboard.

## Architecture Insights

- **S-04 stays independent:** it fills `category` before the review. S-03 saves whatever was reviewed.
- **Save the category name, not a reference.** The PRD says saved sets keep their categories when the list changes.
- **Consider saving `special` with each record.** S-07 leaves special categories out of totals, and after S-06 the name alone may no longer tell. The server should derive the flag from `DEFAULT_CATEGORIES`, not trust the client.

## Historical Context (from prior changes)

- `context/archive/2026-12-20-csv-import-review/plan.md:56` - S-03 persists the five fields exactly as reviewed. Still matches `src/types.ts`.
- `context/archive/2026-12-20-csv-import-review/reviews/impl-review.md:92` - user decision: a set is saved only once no record has `?`.
- `context/archive/2026-11-21-user-data-isolation/reviews/impl-review.md:98-103` - warned that the first RPC slice must prefer invoker functions. S-03 is that slice.
- `context/foundation/infrastructure.md:86` - bulk inserts instead of one request per record. Still applies.
- `context/foundation/roadmap.md`, Baseline - "no input-validation library installed" is out of date: endpoints use `astro/zod`.

## Related Research

- `context/archive/2026-12-20-csv-import-review/research.md` - bank file format, data volume and masking.

## Open Questions

For `/10x-plan` to settle with the user:

1. **Name comparison:** are "Maj 2026" and "maj 2026" the same name? Trimming the name is safe, since it isn't bank data. Suggested: trim, and compare case-insensitively with a unique index on `(user_id, lower(name))`.
2. **Large sets on Free:** keep the 2,000 cap and accept the 1102 risk, lower the cap, or upgrade first? Suggested: keep it, make retry safe, and measure after deployment.
3. **The `special` flag:** store it now or leave it to S-07? Suggested: now, because later slices can't reliably reconstruct it.

Not verified: CPU of the new endpoint in production, and the production `max_rows` setting.
