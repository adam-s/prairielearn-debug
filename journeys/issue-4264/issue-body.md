### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#4264`](https://github.com/PrairieLearn/PrairieLearn/issues/4264)

**Summary:** A submission made while emulating a different effective user records only the real (authenticated) user on the `submissions` row; the owning (effective) user is not stored there, only recoverable indirectly via `variants.user_id`.

**Affected area:** question submission (student instance question, instructor/public question preview) → `submissions` table; staff-facing submission attribution.

**Steps to reproduce:**
1. As an instructor (authenticated user), change the effective user to a different user (e.g. via "Change effective user" / `pl2_requested_uid`).
2. Submit / grade an answer on a question.
3. Inspect the persisted submission: `SELECT user_id, auth_user_id FROM submissions ORDER BY id DESC LIMIT 1;`

**PrairieLearn URL (if applicable):** `/pl/course_instance/:id/instructor/question/:qid/preview` (also the student instance-question and public-preview submit routes).

**Expected:** the submission records its owning (effective) user the same way `variants.user_id` does, while `auth_user_id` keeps the real user as an audit field.

**Actual:** `submissions` has no `user_id` column — only `auth_user_id`, which is the real (authenticated) user. Empirical run (instructor id 2 emulating staff id 3): `variant.user_id=3 variant.authn_user_id=2 submission.auth_user_id=2` — the effective user (3) is nowhere on the submission row.

**Environment:** reproduced on current upstream `master` (base `e21c3f14`) via PrairieLearn's own vitest harness in the dev container; persona: instructor emulating another course user.

---

#### Maintainer design note (carried from the upstream thread)
The upstream discussion leans toward "no strong rationale" (the owner is already on `variants.user_id`, and for group assessments `variants.user_id` is NULL so a backfill is moot). The accompanying fork PR proposes the **smallest-sufficient** change that respects those points: a *nullable* `submissions.user_id` (no backfill, no NOT NULL — matching `variants.user_id`), with `auth_user_id` left unchanged as the actor/audit field. Filed fork-only as a proposal for maintainers to accept or decline.
