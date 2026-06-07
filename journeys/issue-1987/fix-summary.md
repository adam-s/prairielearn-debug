# issue-1987 — fix summary (ALREADY RESOLVED on master)

**Upstream:** [PrairieLearn/PrairieLearn#1987](https://github.com/PrairieLearn/PrairieLearn/issues/1987)
"Deleting a question does not remove it from assessments" (OPEN, filed 2020-01-19,
labeled `enhancement`)
**Base commit:** `e21c3f14383b2a05ac3f01abb1a45c478cee96c6` (current upstream master)
**Outcome:** ALREADY-RESOLVED → fork "appears resolved" close-suggestion issue (no PR).

## What was reported (2020)
Deleting a question that an assessment references left the assessment "unchanged, so it
will not sync correctly" — i.e. a **silent dangling reference**. (Renaming the question's
QID, by contrast, updated the referencing assessments.) The two maintainer comments
re-classified it: the *web-UI* "make delete mean delete-all references" convenience is an
**enhancement**, not a bug. The verifiable **sync-correctness** half is what this journey
targets.

## Root cause of the original failure (1 sentence)
Before the 2020 sync-engine rewrite, a deleted-but-still-referenced question produced no
per-assessment error, so the assessment silently retained a stale reference; today
`apps/prairielearn/src/sync/course-db.ts` collects any referenced local QID missing from
the on-disk question set into `missingQids` and records the assessment error *"The
following questions do not exist in this course: …"*, which makes sync surface the problem
clearly instead of silently.

## Why it's resolved (empirical, current master)
DB-state lifecycle (vitest sync test, warm container) — full log in
`/tmp/prairielearn-debug/issue-1987/logs/empirical-evidence.txt`:

| stage | assessment.sync_errors | question.deleted_at | assessment_questions row |
|---|---|---|---|
| initial sync | `null` | `null` | link present, `deleted_at=null` |
| **question deleted, re-sync** | **`"…do not exist…: "test""`** | `<set>` | link `deleted_at=null` (transient) |
| dead reference removed, re-sync | `null` | `<set>` | link `deleted_at=<set>` (self-healed) |

- The reported **silent dangling reference is gone** — sync now emits a clear,
  per-assessment error (rendered on the course "Sync errors" page).
- The leftover `assessment_questions` row while the assessment is errored is a
  **transient, benign** artifact: it has no `instance_questions`, is gated out of the
  structural consumer queries by `q.deleted_at IS NULL`
  (`lib/assessment-question.sql` `select_assessment_questions` lines 79-80;
  `models/question.sql` `select_questions_used_in_other_courses`), and is **soft-deleted
  automatically** on the next sync once the instructor removes the dead reference.

## Red↔green proof (Part I — proves the resolution AND that the bug was real)
- **GREEN** on current master: the new regression test passes.
- **RED** with the resolving line toggled off in `course-db.ts`
  (`if (missingQids.size > 0) { errors.push("…do not exist…") }` → `if (false && …)`):
  `AssertionError: expected null to not equal null` — `sync_errors` is null, i.e. the
  exact silent pre-#1640 behavior. Toggle reverted; worktree clean.

## Resolving change (git archaeology)
`git log -S "do not exist in this course"` → first introduced by **`1f2d0a159` "Syncing
rewrite, part 2 (#1640)" (2020-08-18)** — the sync rewrite that added per-assessment
error collection, ~7 months after the issue was filed.

## Red-team (siblings in the same class — all correct)
- **Delete a question used by NO assessment** → no false error (`sync_errors=null`).
- **Delete + re-add the referenced question** → error while deleted; on re-add the
  assessment recovers and re-links (`sync_errors=null`, link active).
- **Question shared by two assessments, deleted** → **both** assessments flagged.

## Tests
- Regression test added: `apps/prairielearn/src/tests/sync/assessmentsSync.test.ts`
  › *"records an error when a referenced question is deleted, and recovers when the
  reference is removed"*. RED on the resolving-line-disabled variant, GREEN on master.
- Neighbors: `assessmentsSync.test.ts` 169 passed (168 existing + 1 new);
  `courseDb.test.ts` + `questionsSync.test.ts` 52 passed.

## Files changed
- `apps/prairielearn/src/tests/sync/assessmentsSync.test.ts` (+53; regression test only).
- No product code changed (resolved path) → **no SQL change → no query-perf audit needed**.
- No rendered-surface change → DB before/after is the evidence (no screenshots required).

## Remaining (out of scope here)
The *enhancement* the maintainers acknowledged — making a web-UI question delete offer to
also remove its references from all assessments — is a separate feature, not a sync bug,
and is intentionally not addressed.
