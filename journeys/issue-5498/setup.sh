#!/usr/bin/env bash
#
# setup.sh — seed the issue-5498 broken state.
#
# The bug needs a question whose grade() raises a fatal error. PrairieLearn's
# bundled testCourse already ships `brokenGrading` (server.py: grade() raises)
# inside the Homework assessment `hw1-automaticTestSuite`. The warm stack's
# golden DB only has exampleCourse, so here we sync testCourse into this
# journey's DB using PL's own syncOrCreateDiskToSql (the same path PL tests use).
#
# Runs inside the app container (piped to `bash`). Idempotent: re-syncing updates
# in place.
set -euo pipefail
echo "setup: syncing testCourse (has brokenGrading) into the journey DB…"

cat > /PrairieLearn/apps/prairielearn/.pl-setup-5498.ts <<'TS'
import { loadConfig, config } from "./src/lib/config.js";
import * as sqldb from "@prairielearn/postgres";
import * as namedLocks from "@prairielearn/named-locks";
import * as sprocs from "./src/sprocs/index.js";
import * as syncFromDisk from "./src/sync/syncFromDisk.js";

const logger: any = {
  info: (...a: any[]) => console.error("[i]", ...a),
  error: (...a: any[]) => console.error("[e]", ...a),
  warn: () => {}, verbose: () => {}, debug: () => {},
};
const idle = (e: any) => console.error("idle", e);
const coursePath = "/PrairieLearn/testCourse";
const db = process.env.PL_LOAD_DB || "prairielearn_issue_5498";
try {
  try { await loadConfig([]); } catch (e) { console.error("loadConfig:", (e as any)?.message); }
  (config as any).devMode = true;
  const pg: any = { user: "postgres", database: db, host: "localhost", port: 5432, max: 5 };
  await sqldb.initAsync(pg, idle);
  await namedLocks.init(pg, idle, { renewIntervalMs: (config as any).namedLocksRenewIntervalMs ?? 60000 });
  try { await sqldb.clearSchemasStartingWith("plload"); } catch {}
  await sqldb.setRandomSearchSchemaAsync("plload");
  await sprocs.init();
  console.error("init ok; syncing", coursePath, "into", db);
  const res: any = await syncFromDisk.syncOrCreateDiskToSql(coursePath, logger);
  console.error("SYNC:", res?.status, "courseId:", res?.courseId);
  if (res?.status !== "complete") process.exit(2);
} catch (e) { console.error("FAILED:", e); process.exit(1); }
process.exit(0);
TS

cd /PrairieLearn/apps/prairielearn && PL_LOAD_DB="prairielearn_issue_5498" npx tsx .pl-setup-5498.ts 2>&1 | grep -vE "^\[i\] "
echo "setup: done"
