# Fix summary — issue 14528

**Upstream:** https://github.com/PrairieLearn/PrairieLearn/issues/14528 (OPEN, no PR)

## Problem (plain language)
In Manual Grading, the assessment-question table's "Tag for grading -> Assign to: <grader>" action
lets an instructor assign selected submissions to a grader. When a submission has already been
graded, assigning it to a grader did NOT mark it as requiring manual grading — so it never appeared
in the grading queue/counts and the assigned grader was never prompted to grade it. The equivalent
action on the single instance-question page does mark it as requiring grading.

## Root cause
`setAssignedGraderMutation` in
`apps/prairielearn/src/trpc/assessmentQuestion/manual-grading.ts` called `updateInstanceQuestions`
with `update_requires_manual_grading: false`, so the shared UPDATE
(`assessmentQuestion/queries.sql` BLOCK `update_instance_questions`) never wrote
`requires_manual_grading`. The flag kept whatever value it had — `false` for an already-graded
submission. The instance-question page (`instanceQuestion.ts` reassign action) instead sets
`requires_manual_grading = (actionPrompt !== 'graded')`, i.e. `true` when assigning to a real grader;
the bulk path had diverged.

## What changed and why
Only the arguments passed by `setAssignedGraderMutation` changed — when assigning to a real grader
(`assigned_grader !== null`) it now sets `requires_manual_grading = true`; unassigning
(`assigned_grader === null`) leaves the flag untouched (the dedicated "Tag as required grading" /
"Tag as graded" actions own that flag). No SQL changed — the UPDATE statement already supports the
conditional write via `$update_requires_manual_grading`.

```ts
// before
update_requires_manual_grading: false,
requires_manual_grading: null,
// after
update_requires_manual_grading: assigned_grader !== null,
requires_manual_grading: assigned_grader !== null ? true : null,
```

This mirrors the instance-question page (single source of intent) and matches the reporter's
expectation: assigning a submission to a grader means it needs grading.

## Evidence
- **Regression test (PL idiom, `manualGrading.test.ts`)** — new describe block
  "Assigning a grader to an already-graded submission (issue 14528)": grade the submission, assert
  `requires_manual_grading = false` (precondition), assign a grader, assert it flips to `true` and is
  counted; plus a sibling assertion that unassigning leaves the flag unchanged.
  - BASE (test only, no fix): 3 failed / 151 passed — bug reproduced.
  - WITH FIX: 154 passed — fixed, no neighbor regressions.
- **Neighbor:** `manualGradingExport.test.ts` 3/3 pass with the fix.
- **Rendered before/after (assessment-question manual grading table):** assigning a graded
  submission to "Grader Staff":
  - before fix -> "Grading status" stays **Graded** (bug)
  - after fix  -> "Grading status" becomes **Requires grading** (fixed)
  Screenshots: `/tmp/prairielearn-debug/issue-14528/screenshots/`.

## Red-team (siblings in the same class)
- **Assign to a real grader (graded submission):** now requires grading. ✔ (the fix)
- **Unassign ("Remove grader assignment", `assigned_grader = null`):** flag unchanged. ✔ (asserted)
- **"Tag as required grading" / "Tag as graded" (`setRequiresManualGrading`):** untouched by the fix —
  separate mutation, still owns the flag explicitly. ✔
- **Assign a submission that already required grading:** stays requiring grading (idempotent). ✔
- **Bulk assign (multiple `instance_question_ids`):** same UPDATE over `= ANY($ids)`; all rows flip. ✔

## SQL performance audit
N/A — no SQL changed. The `update_instance_questions` UPDATE is byte-for-byte identical; only the
boolean argument value changed (`$update_requires_manual_grading` constant `false` -> computed).
Same statement, same params shape, same WHERE — no query-plan impact.

## Files changed
- `apps/prairielearn/src/trpc/assessmentQuestion/manual-grading.ts` (fix, 2 lines)
- `apps/prairielearn/src/tests/manualGrading.test.ts` (regression test)
