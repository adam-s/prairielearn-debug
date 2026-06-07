# Description

**What this fixes:** A publicly shared assessment whose course instance is *not* publicly shared now renders its public questions page (was a 404).

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14242/evidence-assets/01-before-assessment-questions.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14242/evidence-assets/01-after-assessment-questions.jpg) |
| *Public assessment questions page 404s — the error's own stack trace points at `authzPublicCourseOrInstance.tsx:72`.* | *Same URL now renders the questions table (HTTP 200).* |

The course-instance-level assessments list correctly stays private when the course instance is not publicly shared (no information leak):

![ci-list-404](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14242/evidence-assets/02-after-ci-assessments-list.jpg)
*`/pl/public/course_instance/:id/assessments` still returns 404 when the course instance is private.*

**Upstream issue:** [`PrairieLearn/PrairieLearn#14242`](https://github.com/PrairieLearn/PrairieLearn/issues/14242)

**Root cause:** `apps/prairielearn/src/middlewares/authzPublicCourseOrInstance.tsx` (lines 71-73) is mounted on the whole `/pl/public/course_instance/:id` prefix and unconditionally 404s when `course_instance.share_source_publicly` is false. That gate is correct for course-instance-level pages, but it also fires for `/assessment/:id/questions`, which is gated by its **own** per-assessment sharing check — so a publicly shared assessment in a private course instance is unreachable.

**The change (before → after):**

```ts
// authzPublicCourseOrInstance.tsx — before: this middleware (mounted on the whole
// /pl/public/course_instance/:id prefix) rejected EVERY sub-route when the course
// instance wasn't publicly shared, including assessment pages.
if (course_instance && !course_instance.share_source_publicly) {
  throw new HttpStatusError(404, 'Not Found');
}

// after: removed. The course-instance-share check now lives in a dedicated
// middleware applied only to the course-instance-level /assessments route:
//   ensurePublicCourseInstanceSharing.ts
if (!res.locals.course_instance.share_source_publicly) {
  throw new HttpStatusError(404, 'Not Found');
}
//   server.ts
app.use('/pl/public/course_instance/:course_instance_id(\\d+)/assessments', [
  (await import('./middlewares/ensurePublicCourseInstanceSharing.js')).default,
  (await import('./pages/publicAssessments/publicAssessments.js')).default,
]);
```

**Why this is correct:**
- The assessment questions handler already enforces the right check itself — `publicAssessmentQuestions.ts` 404s unless `assessment.share_source_publicly` **and** the assessment belongs to this course instance. Removing the redundant course-instance gate cannot expose a non-shared assessment.
- The `/assessments` list page must keep the course-instance gate: its query (`select_assessments_for_course_instance`) returns **all** assessments in the course instance with no sharing filter, so rendering it for a private course instance would leak the full list. That gate is preserved by the new middleware.
- No URL is inspected to make the decision — the check is a route-specific middleware, applied where it belongs.

**Regression check (blast radius):**
- **Changed symbol(s):** `authzPublicCourseOrInstance` (default export). Its mount points are `/pl/public/course/:id`, `/pl/public/course_instance/:id` (`server.ts`). The removed branch only affected the course-instance case; the course case never had a course-instance, so it is unchanged. `res.locals.course_instance` is still populated, so downstream handlers and the new middleware see it.
- **New symbol:** `ensurePublicCourseInstanceSharing` — applied only to `/pl/public/course_instance/:id/assessments`. It reads the already-loaded `res.locals.course_instance` (no new DB query).
- **Unchanged behavior:** the `/assessments` list stays 404 for a private course instance; non-shared assessments still 404 (their own check); the `question-sharing` feature gate still 404s when disabled. Covered by the existing `questionSharing.test.ts` suite (all green).
- **Not touched:** the public *course* / *question* routes (`/pl/public/course/...`) — they never carried a course-instance and are out of scope.
- **Red-team (siblings in the same class):** exercised the full access matrix against a running server — (course-instance shared × assessment shared × feature on/off). Only the intended case flips (private course instance + shared assessment: 404 → 200); every other combination is unchanged, including the two no-leak cases (non-shared assessment → 404 whether or not the course instance is shared).

**No SQL / query-plan impact:** no `.sql` files changed; the new middleware adds zero queries (it reuses `res.locals.course_instance`).

**Alternatives considered:**
- *Branch on the URL inside the shared middleware* (e.g. skip the check for assessment paths) — rejected: the codebase avoids decisions based on the raw URL, and it keeps two responsibilities in one middleware. A route-specific middleware is cleaner and is the shape maintainers asked for on the earlier attempt.
- *Leave the gate and special-case the assessment handler* — rejected: it would duplicate the per-assessment check that `publicAssessmentQuestions.ts` already does, and keep the wrong gate on the assessment route.

## Comparison with closed PR [#14479](https://github.com/PrairieLearn/PrairieLearn/pull/14479)

A previous community PR ([#14479](https://github.com/PrairieLearn/PrairieLearn/pull/14479), "Allow viewing public assessments in a private course instance") targeted this issue and was **closed unmerged** — the maintainer noted it is an auth-related fix the core team would prefer to drive, not that the approach was wrong. This fix was developed independently (without reading that PR's diff) and **converged on the same core mechanism**: remove the course-instance gate from `authzPublicCourseOrInstance`, add a dedicated `ensurePublicCourseInstanceSharing` middleware, and apply it to the `/assessments` route. That independent convergence is a good signal the approach is right.

Differences, honestly:
- **Test coverage:** this PR's regression test also asserts the course-instance-level `/assessments` list **stays 404** for a private course instance (the no-leak negative case); #14479 tested only the positive case (assessment page accessible).
- **Conventions:** this PR reuses the existing `selectAssessmentByTid` model helper in the test; #14479 added a raw `sql.select_assessment` query (PL style prefers existing `models/` helpers).
- **Self-containment:** this PR's test restores the shared state afterward so it doesn't depend on later sequential tests; #14479 ordered its test before the re-share step.
- **Docs:** the new middleware here carries JSDoc explaining the assessment-vs-course-instance distinction.

Verdict: equivalent correctness; this version adds the negative-case coverage and follows the model-helper convention.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** Enable `question-sharing`; set an assessment `shareSourcePublicly: true` while its course instance stays `shareSourcePublicly: false`; open `/pl/public/course_instance/<ci>/assessment/<a>/questions` → **404** (stack trace at `authzPublicCourseOrInstance.tsx:72`).

**Regression test added:** `apps/prairielearn/src/tests/questionSharing.test.ts` — "Access a publicly shared assessment whose course instance is NOT publicly shared". Asserts the assessment questions page is accessible *and* the course-instance assessments list 404s, with a private course instance.
- **Fails on `master`** (fix reverted): 1 failed at `assert(assessmentPage.ok)`.
- **Passes with this change.**

**Neighbors:** the full `questionSharing.test.ts` suite (56 tests) passes with the change.

**Manual verification:** the before/after screenshots above — public assessment questions page goes from 404 to a rendered questions table, while the course-instance assessments list stays 404 for a private course instance.
