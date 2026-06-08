# issue-12826: Switch away from `assert` in tests

Source: https://github.com/PrairieLearn/PrairieLearn/issues/12826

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
Plain `assert` statements in tests are less verbose and are harder to read. Work on this has started in `stengerp/no-plain-assert` and https://github.com/DefinitelyTyped/DefinitelyTyped/pull/73630.
```
