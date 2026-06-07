#!/usr/bin/env bash
#
# setup.sh — issue-5902. Re-sync the (worktree-mounted) exampleCourse so the
# comparison question element/invalidIndicatorCompare exists in the DB. That
# question places pl-file-upload (sibling that already shows the "Invalid" badge
# beside the input) next to pl-file-editor and pl-rich-text-editor (the defect:
# no badge beside the input on an invalid/ungradable submission).
#
# Runs inside the app container after db-reset. Idempotent (sync updates in place).
set -euo pipefail
echo "setup: re-syncing exampleCourse to pick up element/invalidIndicatorCompare…"

cat > /PrairieLearn/apps/prairielearn/.pl-load-course-5902.ts <<'TS'
import { loadConfig, config } from "./src/lib/config.js";
import * as sqldb from "@prairielearn/postgres";
import * as namedLocks from "@prairielearn/named-locks";
import * as sprocs from "./src/sprocs/index.js";
import * as syncFromDisk from "./src/sync/syncFromDisk.js";
import { EXAMPLE_COURSE_PATH } from "./src/lib/paths.js";

const logger:any = { info:()=>{}, error:(...a:any[])=>console.error("[e]",...a), warn:()=>{}, verbose:()=>{}, debug:()=>{} };
const idle = (e:any)=>console.error("idle",e);
const db = process.env.PL_LOAD_DB || "prairielearn_issue_5902";
try {
  try { await loadConfig([]); } catch(e){ console.error("loadConfig:", (e as any)?.message); }
  (config as any).devMode = true;
  const pg:any = { user:"postgres", database: db, host:"localhost", port:5432, max:5 };
  await sqldb.initAsync(pg, idle);
  await namedLocks.init(pg, idle, { renewIntervalMs: (config as any).namedLocksRenewIntervalMs ?? 60000 });
  try { await sqldb.clearSchemasStartingWith("plload"); } catch {}
  await sqldb.setRandomSearchSchemaAsync("plload");
  await sprocs.init();
  const res:any = await syncFromDisk.syncOrCreateDiskToSql(EXAMPLE_COURSE_PATH, logger);
  console.error("SYNC:", res?.status, "courseId:", res?.courseId);
  if (res?.status !== "complete") process.exit(2);
} catch(e){ console.error("FAILED:", e); process.exit(1); }
process.exit(0);
TS

cd /PrairieLearn/apps/prairielearn && PL_LOAD_DB="prairielearn_issue_5902" npx tsx .pl-load-course-5902.ts 2>&1 | grep -vE "^\[i\] " || true
echo "setup: done"
