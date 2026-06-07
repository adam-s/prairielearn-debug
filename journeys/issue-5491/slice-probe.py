#!/usr/bin/env python3
"""
Slice probe for issue-5491: "Python autograder will not continue after an ERROR".

Drives the REAL python_autograder modules (pl_result.PLTestResult,
pl_unit_test.PLTestCase, pl_main scoring) through unittest, exactly the way
graders/python/python_autograder/pl_main.py does:

    suite = loader.loadTestsFromTestCase(TestCase)
    result = PLTestResult()
    suite.run(result)
    earned = sum(t["points"] for t in result.getResults())
    max    = TestCase.get_total_points()
    score  = earned / max

We emulate "student code raised an exception" (Part J) by stubbing
PLTestCase.setUpClass so it does NOT run real student code, and instead the
*first* test method raises a plain Exception (an uncaught error inside a test,
which is what the issue describes: "an exception is thrown by the student code
within a test").

Run inside the warm container (has numpy/pandas/matplotlib):
    PL_TRACE=1 ./scripts/slice-run.sh issue-5491 journeys/issue-5491/slice-probe.py
"""
import math
import os
import sys
import unittest

# The autograder modules import code_feedback/pl_execute/pl_helpers/pl_result by
# bare name (they all live in one flat dir at runtime). The graders/ tree is NOT
# mounted into the warm `pl` container (only apps/prairielearn/{src,python,
# elements}, *Course, database are). So the runner (run-slice.sh) `docker cp`s the
# worktree's python_autograder into /tmp/ag right before each run, keeping us in
# lockstep with the worktree source. Put that dir on the path.
AG = os.environ.get("PL_AG_DIR", "/tmp/ag")
sys.path.insert(0, AG)

# pl_helpers / code_feedback write feedback to /grade/run/<file>.txt; create it.
os.makedirs("/grade/run", exist_ok=True)
os.environ.setdefault("MERGE_DIR", "/grade/run")
os.environ.setdefault("FILENAMES_DIR", "/grade/run")

from code_feedback import Feedback  # noqa: E402
from pl_helpers import name, points  # noqa: E402
from pl_result import PLTestResult  # noqa: E402
from pl_unit_test import PLTestCase  # noqa: E402


def run_suite(test_cls):
    """Replicate pl_main.py scoring for a single iteration."""
    loader = unittest.TestLoader()
    suite = loader.loadTestsFromTestCase(test_cls)
    result = PLTestResult()
    suite.run(result)
    results = result.getResults()
    max_points = test_cls.get_total_points()
    earned = sum(t["points"] for t in results)
    score = 0 if math.isclose(float(max_points), 0) else float(earned) / float(max_points)
    return results, earned, max_points, score, result


def banner(title):
    print("\n" + "=" * 70)
    print(title)
    print("=" * 70)


# ---------------------------------------------------------------------------
# SCENARIO: 6 tests, 1 point each. Tests 1-4 pass. Test 5 raises an uncaught
# exception (student code throws inside the test). Tests 5 and 6 are "after"
# the error. Expected pytest-like behavior: all 6 appear, 4 pass -> 4/6.
# ---------------------------------------------------------------------------
class FailMidSuite(PLTestCase):
    # Stub setUpClass: skip running real student code; provide the attrs
    # tearDownClass touches so it never crashes.
    @classmethod
    def setUpClass(cls):
        Feedback.set_test(cls)
        cls.ref = None
        cls.st = None
        cls.plt = None
        cls.student_code_abs_path = "/grade/run/user_code.py"

    def _pass(self):
        Feedback.set_score(1.0)

    @points(1)
    @name("test 1 (passes)")
    def test_1(self):
        self._pass()

    @points(1)
    @name("test 2 (passes)")
    def test_2(self):
        self._pass()

    @points(1)
    @name("test 3 (passes)")
    def test_3(self):
        self._pass()

    @points(1)
    @name("test 4 (passes)")
    def test_4(self):
        self._pass()

    @points(1)
    @name("test 5 (student code raises)")
    def test_5(self):
        # Simulate calling student code that throws an uncaught exception
        # directly inside the test (NOT via Feedback.call_user).
        raise ValueError("student function blew up")

    @points(1)
    @name("test 6 (would pass)")
    def test_6(self):
        self._pass()


