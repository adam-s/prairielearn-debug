### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#14506`](https://github.com/PrairieLearn/PrairieLearn/issues/14506)

**Summary:** In the manual-grading rubric settings, the Positive/Negative grading
(starting-points) choice is shown even when the points the rubric applies to are 0, where both
options are identical and the setting is inert.

**Affected area:** instructor → assessment → manual grading → instance question → Rubric settings.

**Steps to reproduce:**
1. Have an assessment with a question that has **auto points only** (`autoPoints` set, no
   `manualPoints`), so `max_manual_points = 0` and `max_points > 0`.
2. As an instructor, open that question's manual grading page and expand **Rubric settings**.
3. Select **"Apply rubric to manual points (out of 0, keep auto points)"**.

**PrairieLearn URL (if applicable):**
`/pl/course_instance/:id/instructor/assessment/:aid/manual_grading/instance_question/:iqid`

**Expected:** The Positive/Negative grading radio group is hidden (its only effect — the starting
points — cannot differ from 0). This matches the original implementation, which hid the setting
when the rubric's total points were zero.

**Actual:** The radio group is always shown. Both radios represent the same value — the "Negative
grading" option reads "start at 0", identical to "Positive grading" — so the setting cannot be
changed and is meaningless.

**Environment:** reproduced on current `origin/master` (worktree base `e21c3f14`) · persona:
instructor · Chromium.
