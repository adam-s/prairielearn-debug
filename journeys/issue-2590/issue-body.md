### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#2590`](https://github.com/PrairieLearn/PrairieLearn/issues/2590)

**Summary:** The auto-generated help text under a default `pl-checkbox` element reads "Select all possible options that apply.", which implies an empty submission is acceptable — but the element always requires at least one selected option, so the help text misdescribes the validation rule.

**Affected area:** question / variant rendering — `pl-checkbox` element help text (the gray `<small class="form-text text-muted">` line shown under the options).

**Steps to reproduce:**
1. Open the exampleCourse question `element/checkbox` (Part 1, `group_ans_original` — a default `pl-checkbox` with no `min-select`/`max-select`/`detailed-help-text`).
2. Read the help text under the options: "Select all possible options that apply."
3. Submit with no boxes checked.

**PrairieLearn URL (if applicable):** `/pl/course/:id/question/:qid/preview` (exampleCourse `element/checkbox`).

**Expected:** the help text states the rule the element enforces — at least one option must be selected.

**Actual:** the help text says "Select all possible options that apply." (silent about the minimum). A student who believes none apply submits zero and is rejected with the format error "You must select at least one option." The visible text also contradicts the grading popover, which already says "at least 1 option".

**Environment:** reproduced on a worktree based on upstream `master` (`e21c3f14`) · persona: instructor (question preview) · Chromium via the harness.

**Note (open upstream PR #15042):** there is an open upstream PR, [#15042](https://github.com/PrairieLearn/PrairieLearn/pull/15042), that adds an `allow-blank` option to `pl-checkbox`. It makes the help text accurate only when an author opts into `allow-blank`; for a **default** checkbox it still renders "Select all possible options that apply.". This proposal is the minimal correctness fix for the default case as the issue was literally filed; see the PR's "Comparison with open PR #15042" section.
