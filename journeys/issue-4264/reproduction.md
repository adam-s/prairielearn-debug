# issue-4264: Submissions made under a different effective user are stored with the uid of the real user

Source: https://github.com/PrairieLearn/PrairieLearn/issues/4264 (OPEN, label: SQL)

## Problem
When a user with an *effective user* (instructor emulating someone via "Change
effective user" / `pl2_requested_uid`) submits an answer, the stored submission
records only `submissions.auth_user_id` = the **real (authenticated)** user. The
**owning (effective)** user is not recorded on the submission row at all — it is
only recoverable indirectly via `variants.user_id`. So a submission "belongs to"
the real user, not the emulated one.

## Reproduce (empirical, via PL's own test harness)
1. Authn user = instructor (`test_instructor` => `instructor@example.com`, id 2).
2. Set effective user = a different staff user (`pl2_requested_uid=staff@example.com`, id 3, Editor).
3. POST a `grade` action to the instructor question-preview of `addNumbers`.
4. Inspect the persisted submission joined to its variant.

Test: `apps/prairielearn/src/tests/submissionEffectiveUser.test.ts` (added).

## Expected vs Actual
- Expected: the submission records its owning (effective) user (id 3), the same
  way `variants.user_id` does; `auth_user_id` stays the real user (id 2) as audit.
- Actual (BASE): `submissions` has no `user_id` column; only `auth_user_id` = 2
  (the real user) is stored. Empirical line from a real run:
  `variant.user_id=3 variant.authn_user_id=2 submission.auth_user_id=2` — the
  effective user (3) is nowhere on the submission row.

## Root cause (one sentence)
`submissions` has only `auth_user_id` (the authenticated/real actor) and no
`user_id` column for the owning user, so `insertSubmission` — which already
receives the effective `user_id` — drops it; the owning user is recorded on the
variant (`variants.user_id`) but not on the submission.

Ring-0 suspect: `apps/prairielearn/src/lib/grading.ts` `insertSubmission` +
`apps/prairielearn/src/lib/grading.sql` `insert_submission`. The owner value is
already in scope (`res.locals.user.id` → `processSubmission` →
`SubmissionDataForSaving.user_id`); it simply had no column to land in.

## Maintainer design tension (transcribed for the PR)
The issue thread (reteps, jonatanschroeder) leans toward "no strong rationale":
the owning user is already on `variants.user_id`, and for the only divergent case
(group assessments) `variants.user_id` is NULL so a backfill would be moot. This
fix therefore (a) is **smallest-sufficient**: a *nullable* `user_id` column (no
backfill, no NOT NULL — matching `variants.user_id`), (b) records the owner going
forward without touching audit semantics, and (c) is presented fork-only as a
proposal for maintainers to accept/reject. `auth_user_id` is deliberately left
unchanged (it is the actor/audit field, consistent across `variants.authn_user_id`,
`grading_jobs.auth_user_id`, and course-issue logging).
