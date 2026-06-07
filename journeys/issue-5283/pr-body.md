# Description

**What this fixes:** Adding course staff by a UID that matches no known user (truncated / wrong-format / never-logged-in) no longer succeeds silently — the "Add users" modal now stays open and clearly tells the instructor which UIDs matched no user and to verify the format.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-5283/evidence-assets/before-03-after-submit.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-5283/evidence-assets/after-03-warning-shown.jpg) |
| *Submitting `truncated_staff` closes the modal silently; the user lands in the roster only as a red "Unknown user" with no explanation.* | *The modal stays open and warns: "The following UIDs did not match any known user: truncated_staff … verify the UID format (typically the user's full email address) and re-add them."* |

No false positives — adding a known user closes the modal cleanly, exactly as before:

![sibling](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-5283/evidence-assets/sibling-known-user-clean.jpg)

**Upstream issue:** [`PrairieLearn/PrairieLearn#5283`](https://github.com/PrairieLearn/PrairieLearn/issues/5283)
closes #37

**Root cause:** `courseStaff.insertByUserUids` already returns `result.unknownUsers` (UIDs whose resulting user has `name == null`), but the React `AddUsersModal.onSuccess` in `apps/prairielearn/src/pages/instructorCourseAdminStaff/StaffTable.tsx` only inspected `data.errors` — with no hard errors it closed the modal and discarded `unknownUsers`. (`unknownUsers` was introduced by the staff-table revamp #14565; the warning UI from the earlier closed PR #14418 never made it over.)

**The change (before → after):**

```ts
// before — only errors keep the modal open; unknown users are dropped
onSuccess: (data) => {
  if (data.errors.length > 0) {
    setWarnings(data.errors);
  } else {
    onHide(); // closes silently even when data.unknownUsers is non-empty
  }
  return invalidateStaffList();
},

// after — a pure decision surfaces both; only a fully clean add closes
const summary = summarizeAddUsersResult(data); // shouldClose = no errors AND no unknownUsers
setWarnings(summary.errors);
setUnknownUsers(summary.unknownUsers); // rendered as an actionable warning block
if (summary.shouldClose) onHide();
return invalidateStaffList();
```

**Why this is correct:**
- The backend already distinguishes "added but unknown" (`name == null`) from "added and known" — the fix simply stops throwing that signal away and shows it where the action happened.
- It does **not** reject by UID format. Per the issue thread, @jonatanschroeder noted institutions use different suffix rules for staff vs students, and @echuber2 agreed the right fix is clearer messaging, not rejection. This keeps every valid add working while making the unknown case unmistakable.
- The close/report decision is extracted into one pure exported `summarizeAddUsersResult` so the handler and its test share a single source of truth.

**Regression check (blast radius):**
- **Changed symbol(s):** `AddUsersModal` `onSuccess` + new `unknownUsers` state and warning block, plus the new pure `summarizeAddUsersResult`. The only consumer of the helper is this same modal's `onSuccess`. No SQL/query changes (so no query-performance impact). The backend contract (`unknownUsers`) is unchanged.
- **Unchanged behavior:** a fully clean add (all UIDs matched known users) still closes the modal with no warning; hard `errors` still surface as before. Covered by the existing `tests/permissions/courseAdminAccess.test.ts` (52 cases, all green).
- **Not touched:** the backend `insertByUserUids` and the roster "Unknown user" tooltip — both already correct; out of scope.
- **Red-team (siblings in the same class):** valid known UID → no warning, closes (UI sibling run + unit test); already-staff re-add → permission step-up only, no false warning (known user has a name); already-student / same user → unaffected (warning keys on `name == null`, not enrollment); mixed valid + unknown → both reported, modal stays open. None re-create the silent close.

**Alternatives considered:**
- Reject mis-formatted UIDs up front (the approach in the closed #14418) — rejected by maintainers because valid UIDs don't always follow one suffix rule.
- Show the warning as a roster-level flash after closing — worse, because it detaches the message from the action; keeping the modal open ties the warning to the UIDs just entered.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** On the Staff page, "Add users" with `truncated_staff` → modal closes silently, person appears as red "Unknown user" with no message (see Before screenshot). The new unit test fails on base: `summarizeAddUsersResult({ errors: [], unknownUsers: ['truncated_staff'] }).shouldClose` was `true`.

**Regression test added:** `apps/prairielearn/src/pages/instructorCourseAdminStaff/StaffTable.test.tsx` (4 cases) — fails on the base/pre-fix logic (silent close for unknown-only), passes with this change.
Run it: `pnpm --filter @prairielearn/prairielearn exec vitest run apps/prairielearn/src/pages/instructorCourseAdminStaff/StaffTable.test.tsx`

**Neighbors:** existing `tests/permissions/courseAdminAccess.test.ts` still passes. Combined run: **56/56 passed** (4 new + 52 neighbor).

**Manual verification:** as an Owner at `/pl/course_instance/1/instructor/course_admin/staff`, "Add users" with an unknown UID now shows the warning and keeps the modal open (After screenshot); a known UID closes it cleanly (sibling screenshot).
