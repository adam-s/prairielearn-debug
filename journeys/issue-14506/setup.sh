#!/usr/bin/env bash
#
# setup.sh — issue-14506. Re-sync exampleCourse so the worktree's added
# assessment `hwManualZero` (a single AUTO-ONLY question, max_manual_points = 0)
# is present in the freshly-reset DB. Runs inside the app container after the
# golden DB reset. Idempotent (sync updates in place).
#
# Why a re-sync: the golden snapshot is taken on first boot; later db-reset.sh
# calls restore golden. Re-syncing here guarantees the assessment exists for
# every run regardless of when golden was snapshotted.
#
set -euo pipefail
echo "setup(14506): re-syncing exampleCourse (adds hwManualZero auto-only assessment)…"

DB="prairielearn_issue_14506"

cat > /PrairieLearn/apps/prairielearn/.pl-load-course-14506.ts <<'TS'
import { loadConfig, config } from "./src/lib/config.js";
import * as sqldb from "@prairielearn/postgres";
import * as namedLocks from "@prairielearn/named-locks";
import * as sprocs from "./src/sprocs/index.js";
import * as syncFromDisk from "./src/sync/syncFromDisk.js";
import { EXAMPLE_COURSE_PATH } from "./src/lib/paths.js";

const logger:any = { info:(...a:any[])=>console.error("[i]",...a), error:(...a:any[])=>console.error("[e]",...a), warn:()=>{}, verbose:()=>{}, debug:()=>{} };
const idle = (e:any)=>console.error("idle",e);
const db = process.env.PL_LOAD_DB || "prairielearn_issue_14506";
try {
  try { await loadConfig([]); } catch(e){ console.error("loadConfig:", (e as any)?.message); }
  (config as any).devMode = true;
  const pg:any = { user:"postgres", database: db, host:"localhost", port:5432, max:5 };
  await sqldb.initAsync(pg, idle);
  await namedLocks.init(pg, idle, { renewIntervalMs: (config as any).namedLocksRenewIntervalMs ?? 60000 });
  try { await sqldb.clearSchemasStartingWith("plload14506"); } catch {}
  await sqldb.setRandomSearchSchemaAsync("plload14506");
  await sprocs.init();
  console.error("init ok; syncing", EXAMPLE_COURSE_PATH, "into", db);
  const res:any = await syncFromDisk.syncOrCreateDiskToSql(EXAMPLE_COURSE_PATH, logger);
  console.error("SYNC:", res?.status, "jsonErr:", res?.hadJsonErrorsOrWarnings, "courseId:", res?.courseId);
  if (res?.status !== "complete") process.exit(2);
} catch(e){ console.error("FAILED:", e); process.exit(1); }
process.exit(0);
TS

cd /PrairieLearn/apps/prairielearn && PL_LOAD_DB="$DB" npx tsx .pl-load-course-14506.ts 2>&1 | grep -vE "^\[i\] " || true

echo "setup(14506): verifying assessment present…"
psql -h localhost -U postgres -d "$DB" -tAc \
  "select a.tid from assessments a join course_instances ci on a.course_instance_id=ci.id where a.tid='hwManualZero' and a.deleted_at is null limit 1" \
  || true
echo "setup(14506): done"
