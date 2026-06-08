#!/usr/bin/env bash
# issue-963 setup — re-sync the (worktree-mounted) exampleCourse so the database
# picks up the demo assessment whose access endDate (2500) falls AFTER the course
# instance's access endDate (2400-05-13). With the fix this produces the new sync
# warning; on base it produces none. Runs INSIDE the warm container (run-journey
# pipes this file to `bash` in the container).
set -euo pipefail

DB="prairielearn_issue_963"

cat > /PrairieLearn/apps/prairielearn/.pl-sync-963.ts <<'TS'
import { loadConfig, config } from './src/lib/config.js';
import * as sqldb from '@prairielearn/postgres';
import * as namedLocks from '@prairielearn/named-locks';
import * as sprocs from './src/sprocs/index.js';
import * as syncFromDisk from './src/sync/syncFromDisk.js';
import { EXAMPLE_COURSE_PATH } from './src/lib/paths.js';

const logger: any = {
  info: (...a: any[]) => console.error('[i]', ...a),
  error: (...a: any[]) => console.error('[e]', ...a),
  warn: () => {},
  verbose: () => {},
  debug: () => {},
};
const idle = (e: any) => console.error('idle', e);
const db = process.env.PL_LOAD_DB || 'prairielearn_issue_963';
try {
  try { await loadConfig([]); } catch (e) { console.error('loadConfig:', (e as any)?.message); }
  (config as any).devMode = true;
  const pg: any = { user: 'postgres', database: db, host: 'localhost', port: 5432, max: 5 };
  await sqldb.initAsync(pg, idle);
  await namedLocks.init(pg, idle, { renewIntervalMs: (config as any).namedLocksRenewIntervalMs ?? 60000 });
  try { await sqldb.clearSchemasStartingWith('plload'); } catch {}
  await sqldb.setRandomSearchSchemaAsync('plload');
  await sprocs.init();
  console.error('init ok; re-syncing', EXAMPLE_COURSE_PATH, 'into', db);
  const res: any = await syncFromDisk.syncOrCreateDiskToSql(EXAMPLE_COURSE_PATH, logger);
  console.error('SYNC:', res?.status, 'jsonErr:', res?.hadJsonErrorsOrWarnings, 'courseId:', res?.courseId);
  if (res?.status !== 'complete') process.exit(2);
} catch (e) {
  console.error('FAILED:', e);
  process.exit(1);
}
process.exit(0);
TS

echo "=== issue-963 setup: re-syncing exampleCourse into $DB ==="
cd /PrairieLearn/apps/prairielearn && PL_LOAD_DB="$DB" npx tsx .pl-sync-963.ts 2>&1 | grep -vE '^\[i\] '
echo "=== setup done ==="
