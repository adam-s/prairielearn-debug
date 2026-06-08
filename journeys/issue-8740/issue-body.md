## Summary

The element-extensions test (`apps/prairielearn/src/tests/courseElementExtension.test.ts`) runs
against the bundled **`exampleCourse`** and relies on **`testCourse`** having no element extensions.
It should use **`testCourse`** instead, for consistency with the rest of the test suite and because
`testCourse` is the dedicated fixture course where we can build corner cases without touching the
shipped demo course.

Upstream issue: https://github.com/PrairieLearn/PrairieLearn/issues/8740

## Background

This was raised in the review of #8681
(https://github.com/PrairieLearn/PrairieLearn/pull/8681#discussion_r1370814993): the dynamic-script
extension fixture was added to `exampleCourse` "solely for tests," and the suggestion was to put
test-only extension content in `testCourse` instead. Today the test:

- loads extensions from `exampleCourse/elementExtensions/extendable-element` and asserts the four
  shipped extensions are present;
- loads from `testCourse/elementExtensions` and asserts it is **empty** (i.e. it depends on
  `testCourse` having no `elementExtensions` directory);
- boots a server with `exampleCourse` and checks that the `demo/custom/extension` question's page
  pulls in the extension CSS/JS, the dynamic `d3` import, and the client-files image.

## Proposed change

- Add the `extendable-element` element, its four extensions, and a small question that uses it to
  `testCourse` (mirroring the existing `exampleCourse` fixtures and the `testCourse/questions/customElement`
  convention).
- Point all three parts of the test at `testCourse`.
- Replace the "no extensions to load" assertion (which depended on `testCourse` having none) with a
  self-contained corner case that loads from a non-existent directory, so it no longer relies on the
  course's contents.

## Acceptance criteria

- `courseElementExtension.test.ts` passes against `testCourse`.
- No other `testCourse`-based test regresses from the added fixtures.
