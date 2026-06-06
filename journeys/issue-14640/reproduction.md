# issue-14640: Instance status modal disappears when Backspace clears the time-remaining field

Source: PrairieLearn upstream issue 14640 (referenced, never cross-posted).

## Problem
On the instructor **Students** (assessment instances) page, opening the time-limit popover for a student instance and pressing **Backspace** to clear the minutes field makes the whole popover/modal go blank.

## Reproduce
1. As instructor, open an assessment instance that has a time limit (Students page).
2. Open the time-limit edit popover (e.g. "Add" / "Set remaining time").
3. Click into the minutes field and press Backspace to clear it.
4. The popover content vanishes (blank modal).

## Expected vs Actual
- Expected: the field clears and waits for new input; the popover stays rendered.
- Actual: the popover renders blank — a React render crash.

## Root-cause hypothesis (frontend / React render)
Clearing the number field makes `onChange` run `Number.parseFloat('')` → **NaN**, stored as `form.time_add`. On the same render, `proposedClosingTime()` passes that NaN to Temporal: `startDate.add({ minutes: form.time_add })`. Temporal's `.add()`/`.subtract()` **throw a RangeError on a non-integer/NaN**, and the throw happens during render → the popover component crashes → blank modal.

Ring-0 suspect file: `apps/prairielearn/src/pages/instructorAssessmentInstances/components/TimeLimitEditForm.tsx`
- `proposedClosingTime()` lines 92–107 — the Temporal `.add({ minutes: form.time_add })` calls (throw site), invoked in render at line 222.
- `onChange` line 200 — `Number.parseFloat(e.currentTarget.value)` (the NaN source).

## Plan
- SPIKE: slice the Temporal computation with NaN to confirm the throw (host, fast).
- FIX: guard `proposedClosingTime()` against a non-finite `time_add` (smallest sufficient).
- PROVE: PL-idiom unit test (red→green) + before/after evidence (slice + browser screenshots).
