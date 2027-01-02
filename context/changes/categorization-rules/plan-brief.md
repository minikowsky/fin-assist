# Categorization Rules (S-04): Plan Brief

> Full plan: `context/changes/categorization-rules/plan.md`

## What & Why

The user writes rules such as "contains LIDL → Spożywcze", and the next import arrives with matching records already categorized. Rules are half of what makes the product better than the bank's own categories, and the only way to make a correction stick.

## Starting Point

An imported file is reviewed on `/import` with every record at `?`, and each category is picked by hand. There is no Account page. S-03 (saving sets) is planned but not implemented, and this plan builds on it.

## Desired End State

On `/account`, the user lists, adds and deletes rules. After an import, matching records have their category, and the summary says how many were filled and how many have conflicting rules. Each user's rules are visible only to them.

## Key Decisions Made

| Decision          | Choice                                      | Why                                                         |
| ----------------- | ------------------------------------------- | ----------------------------------------------------------- |
| Order             | After S-03                                  | Reuses its client, JSON pattern and test helper             |
| Managing rules    | Add and delete, no editing                  | Smallest version that meets FR-006                          |
| Long numbers      | Mask the rule like the records              | A complete number still matches, and none is stored in full |
| Rule length       | 2 to 100 characters                         | Allows "BP" and blocks single letters                       |
| Case and accents  | Both ignored                                | The bank writes "Poznan" but also "Inowrocław"              |
| Same text twice   | Refused, naming the existing category       | Such a pair would always conflict                           |
| Conflicting rules | Record stays `?`                            | Set by the PRD                                              |
| Rules can't load  | Import stops; the user picks the file again | Records never appear without rules applied                  |
| Feedback          | Counts in the import summary                | Explains an unexpected `?` at low cost                      |
| When rules run    | Once per import, with freshly loaded rules  | Manual choices are never changed                            |
| Missing category  | The rule is skipped                         | Leaves the effect of renaming to S-06                       |
| Rule limit        | 500 per user                                | Stays below the API's 1,000-row limit                       |

## Scope

**In scope:**

- Rules table with isolation tests
- Matching logic and endpoints to list, add and delete rules
- `/account` page and its dashboard link
- Applying rules on import, with counts and load errors

**Out of scope:**

- Editing rules, or creating them from the review
- AI predictions (S-05) and managing categories (S-06)
- Changing saved sets

## Architecture / Approach

`/account` → `/api/rules` → `categorization_rules`, protected by row-level security. On import, the browser parses the file, fetches the rules, applies them with one pure module and opens the review. The bank file still never leaves the browser.

## Phases at a Glance

| Phase               | What it delivers                         | Key risk                                         |
| ------------------- | ---------------------------------------- | ------------------------------------------------ |
| 1. Database         | Table, policies, isolation test          | A gap in isolation                               |
| 2. Matching and API | Matcher, endpoints, unit and smoke tests | Matching that differs from what the user expects |
| 3. Account Page     | Rule list, add form, delete              | A load error that looks like an empty list       |
| 4. Rules on Import  | Pre-filled records, counts, load errors  | An older import overwriting a newer one          |

**Prerequisites:** S-03 merged; Docker with local Supabase for the tests.
**Estimated effort:** Medium: four phases, each ending with a manual check.

## Open Risks & Assumptions

- If S-03 lands differently from its plan, the shared pieces need checking before phase 2.
- A broad rule such as "karty" matches the bank's own labels. The page warns about it but doesn't prevent it.
- Two numbers of equal length with the same first and last 2 digits match the same rule.
- A rules outage blocks importing until it is over.

## Success Criteria (Summary)

- A rule added on `/account` fills every matching record on the next import.
- Conflicting rules leave `?`, and the summary counts them.
- User B can't see or delete user A's rules.
