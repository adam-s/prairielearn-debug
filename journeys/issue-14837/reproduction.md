# issue-14837: pl-excalidraw example does not render the first canvas

Source: https://github.com/PrairieLearn/PrairieLearn/issues/14837 (labels: documentation, element)

## Problem
In the `element/excalidraw` example question, the **first** drawing canvas (under
"Draw something") renders blank/collapsed. The other canvases render fine.

## Reproduce
1. Open the `element/excalidraw` example question (instructor preview).
2. The first `<pl-excalidraw answers-name="vector" width="100%" height="900">`
   shows no canvas; the second (`height` defaulted) renders normally.

## Expected vs Actual
- Expected: the first canvas renders at the requested height.
- Actual: the first canvas container collapses to ~0 height — no drawing surface.

## Root-cause hypothesis
The element's `height`/`width` are **CSS dimension strings** (docs:
"compatible with the CSS width specification"; defaults `"800px"` / `"100%"`).
The JS applies them as a React inline style:

```js
elt('div', { style: { width: metadata.width, height: metadata.height } }, …)
```

The example's first canvas sets `height="900"` (no unit). `pl.get_string_attrib`
returns the **string** `"900"`, and React only auto-appends `px` to **numeric**
style values — a string `"900"` is applied verbatim as `height: 900`, which is
invalid CSS, so the browser ignores it and the Excalidraw container collapses to
0 height. Every other canvas uses the valid `"800px"` default, so only the one
canvas with the unitless value breaks. "First" is incidental — it's the only one
with `height="900"`.

Ring-0 suspect files:
- `exampleCourse/questions/element/excalidraw/question.html` (the invalid value)
- `apps/prairielearn/elements/pl-excalidraw/pl-excalidraw.py` (builds width/height metadata, lines ~159–160)
- `apps/prairielearn/elements/pl-excalidraw/pl-excalidraw.js` (applies the inline style)

## Candidate fixes (decide after empirical repro + sibling-idiom check)
- **(A) Fix the example:** `height="900"` → `height="900px"`. Smallest; matches the
  documented CSS contract and the "documentation" label. Leaves the silent-failure
  footgun for any author who writes a bare number.
- **(B) Make the element forgiving:** coerce a bare-number `width`/`height` to `px`
  in the element. Fixes the example AND the footgun for every author; **zero
  regression risk** (valid CSS strings pass through unchanged; bare numbers are
  currently broken, so coercion can only improve). Slightly more machinery.

## Pixel-perfect note
GEOMETRY/canvas bug → verify with measured computed height (not eyeballing): the
first canvas container must have a real non-zero rendered height after the fix,
matching the requested dimension.
