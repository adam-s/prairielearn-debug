### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#14242`](https://github.com/PrairieLearn/PrairieLearn/issues/14242)

**Summary:** A publicly shared assessment whose course instance is *not* publicly shared returns 404 on its public questions page, even though the assessment itself is shared and that page enforces its own per-assessment sharing check.

**Affected area:** Question sharing → public assessment questions page (`/pl/public/course_instance/:id/assessment/:id/questions`).

**Steps to reproduce:**
1. Enable `question-sharing` for a course.
2. Publicly share a single assessment (`"shareSourcePublicly": true` on the assessment) but leave its course instance *not* publicly shared (`"shareSourcePublicly": false` on the course instance). This is a valid state — sync allows it.
3. Open the assessment's public questions link: `/pl/public/course_instance/<ci_id>/assessment/<a_id>/questions`.

**PrairieLearn URL (if applicable):** `/pl/public/course_instance/:course_instance_id/assessment/:assessment_id/questions`

**Expected:** The publicly shared assessment's questions page renders (HTTP 200).

**Actual:** HTTP 404. The shared middleware `authzPublicCourseOrInstance` rejects the request because the *course instance* is not publicly shared, before the assessment page can run its own (correct) per-assessment sharing check.

```
Error: Not Found
    at <anonymous> (/PrairieLearn/apps/prairielearn/src/middlewares/authzPublicCourseOrInstance.tsx:72:13)
```

**Environment:** Reproduced on `master` (commit `e21c3f14`) in the PrairieLearn debug harness · persona: any (public page) · Chromium.
