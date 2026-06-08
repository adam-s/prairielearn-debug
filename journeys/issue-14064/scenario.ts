import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-14064: when question code raises a Python exception, the worker prints
// the traceback and exits, so Node only sees a generic process-exit error. Today
// that becomes the instructor message on the issue:
//   CourseIssueError: CodeCallerNative child process exited unexpectedly, code = 1
// The fix surfaces the REAL exception (RuntimeError: deliberately broken generate
// function) as the headline, with the full traceback unchanged in the Console log
// panel. We drive the real `brokenGeneration` fixture (generate() raises) and
// screenshot the rendered Instructor message.
//
// VARIANT=before captures the unfriendly headline (fix reverted in the worktree);
// VARIANT=after captures the friendly one (fix applied).
const VARIANT = process.env.PL_VARIANT ?? 'after';

// brokenGeneration question id in the synced exampleCourse (see setup.sh).
const QID = process.env.PL_BROKEN_QID ?? '211';
const previewUrl = `/pl/course/1/question/${QID}/preview`;

test('instructor message for a Python-exception issue', async ({ page, context }) => {
  resetSteps();

  // Instructor persona: sees the full issue panel (Instructor message + Console log).
  await setPersona(page, context, 'instructor');

  // Previewing the question runs generate(), which raises -> creates an issue
  // that renders inline on the preview page.
  const r = await gotoRendered(page, previewUrl);
  console.log(
    `[scenario ${VARIANT}] preview GET ${previewUrl} -> http ${r.status} rendered=${r.rendered} reason=${r.reason ?? ''}`,
  );
  expect(r.rendered, `preview broken: ${r.reason} (http ${r.status})`).toBe(true);

  // Render-gate on the ACTUAL subject: the "Instructor message:" row must be present.
  const msgRow = page.locator('tr', { has: page.locator('th', { hasText: 'Instructor message:' }) });
  await expect(msgRow, 'issue panel with Instructor message did not render').toBeVisible({
    timeout: 15000,
  });

  // Read the rendered instructor message text and log it (this IS the evidence).
  const instructorMessage = (await msgRow.locator('td').innerText()).trim();
  console.log(`[scenario ${VARIANT}] INSTRUCTOR MESSAGE = ${JSON.stringify(instructorMessage)}`);

  // Confirm the Console log (full traceback) panel is present in BOTH variants
  // (no information lost — the traceback is unchanged).
  const consoleLog = page.locator('text=Console log:');
  await expect(consoleLog, 'Console log panel (full traceback) should be present').toBeVisible();

  // Scroll the issue panel into view and screenshot the whole issue card.
  await msgRow.scrollIntoViewIfNeeded();
  await shot(page, `${VARIANT}-instructor-message`, { fullPage: true });

  if (VARIANT === 'after') {
    // The friendly Python exception is the headline; the generic process-exit
    // string is gone from the message.
    expect(
      instructorMessage,
      `after fix: expected the real RuntimeError in the instructor message, got: ${instructorMessage}`,
    ).toContain('RuntimeError: deliberately broken generate function');
    expect(
      instructorMessage,
      'after fix: generic process-exit string must NOT be in the headline',
    ).not.toContain('child process exited unexpectedly');
  } else {
    // BEFORE: the unfriendly generic process-exit string is the headline.
    expect(
      instructorMessage,
      `before fix: expected the generic process-exit string, got: ${instructorMessage}`,
    ).toContain('child process exited unexpectedly');
  }
});
