# Description

**What this fixes:** the first `pl-excalidraw` canvas in the `element/excalidraw`
example question now renders. It was collapsed to ~0 height because the example
used `height="900"` (no CSS unit).

| Before — first canvas missing | After — first canvas renders |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14837/evidence-assets/14837-before.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14837/evidence-assets/14837-after.jpg) |
| *"Draw something" is followed immediately by "Draw something else" — the first canvas collapsed (rendered height 2px).* | *"Draw something" is followed by a real drawing surface (rendered height 900px).* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#14837`](https://github.com/PrairieLearn/PrairieLearn/issues/14837)

**Root cause:** `pl-excalidraw`'s `width`/`height` are CSS dimension strings (docs:
"compatible with the CSS width specification"; defaults `"100%"` / `"800px"`),
applied by the client as a React inline style:

```js
elt('div', { style: { width: metadata.width, height: metadata.height } }, …)
```

React only auto-appends `px` to **numeric** style values. The attribute arrives as
the **string** `"900"`, so it's applied verbatim as `height: 900` — invalid CSS,
which the browser drops, collapsing the Excalidraw container to 0 height. Only the
one canvas with the unitless value breaks; the others use valid values.

**The change (before → after):**

```html
<!-- exampleCourse/questions/element/excalidraw/question.html -->
- <pl-excalidraw answers-name="vector" width="100%" height="900"></pl-excalidraw>
+ <pl-excalidraw answers-name="vector" width="100%" height="900px"></pl-excalidraw>
```

**Why this is correct:** the element documents `height` as a string "compatible
with the CSS width specification" (default `"800px"`), and the doc's own example
uses `px`. `"900"` is not a valid CSS length; `"900px"` is. This matches the
element's contract and the other canvases in the same question.

**Empirical before/after (measured, headless Chromium):**

| canvas | `height` | rendered canvas height — before | after |
| --- | --- | --- | --- |
| 1st ("Draw something") | `900` → `900px` | **2px** (collapsed) | **900px** |
| 2nd (starter) | default `800px` | 800px | 800px (unchanged) |
| 3rd (read-only) | default `800px` | 800px | 800px (unchanged) |

**Regression check (blast radius):**
- **Changed:** one attribute value in one example question. **No element/library
  code is touched**, so the code test suites are unaffected.
- **Example course render + a11y:** `exampleCourseQuestionsComplete.test.ts` (renders
  every example question and runs axe-core) passes.
- **Neighbors:** the other two canvases are unchanged (still 800px, measured).

**Red-team / deliberate non-goal:** the element silently collapses on *any*
unitless dimension, not just this example. I scoped the fix to the example because
the attribute is documented (and defaulted) as a CSS string and no other PL element
coerces bare numbers to `px` — adding such coercion would diverge from the element's
documented contract and the house idiom. Authors should pass CSS units, as the docs
already state.

- [x] I have disclosed the level of AI assistance used: **majority of
  implementation** — reproduced, measured, fixed, and rendered with Claude Code via
  the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Manual verification:** the before/after above are real instructor-preview renders
of the `element/excalidraw` example. The first canvas's rendered height goes from
**2px** (collapsed) to **900px** with the fix; the other canvases are unchanged.

**Automated:** `exampleCourseQuestionsComplete.test.ts` (renders all example
questions + axe-core a11y) passes with the change.
