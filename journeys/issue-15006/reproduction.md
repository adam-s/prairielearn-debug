# issue-15006: pl-drawing grid-size=0 gives tol=0 unless overridden

Source: https://github.com/PrairieLearn/PrairieLearn/issues/15006

## Problem
_(1–2 sentences — what's broken)_

## Reproduce
1. …

## Expected vs Actual
- Expected: …
- Actual: …

## Root-cause hypothesis
_(frontend / API / SQL / TS⇄Python boundary / race / migration)_
Ring-0 suspect file(s) for trace injection: …

## Issue body
```
### Details

If the user sets `grid-size=0` but doesn't set `tol`, submissions must be pixel-perfect because the default `tol` is `0.5*grid-size` (i.e., 0). This interaction isn't obvious and isn't mentioned in the documentation.

(Related: the "tolerance hint" mentions references the "square grid," which isn't defined if `grid-size=0`)
```
