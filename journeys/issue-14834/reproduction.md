# issue-14834: Wrong invalid access error message on instructor pages

Source: https://github.com/PrairieLearn/PrairieLearn/issues/14834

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

The following message is shown when I click a link to a page in a course for a different institution (e.g., https://us.prairielearn.com/pl/course_instance/213100/instructor/jobSequence/1435652):

<img width="641" height="184" alt="Image" src="https://github.com/user-attachments/assets/3ecad7b6-f68b-4259-8cc3-2ae5eb50fc6d" />

This message is intended for student pages, however it also shows for instructor pages, where even if I were in the same institution I would not have access to it. This should probably be an access error message focused on the lack of instructor (not student) access.
```
