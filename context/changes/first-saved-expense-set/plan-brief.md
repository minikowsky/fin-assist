# Save a Reviewed Import as a Named Transaction Set (S-03): Plan Brief

> Full plan: `context/changes/first-saved-expense-set/plan.md`
> Research: `context/changes/first-saved-expense-set/research.md`

## What & Why

The user names a reviewed bank import, saves it and sees it on the dashboard. Together with the CSV import (S-02), this completes the PRD's primary success criterion: a bank file goes in, and a saved, named, fully categorized set comes out.

## Starting Point

A bank file can be imported and reviewed on `/import`, but the result lives only in the browser's memory. The database has no tables yet, and the dashboard shows only a greeting, an import link and sign-out.

## Desired End State

An import of 1 to 500 records can be saved under a unique name once no record has `?`. The dashboard then lists the set with its date range and record count. The saved records match the reviewed ones exactly, no failure loses the review, and no other user can see or change the set.

## Key Decisions Made

| Decision             | Choice                                                       | Why                                                               | Source   |
| -------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------- | -------- |
| Saving together      | Two tables, written by one Postgres function                 | A failure on any record leaves nothing behind                     | Research |
| Isolation            | Records have their own `user_id` and a composite foreign key | A plain key lets user B add a record to user A's set              | Research |
| Exactness            | Validate strictly, never change a record                     | Saved data must equal what was reviewed                           | Research |
| Set name             | Trimmed, and unique ignoring case                            | Prevents sets that look alike in the list                         | Plan     |
| Size limit           | Import cap lowered from 2,000 to 500 rows                    | Keeps saves closer to the 10 ms CPU limit on Workers Free         | Plan     |
| Amount               | `amount` in PLN everywhere, as in the database               | One name and unit, so nothing is converted on save or read        | Plan     |
| Transaction type     | `INCOME`, `EXPENSE`, `INTERNAL_TRANSFER`, `CASH_WITHDRAWAL`, set by the server          | Enum can grow; refunds are `INCOME`, own transfers and deposits `INTERNAL_TRANSFER`     | Plan     |
| Newest set           | Latest transaction date; on a tie, the last saved            | The list reads as a timeline of months                            | Plan     |
| Date range and count | Computed by a database view                                  | Later edits (S-08) can't leave a stale date                       | Plan     |
| Repeated save        | An unchanged retry of a stored set counts as saved           | A lost response causes neither a false error nor a duplicate      | Plan     |
| `?` left             | Button stays clickable and moves focus to the first `?`      | Takes the user to what is missing                                 | Plan     |
| Expired session      | Review stays on the page, sign-in opens in a new tab         | No work is lost, and no financial data is kept in browser storage | Plan     |

## Scope

**In scope:**

- Tables, summary view, save function and database tests
- Review amounts changed from grosze to PLN
- `POST /api/transaction-sets` with validation and retry handling
- Dashboard list with empty and error states
- Name form on the import page

**Out of scope:**

- Opening, editing or deleting a set, and charts or totals (S-07 to S-09)
- Drafts in browser storage
- Detecting transactions already saved in another set
- Detecting that a different user signed in from the second tab

## Architecture / Approach

Import page → `POST /api/transaction-sets` → validation → one call to `save_transaction_set` → two tables. The dashboard reads the `transaction_set_summaries` view. Row-level security applies throughout, because both the function and the view run with the user's own rights.

## Phases at a Glance

| Phase                          | What it delivers                                          | Key risk                                         |
| ------------------------------ | --------------------------------------------------------- | ------------------------------------------------ |
| 1. Database                    | Tables, view, save function, isolation and rollback tests | A gap in isolation for the first financial data  |
| 2. Amounts in PLN              | `amount` replaces `amountGrosze` across the app           | An amount that changes on screen                 |
| 3. Save Endpoint               | 500-row cap, validation, endpoint, unit and smoke tests   | Rejecting a valid record, or logging its content |
| 4. Dashboard List              | Saved sets with all states, A/B isolation smoke steps     | A load error that looks like an empty list       |
| 5. Saving from the Import Page | Name form, error handling, redirect, production CPU check | Losing the review after a failed save            |

**Prerequisites:** S-02 and the data isolation work (F-01) are done. Docker with local Supabase is needed for tests, and a merge to `master` for the CPU check.
**Estimated effort:** Medium: five phases, each ending with a manual check.

## Open Risks & Assumptions

- The endpoint's CPU use in production is unknown until measured. If saves fail with error 1102, the choice is Workers Paid or a lower cap.
- If a response is lost and the user edits before retrying, an outdated or second set can stay stored until S-09. The messages ask for a retry without changes and point to the dashboard.
- Until S-09 adds deletion, each production smoke run leaves a small set in the test accounts.

## Success Criteria (Summary)

- The sample month can be imported, saved and found on the dashboard, with the same records and total amount as reviewed.
- User B can't see, change or add to user A's sets.
- After any failed save, the review is still there and can be saved again.
