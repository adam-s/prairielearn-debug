#!/usr/bin/env bash
#
# run-journey.sh — warm-boot journey runner (see .claude/reference/boot-and-state.md).
#
# Ensures the PL stack is UP (boots once, stays warm), resets state from the
# golden template (~seconds), then drives the scenario with HOST-side Playwright
# against the running PL and captures token-optimized evidence + the merged trace.
# Does NOT down/up per run.
#
# Usage:
#   ./scripts/run-journey.sh --issue 12345
#   ./scripts/run-journey.sh --pr 67890 --variant after-fix
#   ./scripts/run-journey.sh --issue 12345 --ring 1          # limit trace field
#   ./scripts/run-journey.sh --issue 12345 --teardown        # down the stack when done
#
set -euo pipefail

HARNESS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ISSUE_ID="" PR_ID="" VARIANT="" RING="" TEARDOWN=false
while [[ $# -gt 0 ]]; do
  case "$1" in
    --issue) ISSUE_ID="$2"; shift 2 ;;
    --pr) PR_ID="$2"; shift 2 ;;
    --variant) VARIANT="-$2"; shift 2 ;;
    --ring) RING="$2"; shift 2 ;;
    --teardown) TEARDOWN=true; shift ;;
    *) echo "unknown option: $1" >&2; exit 1 ;;
  esac
done

if [[ -n "$ISSUE_ID" ]]; then JOURNEY_ID="issue-$ISSUE_ID"
elif [[ -n "$PR_ID" ]]; then JOURNEY_ID="pr-$PR_ID"
elif [[ -f "$(pwd)/journey.json" ]]; then JOURNEY_ID="$(jq -r .id "$(pwd)/journey.json")"
else echo "usage: $0 --issue <N> | --pr <N>  (or run from a journey dir)" >&2; exit 1
fi

JOURNEY_DIR="$HARNESS_DIR/journeys/$JOURNEY_ID"
export WORKTREE_PATH="/tmp/prairielearn-debug-worktrees/$JOURNEY_ID/prairielearn"
ARTIFACTS_DIR="/tmp/prairielearn-debug/$JOURNEY_ID"
export ARTIFACTS_DIR
export JOURNEY_ID
export HOST_PORT="${PL_HOST_PORT:-3010}"

[[ -f "$JOURNEY_DIR/scenario.ts" ]] || { echo "error: $JOURNEY_DIR/scenario.ts missing (spawn first)" >&2; exit 1; }
[[ -d "$WORKTREE_PATH" ]]           || { echo "error: worktree missing at $WORKTREE_PATH (spawn first)" >&2; exit 1; }
command -v docker >/dev/null         || { echo "error: docker not found" >&2; exit 1; }

CONTAINER="pl-$JOURNEY_ID"
BASE_URL="http://127.0.0.1:$HOST_PORT"
mkdir -p "$ARTIFACTS_DIR/logs" "$ARTIFACTS_DIR/screenshots"

# trace spine activation (read by the worktree's injected @pldebug/trace)
export PL_TRACE=1
export PL_TRACE_FILE="/workspace/artifacts/logs/trace$VARIANT.log"
export PL_TRACE_RING="${RING:-99}"

echo "=== journey $JOURNEY_ID$VARIANT  ($BASE_URL) ==="

# 1. image (build once, our way)
docker image inspect pl-debug:base >/dev/null 2>&1 || "$HARNESS_DIR/scripts/build-image.sh"

# 2. ensure the stack is UP (warm — don't down/up per run)
cd "$HARNESS_DIR"
if ! docker ps --format '{{.Names}}' | grep -qx "$CONTAINER"; then
  echo "booting warm stack (first run)…"
  docker compose up -d
fi

# 3. wait for /pl
echo -n "waiting for /pl"
for _ in $(seq 1 90); do
  curl -sf "$BASE_URL/pl" >/dev/null 2>&1 && { echo " — ready"; break; }
  echo -n "."; sleep 2
done
curl -sf "$BASE_URL/pl" >/dev/null 2>&1 || { echo ""; echo "error: PL not reachable"; docker logs "$CONTAINER" | tail -40; exit 1; }

# 4. fresh state from golden (first call snapshots; later calls reset in ~14s)
"$HARNESS_DIR/scripts/db-reset.sh" "$JOURNEY_ID"

# 5. seed issue-specific data (optional) — runs inside the container
if [[ -f "$JOURNEY_DIR/setup.sh" ]]; then
  echo "seeding (setup.sh)…"
  docker exec -i "$CONTAINER" bash < "$JOURNEY_DIR/setup.sh" || echo "  (setup.sh returned non-zero)"
fi

# 6. run the scenario with HOST-side Playwright against the warm PL
echo "running scenario…"
PL_BASE_URL="$BASE_URL" \
PL_ARTIFACTS_DIR="$ARTIFACTS_DIR/screenshots" \
PL_JOURNEY_DIR="$JOURNEY_DIR" \
PL_TEST_RESULT="$ARTIFACTS_DIR/test-result$VARIANT.json" \
  npx playwright test "$JOURNEY_DIR/scenario.ts" --config "$HARNESS_DIR/playwright.config.ts" \
  || echo "  (scenario reported failures — expected when reproducing a bug)"

# 7. capture
docker logs "$CONTAINER" > "$ARTIFACTS_DIR/logs/app$VARIANT.log" 2>&1 || true

echo ""
echo "✓ done. artifacts: $ARTIFACTS_DIR"
echo "  screenshots : $ARTIFACTS_DIR/screenshots/  (token-optimized jpg)"
echo "  trace       : $ARTIFACTS_DIR/logs/trace$VARIANT.log   (sort | tsx packages/dev-tools/src/trace-reader.ts)"
ls -1 "$ARTIFACTS_DIR/screenshots" 2>/dev/null | sed 's/^/  shot: /' || true

# 8. stay warm unless teardown
if [[ "$TEARDOWN" == true ]]; then
  echo "tearing down stack (--teardown)…"
  docker compose down
else
  echo "(stack left warm — next run resets state in ~14s; './scripts/run-journey.sh ... --teardown' to stop)"
fi
