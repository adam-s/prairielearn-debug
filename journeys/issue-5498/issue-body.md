### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#5498`](https://github.com/PrairieLearn/PrairieLearn/issues/5498)

**Summary:** When a question's `grade()` raises a fatal error, the submission is marked broken but the variant is not, so the student is stuck re-grading the same permanently-failing variant and can never progress.

**Affected area:** student → assessment instance → question (internal grading)

**Steps to reproduce:**
1. Open a Homework assessment containing a question whose `grade()` raises a fatal error (the bundled testCourse ships `brokenGrading`).
2. As a student, open the question and submit an answer with **Grade**.
3. Grading runs `grade()`, which throws — a red "Issue / Error grading submission" panel appears.
4. Reload or click "Try again": the same broken variant comes back with the same error. The student cannot get a working variant.

**PrairieLearn URL (if applicable):** `/pl/course_instance/:id/instance_question/:id/`

**Expected:** the variant is marked broken (like generation-time fatal errors already are), so the next load / "Try again" generates a fresh variant and the student can progress — including for `singleVariant` questions.

**Actual:** only `submissions.broken` is set; `variants.broken_at` stays NULL, so the broken variant is reused on every load and re-grade.

**Environment:** reproduced on `master` (commit e21c3f14) · persona: student · Chromium.
