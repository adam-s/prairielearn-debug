# issue-15071: Remove assessment group membership backwards compatibility code

Source: https://github.com/PrairieLearn/PrairieLearn/issues/15071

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
https://github.com/PrairieLearn/PrairieLearn/pull/15063 retained backwards compat with old clients - see `apps/prairielearn/src/trpc/assessment/assessment-groups.ts`. We should remove that once this has been deployed.
```
