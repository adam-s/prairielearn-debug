# issue-5090: Do not generate error if exam closed multiple times

Source: https://github.com/PrairieLearn/PrairieLearn/issues/5090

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
From #5078: The error that happens when closing an assessment that is already closed can still happen if the user has an open exam, but double-clicks the "Finish assessment" button in the modal. This should probably be changed to a clean ignore operation that returns success without changing anything (maybe logging?), so it returns to the appropriate version of the page without an error.
```
