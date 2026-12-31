# Review follow-ups

- **F3, for the `/import` restyle (done in `import-design-system`, phase 1: the `--input-edge` token, about 3.2:1 on white)**: give fields a visible edge again. `Input`, `Select` and `Textarea` use `border-transparent` with a faint fill, about 1.22:1 in the dark edit dialog; aim for 3:1.
- **F1, for further UI work**: widen the `lint-staged` glob to `src/components/dashboard/**/*.{astro,tsx}`. The stricter `scripts/check-ui-literals.mjs` patterns were done in `auth-design-system` (review F2).
