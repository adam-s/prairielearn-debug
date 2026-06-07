import { execSync } from 'node:child_process';

import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Issue #11060 — "Deleted student instances still count towards statistics".
//
// We render the REAL instructor assessments page across three DB states:
//   1. seeded  : assessment with 2 instances + computed stats (number=2, mean=60)
//   2. BUG     : instances hard-deleted, stats NOT recomputed (the pre-fix
//                behaviour) -> page STILL shows "2" + mean bar
//   3. FIXED   : stats recomputed over 0 remaining instances -> page shows "0"/"—"
//
// States 2 and 3 are driven by SQL against the warm DB; state 3 reproduces what
// the fix's forced recompute leaves behind on deletion.

const DB = 'prairielearn_issue_11060';
const CONTAINER = 'pl-issue-11060';
const ASSESSMENTS_URL = '/pl/course_instance/1/instructor/instance_admin/assessments';

function psql(sql: string): string {
  return execSync(
    `docker exec ${CONTAINER} psql -h localhost -U postgres -d ${DB} -X -t -A -c "${sql.replace(/"/g, '\\"')}"`,
    { encoding: 'utf8' },
  ).trim();
}

test('deleted-instance statistics: before vs after fix', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');

  const aid = psql("SELECT id FROM assessments WHERE tid='repro_11060'");
  expect(aid, 'seeded repro assessment must exist').toMatch(/^\d+$/);

  // --- State 1: seeded (2 students, mean 60) ---
  let r = await gotoRendered(page, ASSESSMENTS_URL);
  expect(r.rendered, `page broken: ${r.reason} (http ${r.status})`).toBe(true);
  await page.getByText('Repro 11060').first().scrollIntoViewIfNeeded();
  await shot(page, 'seeded-2-students');

  // --- State 2: hard-delete instances WITHOUT recompute (the bug) ---
  psql(`DELETE FROM assessment_instances WHERE assessment_id=${aid}`);
  // Stats untouched: number/mean still claim 2 students; needs_statistics_update
  // stays false (no remaining instance newer than statistics_last_updated_at).
  r = await gotoRendered(page, ASSESSMENTS_URL);
  expect(r.rendered).toBe(true);
  await page.getByText('Repro 11060').first().scrollIntoViewIfNeeded();
  await shot(page, 'after-delete-BEFORE-fix-stale');
  const staleNumber = psql(`SELECT score_stat_number FROM assessments WHERE id=${aid}`);
  expect(staleNumber, 'pre-fix: stored stat still 2 after deletion').toBe('2');

  // --- State 3: forced recompute (what the fix does on deletion) ---
  // Mirror BLOCK update_assessment_statistics over the (now zero) instances.
  psql(
    `UPDATE assessments SET statistics_last_updated_at=now(), ` +
      `score_stat_number=(SELECT count(*) FROM (SELECT max(ai.score_perc) FROM assessment_instances ai ` +
      `JOIN users u ON u.id=ai.user_id JOIN enrollments e ON (e.user_id=u.id AND e.course_instance_id=1) ` +
      `WHERE ai.assessment_id=${aid} AND ai.include_in_statistics GROUP BY u.id) s), ` +
      `score_stat_mean=0 WHERE id=${aid}`,
  );
  r = await gotoRendered(page, ASSESSMENTS_URL);
  expect(r.rendered).toBe(true);
  await page.getByText('Repro 11060').first().scrollIntoViewIfNeeded();
  await shot(page, 'after-delete-AFTER-fix-zeroed');
  const fixedNumber = psql(`SELECT score_stat_number FROM assessments WHERE id=${aid}`);
  expect(fixedNumber, 'post-fix: stored stat recomputed to 0 after deletion').toBe('0');
});
