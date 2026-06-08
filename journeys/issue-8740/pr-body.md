# Use `testCourse` for the element-extensions test

Closes #8740 (upstream: https://github.com/PrairieLearn/PrairieLearn/issues/8740)

## What & why

`apps/prairielearn/src/tests/courseElementExtension.test.ts` ran against the bundled
`exampleCourse` and relied on `testCourse` having no element extensions. Per #8740 (originating in
the #8681 review, comment r1370814993), test-only extension content belongs in `testCourse`, the
dedicated fixture course — not in the shipped demo course.

This migrates the test to `testCourse` by adding equivalent extension fixtures there and repointing
the test. Behavior asserted by the test is unchanged: the extension asset URLs are keyed on the
`element/extension` directory names, not on the course, so copying the fixtures verbatim keeps every
assertion identical.

## Changes

**New `testCourse` fixtures** (byte-identical copies of the `exampleCourse` fixtures):
- `testCourse/elements/extendable-element/` — the custom element that renders one card per loaded extension.
- `testCourse/elementExtensions/extendable-element/{example-extension,extension-cssjs,extension-fileio,extension-clientfiles}/`
  — incl. `extension-cssjs`'s dynamic `d3` dependency and `extension-clientfiles`'s client-files image.
- `testCourse/questions/customElementExtension/` — a question containing just `<extendable-element>`,
  mirroring the existing `testCourse/questions/customElement` convention (`topic: "Custom"`, fresh UUID).

**Test changes** (`courseElementExtension.test.ts`):

```diff
-import { EXAMPLE_COURSE_PATH, TEST_COURSE_PATH } from '../lib/paths.js';
+import { TEST_COURSE_PATH } from '../lib/paths.js';
@@
-    const extDir = path.resolve(EXAMPLE_COURSE_PATH, 'elementExtensions');
+    const extDir = path.resolve(TEST_COURSE_PATH, 'elementExtensions');
@@
-    it('should correctly load extensions from example course', async () => {
+    it('should correctly load extensions from the test course', async () => {
@@
-    it("shouldn't fail when there are no extensions to load", async () => {
-      const extensions = await freeform.loadExtensions(
-        path.join(TEST_COURSE_PATH, 'elementExtensions'),
-        path.join(TEST_COURSE_PATH, 'elementExtensions'),
-      );
+    it("shouldn't fail when there are no extensions to load", async () => {
+      const noExtensionsDir = path.join(TEST_COURSE_PATH, 'nonexistentElementExtensions');
+      const extensions = await freeform.loadExtensions(noExtensionsDir, noExtensionsDir);
@@
-    beforeAll(helperServer.before(EXAMPLE_COURSE_PATH));
+    beforeAll(helperServer.before(TEST_COURSE_PATH));
@@
-    const testQid = 'demo/custom/extension';
+    const testQid = 'customElementExtension';
```

Since `testCourse` now ships extensions, the "no extensions to load" case loads from a non-existent
directory instead of `testCourse/elementExtensions`; `loadExtensions` returns `{}` on `ENOENT`, so
the empty-result assertion holds and no longer depends on the course's contents.

**Doc comment fix** (`chunks.test.ts`): the comment "`testCourse` doesn't include an
`elementExtensions` directory" is no longer true; reworded. The surrounding `fs.ensureDir` already
operated on a temp copy and is idempotent, so no behavior change.

## Why it's correct

The element/extension directory names are preserved, so the rendered asset paths the test asserts
(`extendable-element/extension-cssjs/extension-cssjs.{js,css}`, the `d3` importmap entry, and the
`extension-clientfiles/.../cat-2536662_640.jpg` image) are byte-for-byte the same as before — only
the course they live in changed. `d3` resolves from `apps/prairielearn`'s own dependency, so the
dynamic import works in any course.

## Blast radius

- **Only two** places assumed `testCourse` had no extensions: this test (handled by the
  non-existent-dir corner case) and a now-corrected doc comment in `chunks.test.ts` (which builds its
  own `elementExtensions` dir in a temp copy, so the real fixtures don't affect it).
- `testCourseQuestions.test.ts` auto-tests a hardcoded list of qids — the new question is not picked
  up. `accessibility/index.test.ts` crawls route templates with one representative question id, not
  every question. No test asserts a `testCourse` question/element count.
- The new fixtures sync **without warnings**: they are verbatim copies of the already-clean
  `exampleCourse` fixtures, and the new question's `Custom` topic is auto-created implicitly — exactly
  as for the existing `customElement` question. Verified in the warm container: a sync of `testCourse`
  reports `status: complete` / `hadJsonErrorsOrWarnings: false`, and `customElementExtension`'s
  `sync_warnings`/`sync_errors` columns are identical to the existing clean `customElement` question.
  So the `hadJsonErrorsOrWarnings` sync gate in `helperServer.before` stays satisfied.
- `exampleCourse`'s `demo/custom/extension` demo is left intact, so the user-facing demo of element
  extensions is unaffected. (A maintainer who reads #8740 as also *removing* the `exampleCourse`
  copy can do so as a follow-up; that would drop the only shipped end-to-end demo of the feature, so
  it's left as a separate product decision.)

## Testing

Run in a warm Docker container against this branch (this is a test-hygiene refactor, so there is no
product bug to show RED on base; the proof is GREEN-on-`testCourse` plus no neighbor regression):

- `courseElementExtension.test.ts` — **7/7 passing** against `testCourse` (the four
  extension-loading unit tests + the three server/asset checks on the new `customElementExtension`
  question).
- Neighboring `testCourse`-based suites all green with the added fixtures:
  - `chunks.test.ts` — 29/29 (incl. the `elementExtensions` chunk test, which now tars real content).
  - `testCourseQuestions.test.ts` — 6/6 (hardcoded qid list; new question not auto-discovered).
  - `accessibility/index.test.ts` — 1/1 ("All pages pass accessibility checks").

No SQL/schema change → no query performance audit needed. No user-facing rendered surface changes
(test infrastructure + fixtures only) → no before/after screenshots needed.

## Note on overlap

Open PR #15177 ("Fix test deprecations…") rewrites this file's `test.sequential(...)` calls in the
second `describe` block; that's orthogonal to this course switch but will conflict textually if both
land. Whoever merges second can rebase. This PR keeps `test.sequential` to match current `master`.
