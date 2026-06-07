import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-12696 — Issues can have invalid mailto links.
//
// setup.sh seeds a course-level open issue whose reporter uid is
// "hax#er@example.com". We open the course-level issues list as an instructor,
// find the reporter mailto link, and record its href. With the buggy code the
// '#' makes the href a malformed mailto (recipient corrupted, subject/body lost
// in a fragment); with the fix the recipient is encoded and the link is valid.

const ADVERSARIAL_UID = 'hax#er@example.com';

test('reproduce', async ({ page, context }) => {
  resetSteps();

  await setPersona(page, context, 'instructor');

  // Course-level issues page (course 1). course_instance_id IS NULL on our
  // seeded issue, so the reporter mailto link renders.
  const r = await gotoRendered(page, '/pl/course/1/course_admin/issues');
  expect(r.rendered, `page broken: ${r.reason} (http ${r.status})`).toBe(true);

  // The issue list renders the reporter as: ... (<a href={mailtoLink}>{uid}</a>)
  const link = page.locator(`a[href^="mailto:"]`, { hasText: ADVERSARIAL_UID }).first();
  await expect(link, 'expected the seeded issue with a mailto link to be visible').toBeVisible();

  const href = await link.getAttribute('href');
  // Parse the href the way a mail client would.
  const u = new URL(href ?? '');
  const recipient = decodeURIComponent(u.pathname);
  const subject = u.searchParams.get('subject');
  const body = u.searchParams.get('body');
  const fragment = u.hash;

  // Emit the observed values into the trace timeline (artifacts/logs).
  console.log(
    JSON.stringify({
      tag: 'issue-12696-mailto',
      href,
      recipient,
      subject,
      body: body ? body.slice(0, 24) + '…' : body,
      fragment,
    }),
  );

  await shot(page, 'issues-mailto'); // → 01-issues-mailto.png

  // The assertion that distinguishes broken from fixed: the recipient must be
  // the full uid and the subject must survive. Broken code yields recipient
  // "hax" with subject=null (rest is in the fragment); the fix yields the full
  // uid with the subject intact.
  expect(recipient, 'recipient should be the full reporter uid').toBe(ADVERSARIAL_UID);
  expect(subject, 'subject should survive encoding').toBe('Reported PrairieLearn Issue');
  expect(fragment, 'no part of the link should leak into a URL fragment').toBe('');
});
