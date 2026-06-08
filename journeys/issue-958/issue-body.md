### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#958`](https://github.com/PrairieLearn/PrairieLearn/issues/958)

**Summary:** When the access rule in effect for an assessment instance grants no credit (credit = 0), grading still writes `assessment_instances.points` (and `score_perc`), so a student who works a question during a no-credit window gets points recorded — even though the attempt earns no credit.

**Affected area:** assessment instance scoring (`lib/assessment-grading.ts` → `updateAssessmentInstanceGrade`); visible in instructor → assessment → Students (Score/Points) and the score CSV/JSON export.

**Steps to reproduce:**
1. Create a Homework with two access rules: an earlier `credit: 100` window and a later window that is submittable but grants no credit (`active: true, credit: 0`).
2. As a genuine (non-staff) student who never opened the assessment during the credit window, start the assessment during the no-credit window and answer a question correctly.
3. Look at `assessment_instances.points` for that student (instructor instances page row detail, or the score export).

**PrairieLearn URL (if applicable):** `/pl/course_instance/:id/instructor/assessment/:aid/instances`

**Expected:** Under a no-credit access rule, working a question does not change the recorded points/score — it stays as it was (absent/NULL for a student who never attempted for credit). This lets a course distinguish "attempted for credit" from "never attempted," which is exactly what the upstream issue asks for.

**Actual:** The uncredited earned points are written to `assessment_instances.points` (e.g. a perfect no-credit attempt records full points). For a student who already had a for-credit score, a later no-credit practice attempt can even overwrite/inflate it. (`score_perc` is already protected from increasing by the no-decrease floor, so the defect is specifically in `points`.)

**Environment:** reproduced on current upstream `master` (worktree based at `e21c3f14`) · persona: genuine enrolled student (an instructor/admin gets a 100% staff-override credit and never hits this path) · backend/grading (no browser required to observe — visible directly in the DB).
