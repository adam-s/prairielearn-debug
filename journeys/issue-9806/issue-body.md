### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#9806`](https://github.com/PrairieLearn/PrairieLearn/issues/9806)

**Summary:** When a student saves a submission in a `pl-file-editor` element, the "Submitted answer" submission panel renders blank, so students believe their answer was not saved.

**Affected area:** Question rendering → submission panel for the `pl-file-editor` element.

**Steps to reproduce:**
1. Create a question whose `question.html` has a `pl-file-editor` and no `<pl-submission-panel>` preview (the default authoring shown in the docs sample).
2. As a student, type into the editor and click **Save**.
3. Open the "Submitted answer" panel for that submission.

**Expected:** The submission panel shows some representation of the saved file (its name and/or contents), the way other input elements show their submitted answer by default.

**Actual:** The submission panel body is empty — no file name, no contents, no confirmation — even though the file was saved.

**Environment:** Reproduced on current `master` (base `e21c3f14`). Persona: student. The submitted file is present in `data["submitted_answers"]["_files"]`, but `pl-file-editor`'s `render()` returns `""` for any panel other than `question`, so nothing is drawn in the submission panel.
