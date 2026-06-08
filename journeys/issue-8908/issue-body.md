## Add automated test coverage for the public questions page

Upstream issue: PrairieLearn/PrairieLearn#8908

> There are some automated tests for the instructor questions page, but the
> corresponding public facing page does not yet have automated tests.

### What's missing

The public-facing **questions listing** page —
`GET /pl/public/course/:course_id/questions`
(`apps/prairielearn/src/pages/publicQuestions/publicQuestions.tsx`) — has no
automated coverage. The instructor counterpart
(`course_admin/questions`) is covered by
`apps/prairielearn/src/tests/instructorQuestions.test.ts`, but the public page is
not.

To be precise about scope (these exist and are *not* the gap):

- `sharedQuestionPreview.test.ts` covers the public question **preview** page
  (`/pl/public/course/:id/question/:qid/preview`), not the listing.
- `questionSharing.test.ts` covers the public **course-instance assessments** and
  **assessment-questions** pages, not the course questions listing.
- The accessibility suite iterates the route for a11y only, not for content or
  access control.

### Proposed coverage

A route/integration test (`publicQuestions.test.ts`) mirroring the
`sharedQuestionPreview.test.ts` / `instructorQuestions.test.ts` idiom
(`helperServer` + `fetch`), asserting:

- the page loads (200) when `question-sharing` is enabled and the course has a
  sharing name;
- a `share_publicly` question is listed (qid + title);
- a `share_source_publicly` question is listed (qid + title);
- a non-shared question is **not** listed (the access-control / filtering
  guarantee — also the regression guard);
- access is blocked in Exam mode (403);
- a nonexistent course returns 404.

### Notes

The listing data is embedded in the page's initial HTML (the React table falls
back to `initialQuestions` with no client `queryFn`), so body-substring
assertions on `res.text()` are the appropriate layer — the same approach
`sharedQuestionPreview.test.ts` uses.
