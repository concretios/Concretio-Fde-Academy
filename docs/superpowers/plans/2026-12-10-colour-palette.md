# Colour palette plan (Color Curator)

**Goal:** give the user two or three well-argued palette options for the Academy UI, each already mapped to the app's existing CSS tokens and checked for contrast, so the user can pick one. Nothing is applied until they pick.

**Why:** the user said the UI "feels dull and not polished" and wanted a Concretio-matching, catchy light theme. Round one gave us a blue accent (#2563eb), navy sidebar and amber for warnings only. This pass asks whether a better palette exists, using the Color Curator method (browse Coolors, extract hex, map to roles, check contrast).

## Constraints (from the user and the codebase)
- The app has no Tailwind. Tokens are CSS variables in `src/styles.css` (`:root` light and `:root[data-theme='dark']`). Output maps to those names, not to a Tailwind config.
- Concretio brand colours stay recognisable: navy `#0f172a`, brand blue `#1b8be0` (the logo balloon). Sidebar stays navy in both themes.
- Yellow/amber is for the warning status only (user ruling). Status colours (ok, bad, warn, info) keep their meaning.
- Contrast: text 4.5:1, large text 3:1, interactive parts and focus rings 3:1, both themes. `npm run test:contrast` (scripts/check-contrast.ts) must pass for any option that is proposed.
- No new features, no layout changes. Colour only.
- 60-30-10: about 60% page and surface neutrals, 30% navy and secondary tints, 10% accent.

## Steps
1. **Inventory (read only).** List every colour token in `src/styles.css` and where each is used by role (page bg, surface, border, text, accent, link, status chips, hero band, sidebar, chart bars, progress gradient, code block). Output: a role table (token, light value, dark value).
2. **Gather candidates.**
   - Try Coolors (`https://coolors.co/palettes/trending`) with a standalone Playwright script (not the shared Playwright MCP browser, it is in use). If Coolors blocks the script or needs a login, skip it and say so.
   - Otherwise use curated fallbacks by mood. Target moods for this product: "Cool & Professional" (blues and slate), "Clean & Minimal" (one accent), "Warm & Inviting" (blue with a warm neutral page).
   - Keep the shortlist to 3 palettes of 5 colours, each with its source (Coolors URL or "curated").
3. **Map each palette to roles.** Primary (actions, links, selection), secondary, accent pop (used sparingly), page background, surface, border, text primary/secondary/muted, plus the hero band gradient and chart/progress colours. Fill both light and dark values. Reuse the existing status colours unless a palette clashes with them.
4. **Verify contrast.** Compute every text-on-background and UI-on-background pair for each option and both themes (reuse the pair list in scripts/check-contrast.ts as the source of truth). Reject or adjust any option that fails. Report the ratios.
5. **Preview.** Write one local static file `docs/design/palette-options.html` (no external requests) that shows each option side by side: swatches with hex, a mock card, primary and secondary button, a link in text, a status chip row, the navy sidebar strip and the hero band, in light and dark. Take a Playwright screenshot of it at 1440 wide.
6. **Write the proposal** `docs/design/palette-options.md` in the Color Curator output format: per option a Colors table (Role, Hex, Preview, Usage), a CSS Variables block with the exact token names from `src/styles.css` for light and dark, the contrast table, a one-paragraph rationale, and a recommended option with the reason. Include the cost of change: which tokens change, and a guess at how many places use hard-coded colours outside tokens (grep for hex values in `src/**/*.css` and `src/**/*.tsx`).
7. **Stop.** Do not edit `src/`. The user picks an option (or says "none"). Applying it is a separate task: change token values only, run all gates, screenshot before and after.

## Out of scope
- Applying any palette, changing component CSS, changing the logo or brand assets.
- Phone widths.

## Done when
`docs/design/palette-options.md` and `docs/design/palette-options.html` exist, every proposed option passes contrast in both themes, and the report names a recommendation.
