---
change_id: import-design-system
title: Restyle the import page on shared design tokens (light theme)
status: archived
created: 2026-12-30
updated: 2026-12-31
archived_at: 2026-12-31T13:38:29Z
---

## Notes

Restyle one view, src/pages/import.astro with its island in src/components/import/, in the light theme like the dashboard. Token source: src/styles/global.css, preset b27GcrRo already applied, do not apply it again. Contract variant: existing design system, components in src/components/ui; extend them, no second palette. Out of scope: Banner.astro, import logic in src/lib/import/
