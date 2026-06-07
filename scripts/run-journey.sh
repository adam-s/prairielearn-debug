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
ISSUE_ID="" PR_ID="" LOCAL="" VARIANT="" RING="" TEARDOWN=false PACKAGES=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --issue) ISSUE_ID="$2"; shift 2 ;;
    --pr) PR_ID="$2"; shift 2 ;;
    --local) LOCAL=1; shift ;;
    --variant) VARIANT="-$2"; shift 2 ;;
    --ring) RING="$2"; shift 2 ;;
    --package) PACKAGES="$2"; shift 2 ;;
    --teardown) TEARDOWN=true; shift ;;
    *) echo "unknown option: $1" >&2; exit 1 ;;
  esac
done

# A self-contained workspace ships its own PL tree beside the harness; drive that,
# with no dependency on a /tmp worktree or PL main. Auto-detected when present.
if [[ -z "$ISSUE_ID" && -z "$PR_ID" && ( -n "$LOCAL" || -e "$HARNESS_DIR/prairielearn/.git" ) ]]; then
  JOURNEY_ID="local"
elif [[ -n "$ISSUE_ID" ]]; then JOURNEY_ID="issue-$ISSUE_ID"
elif [[ -n "$PR_ID" ]]; then JOURNEY_ID="pr-$PR_ID"
elif [[ -f "$(pwd)/journey.json" ]]; then JOURNEY_ID="$(jq -r .id "$(pwd)/journey.json")"
else echo "usage: $0 --issue <N> | --pr <N> | --local  (or run from a journey dir)" >&2; exit 1
fi

JOURNEY_DIR="$HARNESS_DIR/journeys/$JOURNEY_ID"
if [[ -e "$HARNESS_DIR/prairielearn/.git" ]]; then
  export WORKTREE_PATH="$HARNESS_DIR/prairielearn"
else
  export WORKTREE_PATH="/tmp/prairielearn-debug-worktrees/$JOURNEY_ID/prairielearn"
fi
ARTIFACTS_DIR="/tmp/prairielearn-debug/$JOURNEY_ID"
export ARTIFACTS_DIR
export JOURNEY_ID

# --package <names>: debug a bug INSIDE a workspace package. PL bakes packages/*/dist
# into the image and doesn't hot-reload it (only apps/* source is mounted), so we mount
# the named packages' source and rebuild their dist before the app boots (pl-entrypoint).
# docker-compose.override.yml is auto-merged by `docker compose`; (re)generate or clear it
# each run so it never leaks into an unrelated journey.
rm -f "$HARNESS_DIR/docker-compose.override.yml"
if [[ -n "$PACKAGES" ]]; then
  export PL_REBUILD_PACKAGES="${PACKAGES//,/ }"
  { echo "services:"; echo "  pl:"; echo "    volumes:"
    for _p in $PL_REBUILD_PACKAGES; do
      echo "      - \${WORKTREE_PATH}/packages/${_p}/src:/PrairieLearn/packages/${_p}/src"
    done
  } > "$HARNESS_DIR/docker-compose.override.yml"
  echo "package-debug: mount + rebuild packages [$PL_REBUILD_PACKAGES] from the worktree"
fi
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

# 1. image keyed to the worktree's commit. PL builds its workspace packages INTO the
#    image (packages/*/dist is gitignored and NOT hot-reloaded — only apps/src is
#    mounted), so the image's baked packages must match the source under test or the
#    app crashes on a missing export. build-image.sh stamps the source commit; here we
#    rebuild on mismatch — making "the warm image must match the commit under test"
#    an enforced check, not a discipline you can violate.
PL_SHA="$(git -C "$WORKTREE_PATH" rev-parse HEAD 2>/dev/null || true)"
IMG_SHA="$(docker image inspect pl-debug:base --format '{{ index .Config.Labels "pldebug.commit" }}' 2>/dev/null || true)"
if ! docker image inspect pl-debug:base >/dev/null 2>&1; then
  echo "building pl-debug:base at ${PL_SHA:0:12}…"
  "$HARNESS_DIR/scripts/build-image.sh" pl-debug:base "$WORKTREE_PATH"
elif [[ -n "$PL_SHA" && "$IMG_SHA" != "$PL_SHA" ]]; then
  echo "image (${IMG_SHA:0:12}) ≠ worktree (${PL_SHA:0:12}) — rebuilding (packages/dist would skew)…"
  "$HARNESS_DIR/scripts/build-image.sh" pl-debug:base "$WORKTREE_PATH"
fi

# 2. ensure the stack is UP (warm — don't down/up per run), and recreate it if it's
#    running from a now-stale image (e.g. after a commit-mismatch rebuild) OR if the
#    requested --package set differs from what the running container booted with (the
#    mount + entrypoint rebuild only take effect on (re)creation, so otherwise a fix in
#    a mounted package would silently no-op against the already-warm container).
cd "$HARNESS_DIR"
WANT_IMG="$(docker image inspect pl-debug:base --format '{{.Id}}' 2>/dev/null || true)"
HAVE_IMG="$(docker inspect "$CONTAINER" --format '{{.Image}}' 2>/dev/null || true)"
HAVE_PKGS="$( { docker inspect "$CONTAINER" --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null || true; } | sed -n 's/^PL_REBUILD_PACKAGES=//p' || true)"
if ! docker ps --format '{{.Names}}' | grep -qx "$CONTAINER"; then
  echo "booting warm stack (first run)…"
  docker compose up -d
elif [[ -n "$WANT_IMG" && "$HAVE_IMG" != "$WANT_IMG" ]]; then
  echo "warm container is from a stale image — recreating…"
  docker compose up -d --force-recreate
elif [[ "${PL_REBUILD_PACKAGES:-}" != "$HAVE_PKGS" ]]; then
  echo "package set changed ('$HAVE_PKGS' → '${PL_REBUILD_PACKAGES:-}') — recreating to (re)mount + rebuild…"
  docker compose up -d --force-recreate
fi

# 3. wait for /pl
echo -n "waiting for /pl"
for _ in $(seq 1 90); do
  curl -sf "$BASE_URL/pl" >/dev/null 2>&1 && { echo " — ready"; break; }
  echo -n "."; sleep 2
done
curl -sf "$BASE_URL/pl" >/dev/null 2>&1 || { echo ""; echo "error: PL not reachable"; docker logs "$CONTAINER" | tail -40; exit 1; }

# 4. ensure the baseline has a course, then take fresh state from golden.
#    A fresh PL *dev* boot loads NO course; bake the bundled exampleCourse into the
#    baseline BEFORE the first golden snapshot so every fast reset keeps it. (A
#    journey needing different/extra content adds it in setup.sh.)
DB_SUF="$(printf '%s' "$JOURNEY_ID" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9_]/_/g' | cut -c1-50)"
if ! docker exec "$CONTAINER" psql -U postgres -tAc "select 1 from pg_database where datname='prairielearn_${DB_SUF}_golden'" 2>/dev/null | grep -q 1; then
  echo "first boot: loading bundled example course into the baseline…"
  "$HARNESS_DIR/scripts/load-course.sh" --journey "$JOURNEY_ID" || echo "  (course load failed — journeys needing content may not seed)"
fi
# fresh state from golden (first call snapshots WITH the course; later calls reset in ~14s)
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
