### Summary

In the rubric settings editor (manual grading), the per-item **Detailed
explanation** and **Grader note** `<textarea>`s are fixed-height (`form-control`,
no `rows`/auto-resize). When a rubric item has more than ~2 lines of text the
content is truncated and the instructor has to scroll inside a tiny cell to read or
edit it.

Tracks the upstream report:
[`PrairieLearn/PrairieLearn#14641`](https://github.com/PrairieLearn/PrairieLearn/issues/14641).

### Steps to reproduce

1. Open a manual-grading assessment question → rubric settings editor.
2. Add a rubric item and type a long, multi-line "Detailed explanation".
3. The textarea stays ~3 lines tall with an inner scrollbar; most of the text is
   hidden.

### Measured

Filling the Detailed-explanation textarea with 6 lines of text (instructor
preview, headless Chromium):

| | textarea rendered height | content height | fits? |
| --- | --- | --- | --- |
| before | **60px** | 396px | no (truncated) |

### Fix

Auto-resize the textareas to fit their content. A maintainer pointed to the
existing helper used for the manual-grading feedback box
(`adjustHeightFromContent`); the linked PR mirrors that logic in the React
component. See the PR for the before/after.