banner("SCENARIO A: uncaught Exception in test 5 of 6 (student code throws in a test)")
# ensure a clean student code file exists for print_student_code paths
with open("/grade/run/user_code.py", "w") as f:
    f.write("def f():\n    raise ValueError('boom')\n")

results, earned, max_points, score, res = run_suite(FailMidSuite)
print(f"\nresults entries ({len(results)}):")
for r in results:
    print(f"  - {r.get('name'):35s} points={r.get('points')} max={r.get('max_points')}")
print(f"\nNUMERATOR (entries shown to student / 'ran'): {len(results)}")
print(f"EARNED points (passed): {earned}")
print(f"MAX points (all tests, get_total_points): {max_points}")
print(f"SCORE %: {score*100:.2f}%")
print(f"done_grading={res.done_grading}  skip_grading={res.skip_grading}  gradable={res.getGradable()}")

# The issue's symptom: displayed fraction = passed/ran, but % = passed/total.
ran = len(results)
displayed_fraction = f"{int(earned)}/{ran}"
pct = score * 100
print(f"\n>>> Student would see: 'Score: {displayed_fraction} ({pct:.2f}%)'")
print(f">>> #tests authored = 6, #tests that produced a result entry = {ran}, "
      f"#tests after error never run = {6 - ran}")

# Assertions describing the BUG (these should hold on base / fail with the fix):
bug_abort = ran < 6  # tests after the error did not run
print(f"\nBUG present? tests-after-error skipped: {bug_abort} "
      f"(expected pytest-like: all 6 run -> ran==6, score==4/6)")


# ---------------------------------------------------------------------------
# SCENARIO B: student code raises at MODULE scope -> UserCodeFailedError in
# execute_code() during setUpClass. This is the path that sets done_grading.
# We stub execute_code to raise UserCodeFailedError (a non-syntax exception).
# ---------------------------------------------------------------------------
import pl_execute  # noqa: E402
import pl_unit_test as plut  # noqa: E402


def _raise_user_code_failed(*a, **k):
    try:
        raise RuntimeError("student top-level code raised")
    except RuntimeError:
        raise pl_execute.UserCodeFailedError(sys.exc_info())


class FailInSetup(PLTestCase):
    # Use the REAL setUpClass (inherited) but with execute_code stubbed below.
    student_code_file = "user_code.py"

    @points(1)
    @name("test A")
    def test_a(self):
        Feedback.set_score(1.0)

    @points(1)
    @name("test B")
    def test_b(self):
        Feedback.set_score(1.0)

    @points(1)
    @name("test C")
    def test_c(self):
        Feedback.set_score(1.0)


banner("SCENARIO B: student code raises at module scope -> UserCodeFailedError (3 tests)")
# Minimal data.json/ans.py so the REAL setUpClass gets past its file reads
# BEFORE execute_code is called (we stub execute_code, so ans.py/data are only
# needed for the json.load in setUpClass).
with open("/grade/run/data.json", "w") as f:
    f.write('{"params":{"names_for_user":[],"names_from_user":[]}}')
with open("/grade/run/user_code.py", "w") as f:
    f.write("raise RuntimeError('boom at module scope')\n")

orig_execute = pl_execute.execute_code
# pl_unit_test imported execute_code by name; patch the name it actually calls.
plut.execute_code = _raise_user_code_failed
try:
    results, earned, max_points, score, res = run_suite(FailInSetup)
finally:
    plut.execute_code = orig_execute

print(f"\nresults entries ({len(results)}):")
for r in results:
    print(f"  - {str(r.get('name')):35s} points={r.get('points')} max={r.get('max_points')}")
print(f"\nNUMERATOR (entries shown): {len(results)}")
print(f"EARNED points: {earned}")
print(f"MAX points (get_total_points, all 3 tests): {max_points}")
print(f"SCORE %: {score*100:.2f}%")
print(f"done_grading={res.done_grading}  skip_grading={res.skip_grading}  gradable={res.getGradable()}")
ranB = len(results)
print(f"\n>>> #tests authored = 3, #result entries = {ranB}, "
      f"#tests never run = {3 - ranB if ranB <= 3 else 0}")
print(f">>> Student would see: 'Score: {int(earned)}/{ranB} ({score*100:.2f}%)'")


