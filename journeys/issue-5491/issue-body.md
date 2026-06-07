### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#5491`](https://github.com/PrairieLearn/PrairieLearn/issues/5491)

**Summary:** When a student's submission raises a non-syntax exception while the
Python autograder executes it, every test case after the failure disappears from
the grading panel and the reported score becomes inconsistent (the visible
fraction and the percentage use different denominators).

**Affected area:** External Python autograder — `graders/python/python_autograder`
(`PLTestResult.addError`, the `UserCodeFailedError` branch).

**Steps to reproduce:**
1. Create a question graded by the Python autograder with several test cases
   (e.g. 5 tests, 1 point each).
2. Submit student code that raises an exception while it runs (e.g. a top-level
   statement, or a helper that raises when the autograder executes the file).
3. Observe the grading results.

**Expected:** All test cases still appear in the grading panel (with 0 points,
since the student's code did not run), and the score is consistent — `0 / total`.

**Actual:** Only an "Your code raised an Exception" banner is shown; the test
cases that would have run afterward are missing, and the displayed score is
inconsistent — the fraction (`passed / tests-that-produced-an-entry`) and the
percentage (`passed / get_total_points`) are computed over different
denominators (the reporter saw `Score: 4/5 (66.67%)`).

**Root cause:** Student code runs once in `PLTestCase.setUpClass`, so its
exception surfaces *before* any test method. `unittest` marks the class
`_classSetupFailed` and skips every test method, so they never produce a result
entry — while `get_total_points()` (the score denominator) keeps counting them.
`PLTestResult.addError` recorded only one banner entry and trusted the
`done_grading` flag to "loop through the remaining tests", but that loop lives in
the per-test `run()` override, which `unittest` never calls after a class-setup
failure.

**Environment:** Reproduced on current `master` (base `e21c3f14`) in the
PrairieLearn debug harness, via a slice that drives the real
`PLTestResult`/`PLTestCase` through `unittest` (the student-code failure is
emulated by stubbing `execute_code`). Not a UI bug.
