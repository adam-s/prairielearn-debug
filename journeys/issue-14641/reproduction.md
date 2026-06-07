# issue-14641: Rubric editing textareas truncate content

Source: https://github.com/PrairieLearn/PrairieLearn/issues/14641 (client / manual grading)

## Problem
In the rubric settings editor (manual grading), the per-item "Detailed
explanation" and "Grader note" `<textarea>`s are fixed-height (`form-control`, no
rows/auto-resize), so longer rubric text is truncated and the instructor must
scroll inside each tiny cell.

## Reproduce
1. Manual-grading assessment question → rubric settings editor at
   `/pl/course_instance/1/instructor/assessment/{aid}/manual_grading/assessment_question/{aqid}`.
2. Add a rubric item; type a long, multi-line "Detailed explanation".
3. The textarea stays ~2 lines tall with an inner scrollbar (content hidden).

## Expected vs Actual
- Expected: the textarea grows to fit its content (auto-resize).
- Actual: fixed minimal height; content truncated.

## Root cause / fix
Not a logic bug — the textareas lack auto-resize. A maintainer pointed to the
existing, working helper used elsewhere for the manual-grading feedback box:
`assets/scripts/instructorAssessmentManualGradingInstanceQuestion.js` →
`adjustHeightFromContent(el)` (reset height, then set to scrollHeight + padding).

Fix: mirror that helper in the React component. Ring-0 suspect file:
- `apps/prairielearn/src/components/RubricSettings.tsx` — the editable textareas at
  ~line 1242 (`explanation`) and ~line 1261 (`grader_note`).

Plan: add a small reusable auto-resizing textarea (useRef + useEffect on value →
adjustHeightFromContent, plus onInput) and use it for those two textareas — single
source of truth, copying the maintainer-endorsed logic. Leave `Description`
(`<input>`) as-is (the issue's "consider textarea" is an optional design change).

## Proof (visual)
Reach the rubric editor, add an item, type long multi-line text → before:
fixed-height/truncated; after: textarea grows to fit. Captioned before/after
screenshots (measure the rendered textarea height grows with content).
