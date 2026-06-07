#!/usr/bin/env bash
#
# setup.sh — seed the issue-5757 broken state: an existing user whose UID is
# mixed-case. The bug: an instructor later adds the same person with a
# differently-cased UID and PL fails to recognize them (creating an orphan).
#
# NOTE: the authoritative, smallest-layer reproduction for this bug is the
# DB-backed vitest at apps/prairielearn/src/models/user.test.ts (run via
# ./scripts/run-pl-tests.sh --issue 5757 apps/prairielearn/src/models/user.test.ts):
# it asserts selectOrInsertUserByUid reuses the existing user instead of
# inserting a duplicate. This setup just seeds the mixed-case user so the same
# state is visible in the running app/DB.
set -euo pipefail
echo "setup: seeding mixed-case UID user…"

psql -h postgres -U postgres -d postgres <<'SQL'
  INSERT INTO users (uid, name, uin, email, institution_id)
  VALUES ('Foo-5757@example.com', 'Foo 5757', 'uin-5757', 'Foo-5757@example.com', 1)
  ON CONFLICT (uid) DO NOTHING;
SQL

echo "setup: done"
