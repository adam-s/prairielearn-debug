# Fix summary — issue-805: `file()` errors not shown on instructor question preview

Upstream issue: https://github.com/PrairieLearn/PrairieLearn/issues/805
(Page formerly `instructorQuestion`, now `instructorQuestionPreview`.)

## Problem (plain language)
When a question's `server.py` `file()` (dynamic file generation) raises, the
instructor never sees the error on the question **preview** page — the question
just renders normally, so a broken downloadable file is invisible to the author.

## Root cause
The error-recording path itself works: requesting a dynamic file whose `file()`
raises records a course issue against **that variant** (`getDynamicFile` →
`writeCourseIssues`). The instructor preview page renders the issues attached to
the variant it is showing.

The bug is variant churn. The instructor preview GET handler
(`instructorQuestionPreview.ts`) generated a **brand-new variant on every load
that lacked a `variant_id`** (`getAndRenderVariant(null, …)` → `ensureVariant`).
A plain page load/refresh carries no `variant_id`, so each visit shows a *fresh*
variant whose `file()` has never run — the just-recorded error (attached to the
*previous* variant) is never the one rendered. The error exists in the DB (the
"Issues" badge increments) but is never surfaced on the variant in view.

## What changed and why
`apps/prairielearn/src/pages/instructorQuestionPreview/instructorQuestionPreview.ts`
— GET `/` handler: when the request has no `variant_id`, create/resolve the
variant and **redirect to the same page with `?variant_id=` pinned** (dropping
`variant_seed`, now consumed). After the redirect the browser sits on the pinned
URL, so refreshing re-requests the **same** variant and its recorded `file()`
error stays visible. A fresh variant now requires clicking **New variant**
(whose link already targets the bare `/preview` path → creates + pins a new one).

This mirrors the file's own POST handlers (grade / save / report_issue), which
already `redirect(... '?variant_id=' + variant_id)`, and matches the behavior the
issue author (a maintainer) prescribed.

```ts
// before
const variant_id = req.query.variant_id ? IdSchema.parse(req.query.variant_id) : null;
// req.query.variant_id might be undefined, which will generate a new variant
await getAndRenderVariant(variant_id, variant_seed, res.locals, { questionRenderContext });

// after
const variant_id = req.query.variant_id ? IdSchema.parse(req.query.variant_id) : null;
if (variant_id == null) {
  const question_course = await getQuestionCourse(res.locals.question, res.locals.course);
  const variant = await ensureVariant({ question_id: res.locals.question.id, instance_question_id: null,
    user_id: res.locals.user.id, authn_user_id: res.locals.authn_user.id,
    course_instance: res.locals.course_instance ?? null, variant_course: res.locals.course,
    question_course, options: { variant_seed }, require_open: false,
    client_fingerprint_id: res.locals.client_fingerprint_id ?? null });
  const p = getSearchParams(req); p.set('variant_id', variant.id.toString()); p.delete('variant_seed');
  res.redirect(url.format({ pathname: `${res.locals.urlPrefix}/question/${res.locals.question.id}/preview`,
    search: p.toString() }));
  return;
}
await getAndRenderVariant(variant_id, variant_seed, res.locals, { questionRenderContext });
```

### Why correct
The error surfacing already works for a *preserved* variant (proven below); the
only defect was that a refresh didn't preserve the variant. Pinning the variant
in the URL — so the address bar carries it and refresh re-sends it — is the
minimal change that makes the recorded error persist on screen, and is exactly
how the page's POST handlers already behave.

### Why create-then-redirect (not render-then-redirect)
`getAndRenderVariant` also writes course issues for **render-phase** errors. If
the un-pinned request rendered first and then redirected, a question whose
`render()` raises would record the issue twice (once per render). Creating the
variant with `ensureVariant` (no render) before redirecting avoids that
double-record. (Red-teamed; see below.)

## Evidence (empirical before/after)

**Harness journey** (testCourse question `brokenDynamicFile`, `file()` raises):
- BEFORE (`screenshots-before/02-refresh-new-variant-still-no-error.jpg`):
  after triggering the file() error and refreshing, the preview shows a clean
  question with NO error panel; only the sidebar "Issues" badge reads 1. The
  variant changed on refresh (07:58:39 → 07:58:41).
- Contrast (`screenshots-before/03-same-variant-shows-error.jpg`): viewing the
  *same* variant explicitly (`?variant_id=V1`) DOES show the red "Issue" panel
  with "Error creating file: file.txt" + the Python traceback — proving the
  surfacing path works when the variant is preserved.
- AFTER (`screenshots-after-fix/02-fixed-refresh-shows-error.jpg`): the fresh
  load redirects to a pinned `?variant_id=V`; refreshing that URL keeps the same
  variant and the red error panel ("Error creating file: file.txt" + traceback)
  is shown directly on the preview.

**Direct route check** (curl, fixed code):
- `GET /pl/course/2/question/218/preview` → `302 Location: …/preview?variant_id=3`
- `GET …/preview?variant_id=3` twice → variant 3 both times, `200`, no redirect.
- `GET …/preview` (bare) twice → 302 to variant 4, then 5 (New-variant flow:
  each fresh bare visit makes a new variant then pins it — correct).

**Regression test** `apps/prairielearn/src/tests/instructorQuestionPreviewFileError.test.ts`:
- With fix: 3/3 pass.
- Fix toggled off (base behavior): the two behavior tests fail (refresh shows a
  new variant; the error is never visible) — RED→GREEN confirmed.

## Red-team (sibling inputs)
- **file() that succeeds** — unaffected: only the variant-resolution path
  changed; a successful file() still downloads normally.
- **render() that raises** — the create-then-redirect order means render runs
  exactly once (on the pinned request), so render-phase issues are NOT
  double-recorded (the reason Option-B was chosen over render-then-redirect).
- **explicit `?variant_id=`** — covered by a passing test: shown as-is, no
  redirect (no infinite loop).
- **`variant_seed`** — preserved into `ensureVariant({ options: { variant_seed } })`,
  then dropped from the redirect URL (the variant now exists), matching the
  page's existing manual/normal-preview URL construction.
- **Other preview surfaces** — `publicQuestionPreview` has the identical
  non-redirecting GET handler and the same latent issue; left out of scope for
  this fix (public previews don't report issues — see its `report_issue`
  handler). Flagged in the PR.

## DOUBLE-UP verdict
Despite the task noting an open upstream PR, **none exists**: issue #805's
GraphQL timeline links no PR, no open PR references #805 (the only "805" hit is
an unrelated dependabot archiver bump), no open PR matches the fix content, and
no open PR touches any suspect file (`instructorQuestionPreview.ts`,
`generatedFilesQuestion.ts`, `question-variant.ts`, `publicQuestionPreview.ts`).
Treated as a normal (no-PR) contribution. The merged PR #13712 ("Generate
dynamic files during question testing") is *related* but addresses question
**testing**, not the preview-refresh surfacing — it does not resolve #805.

GENERALIZED reflection: see end of journey.
