# issue-805: Errors from `file()` don't show up on instructorQuestion page

Source: https://github.com/PrairieLearn/PrairieLearn/issues/805
(Page formerly `instructorQuestion`, now `instructorQuestionPreview`.)

## Problem
When a question's `file()` server function (dynamic file generation) raises an
exception, the resulting course issue is never shown on the instructor question
**preview** page. The instructor sees nothing — no error panel, no "broken
variant" banner — so the bug is invisible to the question author.

## Reproduce
1. Author a question whose `server.py` `file()` raises, and whose
   `question.html` references that file via `<pl-file-download type="dynamic">`
   (so rendering the page emits a `generatedFilesQuestion/.../file` URL the
   browser then fetches).
2. As an instructor, open the question preview page
   (`.../question/:id/preview`, no `variant_id` in the URL).
3. The page renders variant **V1**. The browser fetches the dynamic file →
   `file()` raises → a course issue IS recorded, but **against V1**, *after*
   the page HTML was already sent.
4. Refresh the page. With no `variant_id` in the query string the GET handler
   generates a **new** variant **V2**. V2 has no issues yet (its file hasn't
   been fetched), so the page shows no error. Repeat forever → the error is
   never visible on the page.

## Expected vs Actual
- Expected: a raising `file()` surfaces as a course issue visible on the
  instructor question preview page, the same way render-phase / generate-phase
  errors do (red "errors occurred" panel on the variant).
- Actual: the course issue is created in the DB but never displayed, because
  each page load shows a *fresh* variant that hasn't triggered `file()` yet.

## Root-cause hypothesis
Layer: **server TS — Express route / variant lifecycle** (not Python; the
Python `file()` error path and `writeCourseIssues` already work).

The instructor question preview GET handler renders whatever variant the query
string names, and **creates a brand-new variant when none is named** (the
`getAndRenderVariant(null, …)` → `ensureVariant` path). Because a plain refresh
carries no `variant_id`, every refresh swaps in a new variant whose `file()`
hasn't run, so the just-recorded error (attached to the *previous* variant) is
never the one rendered. The fix the maintainer prescribes: when no `variant_id`
is present, create/resolve a variant and **redirect to the same URL with
`?variant_id=` set**, so refresh re-shows the same variant (and its recorded
file() error). This mirrors the existing POST handlers in the same file, which
already redirect with `?variant_id=${variant_id}`.

Ring-0 suspect file(s) for trace injection:
- `apps/prairielearn/src/pages/instructorQuestionPreview/instructorQuestionPreview.ts`
  — GET `/` handler (variant resolution; missing the redirect).
- supporting: `apps/prairielearn/src/lib/question-render.ts`
  (`getAndRenderVariant` → `ensureVariant` makes a new variant when
  `variant_id == null`); `apps/prairielearn/src/lib/question-variant.ts`
  (`getDynamicFile` → `writeCourseIssues`, the file() error path that already
  works once the right variant is pinned).

## Sibling page (same defect)
`apps/prairielearn/src/pages/publicQuestionPreview/publicQuestionPreview.ts`
has the identical non-redirecting GET handler. Whether to fix it too is a
scope decision (red-team note).

## DOUBLE-UP
Task states an open upstream PR targets this. GraphQL timeline for #805 shows
**no linked PR** (only cross-referenced Issues); content searches for an open
PR found none (the only "805" hit is an unrelated dependabot PR). Will re-check
during the DOUBLE-UP phase and record the verdict honestly (possibly "no open
PR found").

## Issue body
```
The reason for this bug is that the errors are only being shown when we re-render the same variant. But at the moment a page refresh generates a new variant, which doesn't yet have any errors because no files were downloaded yet.

To fix this, we need to add a variant query string to `instructorQuestion` to preserve the variant.

That is, if a request to `pages/instructorQuestion` does not contain a `variant_id` in the query string, create a new variant and redirect back to the same page with the `variant_id` set. If the `variant_id` is set then just show it.

This will make it so that pressing `refresh` on that page will always render the same variant, and you'll have to explicitly click `New variant` to get a new one.
```
