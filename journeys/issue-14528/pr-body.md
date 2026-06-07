# Description

**What this fixes:** In Manual Grading, assigning an already-graded submission to a grader now marks it as requiring manual grading, so it shows up in the grading queue/counts for that grader.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14528/evidence-assets/BEFORE-FIX-still-graded.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14528/evidence-assets/AFTER-FIX-requires-grading.jpg) |
| *A graded submission assigned to "Grader Staff" — Grading status stays "Graded", so it never enters the queue.* | *The same assign now sets Grading status to "Requires grading" (warning icon), so it is queued for the grader.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#14528`](https://github.com/PrairieLearn/PrairieLearn/issues/14528) · closes #83

**Root cause:** On the assessment-question table, the "Assign to grader" action is the tRPC `setAssignedGrader` mutation in `apps/prairielearn/src/trpc/assessmentQuestion/manual-grading.ts`. It called `updateInstanceQuestions({ update_requires_manual_grading: false, ... })`, so the shared UPDATE (`assessmentQuestion/queries.sql` BLOCK `update_instance_questions`) never wrote `requires_manual_grading` — leaving it `false` for an already-graded submission. The single instance-question page (`instanceQuestion.ts` `reassign_*`) instead sets `requires_manual_grading = (actionPrompt !== 'graded')`, i.e. `true` when assigning to a real grader; the bulk path had diverged.

**The change (before → after):**

```ts
// before — assigning a grader never touches requires_manual_grading
await updateInstanceQuestions({
  ...,
  update_requires_manual_grading: false,
  requires_manual_grading: null,
  update_assigned_grader: true,
  assigned_grader,
});

// after — assigning to a real grader marks it as requiring grading; unassigning leaves it alone
await updateInstanceQuestions({
  ...,
  update_requires_manual_grading: assigned_grader !== null,
  requires_manual_grading: assigned_grader !== null ? true : null,
  update_assigned_grader: true,
  assigned_grader,
});
```

**Why this is correct:**
- Assigning a submission to a grader is a request for that grader to grade it; it must therefore require grading. This is exactly the semantics the single instance-question page already implements, so the two manual-grading entry points are now consistent (one source of intent).
- Unassigning (`assigned_grader === null`) deliberately leaves `requires_manual_grading` untouched: the table has dedicated "Tag as required grading" / "Tag as graded" actions (the separate `setRequiresManualGrading` mutation) that own that flag.

**Regression check (blast radius):**
- **Changed symbol:** `setAssignedGraderMutation` (tRPC `manualGrading.setAssignedGrader`). Consumers traced: the React table `useManualGradingActions.ts` -> `AssessmentQuestionTable.tsx` ("Assign to: <grader>" and "Remove grader assignment"), and `manualGrading.test.ts`. On success the table invalidates and refetches the `instances` query, so the rendered "Grading status" updates in place — no other surface depends on the old behavior.
- **SQL unchanged:** only the boolean arguments changed; `update_instance_questions` is byte-for-byte identical, so there is no query-plan impact (no new scan / lost index / N+1).
- **Unchanged behavior:** `setRequiresManualGrading` ("Tag as required grading" / "Tag as graded") and the instance-question `reassign_*` path are untouched; both are covered by existing `manualGrading.test.ts` tests (all green).
- **Red-team (siblings in the same class):**
  - assign a real grader to a graded submission -> now requires grading (the fix);
  - "Remove grader assignment" (`assigned_grader = null`) -> flag unchanged (asserted);
  - assign a submission that already required grading -> stays requiring grading (idempotent);
  - bulk assign (multiple `instance_question_ids`) -> the `= ANY($ids)` UPDATE flips every selected row.

**Alternatives considered:**
- Always set `requires_manual_grading = true` regardless of `assigned_grader` — rejected: "Remove grader assignment" passes `null` through the same mutation, and forcing the flag there would surprise users and fight the dedicated "Tag as graded" action.
- Move the flag write into the SQL (`update_instance_questions`) — unnecessary: the SQL already supports a conditional write via `$update_requires_manual_grading`; the bug was purely the constant argument.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness.

# Testing

**Reproduction (before the fix):** With an already-graded submission (`requires_manual_grading = false`), assigning it to a grader from the assessment-question table left `requires_manual_grading = false` and the row showed "Graded".

**Regression test added:** `apps/prairielearn/src/tests/manualGrading.test.ts` — new describe block "Assigning a grader to an already-graded submission (issue 14528)": grades the submission (asserts the graded precondition), assigns a grader and asserts `requires_manual_grading` flips to `true` and the row is counted, and asserts that unassigning leaves the flag unchanged.
- On the base branch: the 3 new assertions fail (3 failed / 151 passed).
- With this change: the whole file passes (154 passed).
Run it: `pnpm test apps/prairielearn/src/tests/manualGrading.test.ts`

**Neighbors:** `apps/prairielearn/src/tests/manualGradingExport.test.ts` passes (3/3) with the change.

**Manual verification (harness, before/after above):** instructor -> Manual Grading -> assessment-question table for a graded submission -> "Tag for grading" -> "Assign to: Grader Staff". Before: "Grading status" stays "Graded". After: it becomes "Requires grading".
