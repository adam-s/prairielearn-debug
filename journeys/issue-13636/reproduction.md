# issue-13636: Add administrator boolean to `PlainAuthzData`

Source: https://github.com/PrairieLearn/PrairieLearn/issues/13636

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
Currently the `PlainAuthzData` type doesn't carry information about whether the current user is an administrator. However, it's always available in the `constructCourseOrInstanceContext(...)` function where it's constructed, so we should just add it so we can always pass around an `authzData` object instead of needing a separate boolean in some cases.

As part of this, we should stop manually constructing `res.locals.authz_data` (like we do on pages like `publicQuestionPreview` and instead rely on `constructCourseOrInstanceContext(...)` to build it so we can always reason about the data shape.

Once we do this, we can teach some model functions (like `selectCourseInstancesWithStaffAccess(...)`) how to deal with both `PlainAuthzData` and `PageAuthzData`, possibly via something like the `makePageAuthzData(...)` function introduced in #13632.
```
