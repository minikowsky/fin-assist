<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: User data isolation and production migration path (F-01)

- **Plan**: context/changes/user-data-isolation/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-01
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 3 warnings, 5 observations

Context: the change is already merged (PR #14) and deployed. None of the findings blocks it. They harden the guard and the deploy wrapper before slices start adding tables.

Success criteria re-run on 2026-12-01:

- **Passed:**
  - `supabase --version` = 3.2.0
  - `db:check`
  - `test:db` (2 files, 17 tests)
  - `db:deploy` with `SUPABASE_DB_URL` unset (exits 1)
  - `db:deploy` against the local DB, twice ("up to date")
  - lint, `astro check` and build
  - two-user smoke against a local preview (17/17)
  - smoke with partial credentials (exits 1 and names the missing variables)
  - PR #14 checks `ci` and `smoke`
- **Not re-run:** 1.4 (temporary destructive migration; the scratchpad run was denied), 2.2 (needs `db reset`) and 3.3.
- **Phase 4 manual items:** each has recorded evidence in `deployment-plan.md` (version IDs, ruleset, `pg_default_acl`, production smoke).

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## Findings

### F1 — Guard lexer ignores dollar quoting

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: scripts/check-migrations.mjs:41-100
- **Detail**: `lex()` handles `--`, `/* */`, `'…'` and `"…"`, but not `$tag$…$tag$`.
  - **Bypass:** a `--`, `/*` or `"` inside a dollar-quoted body blanks the real SQL after it. Each of these exits 0:
    - `select $$ -- $$; drop table public.t;`
    - `select $q$"$q$; truncate public.t; select $q$"$q$;`
  - **False positives:** bodies of `create function` are scanned. A realistic `delete_my_data()` RPC (`as $$ delete from … $$`) or `comment on … is 'never rename'` is blocked. The only way out is the whole-file `-- allow-destructive` marker, which then exempts every statement in that file.
  - Unlikely by accident; review behind the ruleset is a second gate.
- **Fix A ⭐ Recommended**: In `lex()`, skip `$tag$…$tag$` bodies and keep their text visible, as is already done for `'…'` strings. Document in CLAUDE.md that a function whose body deletes data goes in its own migration file with the marker.
  - Strength: Closes the bypass and keeps the deliberate "dynamic SQL stays visible" design (comment above `lex()`).
  - Tradeoff: A legitimate delete RPC still needs a separate file with the marker.
  - Confidence: HIGH — same pattern as the existing string-literal branch.
  - Blind spot: The guard has no regression tests; the bypass cases are only checked by hand.
- **Fix B**: Fix A, plus a per-statement marker (e.g. `-- allow-destructive-next: <reason>`).
  - Strength: The exemption covers one statement, not the whole file.
  - Tradeoff: More guard logic, and a new marker for CLAUDE.md and reviewers.
  - Confidence: MED — easy to get the statement boundary wrong.
  - Blind spot: None significant.
- **Decision**: FIXED (Fix A)
  - `lex()` lexes a dollar-quoted body on its own: comments are blanked inside it, the text stays visible, and nothing reaches past the closing tag.
  - CLAUDE.md now says `$$…$$` bodies are scanned, and that a data-deleting function goes alone in its own migration file with the marker.
  - Checked against 13 hand cases (bypasses, nested tags, `$1`, `a$b` identifiers, clean plpgsql comments, unterminated quote) on a scratch copy; `db:check` and lint pass.

### F2 — db-deploy does not reject a non-URL `SUPABASE_DB_URL`

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/db-deploy.mjs:22-29
- **Detail**: Only emptiness is checked. CLI 3.2.0 reads a `--remote` value that isn't a URL as a project ref or branch name and prints it back (`Cannot resolve "<value>"`; seen by the review agent with a fake value). If the Builds variable is ever set to just the password, the password lands in the build log, which breaks the promise in the header at line 5. Malformed real URLs are redacted by the CLI.
- **Fix**: After the empty check, reject values that don't match `^postgres(ql)?://` with a message that doesn't echo the value.
- **Decision**: SKIPPED

### F3 — Plan not amended for two intentional deviations

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: supabase/migrations/20261125223737_revoke_anon_default_privileges.sql:12-13; scripts/check-migrations.mjs:16-17
- **Detail**:
  - **Migration revokes `authenticated` too.** The plan's contract (plan.md:107-110) revokes only `anon`. The migration also revokes `authenticated`, which matches CLAUDE.md and rollout step 8. The plan text, the filename (`revoke_anon_…`) and header line 7 still describe only the anon revoke.
  - **Guard allows foreign-key `on delete|update cascade`.** The plan (plan.md:124) says "`CASCADE` anywhere". This exemption is documented in CLAUDE.md, but not in the plan.
  - Both are deliberate and documented elsewhere; only the plan, the source of truth for later reviews, is behind.
- **Fix**: Add a short "Deviations" addendum to plan.md. Leave the applied migration file as it is.
- **Decision**: FIXED — `## Deviations` section added to plan.md before `## Progress`.

### F4 — `security definer` functions in `public`: local and production diverge

- **Severity**: 💡 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: supabase/config.toml:19-22; supabase/tests/database/rls_catalog_guard.test.sql
- **Detail**:
  - **Production:** `postgres`-owned functions in `public` still grant `EXECUTE` to `anon`/`authenticated` (deployment-plan.md:235). A `security definer` function there is callable by `anon` over RPC and bypasses RLS.
  - **Local and CI:** `auto_expose_new_tables = false` gives new functions no grants. Its comment says "local and CI match production", which isn't true for functions.
  - **Consequence:** a slice adding such a function passes CI and leaks in production. Leaving function grants alone was an explicit plan exclusion (plan.md:59); this finding is about the future slice that adds the first RPC.
- **Fix A ⭐ Recommended**: Add a catalog-guard assertion that there are no `security definer` functions in `public` (they go in a non-exposed schema), add a CLAUDE.md line, and correct the config.toml comment.
  - Strength: The check doesn't depend on grants, so it works the same locally and in production.
  - Tradeoff: Slices that need an RPC must use invoker functions, or a definer function in another schema behind an invoker wrapper.
  - Confidence: MED — Supabase's own guidance recommends this.
  - Blind spot: Local function grants weren't queried directly.
- **Fix B**: A follow-up migration that revokes default `EXECUTE` on `public` functions from `anon` and `PUBLIC`.
  - Strength: Closes the gap at its source, in production.
  - Tradeoff: Reverses an explicit plan exclusion and touches function defaults close to Supabase-owned grants. It belongs in its own change.
  - Confidence: MED.
  - Blind spot: Effect on Supabase-provided RPCs not checked.
- **Decision**: SKIPPED

### F5 — pgTAP checks can't show they would fail

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: supabase/tests/database/rls_catalog_guard.test.sql; supabase/tests/database/rls_isolation_fixture.test.sql:4-6, 46-54
- **Detail**:
  - **Catalog guard:** it passes without testing anything while `public` is empty, and has no built-in self-test. Criterion 2.2 proved it can fail once, by hand. It also doesn't enforce "never grant to `anon`" on ordinary tables (only on materialized views).
  - **Fixture header overclaims:** it says the pre-grant checks prove migration `20261125223737`, but `auto_expose_new_tables = false` alone most likely satisfies them too.
- **Fix**: After the real assertions, create a rule-breaking table inside the transaction and assert each guard query is `isnt_empty`. Add a check that no table grants anything to `anon`. Reword the fixture header.
- **Decision**: SKIPPED

### F6 — Guard coverage gaps beyond the plan's list

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/check-migrations.mjs:12-37, 137
- **Detail**:
  - **Not blocked, though they can break the running Worker:**
    - `revoke … from authenticated`
    - `alter table … set schema` (in effect a rename)
    - `alter column … set not null`
    - `detach partition`
  - **`IDENT` is ASCII-only:** an `alter column` on a non-ASCII column name followed by `type` passes.
  - **Marker matched on raw text:** it also counts inside a string or block comment, though the reason is still printed as a NOTICE.
  - **Symlinks are skipped:** `entry.isFile()` passes over a symlinked `.sql`, so the guard fails open for it.
- **Fix**: Block `set schema`, `detach partition` and `revoke`; reject directory entries that aren't regular files. Leave the rest to review.
- **Decision**: SKIPPED

### F7 — `db push` would sync vault secrets to production

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/db-deploy.mjs:53
- **Detail**: In CLI 3.2.0, `db push` updates vault secrets from `config.toml` "unless --skip-vault is set" (`db push --help`). Nothing happens today because `[db.vault]` is commented out (config.toml:54). If someone enables it for local work, the next deploy overwrites production vault secrets, or fails.
- **Fix**: Add `--skip-vault` to the `db push` arguments.
- **Decision**: FIXED — `--skip-vault` added in scripts/db-deploy.mjs. `db:deploy` (push and `--dry-run`) against the local DB exits 0; lint and prettier pass.

### F8 — Smoke "re-check after B signed in" is the same check as step 1

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/smoke.mjs:131-143, 38
- **Detail**:
  - **No before/after:** both assertions on A's dashboard email run after B has signed in, so nothing shows that B's sign-in leaves A's view unchanged.
  - **No timeout:** `fetch` has no timeout, so a hung server stalls the CI job until the job itself times out.
- **Fix**: Assert A's email (`bodyIncludes`) in A's pre-B "dashboard renders" step, and drop or keep the third step as the "after" check. Optionally add `signal: AbortSignal.timeout(…)`.
- **Decision**: FIXED
  - `signInSteps()` asserts each user's own email on their dashboard, so A is checked before B signs in.
  - `fetch` has a 30 s `AbortSignal.timeout`, and `AbortSignal` was added to the lint globals for `scripts/` in eslint.config.js.
  - Local preview smoke passes 17/17; lint and prettier pass.

## Triage summary (2026-12-01)

- **Fixed:** F1 (Fix A), F3, F7, F8 (4)
- **Skipped:** F2, F4, F5, F6 (4)
