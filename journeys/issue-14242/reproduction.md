# issue-14242: Public assessment questions page returns 404 if course instance is not publicly shared

Source: https://github.com/PrairieLearn/PrairieLearn/issues/14242 (OPEN, created 2026-02-26)

## Problem
A publicly-shared assessment's questions page
(`/pl/public/course_instance/:ci/assessment/:a/questions`) returns **404** whenever the
*course instance* is not itself publicly shared — even though the assessment IS publicly
shared and the page handler already enforces assessment-level sharing on its own.

## Reproduce
1. Enable the `question-sharing` feature flag for the course.
2. Course instance: `share_source_publicly = FALSE` (the CI is private).
3. Assessment inside it: `share_source_publicly = TRUE` (the assessment is public).
4. GET `/pl/public/course_instance/<ci_id>/assessment/<a_id>/questions`.

## Expected vs Actual
- Expected: 200 — the assessment's public questions render (the assessment is shared).
- Actual: 404 — blocked by the shared middleware before the page handler runs.

## Root-cause hypothesis  (CONFIRMED by code read)
Layer: server TS middleware (HTTP authz), not SQL/Python.

`apps/prairielearn/src/middlewares/authzPublicCourseOrInstance.tsx` lines **71-73**:
```ts
if (course_instance && !course_instance.share_source_publicly) {
  throw new HttpStatusError(404, 'Not Found');
}
```
This middleware is mounted at `app.use('/pl/public/course_instance/:course_instance_id(\d+)', [...])`
(server.ts ~1900-1917), so it runs for BOTH sub-routes:
- `/assessments`  (the CI-level list page — `publicAssessments.tsx`)
- `/assessment/:id/questions`  (the assessment-level page — `publicAssessmentQuestions.ts`)

The CI-level `share_source_publicly` gate is correct **only** for CI-level pages. The
assessment-questions handler **already** does the right per-assessment check itself:
```ts
// publicAssessmentQuestions.ts L21-26
if (!assessment?.share_source_publicly ||
    assessment.course_instance_id !== res.locals.course_instance.id) {
  throw new error.HttpStatusError(404, 'Not Found');
}
```
…so for that route the middleware's CI gate is both **wrong** (blocks a legitimately-shared
assessment) and **redundant** (the handler re-checks correctly).

Why the `/assessments` list page DOES need the CI gate: `selectAssessments` /
`select_assessments_for_course_instance` returns *all* assessments in the CI with no
`share_source_publicly` filter — rendering it for a private CI would leak the full
assessment list. So the gate must stay for CI-level routes, just not the assessment route.

**Ring-0 suspect file:** `apps/prairielearn/src/middlewares/authzPublicCourseOrInstance.tsx`
(the `course_instance.share_source_publicly` 404 branch, L71-73).

## Fix direction (smallest sufficient, idiom-matching)
Remove the CI-level `share_source_publicly` check from the *shared* middleware and apply it
**only to the CI-level routes** via the route chain (a dedicated middleware applied to
`/assessments`, not a URL-sniffing condition inside the shared middleware). Maintainer
`jonatanschroeder` explicitly required this shape on the rejected PR #14479:
"refrains from making any decisions based purely on the URL… ensure this check is only done
in relevant pages." Assessment route then relies on its own already-present check.

## Prior art / double-up
PR #14479 ("Allow viewing public assessments in a private course instance", by Martiim1904)
referenced this issue and was **CLOSED UNMERGED** on 2026-04-05 by maintainer `reteps`:
"this is a tricky / auth-related bug fix that we would prefer to originate / be driven by the
core team." So the bug is still unfixed on master. We solve blind, then compare (Part H).
Publishing is FORK-ONLY (a proposal), never upstream.
