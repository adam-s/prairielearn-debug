# Description

**What this fixes:** Issue [`#757`](https://github.com/PrairieLearn/PrairieLearn/issues/757) ("changing points/maxPoints does not immediately update live Homeworks", 2018) **no longer reproduces on current master**. This PR adds a regression test that locks in the now-correct behavior; no production code change is needed.

| Before re-sync | After re-sync (student revisits) |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-757/evidence-assets/01-live-hw-before-resync.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-757/evidence-assets/02-live-hw-after-resync.jpg) |
| *"Total points: 0/68"; question C2.1 worth /5* | *"Total points: 0/78"; question C2.1 now /15 — the +10 maxPoints propagated to the live instance* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#757`](https://github.com/PrairieLearn/PrairieLearn/issues/757)

**Root cause (of the resolution):** the student assessment-instance GET handler recomputes live Homework instances on every view —
`apps/prairielearn/src/pages/studentAssessmentInstance/studentAssessmentInstance.ts` calls `ensureUpToDate()` → `updateAssessmentInstance()`, which recomputes `assessment_instances.max_points` from the current `assessment_questions` rows (BLOCK `update_assessment_instance_max_points`, `apps/prairielearn/src/lib/assessment.sql`) and regrades.

**The change (this PR):**

```ts
// No production change — the behavior is already correct on master.
// Added: apps/prairielearn/src/tests/homeworkLiveMaxPointsUpdate.test.ts
//   open a Homework instance -> raise a question's max_points/max_auto_points
//   (the net effect of a re-sync) -> GET the instance page ->
//   assert assessment_instances.max_points picked up the new value (and a decrease too).
```

**Why this is correct:**
- The test exercises the exact reported scenario through the real HTTP GET path and asserts the live instance reflects the re-synced max.
- It is proven to actually guard the mechanism: with `ensureUpToDate(...)` disabled (`if (false && ...Homework)`) the test fails with `expected 112 to equal 122` (the 2018 symptom); restoring it passes. So the test would catch any future regression that breaks live Homework updates.

**Regression check (blast radius):**
- **Added symbol(s):** one new test file; **no** production code touched (`studentAssessmentInstance.ts`, `assessment.ts`, `assessment.sql` unchanged).
- **Unchanged behavior:** Exams (the GET gate is `type === 'Homework'`, so live exam instances are not updated on view); closed/submitted instances (`updateAssessmentInstance` early-returns when not open). Both deliberately left alone.
- **Red-team (siblings in the same class):** increase **and** decrease of maxPoints both propagate (SQL uses `IS DISTINCT FROM`, verified as a second test case); Exam non-update and closed-instance no-op verified by reading the gates. None re-create the failure.

**Alternatives considered:**
- File only a "close as resolved" issue with no test — rejected: a regression test makes the resolution durable and is cheap.
- Add the assertion into `homework.test.ts` — rejected: a focused, self-contained file is clearer and easier to run in isolation.

**Comparison with open PR (double-up check):**
This issue was flagged as a "double-up" (an open upstream PR expected). I solved it blind, then checked upstream: issue #757's timeline has **no** connected/cross-referenced PR, and a topic search (`live homework`, `maxPoints`, `max_points`, `update live`, `ensureUpToDate`) surfaces **no open PR** addressing it (only unrelated dependabot PRs coincidentally matching "757"). So there is no competing fix to compare against — the issue is stale-open and already fixed by existing master behavior. Verdict: a close-suggestion + regression test is the correct outcome (there is no production code to change); had a real fix-PR existed, it would have been redundant with master.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (the original bug):** disabling the live-update call (`if (false && res.locals.assessment.type === 'Homework')` in `studentAssessmentInstance.ts`) makes the new test fail with `expected 112 to equal 122` — the live Homework instance keeps the old max after a re-sync.

**Regression test added:** `apps/prairielearn/src/tests/homeworkLiveMaxPointsUpdate.test.ts` — passes on master, fails when the resolving call is disabled.
Run it: `pnpm test apps/prairielearn/src/tests/homeworkLiveMaxPointsUpdate.test.ts`

**Neighbors:** `apps/prairielearn/src/tests/homework.test.ts` still passes (all 3654 cases).

**Manual verification:** as a student, open a Homework instance; as an instructor raise a question's maxPoints and re-sync; revisit the instance — "Total points" and the per-question max update (see before/after above).
