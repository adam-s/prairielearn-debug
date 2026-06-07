### Summary

With the formula editor (`pl-symbolic-input formula-editor="true"`), on an OS set
to dark mode the "contains-highlight" — the shaded box MathLive draws around the
field that holds the cursor (a fraction hole, a parenthesised group, etc.) — turns
dark grey while the math text stays dark. The result is illegible, even though
PrairieLearn forces a light theme for the rest of the page.

Tracks the upstream report:
[`PrairieLearn/PrairieLearn#14766`](https://github.com/PrairieLearn/PrairieLearn/issues/14766)
(label: element). The root cause is in MathLive
([arnog/mathlive#2999](https://github.com/arnog/mathlive/issues/2999)); this is the
PrairieLearn-side workaround a contributor suggested in the issue.

### Steps to reproduce

1. Browser/OS in dark mode (`prefers-color-scheme: dark`).
2. A question with `<pl-symbolic-input formula-editor="true" …>` (exampleCourse
   `element/symbolicInput` has several).
3. Focus the math-field and create a structured fragment with a hole (type `1/2`).
4. The field containing the cursor gets a dark grey background.

### Root cause

MathLive renders inside a **shadow DOM** and ships its own
`@media (prefers-color-scheme: dark)` rules that set
`--contains-highlight-background-color` to a dark value on `:host`. PrairieLearn
forces a light UI but doesn't override that MathLive variable, so the math-field
follows the *system* preference. CSS custom properties pierce the shadow boundary,
so overriding the variable from PrairieLearn's element CSS (with `!important`, to
beat the `:host` rule) restores the light value.

Measured (instructor preview, headless Chromium, `colorScheme: 'dark'`):

| | `.ML__contains-highlight` background |
| --- | --- |
| dark mode (bug) | `rgb(82, 86, 91)` |
| light mode | `rgb(237, 242, 247)` |

### Fix

Override `--contains-highlight-background-color` back to the light value
(`#edf2f7`) inside `@media (prefers-color-scheme: dark)` in
`pl-symbolic-input.css`. See the linked PR for the before/after.