# ---------------------------------------------------------------------------
# RED-TEAM D: SyntaxError in student code must NOT pad (stays ungradable, the
# existing behavior). The fix only touches the non-syntax branch.
# ---------------------------------------------------------------------------
def _raise_syntax_error(*a, **k):
    try:
        compile("def f(:\n  pass", "user_code.py", "exec")
    except SyntaxError:
        raise pl_execute.UserCodeFailedError(sys.exc_info())


banner("RED-TEAM D: SyntaxError -> ungradable, NO padded tests (3 tests authored)")
with open("/grade/run/data.json", "w") as f:
    f.write('{"params":{"names_for_user":[],"names_from_user":[]}}')
with open("/grade/run/user_code.py", "w") as f:
    f.write("def f(:\n    pass\n")

plut.execute_code = _raise_syntax_error
try:
    results, earned, max_points, score, res = run_suite(FailInSetup)
finally:
    plut.execute_code = orig_execute

print(f"\nresults entries ({len(results)}): {[r.get('name') for r in results]}")
print(f"gradable={res.getGradable()}  format_errors={res.format_errors}")
print(f">>> EXPECT: gradable=False, results empty (ungradable), no padded tests. "
      f"Got entries={len(results)} gradable={res.getGradable()}")
assert res.getGradable() is False, "syntax error should be ungradable"
assert len(results) == 0, "syntax error should NOT pad test entries"
print(">>> PASS: syntax-error path unchanged.")


# ---------------------------------------------------------------------------
# RED-TEAM E: total_iters > 1 must not double-count. pl_main combines results
# by name across iterations (sum points + max_points). With padding each
# iteration, points stay 0 and the denominator (get_total_points multi-iter)
# still matches. We replicate pl_main's multi-iter combine here.
# ---------------------------------------------------------------------------
import math as _math  # noqa: E402
from collections import defaultdict  # noqa: E402


class FailInSetupMulti(PLTestCase):
    # Real multi-iter classes define their test_* methods directly (not via
    # inheritance), so both get_total_points and the fix's enumeration (which
    # use cls.__dict__) see them.
    total_iters = 3
    student_code_file = "user_code.py"

    @points(1)
    @name("test A")
    def test_a(self):
        Feedback.set_score(1.0)

    @points(1)
    @name("test B")
    def test_b(self):
        Feedback.set_score(1.0)

    @points(1)
    @name("test C")
    def test_c(self):
        Feedback.set_score(1.0)


banner("RED-TEAM E: total_iters=3 with UserCodeFailedError -> no double count")
with open("/grade/run/data.json", "w") as f:
    f.write('{"params":{"names_for_user":[],"names_from_user":[]}}')
with open("/grade/run/user_code.py", "w") as f:
    f.write("raise RuntimeError('boom at module scope')\n")

plut.execute_code = _raise_user_code_failed
all_results = []
gradable = True
try:
    for _ in range(FailInSetupMulti.total_iters):
        loader = unittest.TestLoader()
        suite = loader.loadTestsFromTestCase(FailInSetupMulti)
        result = PLTestResult()
        suite.run(result)
        all_results.append(result.getResults())
        if not result.getGradable():
            gradable = False
            break
finally:
    plut.execute_code = orig_execute

# Combine by name (pl_main.py lines 86-98)
results_dict = defaultdict(lambda: {"max_points": 0, "points": 0})
for res_list in all_results:
    for r in res_list:
        d = results_dict[r["name"]]
        d["points"] += r["points"]
        d["max_points"] += r["max_points"]
        d["name"] = r["name"]
combined = list(results_dict.values())
max_points = FailInSetupMulti.get_total_points()
earned = sum(r["points"] for r in combined)
score = 0 if _math.isclose(float(max_points), 0) else earned / max_points
print(f"\niterations run: {len(all_results)}  gradable={gradable}")
print(f"combined entries: {[(r['name'], r['points'], r['max_points']) for r in combined]}")
print(f"EARNED={earned}  MAX(get_total_points)={max_points}  SCORE={score*100:.2f}%")
print(f">>> EXPECT: earned=0, score=0%, all 3 tests present, consistent.")
assert earned == 0, "multi-iter user error should earn 0"
assert score == 0, "multi-iter score should be 0%"
test_names = {r["name"] for r in combined}
assert {"test A", "test B", "test C"}.issubset(test_names), "all tests must appear"
print(">>> PASS: multi-iter does not double-count; all tests visible; score 0%.")

print("\nALL SLICE SCENARIOS COMPLETE.")
sys.exit(0)
