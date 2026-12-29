---
change_id: dashboard-design-system
title: Restyle the dashboard on shared design tokens (shadcn preset, light theme)
status: impl_reviewed
created: 2026-12-28
updated: 2026-12-29
archived_at: null
---

## Notes

Restyle one view, src/pages/dashboard.astro, in the light theme. Token source: src/styles/global.css with shadcn preset b27GcrRo (rhea, neutral, Inter). Import and auth pages are separate changes; the saved-set list is S-03

Contract variant: named preset on top of a token file no view reads. Tokens live in src/styles/global.css (`:root` / `.dark`, published by `@theme inline`), components in src/components/ui.
