### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#805`](https://github.com/PrairieLearn/PrairieLearn/issues/805)

**Summary:** When a question's `file()` (dynamic file generation in `server.py`) raises, the resulting course issue is never shown on the instructor question preview page, so a broken downloadable file is invisible to the question author.

**Affected area:** instructor → course → questions → question preview (`instructorQuestionPreview`).

**Steps to reproduce:**
1. Author a v3 question whose `server.py` `file()` raises, referenced from `question.html` via `<pl-file-download type="dynamic">`.
2. As an instructor, open the question preview page (no `variant_id` in the URL).
3. Click the dynamic file link (or otherwise fetch the generated file) — `file()` raises and a course issue is recorded against the current variant.
4. Refresh the preview page.

**PrairieLearn URL (if applicable):** `/pl/course/:course_id/question/:question_id/preview`

**Expected:** the `file()` error surfaces on the preview page as a course-issue panel (red "Issue" box with the student message + traceback), the same way render-phase and generate-phase errors do.

**Actual:** the preview shows a clean question with no error panel. The error exists in the DB (the sidebar "Issues" badge increments) but is never shown on the variant in view, because each `variant_id`-less page load generates a *new* variant whose `file()` has never run — the recorded error stays attached to the previous variant.

**Environment:** reproduced on current `master` (base `e21c3f14`) · persona: instructor · Chromium (Playwright) + route-level vitest.
