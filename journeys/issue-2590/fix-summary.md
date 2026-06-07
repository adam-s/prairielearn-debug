# Fix summary — issue-2590: inaccurate help text under default pl-checkbox

**Upstream issue:** https://github.com/PrairieLearn/PrairieLearn/issues/2590
**Open upstream PR (DOUBLE-UP, solved blind):** #15042
**Worktree branch:** `issue-2590` (base `e21c3f14`) · commit `85db15b76`

## Root cause (one sentence)
In `apps/prairielearn/elements/pl-checkbox/pl-checkbox.py`, the default-config branch
of `render()`'s help text (the `else` at line ~587) hardcoded
`"Select all possible options that apply."`, which omits the minimum-selection rule
that `parse()` always enforces (`MIN_SELECT_DEFAULT = 1` -> rejects an empty submission
with "You must select at least one option."), so the visible text contradicted both the
grading popover (already "at least 1 option") and the validation.

## The fix (smallest sufficient)
Only the default (no-constraint) help-text branch changed:

```python
# before
helptext = f'...Select all possible options that apply.{number_correct_text}...'
# after
helptext = f'...Select all options that apply. You must select at least one option.{number_correct_text}...'
```

The added sentence is verbatim the format error `parse()` raises, so what students read
matches what the element accepts. The constrained branches (at least / at most / between
/ exactly) already described their bounds correctly and are untouched.

## Empirical evidence
- **Slice (host), `slices/exhaustive.py`:** enumerated every (min,max,num_display) the
  element can produce and compared what the help text CLAIMS vs what `parse()` ENFORCES.
  The ONLY inaccuracy across the whole space was the min=1 default case ("all that apply"
  hides the >=1 rule). All constrained branches were accurate.
- **Live render (BEFORE):** exampleCourse `element/checkbox` Part 1 (default checkbox)
  rendered `<small class="form-text text-muted">Select all possible options that apply.`
  while the popover said "at least 1 option" — contradiction confirmed in server HTML.
  Screenshot: `screenshots-before/02-helptext-closeup.jpg`.
- **Live render (AFTER):** same question renders
  "Select all options that apply. You must select at least one option." — and the
  constrained "Select between 2 and 4 options." (Part 2) is unchanged.
  Screenshot: `screenshots-after-fix/02-helptext-closeup.jpg`.
- **Red-team (host), `slices/redteam_after.py`:** re-ran the exhaustive space against the
  fixed branch — 0 inaccurate config-instances, and 0 cases where the new sentence leaked
  into a constrained branch. show-number-correct composes correctly.

## Regression test (red -> green)
`apps/prairielearn/elements/pl-checkbox/test_checkbox.py` (new):
- `test_default_help_text_states_minimum`, `test_default_help_text_with_show_number_correct`
  — call real `prepare()` + `render(panel="question")` and assert the default help text no
  longer says "all possible options that apply" and now states the minimum.
- `test_constrained_help_text_unchanged` (parametrized: min-select, max-select, both, ==)
  — guards that the already-accurate constrained text keeps its exact wording and does NOT
  pick up the new sentence.
- Proven RED on the unfixed code via in-place toggle (revert the one line -> the 2 default
  tests fail; restore -> all pass). GREEN with the fix: **50 passed** (43 pre-existing + 7 new).

## Neighbor triage
- `executor.test.ts` (renders pl-checkbox via `prepare`): asserts only that
  `data.params.ans`/`correct_answers.ans` are defined — does NOT assert rendered help text;
  the `render` change can't affect it. (It is an executor-smoke test, excluded from the
  standard vitest run.)
- `exampleCourseQuestions.test.ts`: auto-tests example questions for zero errors/warnings and
  correct topics — exercises the `test()` element path (untouched) and checks for errors, not
  exact strings. (docker-smoke-tests mode.)
- No e2e/snapshot test asserts the old string. The only other occurrence is an illustrative
  rendered-HTML example in `images/executor/README.md` (not a test; its popover text already
  matches the fix's wording).
- No DB query touched -> no query-performance audit needed.

## DOUBLE-UP verdict vs open PR #15042 ("Add `allow-blank` option for `pl-checkbox`")
Fetched only AFTER this fix was built + verified.

**Their approach:** implements the *feature* the maintainer (reteps) requested in the issue
thread — a new `allow-blank` attribute (default false). When `allow-blank="true"`, blank
submissions are accepted, `min-select` is ignored for a blank, coverage partial-credit
returns 0% on blank, help text gains "(you may also skip this question by leaving it blank)",
and docs are updated. 224/-71 across 4 files. It also unifies the help-text branches and adds
singular/plural polish.

**Crucial overlap finding:** for a **default `<pl-checkbox>` with no `allow-blank`**, #15042's
`generate_insert_text` else-branch still yields `" all possible options that apply."` ->
rendered "Select all possible options that apply." So **#15042 does NOT fix the literal
inaccuracy reported in 2020 for the default case** — it only makes the text honest once an
author opts into the new `allow-blank` feature. (Its test `expected=" all possible options
that apply (you may also skip...)"` is for the allow-blank=true case.)

**Verdict (honest):**
- *Completeness / maintainer-intent:* **theirs wins.** It delivers the requested `allow-blank`
  capability + partial-credit-coverage edge handling + docs — a feature, not just a string.
- *The specific reported defect (default text implies zero is OK):* **mine fixes it directly,
  for every default checkbox, with no opt-in;** theirs leaves it in place for default config.
- *Scope / blast radius:* **mine is far smaller** (1 string + tests; no new attribute, no
  grading-math change, no template/submission changes) and lower-risk.
- *Test quality:* both add element tests; theirs covers the new feature broadly, mine pins the
  default-vs-constrained help-text accuracy and proves red->green.

**Best outcome:** they are **complementary**. #15042's feature should land; it should *also*
adopt the honest default-case wording from this fix (or merge them), so a plain checkbox
states the min-1 rule even without `allow-blank`. This fix is the minimal correctness patch
for the issue as literally filed; #15042 is the feature the maintainer asked for on top.

GENERALIZED reflection: see end of journey.
