# Fix summary — issue-5491: Python autograder will not continue after an ERROR

Upstream: https://github.com/PrairieLearn/PrairieLearn/issues/5491 (CRITICAL, OPEN)

## Problem (plain language)
If a student's submitted code raises an exception while the Python autograder
runs it, the grader stops cold: the test cases that come after disappear from
the grading panel (they get no points even though they would have passed if they
were independent), and the score the student sees is internally inconsistent —
the visible fraction and the percentage are computed over different denominators.

## Root cause
Student code is executed **once**, in `PLTestCase.setUpClass`
(`graders/python/python_autograder/pl_unit_test.py`) via `execute_code`. The test
methods only *read* the result of that execution. So any exception in the
student's code surfaces inside `setUpClass`, before any test method runs.

Python's `unittest` treats a `setUpClass` failure as a whole-class failure: it
sets `cls._classSetupFailed = True`, calls `result.addError(...)` **once**, and
then `TestSuite.run` `continue`s past every test method
(`if _classSetupFailed: continue`). So the test methods never run and never get a
result entry.

PL's `PLTestResult.addError` (`pl_result.py`) handled the `UserCodeFailedError`
by appending a single "Your code raised an Exception" entry and setting
`done_grading = True`, trusting that flag to "loop through the remaining tests so
the point values are correct." But that loop lives in the per-test `run()`
override, which `unittest` never calls after a class-setup failure. So the
remaining tests stayed invisible while `get_total_points()` (the score
denominator) kept counting them → hidden tests + inconsistent score.

## What changed and why
File: `graders/python/python_autograder/pl_result.py` (the grader-image logic;
**no other file imports it** — zero blast radius into the main app).

In the non-syntax `UserCodeFailedError` branch of `addError`, after recording the
error banner, append a 0-point result entry for **every** authored test method
(enumerated exactly the way `get_total_points` does, via `Feedback.test`, the
class that `setUpClass` registered before running student code). Each entry also
gets a short "not graded because your code failed to run" feedback line.

```python
# before — only the error banner is recorded; done_grading is trusted to
#          "loop through the remaining tests", but unittest already skipped them.
self.results.append({"name": name, "filename": "error", "max_points": 1, "points": 0})
Feedback.set_name("error")

# after — also record every authored test at 0 points, so all tests appear and
#         the score denominator (get_total_points) matches the entries shown.
self.results.append({"name": name, "filename": "error", "max_points": 1, "points": 0})
Feedback.set_name("error")
self._add_skipped_test_results()   # new helper: one 0-pt entry per test method
```

Result: all tests appear in the panel with 0 points, and the score is a
consistent `0 / total`. The syntax-error case is untouched (still ungradable),
because the fix only runs in the `else` (non-syntax) branch.

## Evidence (empirical before/after — slice layer)
The bug lives in pure Python logic, so it is reproduced as a SLICE driving the
real `PLTestResult`/`PLTestCase` through `unittest` (student error emulated by
stubbing `execute_code`). 3 authored tests; student code raises at module scope:

| | result entries | tests missing | student sees |
|---|---|---|---|
| BEFORE | 1 ("Your code raised an Exception") | 2 of 3 | `Score: 0/1 (0.00%)` |
| AFTER  | 4 (banner + all 3 tests, 0 pts) | 0 | `Score: 0/3 (0.00%)` |

Artifacts: `/tmp/prairielearn-debug/issue-5491/evidence/before-after.txt`,
`.../regression-test-red-green.txt`.

## Tests (PL idiom — `graders/python/python_autograder/tests/pl_result_test.py`)
- `test_runtime_error_keeps_all_tests` — RED on base, GREEN with fix.
- `test_runtime_error_score_is_consistent` — RED on base, GREEN with fix.
- `test_multi_iteration_does_not_double_count` — RED on base, GREEN with fix.
- `test_syntax_error_stays_ungradable` — GREEN on both (guards the unchanged path).

RED on base: `3 failed, 1 passed`. GREEN with fix: `4 passed`.
Neighbor `code_feedback_test.py`: 30 pass → full dir `34 passed`.
Ruff + pyright clean on both changed files.

## Red-team (siblings in the same class)
- **Single-test plain exception** (already handled by #10590/#14221): unaffected
  — slice Scenario A shows 5/6 = 83.33%, all tests visible. The fix only touches
  the `UserCodeFailedError` (setUpClass) branch.
- **SyntaxError / NameError**: still ungradable, no padded entries (guarded by a
  test).
- **`total_iters > 1`**: results combine by name across iterations; padding each
  iteration keeps points at 0 and the denominator matched — no double count
  (guarded by a test).
- **First-test vs last-test error**: N/A for this bug — student code runs in
  `setUpClass`, so the error is always before every test; all tests are padded
  uniformly.

## Double-up
No open or merged PR fixes this (searched timeline + PR search). The related
PR #10590 (merged) added the `done_grading`/`skip_grading` flag and fixed the
*single-test* error case; this fix covers the still-open `setUpClass` case.
Not a double-up.

## GENERALIZE candidate
See the reflection at the end of the run report.
