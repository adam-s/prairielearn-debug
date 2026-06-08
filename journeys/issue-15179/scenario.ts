import { expect, test } from '@playwright/test';

import { gotoRendered, resetSteps, setPersona, shot } from '@pldebug/dev-tools/journey';

// issue-15179 is a TASK (add min/max limits to infoQuestion JSONSchema fields),
// proven at the schema/unit + sync layer via run-pl-tests.sh — NOT through the
// browser. run-journey.sh requires a scenario to exist; this trivial smoke check
// just confirms the warm stack booted and the instructor course page renders
// under the new schema bounds (no UI change is expected from this task).
test('smoke: instructor course renders (schema-limits task has no UI surface)', async ({
  page,
  context,
}) => {
  resetSteps();
  await setPersona(page, context, 'instructor');
  const r = await gotoRendered(page, '/pl/course_instance/1/instructor');
  expect(r.rendered, `page broken: ${r.reason} (http ${r.status})`).toBe(true);
  await shot(page, 'instructor-course-rendered');
});
