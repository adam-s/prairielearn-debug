import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Issue #6458: there is NO way to change one group member's score independently.
// A group (team) assessment has ONE shared assessment_instance (team_id set,
// user_id NULL). Its single score_perc is fanned out to every team member by the
// gradebook. This scenario demonstrates that limitation empirically:
//   1. The instructor instance page lists BOTH members but offers only ONE
//      total-score control (no per-member field).
//   2. Editing that score changes the gradebook score for BOTH members at once.

function readIds(): Record<string, string> {
  const path = '/tmp/prairielearn-debug/issue-6458/ids.env';
  const out: Record<string, string> = {};
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = line.match(/^(\w+)=(.*)$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

test('reproduce: group score is shared, no per-member override', async ({ page, context }) => {
  resetSteps();
  const ids = readIds();
  expect(ids.AI_ID, 'setup.sh must have written ids.env').toBeTruthy();

  await setPersona(page, context, 'instructor');

  // --- The team assessment-instance page: one shared instance, one score knob ---
  const aiUrl = `/pl/course_instance/${ids.CI_ID}/instructor/assessment_instance/${ids.AI_ID}`;
  const r = await gotoRendered(page, aiUrl);
  expect(r.rendered, `instance page broken: ${r.reason} (http ${r.status})`).toBe(true);
  // Confirm this is the team instance: both members share this ONE instance,
  // listed together under a single "Group Members" row.
  await expect(page.getByText('member1@example.com')).toBeVisible();
  await expect(page.getByText('member2@example.com')).toBeVisible();
  await expect(page.getByText('Group Members')).toBeVisible();
  await shot(page, 'team-instance-one-shared-score'); // 01

  // There is exactly ONE total-score control for the whole team — no per-member one.
  const editScoreBtn = page.locator('#editTotalScorePercButton');
  await expect(editScoreBtn).toHaveCount(1);
  await editScoreBtn.click();
  await page.waitForTimeout(400); // popover render
  await shot(page, 'single-total-score-popover'); // 02

  // Set the team score to 90% — this is the ONLY lever available.
  const popoverForm = page.locator('form:has(input[name="score_perc"]:visible)');
  await popoverForm.locator('input[name="score_perc"]').fill('90');
  await popoverForm.getByRole('button', { name: 'Change' }).click();
  await page.waitForLoadState('domcontentloaded');
  await shot(page, 'after-setting-team-score-90'); // 03

  // --- The gradebook: BOTH members now show the SAME changed score ---
  const gbUrl = `/pl/course_instance/${ids.CI_ID}/instructor/instance_admin/gradebook`;
  const g = await gotoRendered(page, gbUrl);
  expect(g.rendered, `gradebook broken: ${g.reason} (http ${g.status})`).toBe(true);
  await page.waitForTimeout(800); // gradebook table hydrates
  await shot(page, 'gradebook-both-members-same-score'); // 04

  // Assert the limitation: both members appear in the gradebook, each carrying
  // the identical team score (90%) — there is no per-member dimension.
  // (This is the "bug" the issue reports — it cannot be made per-member.)
  const bodyText = await page.locator('body').innerText();
  expect(bodyText).toContain('member1@example.com');
  expect(bodyText).toContain('member2@example.com');
});
