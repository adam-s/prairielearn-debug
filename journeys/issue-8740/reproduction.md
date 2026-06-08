# issue-8740: Extensions test should use test course instead of example course

Source: https://github.com/PrairieLearn/PrairieLearn/issues/8740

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
From https://github.com/PrairieLearn/PrairieLearn/pull/8681#discussion_r1370814993. The current test for extensions relies on extensions implemented in the example course, and explicitly relies on the test course not having that extension (to check that there is no reference to it there). See: 

https://github.com/PrairieLearn/PrairieLearn/blob/411c2cc7a1264874b6b548fef239d66b90127ede/apps/prairielearn/src/tests/courseElementExtension.test.js#L20
https://github.com/PrairieLearn/PrairieLearn/blob/411c2cc7a1264874b6b548fef239d66b90127ede/apps/prairielearn/src/tests/courseElementExtension.test.js#L37-L40
https://github.com/PrairieLearn/PrairieLearn/blob/411c2cc7a1264874b6b548fef239d66b90127ede/apps/prairielearn/src/tests/courseElementExtension.test.js#L66-L75

This should be changed to use the test course for consistency with other tests, and also because the test course allows us to create scenarios that better handle corner cases.
```
