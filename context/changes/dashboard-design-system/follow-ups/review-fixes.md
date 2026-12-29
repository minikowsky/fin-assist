# Review follow-ups

- **F3, for the `/import` restyle**: give fields a visible edge again. `Input`, `Select` and `Textarea` use `border-transparent` with a faint fill, about 1.22:1 in the dark edit dialog; aim for 3:1.
- **F1, for further UI work**: make `scripts/check-ui-literals.mjs` stricter. It misses `border-t-white/10`, `accent-purple-600`, `ring-offset-purple-500`, `placeholder-white/40`, `bg-[red]` and `w-[50%]`, and wrongly flags `href="#add"`. Widen the `lint-staged` glob to `src/components/dashboard/**/*.{astro,tsx}`.
