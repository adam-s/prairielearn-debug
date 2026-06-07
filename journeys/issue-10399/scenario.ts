import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-10399 — Rubric popovers remain open when manual grading feedback is collapsed.
//
// Pure client-side / Bootstrap interaction bug on the STUDENT view of a manually
// graded question whose rubric item has an explanation:
//   open the rubric item's (i) popover, then collapse the "Feedback from the Course
//   Staff" panel → the popover stays floating, orphaned from its now-hidden trigger.
//
// Flow (one dev user, role emulated via cookie — the harness persona model):
//   1. as student  → open the manualGrading homework, open the markdown question,
//                     submit an answer (tags it for manual grading).
//   2. as instructor → build a rubric with ONE item that has an explanation +
//                       always_show_to_students, then apply it to the submission.
//   3. as student  → re-open the question, open the (i) popover, collapse the panel,
//                     observe the orphaned popover (the bug). Screenshots before/after.
//
// The two instructor mutations reuse PL's own POST endpoints exactly as
// apps/prairielearn/src/tests/manualGrading.test.ts does (JSON for
// modify_rubric_settings, form-encoded for add_manual_grade), so the rendered
// markup is the real thing — only the final interaction is driven in the browser.

const BASE = process.env.PL_BASE_URL ?? 'http://127.0.0.1:3013';
const CI = '/pl/course_instance/1';
const ASSESSMENT_TITLE = 'Homework with autograded and manually graded questions';
const QUESTION_LINK = 'Demo: Markdown editing with live preview';

const EXPLANATION = 'This explanation should disappear with the panel when collapsed.';
const RUBRIC_DESC = 'Clear and correct proof';

function field($html: string, re: RegExp): string {
  const m = $html.match(re);
  return m ? m[1] : '';
}

