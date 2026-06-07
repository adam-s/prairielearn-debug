#!/usr/bin/env bash
#
# setup.sh — seed the issue-10538 repro.
#
# The repro is a QUESTION whose question.html puts an inline pl-multiple-choice
# (radio variant) inside a <p> next to HTML text — plus an inline pl-integer-input
# in the same shape for visual parity. The question lives in the worktree's
# exampleCourse (live-mounted) at questions/zz-issue-10538-inline-mc/.
#
# A fresh boot bakes exampleCourse into the golden snapshot, but our NEW question
# was added after that snapshot, so we must re-sync the course here so PL registers
# it. syncOrCreateDiskToSql is idempotent. We then print the question's preview URL
# (course_id + question_id) so the scenario can navigate straight to it.
#
set -euo pipefail
echo "setup: re-syncing exampleCourse to register the issue-10538 question…"

cd /PrairieLearn/apps/prairielearn

cat > /PrairieLearn/apps/prairielearn/.pl-setup-10538.ts <<'TS'
import { z } from "zod";
import { loadConfig, config } from "./src/lib/config.js";
import * as sqldb from "@prairielearn/postgres";
import * as namedLocks from "@prairielearn/named-locks";
import * as sprocs from "./src/sprocs/index.js";
import * as syncFromDisk from "./src/sync/syncFromDisk.js";
import { EXAMPLE_COURSE_PATH } from "./src/lib/paths.js";

const logger: any = { info: () => {}, error: (...a: any[]) => console.error("[e]", ...a), warn: () => {}, verbose: () => {}, debug: () => {} };
const idle = (e: any) => console.error("idle", e);
const db = process.env.PL_LOAD_DB || "prairielearn_issue_10538";
try {
  try { await loadConfig([]); } catch (e) { console.error("loadConfig:", (e as any)?.message); }
  (config as any).devMode = true;
  const pg: any = { user: "postgres", database: db, host: "localhost", port: 5432, max: 5 };
  await sqldb.initAsync(pg, idle);
  await namedLocks.init(pg, idle, { renewIntervalMs: 60000 });
  try { await sqldb.clearSchemasStartingWith("plload"); } catch {}
  await sqldb.setRandomSearchSchemaAsync("plload");
  await sprocs.init();
  const res: any = await syncFromDisk.syncOrCreateDiskToSql(EXAMPLE_COURSE_PATH, logger);
  if (res?.status !== "complete") { console.error("SYNC not complete:", res?.status); process.exit(2); }
  // Look up the new question's id + its course id.
  const row: any = await sqldb.queryOptionalRow(
    `SELECT q.id::text AS question_id, q.course_id::text AS course_id
       FROM questions q
      WHERE q.qid = $qid AND q.deleted_at IS NULL
      ORDER BY q.id DESC
      LIMIT 1`,
    { qid: "zz-issue-10538-inline-mc" },
    z.object({ question_id: z.string(), course_id: z.string() }),
  );
  if (!row) { console.error("question not found after sync"); process.exit(3); }
  console.error(`PREVIEW_URL=/pl/course/${row.course_id}/question/${row.question_id}/preview`);
} catch (e) { console.error("FAILED:", e); process.exit(1); }
process.exit(0);
TS

PREVIEW_LINE="$(PL_LOAD_DB=prairielearn_issue_10538 npx tsx /PrairieLearn/apps/prairielearn/.pl-setup-10538.ts 2>&1 | grep -E '^PREVIEW_URL=' || true)"
echo "setup: ${PREVIEW_LINE:-PREVIEW_URL=<not found>}"
# Persist the URL where the host scenario can read it (artifacts dir is bind-mounted).
mkdir -p /workspace/artifacts
echo "${PREVIEW_LINE#PREVIEW_URL=}" > /workspace/artifacts/preview-url.txt
echo "setup: wrote /workspace/artifacts/preview-url.txt"
echo "setup: done"
