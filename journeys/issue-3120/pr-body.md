# Description

**What this fixes:** Re-submitting an answer identical to the one just graded no longer consumes an attempt — it is rejected as "invalid, not gradable", just like a blank answer.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-3120/evidence-assets/before-second-grade.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-3120/evidence-assets/after-second-grade.jpg) |
| *Grading the same wrong answer twice counts as a second attempt — the question goes "complete", "cannot be answered again", and the remaining attempt is gone.* | *The identical re-submission shows "invalid, not gradable"; it is still the "Last attempt" with the point value preserved.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#3120`](https://github.com/PrairieLearn/PrairieLearn/issues/3120)
closes #22

**Root cause:** `saveSubmission()` in `apps/prairielearn/src/lib/grading.ts` never compared a new submission to the previous one. Blank/unparseable answers are already marked `gradable = false` (status `'invalid'`) so they don't consume an attempt, but an answer identical to the previously graded one was treated as a fresh, gradable attempt — and on an exam each graded submission advances `number_attempts`, consuming an entry from `points_list`.

**The change (before → after):**

```ts
// before — every parsed submission is gradable, so an identical re-grade
// consumes another attempt:
return await insertSubmission({
  ...submission,
  ...data,
  gradable: !!data.gradable && !hasFatalIssue,
  broken: hasFatalIssue,
});

// after — if the answer matches the most recent *graded* submission, mark it
// not gradable (like a blank answer), so it does not consume an attempt:
let gradable = !!data.gradable && !hasFatalIssue;
let format_errors = data.format_errors;
if (gradable) {
  const previousSubmission = await sqldb.queryOptionalRow(
    sql.select_last_submission_of_variant,
    { variant_id: submission.variant_id },
    SubmissionSchema,
  );
  const previousWasGraded =
    previousSubmission != null &&
    (previousSubmission.score != null || previousSubmission.grading_requested_at != null);
  if (previousWasGraded && !previousSubmission.broken &&
      isEqual(data.submitted_answer, previousSubmission.submitted_answer)) {
    gradable = false;
    format_errors = { ...format_errors, __submission: ['This answer is the same as your previous submission, so it was not graded.'] };
  }
}
return await insertSubmission({ ...submission, ...data, format_errors, gradable, broken: hasFatalIssue });
```

**Why this is correct:**
- It reuses PL's existing "not gradable" path (`gradable = false` → status `'invalid'`), which already exists precisely so a non-answer does not consume an attempt — exactly the behavior the issue asks for.
- Comparison is gated on the previous submission being **graded** (`score != null || grading_requested_at != null`), so the ordinary "Save, then Save & Grade the same answer" workflow still grades.

**Regression check (blast radius):**
- **Changed symbol:** `saveSubmission` (`apps/prairielearn/src/lib/grading.ts`), called by `saveAndGradeSubmission` and the question POST handlers. Only the `gradable`/`format_errors` of the inserted submission can change, and only for an answer that deep-equals the last graded one.
- **Unchanged behavior:** a *distinct* answer (even one scoring the same or lower) still grades and consumes an attempt; a previously *saved* (not graded) identical answer still grades; homework re-grades on a freshly generated variant are compared per-variant, so they are not affected. Covered by `exam.test.ts`, `homework.test.ts`, `zoneGradingExam.test.ts`, `zoneGradingHomework.test.ts` — all green.
- **Not touched:** the points math in `question-points.ts`; the fix prevents the extra attempt upstream rather than special-casing the points computation.
- **Red-team (siblings):** save→grade same answer (grades), grade→grade distinct answers (both count), grade→grade same answer (second rejected), homework new-variant re-grades (count) — none re-create the penalty or block a legitimate grade.

**Alternatives considered:**
- Skip the attempt increment in the exam points computation instead — rejected: it would leave a graded-but-unscored duplicate submission and two notions of "attempt", and would not give the "invalid, not gradable" feedback the issue requests.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** start an exam, grade a wrong answer, then grade the same answer again — `number_attempts` advances from 1 to 2 and `points_list` shrinks (the next attempt is worth less).

**Regression test added:** `apps/prairielearn/src/tests/duplicateSubmission.test.ts` — drives exam1 / partialCredit3 (autoPoints `[13,13,8,0.5,0.1]`) through the real save+grade flow; fails on the base branch (`number_attempts` 1 → 2), passes with this change (stays 1; a distinct wrong answer still consumes the next attempt).

**Neighbors:** `exam.test.ts`, `homework.test.ts`, `zoneGradingExam.test.ts`, `zoneGradingHomework.test.ts` updated where they previously relied on an identical re-grade counting, and all pass.

**Manual verification:** as a student, in exampleCourse "Exam 0", grade `c = -9999` twice — the second submission shows "invalid, not gradable" and the attempt is preserved (see before/after above).
