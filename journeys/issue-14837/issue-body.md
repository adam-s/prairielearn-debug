### Summary

In the `element/excalidraw` example question, the **first** drawing canvas (under
"Draw something") does not render — the area collapses to ~0 height — while the
other canvases on the page render normally.

Tracks the upstream report:
[`PrairieLearn/PrairieLearn#14837`](https://github.com/PrairieLearn/PrairieLearn/issues/14837)
(labels: documentation, element).

### Steps to reproduce

1. Open the `element/excalidraw` example question (instructor preview).
2. The first `<pl-excalidraw … height="900">` shows no drawing surface; the second
   (height defaulted) renders fine.

### Root cause

`pl-excalidraw`'s `width`/`height` are **CSS dimension strings** (docs: "compatible
with the CSS width specification"; defaults `"100%"` / `"800px"`), applied by the
client as a React inline style. The example's first canvas uses `height="900"`
(no unit). React only auto-appends `px` to **numeric** style values; the value
arrives as the **string** `"900"`, so it's applied verbatim as `height: 900`, which
is invalid CSS — the browser drops it and the Excalidraw container collapses to 0.
Every other canvas uses a valid value, so only this one breaks.

Measured (instructor preview, headless Chromium):

| canvas | `height` attribute | rendered canvas height |
| --- | --- | --- |
| 1st ("Draw something") | `900` (no unit) | **2px** (collapsed) |
| 2nd (starter) | default `800px` | 800px |
| 3rd (read-only) | default `800px` | 800px |

### Fix

Give the example a valid CSS value: `height="900"` → `height="900px"`. After the
fix the first canvas renders at 900px (measured). See the linked PR for the
before/after.
