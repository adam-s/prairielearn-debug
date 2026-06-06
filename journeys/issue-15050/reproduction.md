# issue-15050: Tanstack table: filter on hidden column is not clearly visible

Source: https://github.com/PrairieLearn/PrairieLearn/issues/15050

## Problem
On any Tanstack table (the Questions table is the reporter's example), a column filter stays
active after the column is hidden, but the only on-screen sign that *any* filter is applied is a
muted "Showing X of Y" count plus an always-present, text-styled circled-x. There is no
state-reflective, visually evident indication that a filter is in place — let alone *which* column.

## Classification
This is a **usability defect**, not a hard malfunction: filtering + hiding works correctly; the
indicator simply fails to communicate active-filter state. The objective, reproducible core is
"active filter, near-invisible indicator." Fix is purely client/visual → **before/after screenshots
are REQUIRED** to justify it.

## Reproduce
1. Open the Questions table (instructor course view) with questions that populate an initially
   hidden, filterable column (e.g. *External grading image*).
2. Show that column via the column-manager dropdown.
3. Apply a filter on it (narrows the rows).
4. Hide the column again (deselect it, or "Reset view").
5. Observe the toolbar: rows are still filtered, but the indicator is just a muted count + a
   muted circled-x that looks identical whether or not a filter is active.

## Expected vs Actual
- Expected: a clearly visible indicator that a filter is active (evident styling, ideally naming
  the filtered column(s)); no indicator when nothing is filtered.
- Actual: the "Clear filters" circled-x renders whenever `onResetColumnFilters` is provided —
  independent of whether any filter is active — in `text-muted`/`btn-link` styling, so filtered and
  unfiltered states are visually indistinguishable.

## Root-cause hypothesis
frontend (React / Tanstack table). The active-filter affordance in the shared table card is
(a) **not conditioned on `table.getState().columnFilters.length`** and (b) styled muted, so it
neither signals presence-of-filter nor stands out.

Ring-0 suspect file: `packages/ui/src/components/TanstackTable.tsx` — the toolbar `<div className="ms-auto …">`
block (the `onResetColumnFilters` "Clear filters" control + status count), ~lines 620–639.

> Harness note: this fix lives in `packages/ui`, which is **not** volume-mounted into the warm
> container (known gap, temp/resume.md). Verification therefore rebuilds the image at the fixed
> worktree commit (build-image bakes packages/ui) rather than relying on a hot-reload mount.

## Issue body
```
### Details

An example to reproduce:
- Open the Questions table
- View an initially hidden column, e.g., external grader image
- Filter by that column
- Hide the column again, either by unselecting it from the view dropdown or by using "Reset view" button

After the steps above, the rows will continue to be filtered by the hidden column, but there is not simple view of the filter being applied. In fact, it's not that easy to see that any filter is being applied at all, the only visual representation that there is a filter is a note in the upper corner that has barely any visual difference between filtered and unfiltered (other than a circled x using the same style as the text containing the number of rows).

I believe there should be a clearer indication that a filter is in place. This could be some icon with a more evident style (warning/info background, for example). The button could include a popover/tooltip indicating what filter is in place (at least which column has a filter applied).
```