test('rubric popover stays open after collapsing feedback (issue-10399)', async ({
  page,
  context,
}) => {
  resetSteps();

  // ---------------------------------------------------------------------------
  // 1. STUDENT: open the manual-grading homework and submit on the markdown question.
  // ---------------------------------------------------------------------------
  await setPersona(page, context, 'student', { baseUrl: BASE });

  let r = await gotoRendered(page, `${CI}/assessments`, { baseUrl: BASE });
  expect(r.rendered, `assessments page broken: ${r.reason} (http ${r.status})`).toBe(true);

  // Open the assessment (Homework auto-creates an instance on first visit).
  await page.getByRole('link', { name: ASSESSMENT_TITLE }).first().click();
  await page.waitForLoadState('domcontentloaded');

  // Open the manually-graded markdown question.
  await page.getByRole('link', { name: QUESTION_LINK }).first().click();
  await page.waitForLoadState('domcontentloaded');
  const iqUrl = page.url();
  await shot(page, 'student-question-before-submit');

  // Submit an answer via the real endpoint. markdownEditorLivePreview uses
  // pl-file-editor (ans.md) → content goes in the _file_editor_* hidden input.
  const qHtml = await page.content();
  const csrf = field(qHtml, /name="__csrf_token"\s+value="([^"]+)"/);
  const variantId = field(qHtml, /name="__variant_id"\s+value="([^"]+)"/);
  const fileEditorName = field(qHtml, /name="(_file_editor_[^"]+)"/);
  expect(csrf, 'student CSRF token').not.toBe('');
  expect(variantId, 'variant id').not.toBe('');
  expect(fileEditorName, 'file-editor input name').not.toBe('');

  const submitForm: Record<string, string> = {
    __variant_id: variantId,
    __action: 'save',
    __csrf_token: csrf,
    [fileEditorName]: '# Proof\n\nTrivially true.',
  };
  const saveResp = await page.request.post(iqUrl, { form: submitForm });
  expect(saveResp.ok(), `student save POST status ${saveResp.status()}`).toBe(true);

  // ---------------------------------------------------------------------------
  // 2. INSTRUCTOR: build a rubric (item w/ explanation) and apply it.
  // ---------------------------------------------------------------------------
  await setPersona(page, context, 'instructor', { baseUrl: BASE });

  // Find the assessment's manual-grading page, then the instance question page.
  r = await gotoRendered(page, `${CI}/instructor/instance_admin/assessments`, { baseUrl: BASE });
  expect(r.rendered, `instructor assessments broken: ${r.reason}`).toBe(true);
  const assessmentHref = await page
    .getByRole('row', { name: new RegExp(ASSESSMENT_TITLE) })
    .getByRole('link')
    .first()
    .getAttribute('href');
  expect(assessmentHref, 'assessment href').toBeTruthy();
  const assessmentId = (assessmentHref!.match(/assessment\/(\d+)/) ?? [])[1];
  const manualGradingAssessmentUrl = `${CI}/instructor/assessment/${assessmentId}/manual_grading`;

  // Manual-grading overview → follow the question to its instance question(s).
  r = await gotoRendered(page, manualGradingAssessmentUrl, { baseUrl: BASE });
  expect(r.rendered, `manual grading overview broken: ${r.reason}`).toBe(true);
  const aqHref = await page
    .getByRole('link', { name: new RegExp(QUESTION_LINK) })
    .first()
    .getAttribute('href');
  expect(aqHref, 'assessment-question manual grading href').toBeTruthy();
  const aqUrl = aqHref!.startsWith('http') ? aqHref! : BASE + aqHref!;

  // The assessment-question manual-grading page hydrates a React table of instances;
  // the "next ungraded" button redirects to the single instance question. Easier:
  // read the instances via the page link.
  r = await gotoRendered(page, aqUrl, { baseUrl: BASE });
  expect(r.rendered, `assessment-question grading broken: ${r.reason}`).toBe(true);
  // Wait for the instance row to hydrate, then grab the instance-question link.
  const iqGradeHref = await page
    .locator('a[href*="/manual_grading/instance_question/"]')
    .first()
    .getAttribute('href', { timeout: 15000 });
  expect(iqGradeHref, 'instance-question grading href').toBeTruthy();
  const manualGradingIQUrl = iqGradeHref!.startsWith('http') ? iqGradeHref! : BASE + iqGradeHref!;

  // (a) Create the rubric — JSON body, exactly like manualGrading.test.ts.
  const mgPage = await (await page.request.get(manualGradingIQUrl)).text();
  const rubricCsrf = field(
    mgPage,
    /id="rubric-editor"[\s\S]*?name="__csrf_token"\s+value="([^"]+)"/,
  );
  const modifiedAt = field(mgPage, /id="rubric-editor"[\s\S]*?name="modified_at"\s+value="([^"]*)"/);
  expect(rubricCsrf, 'rubric-editor CSRF token').not.toBe('');

  const rubricPayload = {
    __csrf_token: rubricCsrf,
    __action: 'modify_rubric_settings',
    modified_at: modifiedAt,
    use_rubric: true,
    replace_auto_points: false,
    starting_points: 0,
    min_points: 0,
    max_extra_points: 5,
    grader_guidelines: '',
    tag_for_manual_grading: false,
    rubric_items: [
      {
        order: 0,
        points: 5,
        description: RUBRIC_DESC,
        explanation: EXPLANATION,
        grader_note: '',
        always_show_to_students: true,
      },
    ],
  };
  const rubricResp = await page.request.post(manualGradingIQUrl, {
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    data: rubricPayload,
  });
  expect(rubricResp.ok(), `rubric settings POST status ${rubricResp.status()}`).toBe(true);

  // (b) Apply the rubric item to the submission — form-encoded add_manual_grade.
  const mgPage2 = await (await page.request.get(manualGradingIQUrl)).text();
  const gradeCsrf = field(
    mgPage2,
    /name="manual-grading-form"[\s\S]*?name="__csrf_token"\s+value="([^"]+)"/,
  );
  const submissionId = field(mgPage2, /name="submission_id"\s+value="([^"]+)"/);
  const gradeModifiedAt = field(
    mgPage2,
    /name="manual-grading-form"[\s\S]*?name="modified_at"\s+value="([^"]*)"/,
  );
  // The grading UI renders rubric items via a hydrated component; the stable hidden
  // input `rubric_item[<id>][id]` carries the rubric item id we apply.
  const rubricItemId = field(mgPage2, /name="rubric_item\[(\d+)\]\[id\]"/);
  expect(gradeCsrf, 'grade-form CSRF token').not.toBe('');
  expect(rubricItemId, 'rubric item id').not.toBe('');

  const gradeResp = await page.request.post(manualGradingIQUrl, {
    form: {
      __action: 'add_manual_grade',
      __csrf_token: gradeCsrf,
      submission_id: submissionId,
      modified_at: gradeModifiedAt,
      score_manual_points: '5',
      submission_note: '',
      rubric_item_selected_manual: rubricItemId,
    },
  });
  expect(gradeResp.ok(), `add_manual_grade POST status ${gradeResp.status()}`).toBe(true);

  // ---------------------------------------------------------------------------
  // 3. STUDENT: re-open the question, open the popover, collapse the panel.
  // ---------------------------------------------------------------------------
  await setPersona(page, context, 'student', { baseUrl: BASE });
  r = await gotoRendered(page, iqUrl, { baseUrl: BASE });
  expect(r.rendered, `student graded view broken: ${r.reason}`).toBe(true);

  // Render-gate the SUBJECT: the rubric (i) button must be present and the
  // feedback panel must be expanded before we interact.
  const infoBtn = page.locator('[data-testid="rubric-item-explanation"]').first();
  await expect(infoBtn, 'rubric (i) explanation button present').toBeVisible({ timeout: 15000 });
  await shot(page, 'student-graded-feedback');

  // Wait for hydration: the popover behavior binds to [data-bs-toggle="popover"]
  // asynchronously. Retry the open until the popover actually appears, rather than
  // trusting one pre-hydration click.
  const popover = page.locator('.popover');
  await expect(async () => {
    await infoBtn.click();
    await expect(popover).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15000 });
  // Confirm it's really the explanation popover.
  await expect(popover).toContainText(EXPLANATION, { timeout: 5000 });
  await shot(page, 'popover-open');

  // Now collapse the feedback panel via its "hide" toggle in the card header.
  const collapseBtn = page
    .locator('.grading-block .collapsible-card-header [data-bs-toggle="collapse"]')
    .first();
  await expect(collapseBtn, 'feedback collapse toggle present').toBeVisible();
  await collapseBtn.click();

  // Let the collapse animation finish (Bootstrap fires hidden.bs.collapse ~350ms).
  await page.waitForTimeout(700);
  await shot(page, 'after-collapse');

  // The feedback body should now be collapsed (its trigger hidden)...
  const feedbackBody = page.locator('[id^="submission-feedback-"][id$="-body"]').first();
  await expect(feedbackBody, 'feedback body collapsed').not.toBeVisible();

  // ...and the popover must be gone too. THIS is the assertion that fails on the
  // buggy build (orphaned popover) and passes after the fix.
  await expect(popover, 'popover should be dismissed when its panel collapses').toHaveCount(0, {
    timeout: 3000,
  });
});
