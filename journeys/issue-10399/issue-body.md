### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#10399`](https://github.com/PrairieLearn/PrairieLearn/issues/10399)

**Summary:** On a student's view of a manually-graded question, a rubric item's `(i)` explanation popover stays open and floating after the student collapses the "Feedback from the Course Staff" panel that contains it.

**Affected area:** student → assessment instance → question → "Feedback from the Course Staff" panel (rubric item explanation popover)

**Steps to reproduce:**
1. As an instructor, set up a manually-graded question with a rubric item that has a detailed explanation, and apply it to a student's submission.
2. View the instance question as that student.
3. Click the `(i)` button next to the rubric item — its explanation popover opens.
4. Click "Hide" on the "Feedback from the Course Staff" panel header to collapse it.
5. The panel body collapses, but the popover remains visible, floating with no anchor.

**PrairieLearn URL (if applicable):** `/pl/course_instance/:id/instance_question/:id/` (student view of a manually-graded instance question with an applied rubric)

**Expected:** Collapsing the feedback panel dismisses any popover whose trigger lives inside it.

**Actual:** The popover stays open / orphaned after the panel collapses (see screenshots below).

**Environment:** reproduced on current `master` (base `e21c3f14`) · persona: student · Chromium (Playwright).

---

### Evidence (reproduced in the PrairieLearn debug harness)

| Popover open (panel expanded) | After collapsing the panel — popover orphaned (the bug) |
| --- | --- |
| ![popover open](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-10399/evidence-assets/01-before-popover-open.jpg) | ![orphaned popover](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-10399/evidence-assets/02-before-orphaned-popover-after-collapse.jpg) |

In the right-hand image the panel header now reads **"Show"** (the body and the `(i)` trigger are hidden), yet the popover *"This explanation should disappear with the panel when collapsed."* is still floating between the collapsed panel and the "Submitted answer" card.

**Root cause:** The global popover behavior (`apps/prairielearn/assets/scripts/behaviors/popover.ts`) closes open popovers on Escape, an outside-`body` click, and when a new popover opens, but it has no handler for Bootstrap's `hide.bs.collapse` event. When a collapsible hides, Bootstrap hides the trigger but leaves the popover element (appended to `<body>`) in place, so nothing dismisses it.

A fix is proposed in the linked pull request.
