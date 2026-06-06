# issue-14680: Assessment creation adds suffix to short name if long name is duplicated

Source: PrairieLearn upstream issue 14680 (referenced, never cross-posted).

## Problem
Creating content whose long name (title) duplicates an existing one but whose short name (TID) is unique still appends a `_n` suffix to the unique short name. The TID should stay unchanged.

## Reproduce
1. Have an assessment titled "Homework 2" with TID "hw2".
2. Create another titled "Homework 2" but with a unique TID "hw3".
3. The title correctly becomes "Homework 2 (2)", but the TID wrongly becomes "hw3_2".

## Expected vs Actual
- Expected: TID stays "hw3" (it was unique); only the duplicated title gets "(2)".
- Actual: TID becomes "hw3_2".

## Root cause (pure function)
`getUniqueNames` (`apps/prairielearn/src/lib/editorUtil.shared.ts`) computes `number = Math.max(numberShortName, numberLongName)` then suffixes BOTH names whenever `number > 1`. A long-name collision (numberLongName=2) thus forces a suffix onto a unique short name (numberShortName=1).

Ring-0 suspect: `getUniqueNames`, the `Math.max` + suffix-both branch (~lines 112–128).

## Fix (smallest sufficient)
Suffix the short name only when the short name itself collides (`numberShortName > 1`) or is the default `New`; keep the long name's existing behavior. Two existing tests in `editorUtil.test.ts` codified the buggy expectation (unique short → `_2`) — correct them; add a regression test for the issue scenario. (`getNamesForCopy` has a similar coupling but is out of scope — copies always get a suffix anyway.)

## Layer / verification
Pure function → vitest unit test red→green + `tsgo` typecheck. No browser needed.
