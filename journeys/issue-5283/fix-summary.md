# Fix summary — issue #5283

## Problem
On the course staff page, adding a UID that resolves to no known user (truncated /
wrong-format / never-logged-in) succeeded **silently**: a placeholder user was
created, course permissions were granted, the "Add users" modal closed with no
message, and the person appeared in the roster only as a red "Unknown user". The
instructor got no actionable signal that the UID was likely mis-formatted.

## Root cause
The backend procedure `courseStaff.insertByUserUids` already returns
`result.unknownUsers` (UIDs whose resulting user has `name == null`), but the
React `AddUsersModal.onSuccess` handler in `StaffTable.tsx` only inspected
`data.errors`. With no hard errors it closed the modal and threw the
`unknownUsers` signal away. (The signal was added in the staff-table revamp
#14565; the warning UI from the earlier closed PR #14418 never made it over.)

## Fix (frontend only)
`apps/prairielearn/src/pages/instructorCourseAdminStaff/StaffTable.tsx`
- Track `unknownUsers` alongside `warnings` in `AddUsersModal` state.
- In `onSuccess`, set both lists and only close the modal on a fully clean add
  (no errors AND no unknown users). The close/report decision is extracted into a
  pure, exported `summarizeAddUsersResult` so it can be unit-tested and stays the
  single source of truth.
- Render a distinct warning listing the unknown UIDs with actionable guidance:
  "verify the UID format (typically the user's full email address) and re-add."

Deliberately **not** rejecting by UID format — maintainer `jonatanschroeder`
objected (institutions use varied suffix rules for staff vs students), and
collaborator `echuber2` agreed the fix should be clearer messaging, not rejection.
This is the smallest change that satisfies the issue without the objection that
closed #14418.

## Evidence (real runs, port 3012)
- Before: `screenshots/before-03-after-submit.jpg` — modal closed silently, red
  "Unknown user" in roster, no warning.
- After: `screenshots/after-03-warning-shown.jpg` — modal stays open with a clear
  warning listing `truncated_staff` and the verify-format guidance.
- Sibling (no false positive): `screenshots/sibling-known-user-clean.jpg` —
  adding a known user (`dev@example.com`) closes the modal with no warning.

## Tests
- New `StaffTable.test.tsx` (4 cases) of `summarizeAddUsersResult`:
  RED on pre-fix logic (`shouldClose` true for unknown-only) → GREEN with fix.
- Neighbor `tests/permissions/courseAdminAccess.test.ts` (52 cases) still green.
  Combined run: 56/56 passed.

## Red-team siblings
- valid known UID → no warning, closes (covered by test #4 + UI sibling run).
- already-staff (re-add) → permission step-up only, no false unknown warning
  (known user has a name).
- already-student / same user → unaffected; warning keyed on `name == null`,
  independent of enrollment.
- mixed valid + unknown → both reported, modal stays open (test #3).

## Blast radius
Only `StaffTable.tsx` (+ its new test). No SQL/query changes → no perf audit
needed. The only consumer of the new helper is the same modal's `onSuccess`.
Backend contract (`unknownUsers`) is unchanged.
