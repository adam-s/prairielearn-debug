# Fix summary — issue-14242

**Issue:** [PrairieLearn/PrairieLearn#14242](https://github.com/PrairieLearn/PrairieLearn/issues/14242)
— Public assessment questions page returns 404 if course instance is not publicly shared (OPEN).

## Root cause (one sentence)
The shared middleware `authzPublicCourseOrInstance.tsx` (lines 71-73) unconditionally
404s any public course-instance route when the course instance isn't publicly shared, so it
blocks the assessment-questions page even though that page is gated by its own per-assessment
`share_source_publicly` check — i.e. a publicly shared assessment in a private course instance
is unreachable.

## Empirical proof
- **Before:** `GET /pl/public/course_instance/1/assessment/1/questions` → **HTTP 404**. The
  dev error page's own stack trace named the line:
  `Error: Not Found at authzPublicCourseOrInstance.tsx:72:13`
  (screenshot `01-before-assessment-questions.jpg`).
- **After:** same URL → **HTTP 200**, full questions table renders
  (screenshot `01-after-assessment-questions.jpg`).
- The course-instance-level list `GET /pl/public/course_instance/1/assessments` stays
  **404** in both (CI is private — correct, no leak).

## The fix (smallest sufficient)
1. `authzPublicCourseOrInstance.tsx` — remove the CI-level `share_source_publicly` 404 branch
   (L71-73). The middleware still loads `res.locals.course_instance`, checks question-sharing
   enabled + sharing name.
2. New `ensurePublicCourseInstanceSharing.ts` — a dedicated middleware that 404s when the
   course instance is not publicly shared, reading the already-loaded
   `res.locals.course_instance` (zero new queries).
3. `server.ts` — apply that middleware **only** to the CI-level
   `/pl/public/course_instance/:id/assessments` route (which lists ALL assessments and must
   stay private). The assessment-questions route relies on its own per-assessment check in
   `publicAssessmentQuestions.ts`.

This matches the maintainer-required shape on the prior PR: no URL-sniffing inside the
middleware; the CI-share check is a middleware helper applied to the relevant route.

## Why correct + why safe
- The `/assessment/:id/questions` handler already enforces
  `assessment.share_source_publicly && assessment.course_instance_id === res.locals.course_instance.id`
  — so removing the redundant CI gate cannot expose a non-shared assessment.
- The `/assessments` list query (`select_assessments_for_course_instance`) returns ALL
  assessments with no sharing filter, so it must keep the CI gate — preserved via the new
  middleware.
- No SQL changed; no new queries (the new middleware reuses `res.locals.course_instance`).

## Red-team (5-case access matrix, all pass)
| CI shared | Assessment shared | Feature | /assessment/:id/questions | /assessments |
|---|---|---|---|---|
| ✓ | ✓ | on | 200 ✓ | 200 ✓ |
| ✗ | ✓ | on | **200 (fixed)** | 404 ✓ |
| ✗ | ✗ | on | 404 ✓ (page's own check) | 404 ✓ |
| ✓ | ✗ | on | 404 ✓ (page's own check) | 200 ✓ |
| ✓ | ✓ | **off** | 404 ✓ (feature gate) | 404 ✓ |

## Dual-test proof
- **Regression test** (added to `questionSharing.test.ts`, in the `Test publicly sharing an
  assessment` block): asserts the shared assessment's questions page is accessible AND the
  CI-level list 404s, when the CI is not publicly shared.
  - **RED on base** (fix reverted): 1 failed @ L1234 (`assert(assessmentPage.ok)`), 55 pass.
  - **GREEN with fix:** 56/56 pass.
- **Neighbors:** entire `questionSharing.test.ts` (56 tests) green with the fix.
- Typecheck: no errors in changed files; the live server boots and serves the route through
  the new middleware (200), and vitest boots the in-process server successfully.

## Double-up verdict (Part H) — vs CLOSED PR #14479
PR #14479 (by Martiim1904) referenced this issue and was **CLOSED UNMERGED** (2026-04-05) by
maintainer `reteps`: *"this is a tricky / auth-related bug fix that we would prefer to
originate / be driven by the core team."* — i.e. closed for **process** (core-team-driven),
not because the approach was wrong.

Solving blind, I converged on the **same core mechanism** (remove CI check from shared mw +
new `ensurePublicCourseInstanceSharing` on `/assessments`). Differences:
- **Mine is stricter:** my regression test also asserts the CI-level `/assessments` list
  **stays 404** (the no-leak negative case); #14479 tested only the positive case.
- **Mine reuses the existing `selectAssessmentByTid` model helper**; #14479 added a raw
  `sql.select_assessment` query (PL style prefers existing model helpers).
- **Mine restores shared state after the test** (self-contained); #14479 ordered its test
  before the re-share step.
- **Mine documents the middleware** with JSDoc explaining the assessment-vs-CI distinction.

Verdict: equivalent correctness (independent convergence validates the approach); ours has
slightly better test coverage (negative case) and follows the model-helper convention. This
is a fork-only proposal a maintainer could adopt directly.

## GENERALIZE candidate
Considered: "when an authz/access bug is in a shared middleware applied to a route prefix,
check whether a more specific handler already enforces the correct per-resource check before
adding/keeping a broad gate — move the broad gate to only the routes that need it." This is
already covered by existing invariants ("Smallest sufficient fix", "single source of truth",
"retire what the fix makes redundant", "trace existing consumers"). No new rule needed —
**change nothing.**
