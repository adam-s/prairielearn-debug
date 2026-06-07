# Fix summary — issue #5757: case handling in UID comparisons

## Root cause
PrairieLearn compares `users.uid` with exact, case-sensitive equality. The
instructor-facing select-or-insert lookup (`select_or_insert_user_by_uid`,
used by "Add staff", submission upload, groups, admin pages) therefore fails to
recognize an existing user whose UID differs only in case, and **inserts a second
orphaned `users` row** — the exact data corruption the reporter described.

## Fix (smallest sufficient)
Make the **instructor-facing** UID lookups case-insensitive, backed by a new
functional index so they stay index-scans:

1. `apps/prairielearn/src/models/user.sql`
   - `select_user_by_uid`: `WHERE LOWER(uid) = LOWER($uid)` + deterministic
     `ORDER BY (uid = $uid) DESC, id ASC LIMIT 1`.
   - `select_or_insert_user_by_uid`: existing-user CTE matches `LOWER(uid)`
     case-insensitively with the same deterministic ordering; a brand-new user
     is still inserted with the UID exactly as provided.
2. `apps/prairielearn/src/migrations/20260607023426_users__uid__create_lower_index.sql`
   - `CREATE INDEX users_lower_uid_idx ON users (LOWER(uid))` so the
     case-insensitive WHERE is an index scan, not a sequential scan.
3. `database/tables/users.pg` — schema description updated for the new index.

The authoritative auth write path (`users_select_or_insert` sproc) and the
`UNIQUE (uid)` constraint are deliberately left untouched: identity providers
remain the source of truth for the stored UID, and the constraint still prevents
new exact-duplicate UIDs.

## Why correct
- An exact-case match always wins (`ORDER BY (uid = $uid) DESC`), so clean data
  behaves exactly as before; only differently-cased UIDs newly match.
- Deterministic `id ASC LIMIT 1` means even legacy rows that already differ only
  by case never trigger a multi-row `queryRow` throw.
- New users are inserted verbatim, preserving provider-supplied casing.

## Evidence (empirical, from the warm stack on base e21c3f14)
- Regression test `apps/prairielearn/src/models/user.test.ts`:
  RED on base (3 failing, incl. duplicate orphan: "expected '2' to equal '1'"),
  GREEN with fix (4/4 incl. legacy-duplicate red-team case).
- Neighbors GREEN: authn (4), enrollment + ee/enrollment (14), database schema
  (2), accessControlSync (62), instructorCourseAdminSettings (10).
- SQL perf audit (`logs/sql-perf-audit.txt`):
  base `Index Scan users_uid_key` -> naive case-insensitive `Seq Scan`
  -> adopted fix `Index Scan users_lower_uid_idx` (perf preserved).

## UI / screenshots
N/A — data-level logic bug (orphan row vs reuse). No rendered surface changes;
proof is the DB-level before/after + EXPLAIN, not a screenshot.
