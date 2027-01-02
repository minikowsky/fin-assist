---
change_id: first-saved-expense-set
title: Save a reviewed import as a named expense set
status: plan_reviewed
created: 2026-12-31
updated: 2027-01-02
archived_at: null
---

## Notes

Remember of the four questions above as the scope

The four questions (roadmap S-03, issue #4):

1. **All-or-nothing save:** how are a set and its records saved together or not at all? `supabase-js` has no multi-request transactions, so: a Postgres function, or records stored as JSON in the set's row? The choice also shapes S-07, S-08 and S-09.
2. **Worker CPU limit:** can the Worker validate and save a realistic month of records on Workers Free (10 ms CPU)?
3. **Isolation for child records:** do records carry their own `user_id`, or get access through the parent set? The choice must fit the catalog guard and the pgTAP template.
4. **Exactness:** which server validation and database constraints protect the data without rejecting or altering a valid reviewed record?
