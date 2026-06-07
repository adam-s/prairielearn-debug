# issue-14766: Formula Editor (`pl-symbolic-input`) selection/contains-highlight BG goes black in dark mode

Source: https://github.com/PrairieLearn/PrairieLearn/issues/14766 (label: element)

## Problem
With the formula editor (`formula-editor="true"`), when the OS/browser is in dark
mode (`prefers-color-scheme: dark`), moving the cursor into a sub-field (a frac
hole, a parenthesised group, etc.) turns that field's "contains-highlight"
background dark grey/black — illegible against the dark text, even though PL forces
a light theme for the rest of the page.

## Reproduce
1. Browser in dark mode (`prefers-color-scheme: dark`).
2. A question with `<pl-symbolic-input formula-editor="true" …>` (exampleCourse
   `element/symbolicInput` has several).
3. Focus the math-field and create a structured fragment with a hole (type `1/2`,
   or `(`); the field containing the cursor gets a dark background.

## Expected vs Actual
- Expected: the contains-highlight stays light/legible (PL is a light-theme app).
- Actual: dark background on the cursor's field → text unreadable.

## Root-cause hypothesis
mathlive's `<math-field>` ships its own `@media (prefers-color-scheme: dark)` rules
that set `--contains-highlight-background-color` (and related selection vars) to a
dark value. PL forces light mode for its UI but does NOT override these mathlive
dark-mode variables, so the math-field follows the *system* preference instead of
PL's light theme. Upstream tracks the root cause (mathlive#2999); the PL-side fix
is to override the specific variable(s) with `!important` so the light value wins
regardless of system preference (a contributor proposed exactly this in the issue).

Ring-0 suspect file:
- `apps/prairielearn/elements/pl-symbolic-input/pl-symbolic-input.css` (already
  overrides many math-field vars on `body`; add the dark-mode-defeating override).

## Plan / proof (pixel + measured)
- Render the formula editor in **dark mode** (Playwright `colorScheme: 'dark'`).
- MEASURE the computed `--contains-highlight-background-color` on the math-field:
  dark on base → light with the fix.
- Screenshot a created fraction/hole: dark box (before) → light box (after).
- Suite: symbolic-input element tests + exampleCourse render/a11y; no new failures.
