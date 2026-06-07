# Description

**What this fixes:** Adding staff or students by UID now recognizes an existing user whose UID differs only in case, instead of silently creating a duplicate, orphaned `users` row.

**Upstream issue:** [`PrairieLearn/PrairieLearn#5757`](https://github.com/PrairieLearn/PrairieLearn/issues/5757)
closes #39

**Root cause:** All instructor-facing UID lookups use exact, case-sensitive equality on `users.uid`. In `apps/prairielearn/src/models/user.sql` the `select_or_insert_user_by_uid` block matches with `WHERE uid = $uid`, so a differently-cased UID misses the existing user and the `INSERT` branch creates a second row (the data corruption the reporter described).

**The change (before → after):**

```sql
-- before — select_or_insert_user_by_uid existing-user CTE
WHERE
  uid = $uid

-- after — case-insensitive, deterministic, exact-case preferred
WHERE
  LOWER(uid) = LOWER($uid)
ORDER BY
  (uid = $uid) DESC,   -- prefer an exact-case match (backward compatible)
  id ASC               -- then oldest, so legacy case-variant rows never throw
LIMIT
  1
```

`select_user_by_uid` gets the same treatment. A new migration adds a functional
index so the case-insensitive lookup stays an index scan:

```sql
CREATE INDEX IF NOT EXISTS users_lower_uid_idx ON users (LOWER(uid));
```

The authoritative auth write path (`users_select_or_insert` sproc) and the
`UNIQUE (uid)` constraint are intentionally left unchanged: the identity provider
stays the source of truth for the stored UID, and new exact-duplicate UIDs are
still rejected.

**Why this is correct:**
- An exact-case match always sorts first, so clean data behaves exactly as today; only differently-cased UIDs newly match — addressing the issue without changing existing-data semantics.
- `id ASC LIMIT 1` makes the result deterministic, so even legacy rows that already differ only by case can't trigger a multi-row `queryRow` error.
- New users are still inserted with the UID exactly as provided, preserving provider casing.

**Regression check (blast radius):**
- **Changed symbol(s):** `select_user_by_uid`, `select_or_insert_user_by_uid` (models/user.sql) → exported as `selectUserByUid` / `selectOptionalUserByUid` / `selectOrInsertUserByUid` (models/user.ts). Consumers traced: `course-permissions.ts` (add staff), `lib/submissions-upload.ts`, `lib/groups.ts`, `administratorFeatures.ts`, `ee/.../institutionAdminAdmins.ts` — all now case-insensitive, the intended fix.
- **Unchanged behavior:** auth/login (`users_select_or_insert` sproc) and LTI (`users_select_or_insert_lti`) still store/compare the IdP-supplied UID verbatim; `UNIQUE (uid)` constraint untouched. Covered by `lib/authn.test.ts` (green).
- **Not touched:** other `uid = $uid` sites (enrollment-by-uid, score/authz lookups) are out of scope of this issue; left for a follow-up so the change stays small and reviewable.
- **Red-team (siblings in the same class):** pre-existing rows differing only by case (`Foo@…` + `foo@…`) — covered by a dedicated test asserting no throw + exact-case preference; brand-new UID still inserts; repeated insert with different case returns the same row.

**SQL performance audit (`EXPLAIN (ANALYZE, BUFFERS)` vs base):**
- base `WHERE uid = $uid` → `Index Scan using users_uid_key` (cost 0.14..8.16)
- naive `WHERE LOWER(uid) = LOWER($uid)` **without** the index → `Seq Scan` (cost 0.00..13.00) — the regression this change deliberately avoids
- this PR (`LOWER(uid)=LOWER($uid)` **with** `users_lower_uid_idx`) → `Index Scan using users_lower_uid_idx` (cost 0.14..8.16) — index performance preserved

**Alternatives considered:**
- Normalize-at-write (lowercase the stored UID) — rejected: would rewrite IdP-supplied identifiers and risk breaking SSO matching; larger blast radius.
- `citext` column / drop case from the unique constraint — rejected: bigger schema change and a behavior change for all UID comparisons, beyond this issue's scope.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness.

# Testing

**Reproduction (before the fix):** with `Foo@example.com` already present, `selectOrInsertUserByUid('foo@example.com')` inserts a second row. Regression test fails RED on base with `expected '2' to equal '1'`.

**Regression test added:** `apps/prairielearn/src/models/user.test.ts` — fails on base, passes with this change (4/4, including the legacy case-variant red-team case).
Run it: `pnpm --filter @prairielearn/prairielearn test src/models/user.test.ts`

**Neighbors:** `lib/authn.test.ts`, `models/enrollment.test.ts` (+ ee), `tests/database.test.ts`, `tests/sync/accessControlSync.test.ts` (62), `tests/instructorCourseAdminSettings.test.ts` — all green.

**Manual verification:** as an instructor on `/pl/course_instance/:id/instructor/course_admin/staff`, add a staff member whose UID matches an existing user but with different case — the existing user is reused (no duplicate row).
