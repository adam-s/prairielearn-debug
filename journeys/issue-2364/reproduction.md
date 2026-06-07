# issue-2364 — Don't use 1-hour idle timeout when computing duration of timed exams

Upstream: https://github.com/PrairieLearn/PrairieLearn/issues/2364 (OPEN, created 2020-04-08, updated 2025-04-15)

## Problem (as reported)
@gcevans: a programming exam where a student looks at the single question, goes away and
spends **more than one hour** solving it, then comes back and submits a single correct answer.
This gets computed as `duration = 0` because the more-than-one-hour gap "doesn't count".

## Maintainer note (the key clue)
@mwest1066 (2021-07-31): *"I'm a bit perplexed about how this bug happens, because the code
seems to be clearly using `inactivity_spacing = '1 year'` for exams"* — linking the old
`sprocs/assessment_instances_duration.sql`.

## Root-cause hypothesis
The assessment-instance **duration** is the sum of time gaps between consecutive activity
events (instance start + each submission), but gaps longer than an *idle window* are dropped
so a student who walks away from a homework overnight isn't billed for the idle time.
The idle window must apply **only to Homework**, never to (timed) Exams — for an Exam the
whole elapsed window is legitimate working time. If the idle filter were applied to Exams,
a single >1h gap (start -> one late submission) would be dropped and duration would collapse
to 0, exactly the reported symptom.

## Ring-0 suspect
`apps/prairielearn/src/lib/assessment.sql` — `-- BLOCK close_assessment_instance`, the
`total_gap` CTE (`sum(gap) AS duration` with the gap-filter `WHERE`). The duration sproc the
maintainer linked (`sprocs/assessment_instances_duration.sql`) was converted to an inline
query in upstream #10309 (commit 2866dc063) and now lives here.

## Layer
Pure SQL / DB logic (no rendered surface for the computation itself). Evidence = DB
before/after from running the real `close_assessment_instance` query on crafted data.

## Expected vs actual
- Expected: an Exam instance with a single >1h gap -> duration ~= full elapsed time.
- Reported actual: duration = 0 (gap dropped by the 1-hour idle filter).

## Already-resolved check (Part I) — CONCLUSION
The current gap filter is:

    WHERE a.type != 'Homework' OR gap < '1 hour'::interval

i.e. for Exams *every* gap counts; the 1-hour idle window is Homework-only. This already
matches the old sproc's `inactivity_spacing = '1 year'` for exams (commit 2866dc063^ confirms
the original sproc also used `1 year` for exams — which is why the maintainer was perplexed).
So the reported symptom **does not reproduce on current master**. Proven empirically:
behavior test green on master (Exam with >1h gap -> full duration), red when the resolving
Exam-exemption is toggled off (force Exams through the `< 1 hour` filter -> duration collapses
toward 0). See fix-summary.md for the run evidence.
