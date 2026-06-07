# Description

**What this fixes:** errors raised by a question's `file()` (dynamic file generation) are now surfaced on the instructor question preview page instead of being silently swallowed.

| Before (refresh after a `file()` failure) | After (same refresh, with the fix) |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-805/evidence-assets/02-refresh-new-variant-still-no-error.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-805/evidence-assets/02-fixed-refresh-shows-error.jpg) |
| *The preview shows a clean question — no error panel (only the sidebar "Issues" badge hints at it). The refresh generated a new variant, so the error attached to the previous variant is never shown.* | *The fresh load pins the variant via `?variant_id=`; refreshing re-shows the same variant and the recorded `file()` error appears as a course-issue panel (student message + traceback) right on the preview.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#805`](https://github.com/PrairieLearn/PrairieLearn/issues/805)

**Root cause:** `apps/prairielearn/src/pages/instructorQuestionPreview/instructorQuestionPreview.ts` (GET `/`) generated a **brand-new variant on every load lacking a `variant_id`** (`getAndRenderVariant(null, …)` → `ensureVariant`). A `file()` error is recorded against the specific variant whose dynamic file was requested (`getDynamicFile` → `writeCourseIssues` in `question-variant.ts`), and the preview shows the issues of the variant it renders. Because a plain refresh has no `variant_id`, it always swaps in a fresh variant whose `file()` has never run — so the recorded error (on the previous variant) is never the one displayed.

**The change (before → after):**

```ts
// before — a variant_id-less load always makes (and renders) a NEW variant
const variant_id = req.query.variant_id ? IdSchema.parse(req.query.variant_id) : null;
// req.query.variant_id might be undefined, which will generate a new variant
await getAndRenderVariant(variant_id, variant_seed, res.locals, { questionRenderContext });

// after — a variant_id-less load creates a variant and redirects with it pinned,
// so refresh re-shows the SAME variant (and its recorded file() error)
const variant_id = req.query.variant_id ? IdSchema.parse(req.query.variant_id) : null;
if (variant_id == null) {
  const question_course = await getQuestionCourse(res.locals.question, res.locals.course);
  const variant = await ensureVariant({
    question_id: res.locals.question.id,
    instance_question_id: null,
    user_id: res.locals.user.id,
    authn_user_id: res.locals.authn_user.id,
    course_instance: res.locals.course_instance ?? null,
    variant_course: res.locals.course,
    question_course,
    options: { variant_seed },
    require_open: false,
    client_fingerprint_id: res.locals.client_fingerprint_id ?? null,
  });
  const params = getSearchParams(req);
  params.set('variant_id', variant.id.toString());
  params.delete('variant_seed'); // the variant now exists
  res.redirect(
    url.format({
      pathname: `${res.locals.urlPrefix}/question/${res.locals.question.id}/preview`,
      search: params.toString(),
    }),
  );
  return;
}
await getAndRenderVariant(variant_id, variant_seed, res.locals, { questionRenderContext });
```

**Why this is correct:**
- The error-surfacing path already works for a *preserved* variant — viewing the same variant explicitly (`?variant_id=V`) shows the full "Issue" panel with the `file()` traceback. The only defect was that a refresh didn't preserve the variant. Pinning it in the URL is the minimal change that keeps the recorded error on screen.
- It mirrors this file's own POST handlers (grade / save / report_issue), which already `redirect(... '?variant_id=' + variant_id)`, and matches exactly what the issue author (a maintainer) prescribed.
- "New variant" keeps working: its link targets the bare `/preview` path, which now creates a fresh variant and pins it.

