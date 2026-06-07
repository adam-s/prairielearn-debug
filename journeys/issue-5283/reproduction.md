# issue-5283: Clarify message upon staff UID formatting mismatch or same user joins as student

Source: https://github.com/PrairieLearn/PrairieLearn/issues/5283

## Problem
When an instructor adds a staff member on the course staff page using a UID that
does not resolve to a known user (e.g. a truncated UID `jsmith` instead of the
full `jsmith@example.com`, or any UID for someone who has never logged in), the
add **succeeds silently**: a placeholder user row is created, course permissions
are granted, the "Add users" modal simply closes, and the new staff member shows
up in the roster only as a red "Unknown user". No warning is shown at the point
of the action telling the instructor the UID likely had the wrong format.

## Reproduce
1. Sign in as an instructor/owner of a course (dev: `dev@example.com`).
2. Go to the course's Staff page (instructorCourseAdminStaff).
3. Click "Add users", enter a UID that matches no existing user
   (e.g. `truncated_staff` with no domain, or `nobody@example.com`).
4. Choose a course role and submit.

## Expected vs Actual
- Expected: a clear, actionable warning at submit time — "These UIDs were added
  but did not match any known user; verify the UID format (typically the user's
  full email address)." The instructor learns immediately the UID was probably
  wrong.
- Actual: the modal closes with no message. The user is only later visible in the
  roster as "Unknown user" (red), explained only by a small tooltip footnote.

## Root-cause hypothesis
Frontend (React staff table). The backend procedure
`courseStaff.insertByUserUids` already returns `result.unknownUsers` — the list
of UIDs whose resulting user has `name == null` (placeholder / never-logged-in /
wrong-format). But the modal's `onSuccess` handler in `StaffTable.tsx` only
inspects `data.errors`; it ignores `data.unknownUsers` entirely and closes the
modal when `errors.length === 0`. So the one signal the user needs is computed
and thrown away.

Ring-0 suspect file: `apps/prairielearn/src/pages/instructorCourseAdminStaff/StaffTable.tsx`
(the `AddUsersModal` mutation `onSuccess`), backed by the data shape in
`apps/prairielearn/src/trpc/course/course-staff.ts` (`insertByUserUids`).

## Prior art / triage
- CLOSED (not merged) PR #14418 "Validate staff UID format and warn on unknown
  users" attempted (a) reject-by-format, (b) warn on unknown users, (c) help
  text. It was closed administratively ("hopefully these changes made their way
  over to #14565"). The big staff-table revamp #14565 added the `unknownUsers`
  field but **never surfaced it** — the warning did NOT make it over.
- Maintainer `jonatanschroeder` explicitly objected to format-based rejection
  ("legitimate cases of UIDs that don't follow the institution default suffix").
  Collaborator `echuber2` agreed the fix should be clearer **messaging**, not
  rejection. => The smallest correct fix is to **surface the already-computed
  `unknownUsers` warning**, NOT to reject by format.

## Issue body
```
Maybe related to https://github.com/PrairieLearn/PrairieLearn/issues/2075

@cheeren noted a case where using a TA's truncated UID to add them, instead of full UID@example.com, resulted in no hard error message, just "Unknown user" as name, and the TA ended up with student access to the course instead of the granted staff permissions (shown as "Student" in the gradebook).

It seems that a manual staff add attempt should be a no-op if the UID hasn't been entered in the format needed.
```
