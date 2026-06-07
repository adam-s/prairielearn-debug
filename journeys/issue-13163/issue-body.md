## Manual grading "Next" button strands the grader when "Skip graded submissions" is unchecked

> Mirrors upstream issue **PrairieLearn/PrairieLearn#13163** — https://github.com/PrairieLearn/PrairieLearn/issues/13163
> Filed on my fork for a self-contained reproduction + proposed fix (PR linked below).

### Summary
On the instructor manual-grading instance-question page, when **"Skip graded
submissions" is unchecked** and the grader clicks **"Next"**, they are not
advanced to the next submission — they are redirected back to the
assessment-question overview page instead, leaving the remaining submissions
unreachable via "Next".

### Steps to reproduce
1. As an instructor, open an assessment question with several submitted instance
   questions.
2. Open the instance question whose pseudo-random *stable order* is the highest in
   the set.
3. Uncheck **"Skip graded submissions"**.
4. Click **"Next"**.

### Expected
"Next" advances to another submission.

### Actual
HTTP 302 back to `.../manual_grading/assessment_question/<id>` (the overview). Every
submission with a lower stable order is unreachable.

### Why it's intermittent
The failure is data-dependent: it only occurs when the current/prior submission is
the one with the maximum stable order
(`stable_order(id) = ((id % 21317) * 45989) % 3767`). That is why it reproduces on
some courses' id distributions and not others.

### Root cause
`select_next_instance_question` keeps only candidates whose stable order is
*strictly greater* than the prior submission's, with no wrap-around. Once the prior
is the maximum-order submission, no candidate qualifies and the next-URL falls back
to the overview.

### Evidence (before / after the proposed fix)
With "Skip graded submissions" unchecked, clicking "Next" from the highest-stable-order submission:

**Before — lands on the assessment-question overview (stranded):**
![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-13163/evidence-assets/03-after-next-click-BROKEN.jpg)

**After — advances to the next student submission's grading panel:**
![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-13163/evidence-assets/03-after-next-click-FIXED.jpg)

### Note on the second symptom in the upstream issue
The upstream issue also reports an access-denied screen when a non-editor clicks
"Next". On current `master` the POST handler already gates the
`next_instance_question` action on `has_course_instance_permission_view` (not
`_edit`), so that part is already resolved; this issue/PR targets the redirect bug.
