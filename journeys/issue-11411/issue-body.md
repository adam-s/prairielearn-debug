### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#11411`](https://github.com/PrairieLearn/PrairieLearn/issues/11411)

**Summary:** In manual grading, the rubric editor's empty-items state offers a **"Disable rubric"** link whose wording implies a reversible toggle, but it permanently removes the rubric (soft-delete: the assessment question's `manual_rubric_id` is cleared) with **no confirmation** — inconsistent with the adjacent "Delete rubric" button, which was already given honest wording and a confirmation dialog.

**Affected area:** Instructor → manual grading → instance question → Rubric settings (the `RubricSettings` component, empty-items state).

**Steps to reproduce:**
1. As a student, submit an answer to a manually graded question.
2. As instructor, open Manual Grading for that instance question and expand "Rubric settings".
3. Add a rubric item and click "Save" (a rubric now exists).
4. Reopen "Rubric settings" and delete the only rubric row (trash icon) so the editor table is empty while the saved rubric still exists.
5. The empty-state row appears: *"This question does not have any rubric items. Add item, or **Disable rubric** to switch back to manual grade input."*

**PrairieLearn URL (if applicable):** `/pl/course_instance/:id/instructor/assessment/:aid/manual_grading/instance_question/:iqid`

**Expected:** The affordance's wording and flow match its effect — honest "delete" wording, gated by the same confirmation the sibling "Delete rubric" button already uses (it cannot be undone).

**Actual:** "Disable rubric" implies a reversible toggle and removes the rubric immediately with no confirmation, less safely than the adjacent "Delete rubric" + confirmation modal.

**Environment:** reproduced on current upstream `master` · persona: instructor · Chromium.
