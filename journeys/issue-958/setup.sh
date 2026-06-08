#!/usr/bin/env bash
#
# setup.sh — seed the state needed to OBSERVE issue #958 through the live UI.
#
# The fix and its acceptance test live in PL's own test suite (run via
# run-pl-tests.sh, which uses helperServer's in-process testCourse) — that is the
# authoritative RED->GREEN. This setup is only for the optional live-UI evidence
# (scenario-evidence.ts): it seeds testCourse (which has the hw9-noCreditPoints
# assessment) and a genuine, enrolled, non-staff student.
#
# Why a real student: an instructor/admin gets a 100% "staff override" credit
# regardless of the access rule, so ONLY a genuine student actually experiences
# the credit=0 ("no credit") rule the issue is about. The dev_login user is an
# admin, hence the explicit student below.
#
# Idempotent: safe to re-run (run-journey resets the DB from golden each time).
set -euo pipefail
echo "setup: seeding testCourse + a genuine student for the no-credit evidence flow…"

DB="prairielearn_issue_958"

# 1. Sync testCourse into the DB (PL's own sync path) so hw9-noCreditPoints exists.
#    Mirrors scripts/load-course.sh but inline, so it runs inside the container.
cat > /PrairieLearn/apps/prairielearn/.pl-setup-load.ts <<'TS'
import { loadConfig, config } from './src/lib/config.js';
import * as sqldb from '@prairielearn/postgres';
import * as namedLocks from '@prairielearn/named-locks';
import * as sprocs from './src/sprocs/index.js';
import { syncOrCreateDiskToSql } from './src/sync/syncFromDisk.js';

const logger: any = { info: console.error, error: console.error, warn: () => {}, verbose: () => {}, debug: () => {} };
const idle = (e: any) => console.error('idle', e);
const db = process.env.PL_DB || 'postgres';
try {
  try { await loadConfig([]); } catch (e) { console.error('loadConfig:', (e as any)?.message); }
  (config as any).devMode = true;
  // One explicit pool config, reused for sqldb AND named-locks (named-locks must get a
  // real connection, not config.namedLocksConnection which is undefined in this script).
  const pg: any = { user: 'postgres', database: db, host: 'localhost', port: 5432, max: 5 };
  await sqldb.initAsync(pg, idle);
  await namedLocks.init(pg, idle, { renewIntervalMs: (config as any).namedLocksRenewIntervalMs ?? 60000 });
  try { await sqldb.clearSchemasStartingWith('plsetup'); } catch {}
  await sqldb.setRandomSearchSchemaAsync('plsetup');
  await sprocs.init();
  const res: any = await syncOrCreateDiskToSql('/PrairieLearn/testCourse', logger);
  console.error('SYNC:', res?.status, 'jsonErr:', res?.hadJsonErrorsOrWarnings, 'courseId:', res?.courseId);
  if (res?.status !== 'complete') process.exit(2);
} catch (e) { console.error('FAILED:', e); process.exit(1); }
process.exit(0);
TS
PL_DB="$DB" bash -c 'cd /PrairieLearn/apps/prairielearn && npx tsx .pl-setup-load.ts 2>&1 | grep -vE "^\[i\] "' || \
  echo "  (testCourse sync via npx tsx failed — load-course.sh from host is the fallback)"
rm -f /PrairieLearn/apps/prairielearn/.pl-setup-load.ts

# 2. A genuine non-staff student, enrolled in the Sp15 course instance of testCourse.
psql -h localhost -U postgres -d "$DB" -v ON_ERROR_STOP=1 <<'SQL' || echo "  (student seed skipped)"
INSERT INTO users (uid, name, uin, institution_id)
VALUES ('nocredit-student@example.com', 'No Credit Student', 'NC0001', 1)
ON CONFLICT (uid) DO NOTHING;

INSERT INTO enrollments (user_id, course_instance_id, status, first_joined_at)
SELECT u.id, ci.id, 'joined', now()
FROM users u
JOIN course_instances ci ON ci.short_name = 'Sp15'
JOIN courses c ON c.id = ci.course_id AND c.short_name = 'QA 101'
WHERE u.uid = 'nocredit-student@example.com'
ON CONFLICT DO NOTHING;
SQL

echo "setup: done"
