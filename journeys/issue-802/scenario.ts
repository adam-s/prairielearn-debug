import { execSync } from 'node:child_process';

import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Issue #802 — "Problem when switching to singleVariant:true after students
// started working on the problem".
//
// A Homework question that starts as singleVariant:false gets a fresh variant
// per attempt; grading a correct submission CLOSES that variant. If the
// instructor then flips the question to singleVariant:true and re-syncs, the
// student's already-answered (now closed) variant is discarded on the next page
// load and a brand-new variant with DIFFERENT random numbers is generated.
//
// This scenario renders the REAL student question page across the flip:
//   1. student submits the CORRECT answer -> graded correct (variant V1)
//   2. instructor flips info.json to singleVariant:true + re-syncs the course
//   3. student reloads the question
//        BUG  : a new variant V2 (different a,b) replaces the answered V1
//        FIXED: the answered V1 (same a,b) is reused

const DB = 'prairielearn_issue_802';
const CONTAINER = 'pl-issue-802';
const WORKTREE = '/tmp/prairielearn-debug-worktrees/issue-802/prairielearn';
const QUESTION_INFO = `${WORKTREE}/exampleCourse/questions/issue802AddNumbers/info.json`;
const ASSESSMENTS_URL = '/pl/course_instance/1/assessments';

function psql(sql: string): string {
  return execSync(
    `docker exec ${CONTAINER} psql -h localhost -U postgres -d ${DB} -X -t -A -c "${sql.replace(/"/g, '\\"')}"`,
    { encoding: 'utf8' },
  ).trim();
}

function sh(cmd: string): string {
  return execSync(cmd, { encoding: 'utf8' }).trim();
}

/** Flip the question's singleVariant flag in the live-mounted course + re-sync. */
function setSingleVariant(value: boolean) {
  const info = JSON.parse(sh(`cat ${QUESTION_INFO}`));
  info.singleVariant = value;
  sh(`cat > ${QUESTION_INFO} <<'JSON'\n${JSON.stringify(info, null, 4)}\nJSON`);
  // Re-sync the worktree's exampleCourse into the live DB (in-container path).
  sh(
    `cd /tmp/pld-B && PL_HOST_PORT=3012 ./scripts/load-course.sh --journey issue-802 --path /PrairieLearn/exampleCourse`,
  );
}

test('singleVariant flip after a correct submission: before vs after fix', async ({
  page,
  context,
}) => {
  resetSteps();

  // Make sure we start from singleVariant:false.
  setSingleVariant(false);

  await setPersona(page, context, 'student');

  // --- 1. Student opens the Homework and starts it ----------------------
  let r = await gotoRendered(page, ASSESSMENTS_URL);
  expect(r.rendered, `assessments page broken: ${r.reason} (http ${r.status})`).toBe(true);
  await page.getByText('issue 802 singleVariant flip').first().click();
  await page.waitForLoadState('domcontentloaded');

  // Land on the single question of the assessment.
  await page.getByRole('link', { name: /add two numbers/i }).first().click();
  await page.waitForLoadState('domcontentloaded');

  const instanceQuestionId = psql(
    `SELECT iq.id FROM instance_questions iq
       JOIN assessment_questions aq ON aq.id = iq.assessment_question_id
       JOIN questions q ON q.id = aq.question_id
      WHERE q.qid = 'issue802AddNumbers' ORDER BY iq.id DESC LIMIT 1`,
  );
  expect(instanceQuestionId, 'instance question created').toMatch(/^\d+$/);

  const v1Id = psql(
    `SELECT id FROM variants WHERE instance_question_id=${instanceQuestionId} ORDER BY date DESC LIMIT 1`,
  );
  const v1A = psql(
    `SELECT (params->>'a') FROM variants WHERE id=${v1Id}`,
  );
  const v1B = psql(`SELECT (params->>'b') FROM variants WHERE id=${v1Id}`);
  const correct = Number(v1A) + Number(v1B);

  await shot(page, 'question-before-submit');

  // --- 2. Student submits the CORRECT answer ----------------------------
  await page.fill('input[name="c"]', String(correct));
  await page.getByRole('button', { name: /save & grade|grade/i }).first().click();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(800);
  await shot(page, 'graded-correct');

  const submissionCorrect = psql(
    `SELECT s.correct FROM submissions s JOIN variants v ON v.id=s.variant_id
      WHERE v.instance_question_id=${instanceQuestionId} ORDER BY s.date DESC LIMIT 1`,
  );
  expect(submissionCorrect, 'submission graded correct').toBe('t');

  // --- 3. Instructor flips to singleVariant:true and re-syncs -----------
  setSingleVariant(true);

  // --- 4. Student reloads the question ----------------------------------
  r = await gotoRendered(page, `/pl/course_instance/1/instance_question/${instanceQuestionId}/`);
  expect(r.rendered, `reloaded question broken: ${r.reason}`).toBe(true);
  await page.waitForTimeout(500);
  await shot(page, 'after-flip-to-singleVariant');

  const reloadVariantId = psql(
    `SELECT id FROM variants WHERE instance_question_id=${instanceQuestionId} ORDER BY date DESC LIMIT 1`,
  );
  const reloadA = psql(`SELECT (params->>'a') FROM variants WHERE id=${reloadVariantId}`);
  const reloadB = psql(`SELECT (params->>'b') FROM variants WHERE id=${reloadVariantId}`);

  // eslint-disable-next-line no-console
  console.log(
    `ISSUE-802 EVIDENCE: V1=(${v1Id}: a=${v1A},b=${v1B}) reload=(${reloadVariantId}: a=${reloadA},b=${reloadB})`,
  );

  // FIXED: same variant, same numbers. BUG: new variant, different numbers.
  expect(
    reloadVariantId,
    'after flipping to singleVariant:true the answered variant must be reused, not regenerated',
  ).toBe(v1Id);
});
