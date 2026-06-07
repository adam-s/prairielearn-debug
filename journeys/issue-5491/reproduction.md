# issue-5491: Python autograder will not continue after encountering an ERROR

Source: https://github.com/PrairieLearn/PrairieLearn/issues/5491 (CRITICAL, OPEN)

## Problem
When a student's submission raises a non-syntax exception while it is being
executed by the Python autograder, the grader stops: the test cases that would
have run afterward disappear from the grading panel, and the displayed score
becomes inconsistent (the visible fraction and the percentage use different
denominators).

## Reproduce (mechanism)
Student code is executed exactly once, in `PLTestCase.setUpClass`
(`pl_unit_test.py`) via `execute_code` (`pl_execute.py`). The test methods then
read the results of that execution (`self.st`, `self.ref`). So *any* exception
raised by the student's code surfaces inside `setUpClass`, **before any test
method runs**:

1. `execute_code` raises `UserCodeFailedError`.
2. Python's `unittest` catches the `setUpClass` failure, sets
   `cls._classSetupFailed = True`, and calls `result.addError(_ErrorHolder, exc)`
   once. `TestSuite.run` then `continue`s past every test method
   (`if _classSetupFailed: continue`), so no test method ever runs.
3. PL's `PLTestResult.addError` matches the `UserCodeFailedError` branch and
   appends a single "Your code raised an Exception" entry, setting
   `done_grading = True`.

Result: only that one banner entry is in `results`, while
`get_total_points()` (the score denominator) still counts every authored test.

Empirical repro (slice — drives the real `PLTestResult`/`PLTestCase` through
`unittest`, student error emulated by stubbing `execute_code`; 3 authored tests):

| | result entries | tests missing | student sees |
|---|---|---|---|
| BEFORE | 1 ("Your code raised an Exception") | 2 of 3 | `Score: 0/1 (0.00%)` |
| AFTER  | 4 (banner + all 3 tests, 0 pts each) | 0 | `Score: 0/3 (0.00%)` consistent |

Run: `bash journeys/issue-5491/run-slice.sh` (Scenario B). Evidence:
`/tmp/prairielearn-debug/issue-5491/evidence/before-after.txt`.

## Expected vs Actual
- Expected: every authored test still appears in the grading panel (with 0
  points, since the student code did not run), and the score is consistent
  (0 / total).
- Actual: tests after the failure vanish; score denominator (percentage) does
  not match the visible fraction.

## Root-cause hypothesis (CONFIRMED)
Pure Python grading logic in the external grader image — not the TS⇄Python
boundary. The `UserCodeFailedError` branch of `PLTestResult.addError`
(`graders/python/python_autograder/pl_result.py`) records only one error entry
and relies on `done_grading` to suppress the rest — but because student code
runs in `setUpClass`, `unittest` has *already* skipped every test method, so the
remaining tests never produce a result entry. The denominator
(`get_total_points`) keeps counting them, so the score is inconsistent and the
tests are hidden.

Ring-0 suspect file: `graders/python/python_autograder/pl_result.py`
(`PLTestResult.addError`, the `UserCodeFailedError` branch).
Companion: `graders/python/python_autograder/pl_unit_test.py`
(`PLTestCase.setUpClass`/`run`), `pl_main.py` (score assembly).

## Note on partial resolution (Part I)
PR #10590 (2025) "Add flag to halt Python grading when user exception occurs"
and #14221 added the `done_grading`/`skip_grading` machinery and fixed the
*single-test* error case: a plain exception inside ONE test method now keeps
going (verified empirically — slice Scenario A: 5/6 = 83.33%, all 6 tests
shown). The remaining, still-broken case is a student-code error during
execution (`setUpClass`), which this fix addresses.

## Scope
External Python grader image (`graders/python/`). The bug is pure Python logic,
so it is exercised as a SLICE: the warm `pl` container does not mount `graders/`
(only `apps/prairielearn/{src,python,elements}`, `*Course`, `database`), so the
slice/test runner `docker cp`s the worktree's `python_autograder` into the
container — which already has numpy/pandas/matplotlib/faker/pygments — and runs
it there, in lockstep with the worktree source.
