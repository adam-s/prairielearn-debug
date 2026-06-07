# issue-757 — Changing points/maxPoints does not immediately update live Homeworks

Upstream issue: https://github.com/PrairieLearn/PrairieLearn/issues/757 (OPEN, 2018)
Base commit: e21c3f14 (current upstream master)

## OUTCOME: ALREADY RESOLVED on master (Part I close-suggestion)

The reported bug **does not reproduce on current master**. For Homework assessments,
changing a question's points/maxPoints in course content and re-syncing **does**
update the points/maxPoints of an already-open student instance the next time the
student views it.

## Root cause of the resolution (the mechanism)

The student assessment-instance page recomputes live Homework instances on every GET:

`apps/prairielearn/src/pages/studentAssessmentInstance/studentAssessmentInstance.ts`
```ts
router.get('/', ..., async (req, res) => {
  if (res.locals.assessment.type === 'Homework') {
    await ensureUpToDate(res.locals);   // <-- the fix
  }
  ...
});

async function ensureUpToDate(locals) {
  const updated = await updateAssessmentInstance(locals.assessment_instance.id, locals.authn_user.id);
  if (updated) locals.assessment_instance = await selectAssessmentInstanceById(locals.assessment_instance.id);
}
```

`updateAssessmentInstance` (`apps/prairielearn/src/lib/assessment.ts`) recomputes the
instance's `max_points` from the *current* `assessment_questions` rows via BLOCK
`update_assessment_instance_max_points` (`apps/prairielearn/src/lib/assessment.sql`),
then regrades. Because this runs for every Homework instance page view, the live
instance picks up re-synced points/maxPoints automatically. (Exams are intentionally
excluded — see siblings.)

## Empirical proof (both directions)

Regression test: `apps/prairielearn/src/tests/homeworkLiveMaxPointsUpdate.test.ts`
Run via `PL_HOST_PORT=3011 ./scripts/run-pl-tests.sh --issue 757 <path>`.

- **GREEN on master:** open a HW instance (max_points 112), raise question #1's
  max_points/max_auto_points by 10 in the DB (= the net effect of a re-sync), GET
  the instance page → instance `max_points` becomes 122. Decreasing it back → 112.
  All 6 cases pass.
- **RED when the mechanism is disabled:** toggling off the `ensureUpToDate(...)` call
  (`if (false && ...Homework)`) → the same test fails with
  `expected 112 to equal 122` — i.e. the live instance keeps the OLD max. This is
  exactly the 2018 symptom, and pins `ensureUpToDate`-on-GET as the resolving code.

Browser evidence (rendered student view, `journeys/issue-757/scenario.ts`):
- BEFORE: `01-live-hw-before-resync.jpg` — "Total points: 0/68", question C2.1 "/5".
- AFTER (re-sync +10, revisit): `02-live-hw-after-resync.jpg` — "Total points: 0/78",
  question C2.1 "/15".
- DB: `assessment_instances.max_points` 68 → 78 (`db-after-resync.txt`).

## Red-team (sibling inputs in the same class)

- **Exam:** the GET gate is `type === 'Homework'`, so live Exam instances are NOT
  updated on view. Correct & intentional — an exam's max is fixed at start.
- **Decrease vs increase:** the resolving SQL uses `IS DISTINCT FROM` (not `>`), so a
  *decrease* in maxPoints also propagates. Verified empirically (case 6).
- **Already-graded / closed instance:** `updateAssessmentInstance` returns early when
  `!assessment_instance.open`, so a closed/submitted instance is never retroactively
  mutated. Correct.
- **maxPoints vs points:** the instance-level recompute reads `assessment_questions`
  live; per-question display reads `assessment_question.max_points` directly (joined),
  so both reflect the new values (screenshot shows per-question "/15").

## Neighbor triage

- `apps/prairielearn/src/tests/homework.test.ts` (3654 tests) — **passes** (verified
  with a raised per-`beforeAll` hook timeout). Its default-run failure in this harness
  is **environmental**: the baked image's vitest `hookTimeout: 20_000` is shorter than
  `helperServer.before()`'s cold boot on this hardware → all tests skip. Not a
  regression (my change adds only a new test file; `studentAssessmentInstance.ts` is
  byte-identical to HEAD).

## DOUBLE-UP verdict (Part H)

The task flagged an open upstream PR for this issue. I solved blind, then checked:
- Issue #757 timeline cross-references: **none** (no connected/cross-referenced PR).
- Topic search (`live homework`, `maxPoints`, `max_points`, `update live`,
  `ensureUpToDate`): **no open PR** addresses this issue; the only "757" search hits
  are unrelated dependabot PRs.

So there is **no open upstream PR** to compare against in current upstream reality.
Verdict: not a live double-up. The issue is simply stale-open and already fixed by
existing master behavior; the right action is a close-suggestion with proof (this
journey), which is strictly more useful than a code PR (there is nothing to change).

## Files
- Added (test, fork PR): `apps/prairielearn/src/tests/homeworkLiveMaxPointsUpdate.test.ts`
- No production code change (already resolved).
