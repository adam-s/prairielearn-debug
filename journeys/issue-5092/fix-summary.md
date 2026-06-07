# Fix summary — issue-5092: assessments that become group work while already open

Upstream: [PrairieLearn/PrairieLearn#5092](https://github.com/PrairieLearn/PrairieLearn/issues/5092)

## Problem (plain language)
An assessment can be switched to group work (`groupWork: true`, synced to
`assessments.team_work = true`) **after** students already have individual (non-group)
assessment instances open. Sync sets `team_work = (groups != null)` with no gate, so the
pre-existing individual instances (`assessment_instances.team_id IS NULL`) are stranded.
Two code paths then assume every instance of a `team_work` assessment is a *group*
instance:

- A **student** opening their own (pre-existing) instance got **HTTP 403 "Access denied"**
  with no way to recover.
- An **instructor/staff** opening that same student instance got **HTTP 500 "Incorrect
  rowCount: 0"**.

(Both symptoms were reported on the live issue on 2025-04-01.)

## Root cause (two sites, one false assumption)
1. **Student 403** — `sprocs/authz_assessment_instance.sql`. The ownership check branched on
   the assessment-level `group_work` parameter. When true, it required team membership via
   `team_users` keyed on `assessment_instance.team_id`. For an individual instance `team_id`
   is `NULL`, so `NOT EXISTS(...)` is always true → `authorized := authorized AND
   has_course_instance_permission_view`. A student (no view permission) is denied access to
   an instance **they own**, because the owner check (`user_id`) is never consulted once the
   assessment is group work.
2. **Instructor 500** — `pages/studentAssessmentInstance/studentAssessmentInstance.ts`. The
   GET handler branched on `res.locals.assessment.team_work` and, for a team_work assessment,
   unconditionally called `getGroupInfo(res.locals.assessment_instance.team_id!, ...)`. The
   `!` is a lie for an individual instance: `getGroupInfo` runs `queryRow(select_group,
   {group_id: null})` → 0 rows → `PostgresError: Incorrect rowCount: 0`
   (`groups.ts:77` ← `studentAssessmentInstance.ts:289`).

## The fix (smallest sufficient — key off the *instance*, not the assessment flag)
Both sites now decide group-vs-individual from the **instance's `team_id`** (the
authoritative signal for how *this* instance is owned), independent of the assessment-level
`team_work` flag:

- **Sproc:** `team_id IS NOT NULL` ⇒ require team membership; `team_id IS NULL` ⇒ require
  `user_id` ownership (`IS DISTINCT FROM`, NULL-safe). One source of truth.
- **Handler:** `if (res.locals.assessment_instance.team_id === null)` renders the individual
  view; the group path (and its `team_id!` assertions) only runs when `team_id` is non-null —
  so they are now provably safe.

This also covers the **instance-question** authz path, the other caller of the sproc
(`selectAndAuthzInstanceQuestion.sql`).

## Evidence (empirical, this stack)
- **Regression test** `apps/prairielearn/src/tests/assessmentBecomesGroupWork.test.ts`:
  a student starts a normal Homework, the assessment is flipped to group work, then the
  student and an instructor open the instance.
  - **Before fix (base):** student step `expected 403 to not equal 403`; instructor step
    `expected 500 to equal 200` with stack `getGroupInfo → studentAssessmentInstance.ts:289`,
    `select_group {group_id: null}` → "Incorrect rowCount: 0". **2 failed.**
  - **After fix:** **4 passed.**
- **Instructor before/after screenshots:**
  - `screenshots/02-instructor-before.jpg` — 500 "Incorrect rowCount: 0" error page.
  - `screenshots/03-instructor-after.jpg` — the full assessment instance renders
    ("C2: Questions using external auto-graders", question list, "Assessment is open").
- **Student 403** confirmed on the base sproc via the regression test (real student flow)
  and direct HTTP; resolved with the fix (test green).

## Neighbors (all green; failures triaged as environmental)
groupStudent (75), groupExam (7), groupRolePermissions (2), groupScoreAndSync (30),
homework (3654), exam (2609, incl. instance-question authz), assessmentInstancesTrpc (14),
access (43), manualGrading (150). `access` and `manualGrading` showed whole-suite skips from
beforeAll timeouts under parallelism → all pass with `--maxWorkers=1` (environmental, not
regressions).

## SQL perf audit
The sproc change swaps an outer scalar predicate (`group_work` boolean → `team_id IS NOT
NULL`, both on already-fetched PL/pgSQL locals). The only table-touching subquery
(`team_users JOIN teams`) is **unchanged**; `EXPLAIN (ANALYZE, BUFFERS)` shows index-only
scan on `team_users_pkey` + index scan on `teams_pkey`, cost ~16, ~0.09 ms. No new scan, no
plan change.

## Red-team (siblings in the same class)
- **Group instance, member** → still authorized (groupStudent/groupExam green).
- **Group instance, non-member** → still denied (membership subquery unchanged).
- **Individual instance, owner (non-group assessment)** → unchanged (homework/exam green).
- **Individual instance, owner (now group assessment)** → now authorized + renders (this fix).
- **Instructor on a group instance** → unchanged (group tests green).
- **Group → individual flip** is not a supported config transition (groups config removed
  would delete team_configs), and instances created under group work always have a team_id,
  so the symmetric case can't strand a group instance the way the individual case was.

## Reflect (generalization)
No instruction change. Candidates considered: (a) warm-app crash on db-reset+restart →
already covered by the existing "boot is a P0 harness bug; override config in our space"
invariant (a script-level robustness fix, not an instruction change); (b) persona emulation
is finicky and a hand-seeded actor can fail upstream auth gates unrelated to the bug → the
generalizable kernel ("drive the real entry flow; prefer a route-level test for auth bugs")
is already subsumed by "smallest sufficient layer" + "replicate runtime assumptions", and a
cookie-recipe rule would be overfit; (c) keeping a vestigial param when removal needs a
signature migration → the existing "remove dead code the fix created" rule is already scoped
to constants/impossible branches, not a param still passed a varying value, so no
contradiction and no gap. Silence is the correct result.
