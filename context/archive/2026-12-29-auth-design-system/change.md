---
change_id: auth-design-system
title: Restyle the auth pages on shared design tokens (light theme)
status: archived
created: 2026-12-29
updated: 2026-12-31
archived_at: 2026-12-31T13:38:29Z
---

## Notes

Restyle the auth pages (signin, signup, confirm, confirm-email) as one view, in the light theme like the dashboard. Token source: src/styles/global.css, preset b27GcrRo already applied, do not apply it again. Out of scope: restyling import page

Contract variant: existing design system. Tokens live in src/styles/global.css (`:root` / `.dark`, published by `@theme inline`), components in src/components/ui (Button, Card, Input and Label are already installed). Extend them, no second palette.
