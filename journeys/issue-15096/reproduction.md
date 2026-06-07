# issue-15096: Aria-Invisible Background in `pl-overlay`

Source: https://github.com/PrairieLearn/PrairieLearn/issues/15096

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

For users of screen-readers, the background is inspectable by accessibility checkers like FireFox and AXE, but they are not in the tab order.

For stacking with submission elements, this is particularly problematic.
```
