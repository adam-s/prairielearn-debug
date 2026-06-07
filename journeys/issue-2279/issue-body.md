### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#2279`](https://github.com/PrairieLearn/PrairieLearn/issues/2279)

**Summary:** When a question's `question.html` uses a `pl-*` element that PrairieLearn does not recognize (neither a core element nor a course element), the renderer silently drops the tag instead of erroring — so a typo or a removed element produces a broken question with no feedback to course staff.

**Affected area:** Question rendering (the Python question processor that replaces `pl-*` elements during the `render` phase).

**Steps to reproduce:**
1. Create a v3 question whose `question.html` contains an unrecognized `pl-*` tag, e.g. `<pl-nonexistent-element></pl-nonexistent-element>`.
2. Open the instructor question preview.
3. The question renders "successfully" — the bogus tag is silently discarded and no Issue is reported.

**PrairieLearn URL (if applicable):** `/pl/course/:id/question/:qid/preview`

**Expected:** Rendering raises an error naming the unrecognized `pl-*` element, surfaced to course staff as a question Issue.

**Actual:** The element is silently returned unchanged; rendering succeeds with no warning.

**Environment:** reproduced on current `master` (base `e21c3f14`) · persona: instructor · question preview.

### Notes

The naive "error on any unrecognized `pl-*`" must not flag legitimate tags. Empirically, the safe discriminator is the **`render` phase only**: `render` (`traverse_and_replace`) processes parents before children, so it only ever reaches a `pl-*` with no handler; the other phases (`prepare`/`parse`/`grade`) use `traverse_and_execute`, which walks every descendant including "child" tags like `pl-answer` that parents (`pl-checkbox`, `pl-multiple-choice`, `pl-drawing`) consume themselves and that are never registered as standalone elements.

Worth flagging for rollout (the issue thread raised this): enabling the check uncovered that **exampleCourse itself** used dead tags (`pl-github-link`, `pl-hide-in-answer-panel`) that previously no-op'd silently — concrete evidence that real courses likely contain similar dead `pl-*` usage.
