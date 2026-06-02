#!/usr/bin/env bash
#
# run-journey.sh — spin containers, seed, run the Playwright scenario, capture
# artifacts + the merged trace timeline. Fresh state each run.
#
# Usage (from anywhere):
#   ./scripts/run-journey.sh --issue 12345
#   ./scripts/run-journey.sh --pr 67890 --variant after-fix
#   ./scripts/run-journey.sh --issue 12345 --ring 1      # limit trace field
#   ./scripts/run-journey.sh --issue 12345 --watch       # leave containers up
#
set -euo pipefail

HARNESS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ISSUE_ID="" PR_ID="" VARIANT="" RING="" WATCH=false
while [[ $# -gt 0 ]]; do
  case "$1" in
    --issue) ISSUE_ID="$2"; shift 2 ;;
    --pr) PR_ID="$2"; shift 2 ;;
    --variant) VARIANT="-$2"; shift 2 ;;
    --ring) RING="$2"; shift 2 ;;
    --watch) WATCH=true; shift ;;
    *) echo "unknown option: $1" >&2; exit 1 ;;
  esac
done

if [[ -n "$ISSUE_ID" ]]; then JOURNEY_ID="issue-$ISSUE_ID"
elif [[ -n "$PR_ID" ]]; then JOURNEY_ID="pr-$PR_ID"
elif [[ -f "$(pwd)/journey.json" ]]; then JOURNEY_ID="$(jq -r .id "$(pwd)/journey.json")"
else echo "usage: $0 --issue <N> | --pr <N>  (or run from a journey dir)" >&2; exit 1
fi

JOURNEY_DIR="$HARNESS_DIR/journeys/$JOURNEY_ID"
WORKTREE_PATH="/tmp/prairielearn-debug-worktrees/$JOURNEY_ID/prairielearn"
ARTIFACTS_DIR="/tmp/prairielearn-debug/$JOURNEY_ID"
HOST_PORT="${PL_HOST_PORT:-3001}"

[[ -f "$JOURNEY_DIR/setup.sh" ]]    || { echo "error: $JOURNEY_DIR/setup.sh missing (spawn first)" >&2; exit 1; }
[[ -f "$JOURNEY_DIR/scenario.ts" ]] || { echo "error: $JOURNEY_DIR/scenario.ts missing" >&2; exit 1; }
[[ -d "$WORKTREE_PATH" ]]           || { echo "error: worktree missing at $WORKTREE_PATH (spawn first)" >&2; exit 1; }
command -v docker >/dev/null        || { echo "error: docker not found" >&2; exit 1; }

echo "=== Running $JOURNEY_ID$VARIANT ==="
mkdir -p "$ARTIFACTS_DIR/logs" "$ARTIFACTS_DIR/screenshots"

# Export everything docker-compose interpolates.
export JOURNEY_DIR WORKTREE_PATH ARTIFACTS_DIR HOST_PORT
export PL_TRACE=1
export PL_TRACE_FILE="/workspace/artifacts/logs/trace$VARIANT.log"
export PL_TRACE_RING="${RING:-99}"

cd "$HARNESS_DIR"
echo "Starting containers (trace ring ≤ $PL_TRACE_RING)…"
docker compose down -v 2>/dev/null || true
docker compose up -d --build

# --- health checks ---------------------------------------------------------
echo -n "Waiting for services"
for _ in $(seq 1 90); do
  if docker compose exec -T postgres pg_isready -U postgres >/dev/null 2>&1 \
     && docker compose exec -T redis redis-cli ping >/dev/null 2>&1 \
     && curl -sf "http://localhost:$HOST_PORT/pl" >/dev/null 2>&1; then
    echo " — ready"; break
  fi
  echo -n "."; sleep 1
done
if ! curl -sf "http://localhost:$HOST_PORT/pl" >/dev/null 2>&1; then
  echo ""; echo "error: app never became healthy"; docker compose logs app | tail -50
  [[ "$WATCH" == true ]] || docker compose down
  exit 1
fi

# --- DB snapshot (before) --------------------------------------------------
docker compose exec -T postgres pg_dump -U postgres postgres > "$ARTIFACTS_DIR/db-before$VARIANT.sql" 2>/dev/null || true

# --- seed ------------------------------------------------------------------
echo "Seeding (setup.sh)…"
docker compose exec -T app bash /workspace/journey/setup.sh || echo "  (setup.sh returned non-zero)"

# --- scenario --------------------------------------------------------------
echo "Running scenario…"
docker compose exec -T \
  -e PL_BASE_URL="http://localhost:$HOST_PORT" \
  -e PL_ARTIFACTS_DIR="/workspace/artifacts/screenshots" \
  app bash -lc \
  "cd /workspace/prairielearn/apps/prairielearn && npx playwright test /workspace/journey/scenario.ts --reporter=json > /workspace/artifacts/test-result$VARIANT.json 2>/workspace/artifacts/logs/playwright$VARIANT.log" \
  || echo "  (scenario reported failures — expected when reproducing a bug)"

# --- capture ---------------------------------------------------------------
echo "Capturing artifacts…"
docker compose logs app      > "$ARTIFACTS_DIR/logs/app$VARIANT.log" 2>&1 || true
docker compose logs postgres > "$ARTIFACTS_DIR/logs/db$VARIANT.log"  2>&1 || true
docker compose exec -T postgres pg_dump -U postgres postgres > "$ARTIFACTS_DIR/db-after$VARIANT.sql" 2>/dev/null || true

echo ""
echo "✓ Done. Artifacts: $ARTIFACTS_DIR"
echo "  merged trace : $ARTIFACTS_DIR/logs/trace$VARIANT.log"
echo "  inspect      : sort '$ARTIFACTS_DIR/logs/trace$VARIANT.log' | less"
echo "                 tsx packages/dev-tools/src/trace-reader.ts '$ARTIFACTS_DIR/logs/trace$VARIANT.log'"
ls -1 "$ARTIFACTS_DIR/screenshots" 2>/dev/null | sed 's/^/  shot: /' || true

if [[ "$WATCH" == true ]]; then
  echo ""; echo "(--watch) containers left running. Re-run scenario or 'docker compose down' when done."
else
  docker compose down
fi
