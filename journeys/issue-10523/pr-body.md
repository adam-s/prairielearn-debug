# Description

**What this fixes:** the *Change total points* and *Change total percentage score* edit popovers on the instructor assessment instance page now render their trailing `/<max>` and `%` as a properly styled Bootstrap input-group addon instead of an unstyled, detached span.

**Change total points** popover:

| Before | After |
| --- | --- |
| ![points before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-10523/evidence-assets/points-before.jpg) | ![points after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-10523/evidence-assets/points-after.jpg) |
| *`/30` floats at the far right, unstyled and detached from the input* | *`/30` is a grey addon attached to the input (border + padding)* |

**Change total percentage score** popover:

| Before | After |
| --- | --- |
| ![score before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-10523/evidence-assets/score-before.jpg) | ![score after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-10523/evidence-assets/score-after.jpg) |
| *`%` floats at the far right, unstyled and detached* | *`%` is a grey addon attached to the input* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#10523`](https://github.com/PrairieLearn/PrairieLearn/issues/10523)

**Root cause:** both popover forms in `apps/prairielearn/src/pages/instructorAssessmentInstance/instructorAssessmentInstance.html.tsx` (`EditTotalPointsForm` ~L830, `EditTotalScorePercForm` ~L869) use the Bootstrap 4 class `input-group-addon`, which was **removed in Bootstrap 5** (renamed `input-group-text`). The repo is on `bootstrap@^5.3.8`, and `input-group-addon` appeared in only this file with no CSS shim, so the addon got zero styling.

**The change (before → after):**

```diff
-          <span class="input-group-addon">/${resLocals.assessment_instance.max_points}</span>
+          <span class="input-group-text">/${resLocals.assessment_instance.max_points}</span>
...
-          <span class="input-group-addon">%</span>
+          <span class="input-group-text">%</span>
```

**Why this is correct:**
- `input-group-text` is the Bootstrap 5 class for an input-group addon; it is exactly what every other input group in the app uses, including the sibling per-question edit popover `EditQuestionPointsScore.tsx` — the same form with the same `/${max}` and `%` trailing text. These two popovers simply weren't migrated.
- Verified on the rendered popover: the trailing span went from `background: rgba(0,0,0,0)`, `border: 0`, `padding: 0`, `display: block` (broken) to `background: rgb(248,249,250)`, `border: 1px`, `padding-left: 12px`, `display: flex` (the standard addon).

**Regression check (blast radius):**
- **Changed symbol(s):** the trailing `<span>` class in `EditTotalPointsForm` and `EditTotalScorePercForm`. These functions are consumed only as the `data-bs-content` of `#editTotalPointsButton` / `#editTotalScorePercButton` on this one page (no other callers). The class is presentational only — form name/action/inputs and the POST handler are untouched, so submitting still works (covered by the existing blocks 12 & 14 in `instructorAssessment.test.ts`, both green).
- **Unchanged behavior:** the per-question edit popover (`EditQuestionPointsScore`) was already correct and is left untouched.
- **Not touched:** no CSS/SCSS changed — `input-group-text` is stock Bootstrap and theme-aware, so light/dark rendering is handled by Bootstrap itself.
- **Red-team (siblings in the same class):** `grep input-group-addon` over `apps/` + `packages/` returns **zero** after this change — there is no other occurrence to re-create the bug.

**Alternatives considered:**
- Add a CSS shim defining `.input-group-addon` — rejected: it reintroduces a removed BS4 class and diverges from the rest of the app, which uses `input-group-text` everywhere.

> Note on the issue's "test compatibility with both BS4 and BS5": the codebase is now BS5-only (`bootstrap@^5.3.8`), so there is no BS4 path to support. `input-group-text` is the correct class for BS4.4+ and BS5 alike; `input-group-addon` was the old BS3 class.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** open `/pl/course_instance/:id/instructor/assessment_instance/:id` as an instructor, click the pencil next to **Points** (or **Score**); the `/<max>` (or `%`) renders unstyled and detached from the input.

**Regression test added:** `apps/prairielearn/src/tests/instructorAssessment.test.ts` (extends the existing edit-total-points and edit-total-score-perc form blocks): asserts the popover's `data-bs-content` has `.input-group-text` and no `.input-group-addon`. Fails on the base branch (2 failed), passes with this change (186/186 in the file).

**Neighbors:** the rest of `instructorAssessment.test.ts` stays green.

**Manual verification:** the before/after screenshots above (instructor persona, both popovers).
