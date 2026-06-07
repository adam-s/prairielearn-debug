# issue-14556: Publicly shared assessment doesn't validate questions shared from other courses

Source: https://github.com/PrairieLearn/PrairieLearn/issues/14556 (OPEN, no PR)

## Problem
The sync validation that enforces "a publicly-shared assessment (`shareSourcePublicly: true`) may
only contain publicly-shared questions" runs **only over same-course questions**. A cross-course
imported question (`@otherCourse/qid`) bypasses it entirely. If that imported question is shared
to the consuming course only via a **sharing set** (not `sharePublicly`/`shareSourcePublicly`),
sync succeeds with no error — but a public viewer of the assessment gets **404 Not Found** on the
question, because the public question page requires `share_publicly OR share_source_publicly`.

## Reproduce
1. Course A ("sharing course"): question `q` shared to Course B via a **sharing set only** (not public).
2. Course B ("consuming course"): an assessment with `shareSourcePublicly: true` that references `@A/q`.
3. Sync Course B with `checkSharingOnSync` on.
4. Sync succeeds (no `sharing_error`). Open the public assessment page -> the question 404s.

Smallest layer that exhibits it: the sync sharing-validation path
(`validateAssessmentSharedQuestions`), driven by the existing `questionSharing.test.ts`
two-course fixture. No browser needed — the missing `sharing_error` is the empirical evidence.

## Expected vs Actual
- Expected: sync of Course B fails with a `sharing_error` ("Assessment is publicly shared but
  contains questions which are not publicly shared"), same as the same-course case.
- Actual: sync completes cleanly; the cross-course non-public question is silently accepted, then
  404s for any public viewer.

## Root-cause hypothesis
SYNC / sharing validation. Two same-fact-encoding gaps:
- `course-db.ts::checkInvalidSharedAssessments` (line ~1963) filters to `qid in courseData.questions`
  — cross-course `@` refs are not in that map, so they are dropped before the publicness check.
- `fromDisk/assessments.ts::validateAssessmentSharedQuestions` (line ~724) validates that imported
  questions **exist / are reachable** (via sharing set *or* public) but never checks that they are
  **publicly shared** when the importing assessment is itself `shareSourcePublicly`.

The DB-side validator is the right home: it already runs the query that knows each imported
question's sharing status and has the assessments' `shareSourcePublicly` flags. The SQL
`get_imported_questions` must additionally project `q.share_publicly`/`q.share_source_publicly`.

Correctness anchor: `publicQuestionPreview.ts:28` authorizes a public question iff
`share_publicly OR share_source_publicly` — so that is exactly the rule a public assessment's
imported questions must satisfy.

Ring-0 suspect file(s) for trace injection:
- `apps/prairielearn/src/sync/fromDisk/assessments.ts` (`validateAssessmentSharedQuestions`)
- `apps/prairielearn/src/sync/fromDisk/assessments.sql` (`get_imported_questions`)

## Issue body
```
### Details

Raised from discussion on #14537. The sync process validates that, if an assessment is set to
shareSourcePublicly: true, then all questions is contains must be public (either sharePublicly or
shareSourcePublicly). However, this validation is only done for questions that are part of the same
course. If a public assessment in course A contains a shared question from course B, as far as I
could verify there is currently no validation in the sync process that ensures that the shared
question from course B is also public. The only validation is that the question in course B is
indeed shared, but it may be shared via sharing set.

Another issue is that the course instance process makes some assumptions about shared assessments,
in particular that the questions in shared assessments are always in the same course. This can be a
problem there too.
```

Maintainer confirmation (jonatanschroeder, 2026-03-31): created a public course instance +
assessment referencing shared questions (shared via sharing set) from another course, set both to
"share source publicly"; sync succeeded with no errors/warnings, but opening the shared question on
the public page gave "not found" since the question is not public.
