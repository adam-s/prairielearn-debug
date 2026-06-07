# Description

**What this fixes:** A default `pl-checkbox` told students "Select all possible options that apply." — implying an empty submission is fine — even though the element always requires at least one selected option. The help text now states that minimum, so what students read matches what the element accepts.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-2590/evidence-assets/2590-before-helptext.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-2590/evidence-assets/2590-after-helptext.jpg) |
| *Default checkbox: "Select all possible options that apply." — no hint that 1+ is required; contradicts the popover and the format error.* | *Now: "Select all options that apply. You must select at least one option." — matches the validation. Constrained examples (e.g. "Select between 2 and 4 options.") are unchanged.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#2590`](https://github.com/PrairieLearn/PrairieLearn/issues/2590)

**Root cause:** In `apps/prairielearn/elements/pl-checkbox/pl-checkbox.py`, the default-config branch of `render()`'s help text (the `else` around line 587) hardcoded "Select all possible options that apply.". That omits the minimum-selection rule `parse()` always enforces (`MIN_SELECT_DEFAULT = 1`; a blank submission is rejected with "You must select at least one option."). The grading popover already said "at least 1 option", so the visible line contradicted both the popover and the validation.

**The change (before → after):**

```python
# before — default branch hides the enforced minimum
helptext = f'<small class="form-text text-muted">Select all possible options that apply.{number_correct_text}</small>'

# after — state the minimum in the same words parse() uses
helptext = f'<small class="form-text text-muted">Select all options that apply. You must select at least one option.{number_correct_text}</small>'
```

**Why this is correct:**
- `parse()` enforces `min_options_to_select <= len(submitted)` with `min_options_to_select` defaulting to `MIN_SELECT_DEFAULT = 1`, so a blank submission is always rejected. The added sentence is verbatim the format error `parse()` raises, so the help text and the error a student hits are word-for-word consistent.
- It aligns the visible line with the grading popover, which already stated "at least 1 option" for this case.

**Regression check (blast radius):**
- **Changed symbol(s):** the help-text string in the default (no-constraint) branch of `render()` only. The function's callers are unchanged; `generate_insert_text`, `parse`, `grade`, and `test` are untouched.
- **Unchanged behavior:** the constrained branches (`min-select` → "at least N", `max-select` → "at most N", both → "between N and M", `min==max` → "exactly N") already described their bounds accurately and are byte-for-byte unchanged — covered by the new `test_constrained_help_text_unchanged` (all green), which also asserts the new sentence does **not** leak into them.
- **Not touched:** grading math, partial-credit, submission/answer panels, the `min/max-select` and `detailed-help-text` logic. The only other occurrence of the old string is an illustrative rendered-HTML sample in `images/executor/README.md` (not a test; its popover text already matches this wording).
- **Red-team (siblings in the same class):** exhaustively re-checked every (min, max, num_display) combination the element can produce against what `parse()` enforces — 0 inaccuracies after the fix, and `show-number-correct` composes correctly ("… at least one option. There are exactly N correct options …").

**Alternatives considered:**
- Replace the default line with the generic `"Select at least 1 option."` (the popover's wording) — rejected: it drops the genuinely useful "all that apply" guidance for the default all-or-nothing grading.
- Implement an `allow-blank` attribute so blanks can be permitted — that is the larger feature in open PR #15042 (see below); this PR is the minimal correctness fix for the issue as filed.

## Comparison with open PR #15042

There is an open upstream PR, [#15042 "Add `allow-blank` option for `pl-checkbox`"](https://github.com/PrairieLearn/PrairieLearn/pull/15042), that also references this issue. I solved this blind and compared after.

- **#15042 (feature):** adds an `allow-blank` attribute (default false). When `allow-blank="true"`, blank submissions are accepted, `min-select` is skipped for a blank, coverage partial-credit returns 0% on a blank, the help text gains "(you may also skip this question by leaving it blank)", and docs are updated. It implements what the maintainer asked for in the issue thread.
- **This PR (correctness):** one help-text string + tests; no new attribute, no grading-math or template change.

**Honest verdict:**
- **Completeness / maintainer intent — #15042 wins:** it delivers the requested `allow-blank` capability plus the coverage edge case and docs.
- **The specific reported defect — this PR fixes it directly:** for a **default** `pl-checkbox` (no `allow-blank`), #15042's help text still renders "Select all possible options that apply.", so the original 2020 inaccuracy persists for the default case; this PR fixes it for every default checkbox with no opt-in.
- **Scope / risk — this PR is much smaller and lower-risk.**

They are **complementary**: #15042's feature should land, and it should also adopt the honest default-case wording here (or merge it), so a plain checkbox states the min-1 rule even without `allow-blank`.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** open exampleCourse `element/checkbox` Part 1 (a default `pl-checkbox`); the help text reads "Select all possible options that apply." while submitting empty is rejected with "You must select at least one option." (server-rendered HTML and the before screenshot above).

**Regression test added:** `apps/prairielearn/elements/pl-checkbox/test_checkbox.py` — `test_default_help_text_states_minimum` and `test_default_help_text_with_show_number_correct` call real `prepare()` + `render()` and assert the default help text now states the minimum; `test_constrained_help_text_unchanged` guards the constrained wording. Fails on the base branch (the default tests are red), passes with this change. Run: `uv run pytest apps/prairielearn/elements/pl-checkbox/test_checkbox.py`.

**Neighbors:** the full `test_checkbox.py` passes (50 tests). `executor.test.ts` asserts only `prepare()` output (not help text) and `exampleCourseQuestions.test.ts` checks example questions render without errors — neither asserts the changed string.

**Manual verification:** instructor → `/pl/course/:id/question/:qid/preview` for `element/checkbox` — Part 1 now shows the corrected text; Part 2 ("Select between 2 and 4 options.") is unchanged (before/after screenshots above).
