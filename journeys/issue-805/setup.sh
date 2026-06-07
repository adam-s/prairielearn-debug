#!/usr/bin/env bash
#
# setup.sh — seed the issue-805 broken state. Runs inside the app container
# before the scenario (mounted at /workspace/journey/setup.sh). Idempotent:
# run-journey.sh starts from a fresh DB every time.
#
# The broken state is a QUESTION whose `file()` raises:
#   testCourse/questions/brokenDynamicFile  (bind-mounted into the container).
# run-journey.sh already loads exampleCourse into the baseline; here we ALSO
# sync testCourse so the broken question exists. Uses the SAME init+sync
# sequence as scripts/load-course.sh (PL's own syncOrCreateDiskToSql).
#
set -euo pipefail
echo "setup: syncing testCourse (questions/brokenDynamicFile, file() raises)…"

# DB name for journey issue-805 (mirrors load-course.sh's derivation).
DB="prairielearn_issue_805"
COURSE_PATH="/PrairieLearn/testCourse"

cat > /PrairieLearn/apps/prairielearn/.pl-load-course-805.ts <<'TS'
import { loadConfig, config } from "./src/lib/config.js";
import * as sqldb from "@prairielearn/postgres";
import * as namedLocks from "@prairielearn/named-locks";
import * as sprocs from "./src/sprocs/index.js";
import * as syncFromDisk from "./src/sync/syncFromDisk.js";

const logger:any = { info:(...a:any[])=>console.error("[i]",...a), error:(...a:any[])=>console.error("[e]",...a), warn:()=>{}, verbose:()=>{}, debug:()=>{} };
const idle = (e:any)=>console.error("idle",e);
const coursePath = process.env.PL_LOAD_COURSE_PATH as string;
const db = process.env.PL_LOAD_DB as string;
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

cd /PrairieLearn/apps/prairielearn
PL_LOAD_DB="$DB" PL_LOAD_COURSE_PATH="$COURSE_PATH" npx tsx .pl-load-course-805.ts 2>&1 | grep -vE "^\[i\] " || true
rm -f /PrairieLearn/apps/prairielearn/.pl-load-course-805.ts

echo "setup: done"
