## Add automated tests for the public questions page

Closes the coverage gap in PrairieLearn/PrairieLearn#8908.

> There are some automated tests for the instructor questions page, but the
> corresponding public facing page does not yet have automated tests.

### What this adds

A route/integration test for the public-facing **questions listing** page,
`GET /pl/public/course/:course_id/questions`
(`apps/prairielearn/src/pages/publicQuestions/publicQuestions.tsx`) — the public
counterpart of the instructor `course_admin/questions` page already covered by
`instructorQuestions.test.ts`.

New files:

- `apps/prairielearn/src/tests/publicQuestions.test.ts`
- `apps/prairielearn/src/tests/publicQuestions.test.sql`

This is a **pure test addition — no production code changes.**

### Test layer & why

The listing data is embedded in the page's initial HTML rather than fetched from
a separate endpoint: the React `QuestionsTable` is given only a `queryKey` and
falls back to `initialQuestions` (`QuestionsTable.tsx`, comment: *"public
questions page where data is embedded in the initial HTML and never refetched"*),
and `Hydrate` serializes the question props into a `<script
data-component-props>` tag and server-renders the table. So a shared question's
`qid`/`title` appear in `res.text()` and an unshared one's do not. The test
therefore asserts on the response body via `fetch` — the same idiom as
`sharedQuestionPreview.test.ts`.

### Seed state (mirrors the existing sharing tests)

- `features.enable('question-sharing')` — required, else the page 404s.
- `updateCourseSharingName({ course_id: '1', sharing_name: 'test-course' })` —
  required for a non-example course, else the page shows a "Missing sharing name"
  card.
- `addNumbers` → `share_publicly`; `addVectors` → `share_source_publicly`.
- `downloadFile` → left unshared — the negative control. Its `info.json`
  declares no sharing of any kind, and the seed never opts it in. (Note: some
  test-course questions, e.g. `orderBlocks`, declare `sharePublicly` in their
  `info.json` and are therefore *correctly* listed on the public page — those
  cannot serve as the unshared control.)

### Assertions

| # | Assertion |
|---|---|
| 1 | page loads (200) |
| 2 | `share_publicly` question listed (qid + title) |
| 3 | `share_source_publicly` question listed (qid + title) |
| 4 | unshared question **not** listed (filtering / access control) |
| 5 | Exam mode blocked (403) |
| 6 | nonexistent course → 404 |

### Correctness / blast radius

- **Pure test addition.** No production symbol changed; risk is confined to the
  two new files. No SQL/query change → no performance audit needed.
- **Would-catch-regression.** Assertion #4 fails if
  `select_public_questions_for_course` lost its
  `AND (q.share_publicly OR q.share_source_publicly)` predicate (unshared
  questions would leak). Assertion #3 specifically guards the
  `share_source_publicly` branch.
- **Neighbors unaffected.** Each `helperServer.before()` reinitializes the DB, so
  the new test shares no mutable state with `sharedQuestionPreview.test.ts`,
  `instructorQuestions.test.ts`, or `questionSharing.test.ts`.

### Proof

Pure coverage, so RED-on-base is N/A. Proof is: the test passes on `master`, and
it would catch a regression. Verified in a warm Docker container at base commit
`e21c3f14`:

- `publicQuestions.test.ts` — **6/6 pass**, including the unshared-excluded
  regression guard, Exam-mode 403, and nonexistent-course 404.
- Neighbors green alongside: `sharedQuestionPreview.test.ts` +
  `questionSharing.test.ts` (824 pass), `instructorQuestions.test.ts` (213 pass).
- `tsc --noEmit` clean for the new file.

This is a test-only change with no user-facing rendered output, so screenshots
are N/A.

> Generated as a fork-only proposal a maintainer could copy upstream.
