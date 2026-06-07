# issue-2590: Text underneath pl-checkbox multiple choice is inaccurate

Source: https://github.com/PrairieLearn/PrairieLearn/issues/2590
Open upstream PR (DOUBLE-UP, solved blind): #15042

## Problem
A default `pl-checkbox` (no `min-select`/`max-select`/`detailed-help-text`) renders the
help text **"Select all possible options that apply."** That phrasing tells a student
"pick exactly the options that apply" and gives no hint of a minimum — so a student who
believes none apply would submit zero options. But `parse()` enforces a hard minimum of
**1** (`MIN_SELECT_DEFAULT = 1`): an empty submission is rejected with the format error
"You must select at least one option." The visible help text therefore misdescribes the
actual validation rule.

## Reproduce
1. Open exampleCourse question `element/checkbox`, Part 1 (`group_ans_original`,
   a default `pl-checkbox`).
2. Read the gray help text under the options: "Select all possible options that apply."
3. Submit with **no** boxes checked -> rejected: "You must select at least one option."
   The text implied zero was acceptable.

## Expected vs Actual
- Expected: help text states the real rule -> at least one option must be selected.
- Actual: "Select all possible options that apply." (silent about the min-1 requirement).

## Root-cause hypothesis
TS<->Python boundary: no -- pure Python element rendering. The defect is in the
help-text branch of `render()` and the strings it composes.

Ring-0 suspect file: `apps/prairielearn/elements/pl-checkbox/pl-checkbox.py`
- `render()` helptext else-branch (the `"Select all possible options that apply."` literal)
- `generate_insert_text()` (the `" at least 1 option."` fallback already encodes the
  truth for the popover; the visible line does not match it).

## Empirical isolation (slice, host)
`journeys/issue-2590/slices/exhaustive.py` enumerates every (min,max,num_display) the
element can produce and compares what the help text CLAIMS to what `parse()` ENFORCES.
The ONLY inaccuracy across the whole space: the min=1 default case renders
"Select all possible options that apply." while parse needs >= 1 (min hidden). All
constrained branches (`at least`, `at most`, `between`, `exactly`) are accurate.

## Issue body
```
From the description of the requirements, "Select all possible options" seems like it
should allow you to submit zero options, but it actually won't.
```
Maintainer comment (reteps, MEMBER, 2026-02-28): "It looks like allow-blank was never
implemented for pl-checkbox. We should do that, and make sure the text is dynamic based
on that case."
