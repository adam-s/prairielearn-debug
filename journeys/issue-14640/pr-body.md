# Description

**What this fixes:** the instructor time-limit popover no longer goes blank when the minutes field is cleared.

**Upstream issue:** [`PrairieLearn/PrairieLearn#14640`](https://github.com/PrairieLearn/PrairieLearn/issues/14640)
closes #1

**Root cause:** clearing the minutes field makes its value `NaN` (`Number.parseFloat('')`), and `proposedClosingTime()` passes that to Temporal (`startDate.add({ minutes: ... })`). Temporal throws a `RangeError` on a non-integer/NaN (and on out-of-range values); the throw happens during render, so the popover crashes and renders blank. (`TimeLimitEditForm.tsx`)

**The change:**
- Extract the computation into a pure, testable helper `computeProposedClosingTime(...)` (`proposedClosingTime.ts`).
- Wrap the Temporal arithmetic so a value that can't produce a valid date yields a placeholder ("—") instead of throwing. A cleared field now shows "Proposed closing time: —" and the popover stays rendered; typing a valid number recomputes it.
- The component delegates to the helper; the now-unused `formatDate` import is removed.

**Alternatives considered:**
- Guard only `Number.isFinite(time_add)` — handles the reported empty/NaN case, but an out-of-range finite value (the computation throws around ~1e15 minutes) still crashes. Catching the computation handles the whole input class with one mechanism.
- Coerce the cleared field to `0` in onChange — prevents the crash but stops the user from clearing the field to retype, which is the behavior the report asks for.

**Scope / risk:** touches only the time-limit popover's proposed-closing-time display. No change to form submission, component state, or server handling. Low risk.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via a PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** open a student instance's time-limit popover, clear the minutes field → the popover renders blank.

**Regression test added:** `apps/prairielearn/src/pages/instructorAssessmentInstances/components/proposedClosingTime.test.ts` — asserts a cleared (NaN) or out-of-range value returns a placeholder instead of throwing. Fails on the base branch (`RangeError`), passes with this change.
Run it: `pnpm test apps/prairielearn/src/pages/instructorAssessmentInstances/components/proposedClosingTime.test.ts`

**Neighbors:** the app `tsgo` typecheck passes; for valid input the extraction is behavior-preserving.

**Manual verification:** as an instructor, open an open instance's time-limit popover and clear the minutes field — the popover stays rendered and shows "Proposed closing time: —"; typing a number recomputes it.
