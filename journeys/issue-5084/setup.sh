#!/usr/bin/env bash
#
# setup.sh — seed the issue's broken state for issue-5084 (folder delete).
# Runs INSIDE the app container (docker exec) after the golden-template reset,
# before the scenario. The golden snapshot only contains the example course, so
# we (re)sync testCourse here every run — the file browser hides ALL edit/delete
# controls for the read-only example course, so the repro needs an editable one.
#
# testCourse is mounted at /PrairieLearn/testCourse and is NOT the example
# course, so `has_course_permission_edit && !course.example_course` holds and the
# browser renders edit/delete controls. Dev mode does not use git for edits
# (config.fileEditorUseGit=false), so no git remote is required.
#
set -euo pipefail
echo "setup: syncing testCourse (editable course for the file-browser repro)…"

SUF="$(printf '%s' "${CONDUCTOR_WORKSPACE_NAME:-debug}" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9_]/_/g' | cut -c1-50)"
DB="prairielearn_${SUF}"

cat > /PrairieLearn/apps/prairielearn/.pl-setup-course.ts <<'TS'
import { loadConfig, config } from "./src/lib/config.js";
import * as sqldb from "@prairielearn/postgres";
import * as namedLocks from "@prairielearn/named-locks";
import * as sprocs from "./src/sprocs/index.js";
import * as syncFromDisk from "./src/sync/syncFromDisk.js";

const logger: any = { info: () => {}, error: (...a: any[]) => console.error("[e]", ...a), warn: () => {}, verbose: () => {}, debug: () => {} };
const coursePath = "/PrairieLearn/testCourse";
const db = process.env.PL_LOAD_DB || "prairielearn_debug";
try {
  try { await loadConfig([]); } catch (e) { console.error("loadConfig:", (e as any)?.message); }
  (config as any).devMode = true;
  const pg: any = { user: "postgres", database: db, host: "localhost", port: 5432, max: 5 };
  await sqldb.initAsync(pg, (e: any) => console.error("idle", e));
  await namedLocks.init(pg, () => {}, { renewIntervalMs: (config as any).namedLocksRenewIntervalMs ?? 60000 });
  try { await sqldb.clearSchemasStartingWith("plload"); } catch {}
  await sqldb.setRandomSearchSchemaAsync("plload");
  await sprocs.init();
  const res: any = await syncFromDisk.syncOrCreateDiskToSql(coursePath, logger);
  console.error("SYNC testCourse:", res?.status, "courseId:", res?.courseId);
  if (res?.status !== "complete") process.exit(2);
} catch (e) { console.error("FAILED:", e); process.exit(1); }
process.exit(0);
TS

cd /PrairieLearn/apps/prairielearn && PL_LOAD_DB="$DB" npx tsx .pl-setup-course.ts

echo "setup: done"
