# Fix summary — issue #3120: no penalty for re-submitting a wrong answer

Upstream issue: https://github.com/PrairieLearn/PrairieLearn/issues/3120 (OPEN, no merged fix)

## Problem
On an Exam, every graded submission advances the instance question's
`number_attempts`, which consumes an entry in `points_list` — the worth of the
remaining attempts. Hitting "Save & Grade" twice on the *same* wrong answer
therefore used up a try and lowered the value of the attempts the student had
left, for no benefit. The reporter asked that an already-graded re-submission be
rejected as "invalid, not gradable", just like a blank answer.

## Root cause
`saveSubmission()` in `apps/prairielearn/src/lib/grading.ts` never compared a new
submission to the previous one. PL already marks blank/unparseable answers
`gradable = false` (status `'invalid'`) so they don't consume an attempt, but an
answer identical to the previously graded one was treated as a fresh, gradable
attempt.

## What changed and why
`apps/prairielearn/src/lib/grading.ts` — in `saveSubmission`, after parsing, if
the parsed `submitted_answer` deep-equals the most recent **graded** submission's
answer (and that one wasn't broken), mark the new submission `gradable = false`
with a format error. This reuses PL's existing "not gradable" path: the
submission is recorded but does not consume an attempt and renders the
"invalid, not gradable" badge.

Key design choices (smallest sufficient fix, bounded blast radius):
- Compare against the most recent submission only (the "hit grade twice" case),
  using `es-toolkit`'s `isEqual` (PL's existing deep-equal helper).
- Gate on the previous submission being **graded** (`score != null ||
  grading_requested_at != null`), so the normal "Save, then Save & Grade the same
  answer" workflow is unaffected, and homework's new-variant re-grades (a fresh
  variant each correct attempt) are not falsely flagged.
- Reuses the existing `select_last_submission_of_variant` SQL block — no new SQL.

## Evidence
- Regression test `apps/prairielearn/src/tests/duplicateSubmission.test.ts`
  (exam1 / partialCredit3, autoPoints [13,13,8,0.5,0.1]):
  - RED on base: `number_attempts` 1 -> 2 after an identical re-grade
    (`expected 2 to equal 1`). Log: `logs/repro-base-RED.log`.
  - GREEN with fix: stays 1; points_list unchanged; only the first submission is
    gradable. A *distinct* wrong answer still consumes the next attempt.
- Before/after screenshots (exampleCourse Exam 0, identical `c=-9999` graded
  twice):
  - BEFORE `screenshots-before/03-second-identical-wrong-grade.jpg`: 2nd grade
    counted (0%), question went **complete**, "cannot be answered again" — attempt
    consumed.
  - AFTER `screenshots/03-second-identical-wrong-grade.jpg`: 2nd grade shows
    **"invalid, not gradable"**, still "Last attempt" / "1 point available" —
    attempt preserved.

## Neighbors verified (red-team)
All run in the warm container, green with the fix:
- `exam.test.ts` (2609) — one literal duplicate-score grade in partial credit
  test #3 changed to a distinct non-improving answer (an identical re-grade is now
  not gradable).
- `homework.test.ts` (3654) — a redundant identical 0%-grade removed (it was a
  no-op even before; homework has no attempt penalty).
- `zoneGradingExam.test.ts` (281) — redundant identical wrong re-grades removed;
  the later correct answer now lands on a higher-value attempt (15 vs 5),
  demonstrating the penalty removed.
- `zoneGradingHomework.test.ts` (469), `gradeRate`, `realTimeGradingDisabled`,
  `bonusPoints`, `testLockpoints`, `accessControlSave`, `manualGradingExport` —
  unchanged, all green.
- `gradingMethods.test.ts` — 4 External-grading subtests fail identically on
  base and with the fix (they need `/var/run/docker.sock`, absent in the warm
  container); environmental, not caused by the fix.
