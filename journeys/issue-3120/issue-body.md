### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#3120`](https://github.com/PrairieLearn/PrairieLearn/issues/3120)

**Summary:** On an exam, re-submitting an answer identical to the one just graded consumes another attempt on the instance question, lowering the value of the remaining attempts — there is no benefit, only a penalty.

**Affected area:** Auto-grading of an instance question (student → assessment instance → question → Save & Grade).

**Steps to reproduce:**
1. Start an exam whose question allows several attempts with decreasing per-attempt points (e.g. `autoPoints: [3, 1]` or `[13, 13, 8, 0.5, 0.1]`).
2. Enter a wrong answer and click "Save & Grade".
3. Without changing the answer, click "Save & Grade" again.

**PrairieLearn URL (if applicable):** /pl/course_instance/:id/instance_question/:id/

**Expected:** The identical re-submission is rejected as "invalid, not gradable" (like a blank answer): it does not consume an attempt, and the remaining attempts keep their value.

**Actual:** The identical re-submission is graded as a fresh attempt: `number_attempts` advances, an entry is consumed from `points_list`, and the next attempt is worth less.

**Environment:** reproduced on current `master` (harness base commit `e21c3f14`) · persona: student · Chromium.
