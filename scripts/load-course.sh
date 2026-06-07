#!/usr/bin/env bash
#
# load-course.sh — sync a course from disk into the running PL's database.
#
# A fresh PL **dev** boot has NO course loaded (PL's init.sh migrates + starts the
# app, but never syncs a course). Browser journeys need content, so this runs PL's
# OWN `syncOrCreateDiskToSql` against the warm container's DB — the same path PL's
# tests use (`helperCourse.syncCourse`). Idempotent: re-syncing updates in place.
#
# By default it loads PL's bundled **exampleCourse** (the canonical content, incl.
# manual-grading + alternative-group assessments). Point it at any in-container
# course directory with --path to seed a different course.
#
# Usage:
#   ./scripts/load-course.sh                       # exampleCourse into journey 'local'
#   ./scripts/load-course.sh --journey issue-123   # into that journey's DB
#   ./scripts/load-course.sh --path /PrairieLearn/testCourse
#
set -euo pipefail

JOURNEY_ID="local" COURSE_PATH=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --journey) JOURNEY_ID="$2"; shift 2 ;;
    --path) COURSE_PATH="$2"; shift 2 ;;
    *) echo "unknown option: $1" >&2; exit 1 ;;
  esac
done

C="pl-${JOURNEY_ID}"
SUF="$(printf '%s' "$JOURNEY_ID" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9_]/_/g' | cut -c1-50)"
DB="prairielearn_${SUF}"

docker ps --format '{{.Names}}' | grep -qx "$C" || { echo "error: container $C not running" >&2; exit 1; }

# The loader lives in the workspace root (NOT under the mounted src/), so it never
# pollutes the worktree or its diff. It replays PL's own init sequence (config →
# sqldb → named-locks → random sproc schema → sprocs) then syncs the course.
docker exec -i "$C" bash -c 'cat > /PrairieLearn/apps/prairielearn/.pl-load-course.ts <<'"'"'TS'"'"'
import { loadConfig, config } from "./src/lib/config.js";
import * as sqldb from "@prairielearn/postgres";
import * as namedLocks from "@prairielearn/named-locks";
import * as sprocs from "./src/sprocs/index.js";
import * as syncFromDisk from "./src/sync/syncFromDisk.js";
import { EXAMPLE_COURSE_PATH } from "./src/lib/paths.js";

const logger:any = { info:(...a:any[])=>console.error("[i]",...a), error:(...a:any[])=>console.error("[e]",...a), warn:()=>{}, verbose:()=>{}, debug:()=>{} };
const idle = (e:any)=>console.error("idle",e);
const coursePath = process.env.PL_LOAD_COURSE_PATH || EXAMPLE_COURSE_PATH;
const db = process.env.PL_LOAD_DB || "prairielearn_local";
try {
  try { await loadConfig([]); } catch(e){ console.error("loadConfig:", (e as any)?.message); }
  (config as any).devMode = true;
  const pg:any = { user:"postgres", database: db, host:"localhost", port:5432, max:5 };
  await sqldb.initAsync(pg, idle);
  await namedLocks.init(pg, idle, { renewIntervalMs: (config as any).namedLocksRenewIntervalMs ?? 60000 });
  try { await sqldb.clearSchemasStartingWith("plload"); } catch {}
  await sqldb.setRandomSearchSchemaAsync("plload");
  await sprocs.init();
  console.error("init ok; syncing", coursePath, "into", db);
  const res:any = await syncFromDisk.syncOrCreateDiskToSql(coursePath, logger);
  console.error("SYNC:", res?.status, "jsonErr:", res?.hadJsonErrorsOrWarnings, "courseId:", res?.courseId);
  if (res?.status !== "complete") process.exit(2);
} catch(e){ console.error("FAILED:", e); process.exit(1); }
process.exit(0);
TS'

echo "=== load-course → $DB (journey $JOURNEY_ID): ${COURSE_PATH:-exampleCourse} ==="
docker exec -i \
  -e PL_LOAD_DB="$DB" \
  ${COURSE_PATH:+-e PL_LOAD_COURSE_PATH="$COURSE_PATH"} \
  "$C" bash -c 'cd /PrairieLearn/apps/prairielearn && npx tsx .pl-load-course.ts 2>&1 | grep -vE "^\[i\] "'

# The loader file lives under nodemon's watch path, so creating it triggers a
# dev-server restart that briefly drops the Python render executor — rendering
# during that window fails with ECONNREFUSED and crashes the app. Remove the
# loader and wait for the app to serve /pl again, so callers never drive the
# stack mid-restart.
docker exec "$C" bash -lc 'rm -f /PrairieLearn/apps/prairielearn/.pl-load-course.ts' 2>/dev/null || true
echo "  waiting for dev server to re-stabilize after sync…"
docker exec "$C" bash -lc 'ok=0; for i in $(seq 1 90); do if curl -sf localhost:3000/pl >/dev/null 2>&1; then ok=$((ok+1)); else ok=0; fi; [ "$ok" -ge 3 ] && { echo "  stable"; exit 0; }; sleep 1; done; echo "  (timed out waiting; continuing)"; exit 0' || true
