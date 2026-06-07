# Description

**What this fixes:** an assessment that is switched to group work *after* students already have individual (non-group) instances open no longer breaks those instances — the student can open their own instance (was a hard `403 Access denied`) and staff can view it (was a `500 Incorrect rowCount`).

Instructor view of a pre-existing individual instance, before vs after this change:

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-5092/evidence-assets/02-instructor-before.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-5092/evidence-assets/03-instructor-after.jpg) |
| *Instructor opens the student's individual instance → `500 Incorrect rowCount: 0` (group info fetched for a null team id).* | *The assessment instance renders normally.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#5092`](https://github.com/PrairieLearn/PrairieLearn/issues/5092)

**Root cause:** two sites assumed every instance of a `team_work` assessment is a group instance, but an assessment can become group work while individual instances are already open — those keep `team_id = NULL`.
- `sprocs/authz_assessment_instance.sql`: ownership branched on the assessment-level `group_work` flag, so an individual instance was checked for team membership it can't have → its owner is denied.
- `pages/studentAssessmentInstance/studentAssessmentInstance.ts:289`: branched on `assessment.team_work` and called `getGroupInfo(assessment_instance.team_id!)` with a null `team_id` → `getGroupInfo` → `queryRow(select_group, {group_id: null})` → `Incorrect rowCount: 0` (`groups.ts:77`).

**The change (before → after):**

```sql
-- sprocs/authz_assessment_instance.sql — decide ownership from the INSTANCE, not the assessment flag
-- before:
(((group_work) AND (NOT EXISTS (SELECT 1 FROM team_users ... WHERE gu.team_id = assessment_instance.team_id ...)))
 OR ((NOT group_work) AND ((authz_data->'user'->>'id')::bigint != assessment_instance.user_id)))
-- after:
((assessment_instance.team_id IS NOT NULL) AND (NOT EXISTS (SELECT 1 FROM team_users ... WHERE gu.team_id = assessment_instance.team_id ...)))
 OR ((assessment_instance.team_id IS NULL) AND ((authz_data->'user'->>'id')::bigint IS DISTINCT FROM assessment_instance.user_id))
```

```ts
// pages/studentAssessmentInstance/studentAssessmentInstance.ts — render the individual view when THIS instance has no team
// before:
if (!res.locals.assessment.team_work) { /* render individual view */ return; }
// after:
if (res.locals.assessment_instance.team_id == null) { /* render individual view */ return; }
```

**Why this is correct:**
- A pre-existing individual instance is still owned by its `user_id`; the owner must keep access regardless of the assessment now being group work. `team_id` is the authoritative per-instance signal (a group instance always has a `team_id`; an individual one never does), so keying off it is the single source of truth and fixes the class, not just one symptom.
- In the handler, the group branch (and its `assessment_instance.team_id!` assertions) now only runs when `team_id` is non-null, so the null-id `getGroupInfo` call is unreachable.

**Regression check (blast radius):**
- **Changed symbol(s):** `authz_assessment_instance` (sproc) — called by `selectAndAuthzAssessmentInstance.sql` and `selectAndAuthzInstanceQuestion.sql`; both now correctly authorize an individual instance's owner and still gate group instances by membership. The handler change is local to the `studentAssessmentInstance` GET render.
- **Unchanged behavior:** group instances still require team membership; individual instances on non-group assessments are unchanged; staff view permission is unchanged. Covered by `groupStudent` (75), `groupExam` (7), `groupRolePermissions` (2), `groupScoreAndSync` (30), `homework` (3654), `exam` (2609, incl. the instance-question authz path) — all green.
- **Not touched:** the `studentAssessment` landing page needs no change — `studentAssessmentRedirect` already redirects a user with an existing single instance to it via `(gu.user_id = $user_id) OR (ai.user_id = $user_id)`, so a returning student lands on their instance (now fixed) rather than the group-join page.
- **Red-team (siblings in the same class):** group member (allowed), group non-member (denied), individual owner on a non-group assessment (unchanged), individual owner on a now-group assessment (fixed), instructor on a group instance (unchanged) — none re-create the failure.

**Alternatives considered:**
- *Remove the now-unused `group_work` sproc parameter.* The fix makes `group_work` vestigial inside the sproc, but removing it changes the function signature and requires a `DROP FUNCTION` migration plus edits to both call sites — out of proportion to a focused bug fix. Left in place; the parameter is harmless and still documents that the function is group-aware.
- *Migrate stranded individual instances into single-member groups on flip.* Much larger and changes data semantics; the smallest correct behavior is to keep serving the instance by its owner.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** with an individual instance open, flip the assessment to group work, then open the instance. Student → `403 Access denied`; instructor → `500 Incorrect rowCount: 0` (stack: `getGroupInfo` → `studentAssessmentInstance.ts:289`, `select_group {group_id: null}`).

**Regression test added:** `apps/prairielearn/src/tests/assessmentBecomesGroupWork.test.ts` — a student starts a normal Homework, the assessment is flipped to group work, then the student and an instructor open the instance. Fails on the base branch (2 failed: student `403`, instructor `500`), passes with this change (4 passed).

**Neighbors:** the group and individual assessment test suites listed above all pass. (`access` and `manualGrading` whole-suite skips seen under high parallelism are a `beforeAll` resource timeout — both pass with `--maxWorkers=1`; not related to this change.)

**Query performance:** the sproc edit changes only an outer scalar predicate on already-fetched local values (`group_work` boolean → `assessment_instance.team_id IS NOT NULL`). The only table-touching subquery (`team_users JOIN teams`) is unchanged; `EXPLAIN (ANALYZE, BUFFERS)` shows an index-only scan on `team_users_pkey` + index scan on `teams_pkey` (cost ~16, ~0.09 ms). No new scan, no plan change.

**Manual verification:** as an instructor, open a pre-existing individual instance of an assessment that has since been switched to group work — it renders the instance (see before/after above).
