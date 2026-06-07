#!/usr/bin/env bash
#
# setup.sh — issue-4690. Ensure the worktree exampleCourse (live-mounted, with our
# new `vectorLabelQuadrants` question) is synced into this journey's DB so the
# question preview renders. Runs INSIDE the warm container before the scenario.
#
# The repro question lives at:
#   exampleCourse/questions/element/vectorLabelQuadrants/
# It draws one labeled pl-vector per direction (angles 0..315 + reporter range
# 150/210). No DB rows to seed — just a course re-sync so the question is gradable.
set -euo pipefail
echo "setup(issue-4690): re-syncing exampleCourse so vectorLabelQuadrants is available…"

DB="prairielearn_issue_4690"

cat > /PrairieLearn/apps/prairielearn/.pl-load-course-4690.ts <<'TS'
import { loadConfig, config } from "./src/lib/config.js";
import * as sqldb from "@prairielearn/postgres";
import * as namedLocks from "@prairielearn/named-locks";
import * as sprocs from "./src/sprocs/index.js";
import * as syncFromDisk from "./src/sync/syncFromDisk.js";
import { EXAMPLE_COURSE_PATH } from "./src/lib/paths.js";

const logger:any = { info:(...a:any[])=>console.error("[i]",...a), error:(...a:any[])=>console.error("[e]",...a), warn:()=>{}, verbose:()=>{}, debug:()=>{} };
const idle = (e:any)=>console.error("idle",e);
const coursePath = EXAMPLE_COURSE_PATH;
const db = process.env.PL_LOAD_DB || "prairielearn_issue_4690";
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
TS

cd /PrairieLearn/apps/prairielearn && PL_LOAD_DB="$DB" npx tsx .pl-load-course-4690.ts 2>&1 | grep -vE "^\[i\] " || true

# Resolve the synced question id and print it so the scenario can target it directly
# (robust to numeric-id changes across resets).
QID_NUM="$(psql -U postgres -d "$DB" -tAc "select id from questions where qid='element/vectorLabelQuadrants' and deleted_at is null limit 1;" 2>/dev/null | tr -d '[:space:]')"
echo "Q4690_ID=${QID_NUM}"

echo "setup(issue-4690): done"
