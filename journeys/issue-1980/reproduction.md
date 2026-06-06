# issue-1980: Issue link missing `variant_id`

Source: https://github.com/PrairieLearn/PrairieLearn/issues/1980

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
https://prairielearn.engr.illinois.edu/pl/course_instance/31429/instructor/issues?q=qid%3Amc-dll-delete-fa17-01c

One of the two issues at the page above has an invalid URL because it ends with `variant_id=` without the actual `variant_id` value.

Reported by @echuber2 
```
