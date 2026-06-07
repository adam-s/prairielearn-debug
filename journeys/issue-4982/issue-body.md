### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#4982`](https://github.com/PrairieLearn/PrairieLearn/issues/4982)

**Summary:** for file-upload questions, the uploaded file contents (base64, stored under `submitted_answer._files`) are dumped into the `Submitted answer` column of the assessment submission CSVs, bloating the cell and breaking CSV parsing.

**Affected area:** instructor → assessment → Downloads → `*_all_submissions.csv`, `*_final_submissions.csv`, `*_best_submissions.csv`.

**Steps to reproduce:**
1. Have an assessment with a `pl-file-upload` question and at least one student file submission.
2. As instructor, go to the assessment's Downloads page.
3. Download `*_all_submissions.csv` (or final/best) and open it.

**PrairieLearn URL (if applicable):** `/pl/course_instance/:id/instructor/assessment/:id/downloads`

**Expected:** the `Submitted answer` column omits the `_files` payload (files are available separately via the `*_files.zip` exports); the CSV stays well-formed. This is how `*_submissions_for_manual_grading.csv` already behaves after issue #2409.

**Actual:** the full base64 `_files` blob is embedded in the `Submitted answer` cell, e.g.
`{"c":16,"_files":[{"name":"answer.pdf","contents":"U0VOVElO…"}]}`, which breaks the CSV format for Excel and Linux `cut`.

**Environment:** reproduced on `origin/master` (commit e21c3f14) via the PrairieLearn debug harness · persona: instructor. A fix-proposal PR accompanies this issue.
