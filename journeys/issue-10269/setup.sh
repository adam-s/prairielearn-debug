#!/usr/bin/env bash
#
# setup.sh — seed the broken state for issue #10269 in the RUNNING app DB.
#
# Reproduces the local-dev placeholder for a missing shared question:
#   1. Make a self-contained repro course (copy of exampleCourse) at /tmp so we
#      never dirty the mounted worktree.
#   2. Add an assessment that references a shared question `@missing-course/qFoo`
#      whose producing course is NOT present locally.
#   3. Sync it with checkSharingOnSync=false (the dev default) — the path that
#      inserts the placeholder `questions` row.
#
# Idempotent: run-journey.sh resets the DB from the golden template each run.
set -euo pipefail
echo "setup: seeding issue-10269 repro (missing shared question placeholder)…"

REPRO_SRC=/tmp/repro-course-10269
MISSING_QID='@missing-course/qFoo'

# 1. fresh copy of exampleCourse (gives us a valid course + instance scaffold)
rm -rf "$REPRO_SRC"
cp -r /PrairieLearn/exampleCourse "$REPRO_SRC"

# Give it its own UUID + name so it is a distinct course (not example course id=1).
python3 - "$REPRO_SRC/infoCourse.json" <<'PY'
import json, sys, uuid
p = sys.argv[1]
d = json.load(open(p))
d['uuid'] = str(uuid.uuid4())
d['name'] = 'REPRO 10269'
d['title'] = 'Issue 10269 repro course'
json.dump(d, open(p, 'w'), indent=2)
PY

# 2. one course instance with one assessment referencing the MISSING shared question.
CI="$REPRO_SRC/courseInstances/Repro"
rm -rf "$REPRO_SRC/courseInstances/"*  # drop example instances; keep a single clean one
mkdir -p "$CI/assessments/missingShared"

cat > "$CI/infoCourseInstance.json" <<JSON
{
  "uuid": "$(python3 -c 'import uuid;print(uuid.uuid4())')",
  "longName": "Repro Section",
  "allowAccess": []
}
JSON

cat > "$CI/assessments/missingShared/infoAssessment.json" <<JSON
{
  "uuid": "$(python3 -c 'import uuid;print(uuid.uuid4())')",
  "type": "Homework",
  "title": "Missing shared question",
  "set": "Homework",
  "number": "1",
  "allowAccess": [],
  "zones": [
    { "title": "zone 1", "questions": [ { "id": "$MISSING_QID", "points": 1 } ] }
  ]
}
JSON

# 3. sync the repro course into the journey DB via PL's own sync path
#    (checkSharingOnSync defaults to false → placeholder branch).
cat > /PrairieLearn/apps/prairielearn/.pl-repro-sync.ts <<'TS'
import { loadConfig, config } from "./src/lib/config.js";
import * as sqldb from "@prairielearn/postgres";
import * as namedLocks from "@prairielearn/named-locks";
import * as sprocs from "./src/sprocs/index.js";
import * as syncFromDisk from "./src/sync/syncFromDisk.js";

const logger:any = { info:(...a:any[])=>console.error("[i]",...a), error:(...a:any[])=>console.error("[e]",...a), warn:()=>{}, verbose:()=>{}, debug:()=>{} };
const idle = (e:any)=>console.error("idle",e);
const coursePath = process.env.PL_REPRO_PATH!;
const db = process.env.PL_REPRO_DB!;
try {
  try { await loadConfig([]); } catch(e){ console.error("loadConfig:", (e as any)?.message); }
  (config as any).devMode = true;
  (config as any).checkSharingOnSync = false; // dev default; the placeholder path
  const pg:any = { user:"postgres", database: db, host:"localhost", port:5432, max:5 };
  await sqldb.initAsync(pg, idle);
  await namedLocks.init(pg, idle, { renewIntervalMs: 60000 });
  try { await sqldb.clearSchemasStartingWith("plrepro"); } catch {}
  await sqldb.setRandomSearchSchemaAsync("plrepro");
  await sprocs.init();
  console.error("init ok; syncing repro", coursePath, "into", db);
  const res:any = await syncFromDisk.syncOrCreateDiskToSql(coursePath, logger);
  console.error("SYNC:", res?.status, "courseId:", res?.courseId);
  // Show the placeholder row that was written for the missing shared question.
  const rows = await sqldb.queryRows(
    "SELECT id, course_id, qid, deleted_at IS NULL AS live FROM questions WHERE qid IS NULL OR qid LIKE '@%' ORDER BY id",
    {}, (await import("zod")).z.object({ id:(await import("zod")).z.string(), course_id:(await import("zod")).z.string(), qid:(await import("zod")).z.string().nullable(), live:(await import("zod")).z.boolean() })
  );
  console.error("PLACEHOLDER_ROWS:", JSON.stringify(rows));
  if (res?.status !== "complete") process.exit(2);
} catch(e){ console.error("FAILED:", e); process.exit(1); }
process.exit(0);
TS

cd /PrairieLearn/apps/prairielearn
PL_REPRO_DB="prairielearn_issue_10269" PL_REPRO_PATH="$REPRO_SRC" \
  npx tsx .pl-repro-sync.ts 2>&1 | grep -vE "^\[i\] "

echo "setup: done"
