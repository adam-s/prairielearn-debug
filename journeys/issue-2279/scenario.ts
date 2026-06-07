import { test, expect } from '@playwright/test';
import {
  setPersona,
  gotoRendered,
  shot,
  resetSteps,
} from '@pldebug/dev-tools/journey';

// issue-2279: an unrecognized pl-* element should raise an error (surfaced as a
// question Issue / error panel to course staff) instead of silently passing
// through.
//
// To reproduce, add a question to exampleCourse whose question.html contains an
// unrecognized pl-* tag, e.g.:
//   exampleCourse/questions/unrecognizedPlElement/question.html
//     <pl-nonexistent-element answers-name="x"></pl-nonexistent-element>
// then drop the golden DB so the course re-syncs, and point PREVIEW_URL at the
// synced question id. (The probe question is intentionally NOT committed to the
// fix branch — see fix-summary.md for the captured before/after evidence.)
//
// BEFORE fix: preview renders "successfully" — the bogus tag is silently dropped,
//             NO error panel / Issue is shown (see 01-question-preview.jpg).
// AFTER fix:  the render raises; the instructor preview shows a red Issue panel
//             "ValueError: Unknown element: pl-nonexistent-element"
//             (see 02-error-panel.jpg).
const PREVIEW_URL = '/pl/course/1/question/189/preview';

test('reproduce', async ({ page, context }) => {
  resetSteps();

  await setPersona(page, context, 'instructor');

  const prev = await gotoRendered(page, PREVIEW_URL);
  expect(prev.rendered, `preview broken: ${prev.reason} (http ${prev.status})`).toBe(true);

  await shot(page, 'question-preview');

  // AFTER-fix expectation: rendering raises, so the preview shows an error /
  // "Error rendering" panel naming the unrecognized pl-* element.
  // BEFORE fix: the bogus tag is silently dropped, no error panel — this
  // assertion FAILS pre-fix and PASSES post-fix.
  const errorPanel = page.getByText(/Unknown element: pl-nonexistent-element/i).first();
  await expect(
    errorPanel,
    'expected an error naming the unrecognized pl-* element',
  ).toBeVisible();

  await shot(page, 'error-panel');
});
