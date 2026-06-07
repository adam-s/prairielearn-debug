# Feature: allow changing an individual group member's score on a group assessment

Upstream issue: https://github.com/PrairieLearn/PrairieLearn/issues/6458

This issue mirrors the upstream request on my fork, with an empirical reproduction
and a root-cause analysis of *why* it cannot be done today, to help scope the work.

## The request

On a group (team) assessment, an instructor sometimes needs to change ONE member's
score while leaving the rest of the team unchanged (e.g. after a peer-assessment
survey shows one member didn't contribute). Today the only options are to keep the
shared team score or to remove the member entirely (a zero) — there is no
middle ground.

## Empirically reproduced (harness, current master)

Seeded a `team_work` assessment (exampleCourse `exam/groupExam`, E5) with a
2-member team (`member1@example.com`, `member2@example.com`) and one started,
shared team instance, then drove the instructor UI.

1. The instructor instance page lists BOTH members under a single "Group Members"
   row and offers exactly ONE total-score control for the whole instance — there
   is no per-member field:

   ![team instance — one shared instance, one score control](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-6458/evidence-assets/01-team-instance-one-shared-score.jpg)

2. Setting that score to 90% writes to the single shared instance. Both members
   then resolve to the SAME instance and score (DB after the edit):

   ```
   instance 1 team=1 score_perc=90
   member member1@example.com -> shares instance 1 score_perc=90
   member member2@example.com -> shares instance 1 score_perc=90
   ```

3. The gradebook lists both members; their score is fanned out from that one
   instance:

   ![gradebook — both members backed by the one team instance](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-6458/evidence-assets/04-gradebook-both-members-same-score.jpg)

## Why it's impossible today (root cause)

The data model makes per-member group scores impossible by construction:

- `assessment_instances` carries a XOR check constraint (`user_team_xor`): a row is
  owned by a `user_id` OR a `team_id`, never both. A group assessment therefore has
  exactly **one** team-owned instance, with a single `score_perc` / `points`.
- `instructorGradebook.sql` deliberately fans that one `ai.score_perc` out to every
  member via `JOIN team_users` — all members read the same value by design.
- Every score-edit action in `instructorAssessmentInstance.ts`
  (`edit_total_points`, `edit_total_score_perc`, `edit_question_points`) operates on
  that single shared `assessment_instance.id`.
- There is no per-member override column or table anywhere; the exampleCourse
  groupWork fixture documents the intent: "students will share the same questions
  and grades."

## Suggested scope (for maintainers)

A real implementation needs design decisions that belong to the team, not a blind
patch:

- **Storage**: a per-`(assessment_instance, user)` score override (new column on a
  join row or a small new table) + a migration.
- **Read paths**: gradebook, score CSV/JSON export, and LTI grade sync must prefer
  the override when present.
- **Lifecycle**: does an override survive a regrade / question re-score? How is it
  surfaced in the instance log and audit events?
- **UI**: a per-member score control on the instance page.

I'm filing this with the reproduction + analysis rather than a PR because the change
is a new feature with schema and grade-export/LTI semantics that warrant a design
decision first.
