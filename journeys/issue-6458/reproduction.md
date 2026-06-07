# issue-6458: Can't change score for individual group member in group assessment

Source: https://github.com/PrairieLearn/PrairieLearn/issues/6458

## Problem
On a group (team) assessment, every member shares one assessment instance and one
score. An instructor has no way to raise/lower one member's score while leaving the
rest unchanged — the only available levers (edit total points / total score %) act
on the single shared instance, so they move the whole team together.

## Reproduce (empirical, this journey)
1. Seed a group/team assessment (`team_work = TRUE`) with a 2-member team
   (`member1@example.com`, `member2@example.com`) and one started, shared team
   assessment instance (`team_id` set, `user_id` NULL) — see `setup.sh`.
2. As instructor, open the instance page
   `/pl/course_instance/1/instructor/assessment_instance/1`.
3. Observe: a single "Group Members" row lists both members, and there is exactly
   ONE "Change total percentage score" control for the whole instance.
4. Set the team score to 90% via that control.
5. Open the gradebook — both members are present; inspect the DB.

## Expected vs Actual
- Expected (the feature request): a way to set one member's score independently,
  leaving the others unchanged.
- Actual: there is no per-member dimension at all. Editing the team instance sets
  `assessment_instances.score_perc = 90`, and BOTH members resolve to that same
  instance/score:
  ```
  instance 1 team=1 score_perc=90
  member member1@example.com -> shares instance 1 score_perc=90
  member member2@example.com -> shares instance 1 score_perc=90
  ```

## Root-cause classification (data model, not a code defect)
This is a **feature request**, not a bug. The current data model makes per-member
group scores impossible by construction:
- `assessment_instances` has a XOR check (`user_team_xor`): a row is owned by a
  `user_id` OR a `team_id`, never both. A group assessment therefore has exactly
  ONE team-owned instance, with a single `score_perc`.
- `instructorGradebook.sql` fans that one `ai.score_perc` out to every team member
  via `JOIN team_users` — by design, all members read the same value.
- Every score-edit action in `instructorAssessmentInstance.ts`
  (`edit_total_points`, `edit_total_score_perc`, `edit_question_points`) operates
  on that one shared `assessment_instance.id`.
- There is no per-member override column or table anywhere.
- The exampleCourse groupWork fixture documents this as intended: "students will
  share the same questions and grades."

Ring-0 suspect files (the surfaces a future feature would touch, NOT a bug site):
- `apps/prairielearn/src/pages/instructorAssessmentInstance/instructorAssessmentInstance.ts` (edit actions)
- `apps/prairielearn/src/pages/instructorGradebook/instructorGradebook.sql` (member fan-out)
- `database/tables/assessment_instances.pg` (XOR; single score storage)

## Why no code fix is shipped here
Implementing per-member group scores requires new per-member override storage, a
DB migration, new UI, and read-path changes across the gradebook, score export,
and LTI grade sync — plus design decisions (does an override survive regrade? how
is it represented in CSV/LTI?) that belong to maintainers. That is far beyond a
smallest-sufficient fix and is not safe to author blind. Outcome: a fork ISSUE
that documents the limitation with empirical proof, not a PR.
