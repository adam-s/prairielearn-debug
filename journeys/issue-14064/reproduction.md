# issue-14064: Make instructor message more user-friendly in issues caused by Python exceptions

Source: https://github.com/PrairieLearn/PrairieLearn/issues/14064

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
The instructor message in issues raised by a Python exception are currently very technical, and can be quite confusing and scary, particularly for non-technical users. They will often have messages like "CodeCallerNative child process exited unexpectedly", which tells instructors nothing of essence, and requires a careful read of the traceback to decipher.

I believe these could be reviewed to something more user-friendly, preferably using the exception text itself for common mistakes. So if the error is "Required attribute 'xyz' missing", this is shown in the instructor message itself.

_Originally posted by @jonatanschroeder in https://github.com/PrairieLearn/PrairieLearn/issues/14062#issuecomment-3866029730_
            
```
