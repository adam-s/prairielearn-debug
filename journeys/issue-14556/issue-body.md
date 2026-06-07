### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#14556`](https://github.com/PrairieLearn/PrairieLearn/issues/14556)

**Summary:** When a course's assessment is set `shareSourcePublicly: true` and imports a question from another course (`@otherCourse/qid`) that is shared to it only via a sharing set (not publicly), the sync process does not flag it as an error — but the imported question then 404s for any public viewer of the assessment.

**Affected area:** Course sync — sharing validation of publicly shared assessments containing cross-course imported questions.

**Steps to reproduce:**
1. Course A ("sharing course"): create a question and share it with Course B via a **sharing set only** (do not set `sharePublicly`/`shareSourcePublicly`).
2. Course B ("consuming course"): create an assessment with `shareSourcePublicly: true` that references the imported question via `@A/qid`.
3. Sync Course B (with sharing validation on).
4. Sync completes with no error. Open the public assessment page and click through to the imported question.

**PrairieLearn URL (if applicable):** `/pl/public/course_instance/:course_instance_id/assessment/:assessment_id/questions` → the imported question's public page.

**Expected:** Sync of Course B fails with a sharing error — "Assessment is publicly shared but contains questions which are not publicly shared" — exactly as it does when the non-public question is in the *same* course.

**Actual:** Sync succeeds silently. The imported question is not public, so a public viewer of the assessment gets `404 Not Found` on it (`publicQuestionPreview` requires `share_publicly OR share_source_publicly`).

**Environment:** reproduced on upstream `master` (base `e21c3f14`) via the PrairieLearn debug harness, exercising PL's own two-course sharing test fixture (`questionSharing.test.ts`). Backend sync-validation path; no browser-specific behavior. Confirmed independently by an upstream maintainer in the issue thread.
