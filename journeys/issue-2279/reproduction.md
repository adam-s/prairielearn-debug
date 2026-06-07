# issue-2279: Throw an error on unrecognized pl-* elements

Source: https://github.com/PrairieLearn/PrairieLearn/issues/2279 (OPEN, no merged PR)

## Problem
When a question's `question.html` uses a `pl-*` tag that PrairieLearn does not recognize
(neither a core element nor a course element), the renderer silently leaves the tag in the
output instead of erroring. A typo like `<pl-nubmer-input>` produces a broken question with
no feedback to the instructor.

## Reproduce
1. Add a question whose `question.html` contains an unrecognized `pl-*` tag, e.g.
   `<pl-nonexistent-element></pl-nonexistent-element>`.
2. Render/preview the question.
3. Observe: no error; the bogus tag passes through silently (it ends up in the page source
   as an unknown element, doing nothing). The instructor gets no Issue / error panel.

## Expected vs Actual
- Expected: rendering raises an error (surfaced as a question Issue to course staff) naming the
  unrecognized `pl-*` element.
- Actual: the element is silently returned unchanged and rendering succeeds.

## Root-cause hypothesis
TS⇄Python boundary, Python render path. The renderer rewrite moved element processing into
Python. In `process_element()` (the `replace` callback driving `traverse_and_replace`), an
element whose tag is not in the known `elements` map is returned unchanged:

```python
if element.tag not in elements:
    return element
```

This is correct for plain HTML and non-`pl-` course elements, but it also swallows unknown
`pl-*` tags. There is NO existing check anywhere that errors on an unrecognized `pl-*` element
(grep confirmed). `resolveElement()` in freeform.ts throws `No such element` only for names in
`allRenderedElementNames` (elements that were actually processed), so it never sees a skipped
unknown tag.

Ring-0 suspect file:
`apps/prairielearn/python/prairielearn/internal/question_phases.py` — `process_element()`, the
`element.tag not in elements` branch (~line 101).

## Why only `pl-*` (the maintainer-discussed risk)
Per the issue thread (eliotwrobson, echuber2, nwalters512): we must not flag legitimate tags.
- Plain HTML (`<div>`, `<input>`) — never starts with `pl-`, must pass.
- Course custom elements not prefixed `pl-` (e.g. testCourse `course-element`) — must pass.
- Course custom elements that ARE `pl-*` — present in the merged `elements` map → pass.
- Inner `pl-*` children of a parent element (e.g. `pl-answer` inside `pl-checkbox`) — the parent
  is processed first (parents-before-children) and replaces its subtree, so the renderer never
  visits the inner `pl-*` tag. Only a genuinely top-level unrecognized `pl-*` is flagged.

So the fix is exactly: `element.tag not in elements AND element.tag.startswith("pl-")` → raise.

## Issue body (verbatim)
```
In `traverseQuestionAndExecuteFunctions()` inside `freeform.js`, if `visitNode()` finds an element with `tagName` starting with `pl-` that we don't recognize, then it should throw an error rather than silently proceeding.
```
(The named function/file are pre-TypeScript-rewrite; the live equivalent is `process_element()`
in `question_phases.py`.)
