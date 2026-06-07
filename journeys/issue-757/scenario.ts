import { execSync } from 'node:child_process';

import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-757: Changing points/maxPoints does not immediately update live Homeworks.
//
// Browser repro that captures before/after UI + DB evidence:
//   1. As a student, open a live Homework instance -> screenshot "Total points".
//   2. Apply the net effect of an instructor re-sync that raises a question's
//      maxPoints (UPDATE assessment_questions.max_points/max_auto_points).
//   3. Revisit the instance page -> screenshot the updated "Total points".
//   4. Assert the live instance max went up (resolved on master).
//
// The fix path is studentAssessmentInstance GET -> ensureUpToDate() ->
// updateAssessmentInstance(), which recomputes assessment_instances.max_points.

const DB = 'prairielearn_issue_757';
const CONTAINER = 'pl-issue-757';
const DELTA = 10;

// The scenario runs on the host; reach Postgres inside the container via docker exec.
function psql(sqlText: string): string {
  const escaped = sqlText.replace(/"/g, '\\"');
  return execSync(`docker exec ${CONTAINER} psql -U postgres -d ${DB} -tA -c "${escaped}"`, {
    encoding: 'utf8',
  }).trim();
}

test('reproduce: live Homework max_points updates after re-sync', async ({ page, context }) => {
  resetSteps();

  await setPersona(page, context, 'student');

  // Resolve a Homework assessment id.
  const assessmentId = psql(
    `SELECT a.id FROM assessments a
     WHERE a.type = 'Homework' AND a.deleted_at IS NULL ORDER BY a.id LIMIT 1;`,
  );
  expect(assessmentId, 'a Homework assessment must exist').toMatch(/^\d+$/);

  // 1. Start the instance: GET the assessment URL auto-creates + redirects.
  const start = await gotoRendered(page, `/pl/course_instance/1/assessment/${assessmentId}/`);
  expect(start.rendered, `assessment page broken: ${start.reason} (http ${start.status})`).toBe(
    true,
  );
  // We are now on the instance page (redirected). Capture the BEFORE state.
  await shot(page, 'live-hw-before-resync'); // 01

  const aiId = psql(
    `SELECT ai.id FROM assessment_instances ai
     WHERE ai.assessment_id = ${assessmentId} ORDER BY ai.id DESC LIMIT 1;`,
  );
  const beforeMax = Number(
    psql(`SELECT max_points FROM assessment_instances WHERE id = ${aiId};`),
  );
  expect(beforeMax, 'instance should have a positive max_points snapshot').toBeGreaterThan(0);

  // 2. Simulate the re-sync: raise the first question's maxPoints in the DB.
  psql(
    `UPDATE assessment_questions SET max_points = max_points + ${DELTA},
       max_auto_points = max_auto_points + ${DELTA}
     WHERE assessment_id = ${assessmentId} AND number = 1;`,
  );
  // Snapshot is still the old value until the student revisits.
  const stillOld = Number(
    psql(`SELECT max_points FROM assessment_instances WHERE id = ${aiId};`),
  );
  expect(stillOld).toBe(beforeMax);

  // 3. Revisit the live instance page.
  const revisit = await gotoRendered(page, `/pl/course_instance/1/assessment_instance/${aiId}/`);
  expect(revisit.rendered, `instance page broken: ${revisit.reason}`).toBe(true);
  await shot(page, 'live-hw-after-resync'); // 02

  // 4. The live instance max_points has picked up the re-synced value.
  const afterMax = Number(
    psql(`SELECT max_points FROM assessment_instances WHERE id = ${aiId};`),
  );
  expect(afterMax, 'live Homework instance max_points should update after re-sync').toBe(
    beforeMax + DELTA,
  );

  // The rendered "Total points" should also reflect the new max. The student
  // page renders it as "Total points: <points>/<max>" (e.g. "0/78").
  await expect(page.getByText(new RegExp(`Total points:\\s*\\d+\\s*/\\s*${afterMax}\\b`))).toBeVisible();
});
