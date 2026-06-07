# Description

**What this fixes:** A submission made while emulating a different effective user is now attributed to its owning (effective) user via a new `submissions.user_id`, instead of only recording the real (authenticated) user.

**Upstream issue:** [`PrairieLearn/PrairieLearn#4264`](https://github.com/PrairieLearn/PrairieLearn/issues/4264)

**Root cause:** `submissions` had only `auth_user_id` (the authenticated/real actor) and no `user_id` for the owning user (`apps/prairielearn/src/lib/grading.sql` `insert_submission`). `insertSubmission` already receives the effective `user_id` (`grading.ts` → `processSubmission` sets `user_id: res.locals.user.id`), but it had no column to land in, so the owning user was recorded only on the variant (`variants.user_id`), never on the submission.

**The change (before → after):**

```ts
// before — insert_submission received user_id but never persisted it
sql.insert_submission, { variant_id, auth_user_id, /* user_id dropped */ ... }
// submissions (variant_id, auth_user_id, ...)  -- no user_id column

// after — submissions has a nullable user_id (mirroring variants.user_id),
//         written from the effective user; auth_user_id unchanged (audit)
sql.insert_submission, { variant_id, user_id, auth_user_id, ... }
// submissions (variant_id, user_id, auth_user_id, ...)
```

**Why this is correct:**
- `auth_user_id` is the **actor/audit** field across the schema (`variants.authn_user_id`, `grading_jobs.auth_user_id`, course-issue logging). It must stay the authenticated user — so the fix leaves it untouched and adds a separate **owner** field, exactly mirroring how `variants` already carries both `user_id` (owner) and `authn_user_id` (actor).
- The owning value is the same effective user already used for the variant and for `updateCourseInstanceUsagesForSubmission`, so the submission's owner now matches its variant's owner.
- The column is **nullable, not backfilled, not NOT NULL** — matching `variants.user_id` (NULL for group/team work). This directly addresses the upstream concern that a backfill would be moot for group assessments.

**Regression check (blast radius):**
- **Changed symbol(s):** `submissions.user_id` (new, nullable). Written in `grading.sql`/`grading.ts` (`insert_submission`) and `submissions-upload.sql`/`.ts` (admin CSV upload — owner = entity user, NULL for groups). `generate_submissions.ts` already passed `user_id` to `saveSubmission`, so it persists with no call-site change.
- **Consumers traced:** every full-row submission parse uses `to_jsonb(s.*)`/`s.*` and auto-includes the column — `externalGrader.sql`, `ai-grading-util.sql`, `select_last_submission_of_variant`, `select_submission_info`. The one explicit-column parse, `select_basic_submissions`, was updated to select `s.user_id` (its `SubmissionBasicSchema` derives from `SubmissionSchema`). `.shape.X` field-type borrowers (`api/.../courseInstanceAssessmentInstances`, `models/grading-job`, `models/variant`) are unaffected.
- **Unchanged behavior:** display attribution. `user_uid` in the submission panel / downloads / grading-job page still keys off `auth_user_id` — this PR does **not** change what staff see, only what is stored. (Switching the display to the owner is a separate decision left to maintainers.)
- **Red-team (siblings in the same class):** normal (no effective user) submissions — `user_id` == `auth_user_id`, unchanged; group/team submissions — `user_id` nullable, upload path passes NULL, student path passes the authenticated student; grading jobs and the audit trail read `auth_user_id`, untouched.

**Alternatives considered:**
- Repurpose `auth_user_id` to store the effective user — rejected: breaks audit semantics shared with `variants.authn_user_id` / `grading_jobs.auth_user_id`.
- Full migration with backfill + NOT NULL (the original suggestion in the thread) — rejected as not smallest-sufficient: `variants.user_id` is NULL for groups, so the backfill is moot; a nullable column matches the existing model.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness.

# Testing

**Reproduction (before the fix):** as instructor (id 2) emulating staff (id 3) via `pl2_requested_uid`, submit a grade to `addNumbers`' instructor preview; the new regression test errors on base with `column "user_id" does not exist`, and the persisted row records `auth_user_id=2` (the real user) with the effective user (3) absent.

**Regression test added:** `apps/prairielearn/src/tests/submissionEffectiveUser.test.ts` — RED on base (`column "user_id" does not exist`), GREEN with this change (`submission.user_id=3`, `submission.auth_user_id=2`).
Run it: `pnpm test apps/prairielearn/src/tests/submissionEffectiveUser.test.ts`

**Neighbors (all green):** `database.test.ts`, `db-types.test.ts`, `permissions/effectiveUser.test.ts` (39/39), `instructorAssessmentUploads.test.ts`, `gradingMethods.test.ts` Internal (43/43). `gradingMethods.test.ts` External fails identically on the base branch (external grader unavailable in the dev container) — environmental, not a regression.

**Manual verification:** inspect `SELECT user_id, auth_user_id FROM submissions ORDER BY id DESC LIMIT 1;` after submitting while emulating another user — `user_id` is now the effective user; `auth_user_id` remains the real user.
