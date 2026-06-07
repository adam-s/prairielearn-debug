# issue-5757: Review handling of case in UID comparisons

Source: https://github.com/PrairieLearn/PrairieLearn/issues/5757  (OPEN, no PR)

## Problem
PrairieLearn compares UIDs with exact, case-sensitive string equality everywhere.
When an instructor adds staff/students by UID and the case differs from the
existing user's UID (e.g. existing `Foo@x.com`, instructor types `foo@x.com`),
PL does not recognize the existing user. In the select-or-insert path it then
**creates a brand-new orphaned user row** with the differently-cased UID — exactly
what the reporter observed ("the table of users now has that UID with no association").

## Reproduce (smallest layer = DB-backed model call)
1. Insert a user with UID `Foo-5757@example.com` (mixed case).
2. Call `selectOrInsertUserByUid('foo-5757@example.com')` (lower case) — the path
   used by `insertCoursePermissionsByUserUid` (Add staff) and submission upload.
3. Observe: instead of returning the existing user, it inserts a **second** users
   row with `uid = foo-5757@example.com`. Two rows now exist for the same person.

## Expected vs Actual
- Expected: the lower-case lookup finds the existing `Foo-5757@example.com` user
  (UIDs are e-mail-like and should match case-insensitively in instructor lookups).
- Actual: a duplicate orphaned user is created (case-sensitive `WHERE uid = $uid`).

## Root-cause hypothesis
SQL — exact case-sensitive equality on `users.uid`.
Ring-0 suspect file(s):
- `apps/prairielearn/src/models/user.sql` (`select_or_insert_user_by_uid`, `select_user_by_uid`)
- `apps/prairielearn/src/models/user.ts` (`selectOrInsertUserByUid`, `selectOptionalUserByUid`)

## Design decision (intended behavior, from the issue thread)
- Reporter + firasm: UID is e-mail-like -> comparisons should be case-INSENSITIVE.
- Maintainer (mwest): everything is exact today; concern about scope/perf.
- Precedent: `lib/canvas-matching.ts` already lowercases UID for roster matching.
- DB: `users.uid` has UNIQUE btree `users_uid_key`; `LOWER(uid)` in WHERE would
  drop that index -> seq scan. Therefore the fix MUST add a functional index on
  `LOWER(uid)` to keep lookups index-backed (verified with EXPLAIN, see PR).

## Scope of the smallest sufficient fix
Make the **instructor-facing lookup** case-insensitive (select-or-insert + optional
lookup used by staff-add, groups, submission upload, admin features, institution
admin). Do NOT change the authoritative auth write path (`users_select_or_insert`
sproc stores the provider-supplied UID verbatim) and do NOT relax the UNIQUE
constraint. Back the new case-insensitive lookups with a `LOWER(uid)` functional
index so no sequential scan is introduced.
