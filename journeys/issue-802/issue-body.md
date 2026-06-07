### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#802`](https://github.com/PrairieLearn/PrairieLearn/issues/802)

**Summary:** On a Homework, switching a question to `singleVariant: true` after a student has already submitted a correct answer makes PrairieLearn discard the student's answered variant on the next page load and generate a brand-new variant with different parameters, so the previously correct submission no longer applies.

**Affected area:** student → assessment instance → instance question (Homework, after a question is changed to `singleVariant: true` and re-synced)

**Steps to reproduce:**
1. Create a Homework with a question that has random parameters and `singleVariant: false` (e.g. an "add two numbers" question with random `a`, `b`).
2. As a student, open the question and submit the correct answer; it grades correct (the Homework closes that variant).
3. As course staff, change the question's `info.json` to `"singleVariant": true` and re-sync the course.
4. As the student, reload the same instance question.

**PrairieLearn URL (if applicable):** `/pl/course_instance/:id/instance_question/:id/`

**Expected:** The student keeps working on the same variant they already answered (a `singleVariant` question is meant to reuse one variant), and their correct submission is preserved.

**Actual:** A new variant with different random numbers replaces the answered one, so the student's previously correct answer appears lost / marked incorrect. Removing `singleVariant: true` or regenerating the question instance "fixes" it for the student (matching the original report).

**Environment:** reproduced on `origin/master` (base `e21c3f14`) · persona: student · Chromium.

**Root cause:** For Homework, the student question page (`apps/prairielearn/src/lib/question-render.ts`) calls `ensureVariant` with `require_open: true`. Homework closes a non-single-variant variant once it is graded correct (`apps/prairielearn/src/models/grading-job.sql`). After the flip to `single_variant`, `select_variant_for_instance_question` (`apps/prairielearn/src/lib/question-variant.sql`) skips the now-closed answered variant because `require_open` is true, so a new variant is generated.

**Proposed fix:** Require an open variant only when the question is not `single_variant` — a `single_variant` question should reuse its one variant regardless of open/closed state. A fix proposal with a regression test and before/after evidence is in the linked PR.
