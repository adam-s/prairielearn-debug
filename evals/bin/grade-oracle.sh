#!/usr/bin/env bash
#
# grade-oracle.sh — DETERMINISTIC grade for a candidate fix.
#
# Instead of (or alongside) the blind-judge agent, ask the most objective question
# there is: does the candidate fix make the merged PR's OWN regression test pass?
# The test was held out from the solver (scrubbed). We drop it into the worktree
# that already holds the candidate fix and run it in the warm journey container.
#
# It grades BEHAVIOR, not implementation — so a solver that named things differently
# than the accepted PR still passes iff its fix is actually correct.
#
# meta.json must carry an `oracle` block:
#   "oracle": {
#     "test_files": ["apps/prairielearn/src/.../foo.test.ts"],   # repo-relative; held out
#     "cmd": "yarn vitest run src/.../foo.test.ts",              # the test command
#     "workdir": "apps/prairielearn"                             # repo-relative cwd for cmd
#   }                                                            # (optional; default apps/prairielearn.
#                                                                #  uv/pytest suites use "." = repo root)
#
# Usage: grade-oracle.sh <case-id> <worktree-with-candidate-fix> <container>
#
set -euo pipefail

HARNESS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CASE_ID="${1:?usage: grade-oracle.sh <case-id> <worktree> <container>}"
WT="${2:?worktree}"
CONTAINER="${3:?container}"
CASE="$HARNESS_DIR/evals/cases/$CASE_ID"
GT="$CASE/ground-truth.diff"

[[ -f "$CASE/meta.json" ]] || { echo "error: no meta.json for $CASE_ID" >&2; exit 2; }
read_meta() { python3 -c "import json,sys;d=json.load(open('$CASE/meta.json'));print($1)"; }
python3 -c "import json;d=json.load(open('$CASE/meta.json'));assert 'oracle' in d" 2>/dev/null \
  || { echo "skip: $CASE_ID has no oracle block (no held-out test) — use the blind judge" >&2; exit 3; }

TESTS=()
while IFS= read -r _t; do [[ -n "$_t" ]] && TESTS+=("$_t"); done < <(read_meta "'\n'.join(d['oracle']['test_files'])")
CMD="$(read_meta "d['oracle']['cmd']")"
# Working dir for the test command varies by runner: a vitest suite runs from the
# app dir; a uv/pytest suite runs from the repo root. Default to the app dir.
WORKDIR="$(read_meta "d['oracle'].get('workdir','apps/prairielearn')")"
INCLUDE=(); for t in "${TESTS[@]}"; do INCLUDE+=(--include="$t"); done

echo "=== oracle [$CASE_ID]: drop in the held-out PR test(s) ==="
git -C "$WT" apply "${INCLUDE[@]}" "$GT" && echo "  applied: ${TESTS[*]}" || {
  echo "  ✗ could not apply the PR test against the candidate fix (file/line drift)"; exit 2; }

echo "=== oracle: run the PR's regression test against the candidate fix ==="
if docker exec "$CONTAINER" sh -lc "cd /PrairieLearn/$WORKDIR && $CMD" >/tmp/pldebug-oracle-run.log 2>&1; then
  RESULT=PASS
else
  RESULT=FAIL
fi
grep -iE 'Test Files|Tests |passed|failed|No test' /tmp/pldebug-oracle-run.log | tail -4 | sed 's/^/  /' || tail -6 /tmp/pldebug-oracle-run.log

# leave the worktree as the candidate fix only (strip the test we added)
git -C "$WT" checkout -- "${TESTS[@]}" 2>/dev/null \
  || git -C "$WT" apply -R "${INCLUDE[@]}" "$GT" 2>/dev/null || true

echo ""
echo "ORACLE VERDICT [$CASE_ID]: $RESULT"
[[ "$RESULT" == PASS ]]
