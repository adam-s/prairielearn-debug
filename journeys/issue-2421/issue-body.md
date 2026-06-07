### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#2421`](https://github.com/PrairieLearn/PrairieLearn/issues/2421)

**Summary:** In an external-grader question's results, a test whose name is a long unbroken string (a random token or a URL) does not wrap and overflows past the right border of its result card (the `pl-external-grader-results` element, on the submission panel).

**Affected area:** student/instructor → question submission panel → external grader test results (`pl-external-grader-results`).

**Steps to reproduce:**
1. Open a question with `gradingMethod: External` whose grader returns a test whose `name` is a long unbroken string (no spaces), e.g. `Unit Test: / mKtsiDRJyp…XuCoa -> True`.
2. View the graded submission so the test-result cards render.
3. The long name in the card title runs past the card's right border instead of wrapping.

**PrairieLearn URL (if applicable):** any `/pl/.../instance_question/...` submission view that renders `pl-external-grader-results`.

**Expected:** the long word wraps inside the card; nothing crosses the border.

**Actual:** the unbroken token overflows the card's right border (see the reporter's screenshot in the upstream issue).

**Environment:** reproduced on current `master` (base `e21c3f14`) · persona: instructor/student · Chromium. The result card markup is a Bootstrap 5 flexbox; the title flex item's default `min-width: auto` prevents the long word from ever wrapping.
