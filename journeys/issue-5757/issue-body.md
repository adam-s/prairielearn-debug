### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#5757`](https://github.com/PrairieLearn/PrairieLearn/issues/5757)

**Summary:** Adding a course staff member or student by UID does not recognize an existing user whose UID differs only in case, and silently creates a duplicate, orphaned `users` row.

**Affected area:** instructor → course admin → staff (and any other UID-based "add user" path: submission upload, groups, admin/institution-admin user lookups).

**Steps to reproduce:**
1. A user already exists with a mixed-case UID, e.g. `Foo@example.com` (common when an SSO/IdP stores the email mixed-case, or autocapitalize touches it).
2. As an instructor, add staff/a student using the same address typed differently, e.g. `foo@example.com`.
3. PrairieLearn does not match the existing user; it creates a brand-new `users` row for `foo@example.com`.

**PrairieLearn URL (if applicable):** /pl/course_instance/:id/instructor/course_admin/staff

**Expected:** UID is email-like and should match case-insensitively for instructor lookups, reusing the existing user.

**Actual:** A second user row is created. The original reporter observed exactly this: "the table of users now has that UID with no association."

**Environment:** reproduced on `master` (e21c3f14) · persona: instructor · DB-layer (`users.uid` exact `=` comparison). Confirmed empirically with a DB-backed test: `selectOrInsertUserByUid('foo@example.com')` inserts a second row instead of returning the existing `Foo@example.com` user (2 rows where 1 is expected).
