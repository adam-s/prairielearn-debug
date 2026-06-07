# Appears resolved on master: Discrimination plots do not number correctly with ungraded questions

### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#2422`](https://github.com/PrairieLearn/PrairieLearn/issues/2422)

**Summary:** The "Difficulty vs discrimination" scatter on the instructor assessment statistics page no longer mis-numbers questions when some are ungraded — this is a **close-suggestion** backed by an empirical repro of the old bug and proof the current `master` is correct.

**Affected area:** Course instance → Instructor → Assessment → Statistics → "Difficulty vs discrimination" scatter plot.

**Original report:** When some manually-graded questions were ungraded at stats-compute time, the plot numbered its points `1..num_graded` instead of by each question's real number — "what should be 3 is 2 because the actual 2 doesn't have a grade yet, then 5 became 3".

## Verdict: already fixed (and why this is safe to close)

The reporting predates the fix. The bug originated in the 2016 disc plot (`80881af1`), whose `question_stats` query joined through `instance_questions` — so it only emitted rows for **graded** questions and renumbered them sequentially. It was fixed by **#2092 (`ecdd90eb`, 2020-02-26)** — about two months **before** this issue was filed (the reporter was on an older release). That change switched the plot's labels to `admin_assessment_question_number(aq.id)` over the full `questions` set (all questions, no graded filter).

Current `master` keeps this in `apps/prairielearn/src/pages/instructorAssessmentStatistics/instructorAssessmentStatistics.html.tsx`:

```tsx
<div
  id="difficultyDiscriminationScatter"
  className="js-scatter"
  data-xdata={JSON.stringify(rows.map((q) => q.mean_question_score))}
  data-ydata={JSON.stringify(rows.map((q) => q.discrimination))}
  data-options={JSON.stringify({
    // ...
    labels: rows.map((q) => q.assessment_question_number),
  })}
/>
```

`rows` come from the `questions` SQL `BLOCK`, which returns **every** question (`WHERE aq.deleted_at IS NULL AND q.deleted_at IS NULL`, no grading filter) with its real `admin_assessment_question_number(aq.id)`.

## Empirical proof

Seed: an Exam with 5 questions; **1, 3, 5 graded** (have stats), **2, 4 ungraded** (NULL stats).

**Before — the old mechanism reproduced** (in a worktree, label source toggled back to a `row_number()` over a graded-only filtered set). The 3 graded questions are renumbered `1, 2, 3` — real question 3 → "2", real question 5 → "3", exactly as reported (`#difficultyDiscriminationScatter` `data-options.labels = ["1","2","3"]`):

![Before: discrimination plot renumbers graded questions 1,2,3](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-2422/evidence-assets/01-disc-plot-broken.jpg)

**After — current `master`.** Same data; the scatter's `data-options.labels = ["1","2","3","4","5"]` and `data-xdata = [55,null,65,null,75]`. Each plotted point keeps its real number (1, 3, 5); ungraded questions are simply not plotted but do not shift the numbering:

![After: discrimination plot keeps real question numbers](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-2422/evidence-assets/01-disc-plot-master.jpg)

## Behavior test (red ↔ green)

A regression test seeds the graded/ungraded mix, GETs the statistics page, and asserts the scatter labels are `["1","2","3","4","5"]`:

- **Green on current `master`.**
- **Red under an in-place toggle** that recreates the old graded-only + renumber mechanism: `AssertionError: expected [ '1', '2', '3' ] to deeply equal [ '1', '2', '3', '4', '5' ]`.

```ts
// apps/prairielearn/src/tests/instructorAssessmentStatisticsDiscrimination.test.ts
const optionsAttr = $('#difficultyDiscriminationScatter').attr('data-options');
const labels = JSON.parse(optionsAttr).labels as string[];
assert.deepEqual(labels, ['1', '2', '3', '4', '5']);
```

Red-team (the `master` query, sibling inputs): all-graded → `1,2,3,4,5`; all-ungraded → `1,2,3,4,5`; reordered with a deleted middle question → `1,2,4,5` (real numbers preserved, gap shown). Numbering is independent of grading status throughout.

**Environment:** reproduced on upstream `master` (`e21c3f14`), persona instructor, Chromium.

**Suggested resolution:** close as fixed by #2092. Happy to attach the regression test as a PR if it would be useful as a guard against regressions.

---
*Filed as a close-suggestion on a fork; the upstream issue is referenced by link only.*
