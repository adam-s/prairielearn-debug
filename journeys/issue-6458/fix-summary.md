# issue-6458 — fix summary

**Outcome: FEATURE REQUEST (not a bug) — fork ISSUE filed with empirical proof, no PR.**

Upstream: https://github.com/PrairieLearn/PrairieLearn/issues/6458

## What was asked
Let an instructor change ONE group member's score on a group assessment while
leaving the rest of the team unchanged.

## What I found (empirical)
Reproduced on current master with a seeded 2-member team assessment:
- The instructor instance page exposes a single total-score control for the whole
  team; there is no per-member field.
- Editing it set `assessment_instances.score_perc = 90`, and BOTH members resolve
  to that exact same instance/score:
  ```
  instance 1 team=1 score_perc=90
  member member1@example.com -> shares instance 1 score_perc=90
  member member2@example.com -> shares instance 1 score_perc=90
  ```
- Screenshots: `01-team-instance-one-shared-score.jpg`,
  `02-single-total-score-popover.jpg`, `03-after-setting-team-score-90.jpg`,
  `04-gradebook-both-members-same-score.jpg` (in artifacts/screenshots).

## Root cause (why no per-member score exists)
By construction in the data model:
- `assessment_instances.user_team_xor` — a row is owned by a `user_id` XOR a
  `team_id`. A group assessment has exactly one team-owned instance with one score.
- `instructorGradebook.sql` fans that one `score_perc` to all members via
  `JOIN team_users`.
- All score-edit actions in `instructorAssessmentInstance.ts` act on that single
  shared instance id.
- No per-member override storage exists anywhere.

## Why no code fix
Implementing this is a new feature: per-member override storage + DB migration +
read-path changes (gradebook, CSV/JSON export, LTI grade sync) + UI, plus
maintainer design decisions (override lifecycle across regrades, export/LTI
semantics). That is far beyond a smallest-sufficient fix and unsafe to author
blind. The correct contribution is a fork issue documenting the limitation with a
reproduction, not a speculative PR.

## Files (analysis surfaces, NOT changed)
- `apps/prairielearn/src/pages/instructorAssessmentInstance/instructorAssessmentInstance.ts`
- `apps/prairielearn/src/pages/instructorGradebook/instructorGradebook.sql`
- `database/tables/assessment_instances.pg`

No PL source was modified. No regression test (no behavior change). No SQL changed.
