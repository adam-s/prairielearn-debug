# issue-13163: Manual grading "Next" button not properly redirecting

Source: https://github.com/PrairieLearn/PrairieLearn/issues/13163

## Problem
On the instructor manual-grading instance-question page, when "Skip graded
submissions" is UNCHECKED and the grader clicks "Next", they are not advanced to
another submission — they are redirected back to the manual-grading overview
(assessment_question) page instead, even though other submissions exist.

## Reproduce
1. As instructor, open an assessment question that has several submitted
   instance questions.
2. Open the instance question whose pseudo-random *stable order* is the highest
   among the set (or simply grade your way up to it).
3. Uncheck "Skip graded submissions".
4. Click "Next".

## Expected vs Actual
- Expected: redirect to another instance question (the next submission to view).
- Actual: HTTP 302 back to `.../manual_grading/assessment_question/<id>` (the
  overview page), stranding the grader — every submission with a *lower* stable
  order is unreachable via "Next" in this mode.

Why it was "not reproducible locally": the failure is data-dependent — it only
appears when the current/prior submission is the one with the maximum stable
order, so it shows up on some courses' id distributions and not others.

## Root-cause hypothesis
SQL selection logic. `nextInstanceQuestionUrl` runs the `select_next_instance_question`
block. When `skip_graded_submissions = false`, the final filter keeps only rows
with `iq_stable_order > prior_iq_stable_order` (STRICT greater-than). There is no
wraparound, so once the prior submission has the maximum stable order in the set,
no candidate row qualifies, the query returns NULL, and `nextInstanceQuestionUrl`
falls back to the overview URL. The grader can therefore never reach any
submission ordered before the current one.

stable_order = ((iq.id % 21317) * 45989) % 3767  (deterministic per id)

Ring-0 suspect file(s) for trace injection:
- apps/prairielearn/src/lib/manualGrading.sql  (BLOCK select_next_instance_question — the strict `>` filter)
- apps/prairielearn/src/lib/manualGrading.ts    (nextInstanceQuestionUrl — null -> overview fallback)

Layer: SQL / route redirect (302 Location header). Smallest layer that exhibits
the bug = the route POST `next_instance_question` -> observe the Location header.

## Issue body
```
### Details

- As mentioned by @mwest1066 , on the Manual Grading page, if the user has "Skip graded submissions" unchecked and clicks "Next", they are not redirected to the next submission; they are redirected to the manual grading page instead.

- I could not reproduce this locally, but @mwest1066 demonstrated the issue over Zoom.

- If the user doesn't have student data editor permissions, when they click the Next button, they are redirected to an access denied screen. (NOTE: this second symptom is already resolved on current master — the POST handler now only requires has_course_instance_permission_view for the `next_instance_question` action.)
```
