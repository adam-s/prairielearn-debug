# Fix summary — issue #4264

**Submissions made under a different effective user are stored with the uid of the real user**

Upstream issue: https://github.com/PrairieLearn/PrairieLearn/issues/4264 (OPEN)

## Root cause (one sentence)
`submissions` has only `auth_user_id` (the authenticated/real actor) and no
`user_id` for the owning user, so `insertSubmission` — which already receives the
effective `user_id` — drops it; the owning user is recorded on the variant
(`variants.user_id`) but not on the submission row.

## Empirical before / after (real runs, in the warm container)
Authn (real) user = instructor id **2**; effective (emulated) user = staff id **3**.

| field | BASE (bug) | FIX |
|---|---|---|
| `variants.user_id` (owner) | 3 | 3 |
| `variants.authn_user_id` (actor) | 2 | 2 |
| `submissions.user_id` (owner) | *(no column)* | **3** |
| `submissions.auth_user_id` (actor/audit) | 2 | 2 |

- Regression test RED on base: `column "user_id" does not exist`.
- Regression test GREEN with fix: `submission.user_id=3`, `submission.auth_user_id=2`.
- Evidence: `/tmp/prairielearn-debug/issue-4264/logs/` (repro-base-RED.txt,
  repro-fix-GREEN.txt, regression-test-base-RED.txt).

## The fix (smallest sufficient)
Add a **nullable** `submissions.user_id` mirroring `variants.user_id`, write it
from the already-available effective user, and leave `auth_user_id` untouched as
the actor/audit field. Nullable + no backfill + no NOT NULL deliberately matches
`variants.user_id` (which is NULL for group/team work), addressing the maintainer
concern that a backfill would be moot for groups.

Files (13 insertions + migration + test):
- `migrations/20260607043554_submissions__user_id__add.sql` — `ADD COLUMN user_id BIGINT` + FK to users (ON UPDATE/DELETE CASCADE, mirroring variants).
- `lib/grading.sql` / `lib/grading.ts` — write `user_id` in `insert_submission` (value already in scope).
- `lib/submissions-upload.sql` / `.ts` — write `user_id` for the admin CSV-upload submission path (owner = entity user, NULL for groups).
- `lib/db-types.ts` — add `user_id: IdSchema.nullable()` to `SubmissionSchema`.
- `lib/question-render.sql` — `select_basic_submissions` now selects `s.user_id` (required because `SubmissionBasicSchema` derives from `SubmissionSchema`). Display still keys `user_uid` off `auth_user_id` — display semantics intentionally unchanged.
- `database/tables/{submissions,users}.pg` — regenerated schema description (pg-describe).
- `tests/submissionEffectiveUser.test.ts` — regression test (RED on base, GREEN with fix).

## Why correct + blast radius (every identity-field consumer traced)
- `auth_user_id` is the **actor/audit** field everywhere (`variants.authn_user_id`,
  `grading_jobs.auth_user_id`, course-issue logging via `writeCourseIssues`). The
  fix does NOT change it, so audit trail and all its consumers are unaffected.
- New `user_id` is **additive + nullable**. Every full-row submission parse uses
  `to_jsonb(s.*)` / `s.*` (auto-includes the column) — `externalGrader.sql`,
  `ai-grading-util.sql`, `select_last_submission_of_variant`,
  `select_submission_info`. The only explicit-column parse,
  `select_basic_submissions`, was updated. `.shape.X` borrowers (api endpoint,
  grading-job, variant model) are field-type only — unaffected.
- `generate_submissions.ts` already passed `user_id` to `saveSubmission`; it now
  persists. No call-site needed changing for the main path.

## Red-team + neighbor triage (run in the warm container)
- `database.test.ts` (schema match + soft-delete-FK check): PASS.
- `db-types.test.ts` (Zod ↔ DB columns): PASS.
- `permissions/effectiveUser.test.ts`: 39/39 PASS.
- `instructorAssessmentUploads.test.ts` (exercises the upload insert I changed): PASS.
- `gradingMethods.test.ts` Internal: 43/43 PASS.
- `gradingMethods.test.ts` External: 4 fail — **environmental, proven**: the same
  4 fail identically on the BASE branch (external grader service unavailable in
  the warm container; "invalid, not gradable"). Not a regression.
- Group/team submissions: `submissions.user_id` is nullable; the upload path
  passes NULL for groups, and the student submit path passes the authenticated
  student (non-null). No NOT-NULL consumer. No break.
- Typecheck (tsc --noEmit) clean; prettier clean.

## Maintainer note
The issue thread leans WONTFIX ("no strong rationale"; owner already on the
variant; backfill moot for groups). This is published **fork-only** as a
smallest-sufficient proposal that respects those concerns (nullable, no backfill,
audit field untouched) for a maintainer to accept or decline.