**Regression check (blast radius):**
- **Changed symbol:** the GET `/` handler of `instructorQuestionPreview`. It now calls `ensureVariant` (already exported from `question-variant.ts`) before rendering on the `variant_id`-less path. No other route, model, or component changed.
- **Why create-then-redirect (not render-then-redirect):** `getAndRenderVariant` also writes course issues for **render-phase** errors. Redirecting *after* a render would double-record a render issue for questions whose `render()` raises. Creating the variant with `ensureVariant` (which does not render) before redirecting avoids that.
- **Unchanged behavior:** an explicit `?variant_id=` is rendered as-is (no redirect, no loop) — covered by a passing test; successful `file()` downloads are unaffected (only variant resolution changed); `variant_seed` is honored (`ensureVariant({ options: { variant_seed } })`) then dropped from the redirect URL.
- **Neighbors (all green):** `variantAccess` (23) — directly exercises the instructor preview + `generatedFilesQuestion`; `sharedQuestionPreview`, `issues`, `redirects` (779 combined); `courseElementExtension`.
- **Tests updated to the new behavior (intent preserved):** the new redirect means every entry point into the instructor preview (the `qid/<qid>` redirect route, and "create question") now lands on `…/preview?variant_id=<N>` instead of the bare preview URL. Four existing assertions hard-coded the old landing URL; they were updated to assert the same preview *pathname* plus a pinned `variant_id` (in `instructorQuestions.test.ts` QID-redirect, and `instructorQuestionsCreation.test.ts`). The coverage (right question → right preview) is unchanged.
- **Not touched:** `publicQuestionPreview` has the identical non-redirecting GET handler and the same latent churn, but public previews intentionally do not report issues (its `report_issue` POST is a no-op), so the `file()`-error symptom doesn't apply there. Left out of scope to keep the fix minimal; happy to extend it if maintainers prefer the previews stay consistent.

**Alternatives considered:**
- *Render once, then redirect with the rendered variant's id* — smaller diff, but double-records render-phase issues on the first load (rejected, see above).
- *Show the most recent variant's issues without redirecting* — wouldn't make refresh stable and diverges from the established `?variant_id=` idiom the POST handlers use.

```mermaid
sequenceDiagram
  participant B as Browser
  participant P as instructorQuestionPreview (GET)
  Note over B,P: before — refresh keeps making new variants
  B->>P: GET /preview (no variant_id)
  P-->>B: 200 render NEW variant V2 (V1's file() error not shown)
  Note over B,P: after — variant pinned, refresh is stable
  B->>P: GET /preview (no variant_id)
  P-->>B: 302 -> /preview?variant_id=V1
  B->>P: GET /preview?variant_id=V1  (refresh re-sends this)
  P-->>B: 200 render V1 (file() error panel shown)
```

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** author a question whose `file()` raises (the test ships `testCourse/questions/brokenDynamicFile`), open its instructor preview, trigger the dynamic file (records a course issue against the current variant), then refresh — the preview shows no error because a new variant is generated.

**Regression test added:** `apps/prairielearn/src/tests/instructorQuestionPreviewFileError.test.ts` — fails on the base branch, passes with this change. Three cases: (1) a `variant_id`-less preview redirects to a pinned `variant_id`; (2) after triggering the `file()` error, refreshing re-shows the same variant and the "Error creating file" panel is visible; (3) an explicit `variant_id` is rendered as-is (no redirect). Toggling the fix off makes (1) and (2) fail.

**Neighbors:** `variantAccess` (23), `sharedQuestionPreview` + `issues` + `redirects` (779), `instructorQuestions` + `instructorQuestionsCreation` (229), `courseEditor` + `instructorBreakVariants` (153) — all green.

**Full suite:** `vitest run` (whole repo) — 8597 passed, 0 failed (the only non-pass is an environmental vitest fork-teardown timeout when running the entire suite single-worker in a memory-capped container; no assertion failures, unrelated to this change).

**Manual verification:** the before/after screenshots above (instructor preview of a question whose `file()` raises; refresh after the error).

# Comparison with open PR

I solved this blind, then checked for a competing upstream PR. **There is no open PR for #805:** the issue's GitHub timeline links no pull request, no open PR references #805 (the only match is an unrelated Dependabot archiver bump), and no open PR touches the suspect files. The merged PR #13712 ("Generate dynamic files during question testing") is related but addresses question **testing**, not the preview-refresh surfacing, and does not resolve this issue. So there was no alternative approach to weigh against.
