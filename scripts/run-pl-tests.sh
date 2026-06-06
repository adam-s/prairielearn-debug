#!/usr/bin/env bash
#
# run-pl-tests.sh — run PrairieLearn's OWN test suite (JS/Python) inside the warm
# journey container, the way PL's CI runs it.
#
# This is the maintainer-trusted half of the dual-test proof: a regression test
# that fails on the base branch and passes with the fix, plus the neighboring
# tests for the changed module to show nothing regressed. (The other half is the
# harness's empirical before/after — trace timeline + screenshots.)
#
# Mechanism (proven in evals/bin/grade-oracle.sh): docker exec into the warm
# container and run the test from /PrairieLearn. The warm stack already has the
# support services up (Postgres/Redis/S3), which Vitest's globalSetup needs.
#
# Runner is inferred from each path's extension (override with --cmd). Bins are called directly
# (vitest/playwright on node_modules/.bin, uv on .venv/bin — all on the container PATH), so this
# stays package-manager-agnostic (PL has moved yarn -> pnpm and may change again):
#   *.test.ts | *.test.tsx | *.test.js  -> vitest run <path>       (from repo root)
#   *.spec.ts                           -> playwright test <path>  (from apps/prairielearn)
#   *_test.py | test_*.py | *.py        -> uv run pytest <path>    (from repo root)
#
# Usage:
#   ./scripts/run-pl-tests.sh --issue N apps/prairielearn/src/lib/foo.test.ts
#   ./scripts/run-pl-tests.sh --issue N apps/prairielearn/elements/pl-foo/foo_test.py
#   ./scripts/run-pl-tests.sh --issue N --cmd "yarn test apps/.../x.test.ts" --workdir .
#   ./scripts/run-pl-tests.sh --local  <test-path...>
#
set -euo pipefail

HARNESS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ISSUE_ID="" PR_ID="" LOCAL="" CMD="" WORKDIR="."
PATHS=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --issue) ISSUE_ID="$2"; shift 2 ;;
    --pr) PR_ID="$2"; shift 2 ;;
    --local) LOCAL=1; shift ;;
    --cmd) CMD="$2"; shift 2 ;;
    --workdir) WORKDIR="$2"; shift 2 ;;
    -*) echo "unknown option: $1" >&2; exit 1 ;;
    *) PATHS+=("$1"); shift ;;
  esac
done

# resolve journey id -> container name (pl-<journey-id>)
if [[ -n "$LOCAL" || ( -z "$ISSUE_ID" && -z "$PR_ID" && -e "$HARNESS_DIR/prairielearn/.git" ) ]]; then
  JOURNEY_ID="local"
elif [[ -n "$ISSUE_ID" ]]; then JOURNEY_ID="issue-$ISSUE_ID"
elif [[ -n "$PR_ID" ]]; then JOURNEY_ID="pr-$PR_ID"
elif [[ -f "$(pwd)/journey.json" ]]; then JOURNEY_ID="$(jq -r .id "$(pwd)/journey.json")"
else echo "usage: $0 --issue N | --pr N | --local  <test-path...> [--cmd ...]" >&2; exit 1
fi
CONTAINER="pl-$JOURNEY_ID"

docker ps --format '{{.Names}}' | grep -qx "$CONTAINER" || {
  echo "error: container $CONTAINER is not running." >&2
  echo "       Boot the warm stack first: ./scripts/run-journey.sh --issue $ISSUE_ID" >&2
  exit 1
}

run_in_container() {
  local wd="$1" cmd="$2"
  echo ""
  echo "── $CONTAINER : (cd /PrairieLearn/$wd && $cmd)"
  # tee the output so we can both stream it and summarize the result lines.
  docker exec "$CONTAINER" sh -lc "cd /PrairieLearn/$wd && $cmd" 2>&1 | tee /tmp/pl-tests-run.log
  local rc=${PIPESTATUS[0]}
  grep -iE 'Test Files|Tests |passed|failed|No tests|error' /tmp/pl-tests-run.log | tail -4 | sed 's/^/   /' || true
  return "$rc"
}

# explicit command wins
if [[ -n "$CMD" ]]; then
  run_in_container "$WORKDIR" "$CMD"; exit $?
fi

[[ ${#PATHS[@]} -gt 0 ]] || { echo "error: pass at least one test path, or --cmd \"...\"" >&2; exit 1; }

# bucket paths by runner so each runner runs once
JS=() E2E=() PY=()
for p in "${PATHS[@]}"; do
  case "$p" in
    *.spec.ts|*.spec.tsx)            E2E+=("${p#apps/prairielearn/}") ;;
    *.test.ts|*.test.tsx|*.test.js)  JS+=("$p") ;;
    *_test.py|test_*.py|*.py)        PY+=("$p") ;;
    *) echo "warn: cannot infer a runner for '$p' — pass it via --cmd" >&2 ;;
  esac
done

rc=0
[[ ${#JS[@]}  -gt 0 ]] && { run_in_container "." "vitest run ${JS[*]}"                       || rc=1; }
[[ ${#E2E[@]} -gt 0 ]] && { run_in_container "apps/prairielearn" "playwright test ${E2E[*]}" || rc=1; }
[[ ${#PY[@]}  -gt 0 ]] && { run_in_container "." "uv run pytest ${PY[*]}"                     || rc=1; }

echo ""
[[ $rc -eq 0 ]] && echo "✓ PL tests passed" || echo "✗ PL tests failed (rc=$rc)"
exit $rc
