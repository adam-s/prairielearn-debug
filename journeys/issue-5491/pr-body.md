# Description

**What this fixes:** When a student's submission raises a non-syntax exception
while the Python autograder runs it, every test case still appears in the grading
panel (with 0 points) and the score stays consistent (`0 / total`) — instead of
the later tests silently disappearing and the score becoming inconsistent.

**Upstream issue:** [`PrairieLearn/PrairieLearn#5491`](https://github.com/PrairieLearn/PrairieLearn/issues/5491)

**Root cause:** Student code is executed once, in `PLTestCase.setUpClass`
(`graders/python/python_autograder/pl_unit_test.py`), so its exception surfaces
*before* any test method runs. Python's `unittest` treats that as a class-setup
failure: it sets `cls._classSetupFailed = True`, calls `addError` once, then
`TestSuite.run` skips every test method (`if _classSetupFailed: continue`). So
the test methods never produce a result entry. `PLTestResult.addError`
(`pl_result.py`) recorded only the "Your code raised an Exception" banner and set
`done_grading = True`, trusting that flag to "loop through the remaining tests"
— but that loop is in the per-test `run()` override, which `unittest` never calls
after a class-setup failure. The remaining tests stayed invisible while
`get_total_points()` (the score denominator) kept counting them.

**The change (before → after)** — in the non-syntax `UserCodeFailedError` branch
of `PLTestResult.addError`:

```python
# before — only the error banner is recorded; done_grading is trusted to
#          "loop through the remaining tests", but unittest already skipped them.
self.results.append({"name": name, "filename": "error", "max_points": 1, "points": 0})
Feedback.set_name("error")

# after — also record a 0-point entry for every authored test, so all tests
#         appear and the score denominator (get_total_points) matches the
#         entries shown.
self.results.append({"name": name, "filename": "error", "max_points": 1, "points": 0})
Feedback.set_name("error")
self._add_skipped_test_results()
```

The new helper enumerates the test methods exactly the way `get_total_points`
does (via `Feedback.test`, the class registered in `setUpClass` before student
code ran) and appends a 0-point entry plus a short "not graded because your code
failed to run" feedback line for each.

**Why this is correct:**
- The student's code genuinely did not run, so 0 points per test is the right
  score; the only bug was that the tests were *hidden* and the denominator
  didn't match. Recording them makes the panel complete and the score
  consistent (`0 / total`), which is what the issue asks for.
- It mirrors the existing `skip_grading` path's intent ("loop through the
  remaining cases so the point values are correct") but does it where it
  actually works — `unittest` won't run the per-test `run()` after a class-setup
  failure, so the entries must be added here.

**Regression check (blast radius):**
- **Changed symbol(s):** `PLTestResult.addError` (non-syntax `UserCodeFailedError`
  branch) + new private `PLTestResult._add_skipped_test_results`. `PLTestResult`
  is consumed only by `pl_main.py` (`getResults`/`getGradable`), which is
  unchanged; `pl_main`'s score math (`earned / get_total_points`) now sees a
  complete `results` list. **Nothing outside `graders/python/python_autograder`
  imports `pl_result`/`PLTestResult`** (grep-verified) — zero blast radius into
  the main app.
- **Unchanged behavior:** the `GradingComplete`/`TestComplete`/`GradingSkipped`/
  `DoNotRunError` branches, and single-test errors (a plain exception inside one
  test still "keeps going"), are untouched — covered by the existing grader
  tests (all green).
- **Not touched:** the `SyntaxError`/`NameError` case stays ungradable with no
  padded entries (the fix runs only in the `else` branch); guarded by a test.
- **Red-team (siblings in the same class):** single-test exception (still 5/6
  with all tests shown), syntax error (still ungradable), and `total_iters > 1`
  (results combine by name; no double-count, score stays 0) — none re-create the
  failure; the last two are covered by new tests.

**Alternatives considered:**
- *Route `UserCodeFailedError` through `skip_grading`* (so the per-test `run()`
  override records "skipped" entries) — does **not** work: after a `setUpClass`
  failure `unittest` skips the test methods entirely, so `run()` is never called
  and no entries are produced (verified empirically). The fix has to add the
  entries in `addError`.
- *Pad missing results in `pl_main.py` after the run* — splits the
  user-error handling across two files; keeping it in `addError`, next to the
  existing banner logic and the `get_total_points`-style enumeration, is the
  single source of truth.

**Comparison with related PR #10590 (merged):** #10590 ("Add flag to halt Python
grading when user exception occurs") introduced the `done_grading`/`skip_grading`
flags and fixed the *single-test* error case (a plain exception inside one test
now continues). It did not cover a student-code error during execution
(`setUpClass`), which is the still-open part of #5491 that this PR fixes. The two
are complementary; this builds on #10590's machinery rather than replacing it.

- [x] I have disclosed the level of AI assistance used: **majority of
  implementation** — reproduced, diagnosed, fixed, and tested with Claude Code
  via the PrairieLearn debug harness.

# Testing

**Reproduction (before the fix):** with the Python autograder and ≥2 test cases,
submit student code that raises while it runs. Before: only the error banner
shows, later tests vanish, score is inconsistent (e.g. `4/5 (66.67%)`). Empirical
slice (3 authored tests): before → 1 entry, `Score: 0/1`; after → all 3 tests at
0 points, `Score: 0/3`.

**Regression test added:** `graders/python/python_autograder/tests/pl_result_test.py`
— `test_runtime_error_keeps_all_tests`, `test_runtime_error_score_is_consistent`,
and `test_multi_iteration_does_not_double_count` fail on the base branch and pass
with this change; `test_syntax_error_stays_ungradable` guards the unchanged
syntax-error path (green on both). Run: `uv run pytest
graders/python/python_autograder/tests/pl_result_test.py`.
Base: `3 failed, 1 passed`. With fix: `4 passed`.

**Neighbors:** existing `code_feedback_test.py` still passes (full grader test
dir: 34 passed).
