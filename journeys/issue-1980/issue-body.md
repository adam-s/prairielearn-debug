# Issue link is invalid (`variant_id=null`) when the issue has no variant

**Upstream issue:** [`PrairieLearn/PrairieLearn#1980`](https://github.com/PrairieLearn/PrairieLearn/issues/1980)

## Summary

On the instructor **Issues** page, an issue whose variant no longer exists produces a link that ends in `variant_id=null` (originally reported as a trailing `variant_id=`), which is an invalid URL.

## Cause

`issues.variant_id` is nullable — the page `LEFT JOIN`s `variants`, and a deleted variant leaves `variant_id` NULL. The links interpolate the value unconditionally (`apps/prairielearn/src/pages/instructorIssues/instructorIssues.html.tsx`), so a null becomes the literal text `null` in the URL.

## Steps to reproduce

1. An issue whose associated variant has been deleted (so `issues.variant_id IS NULL`).
2. Open the instructor Issues page.
3. The issue's "instructor view" link is `…/question/<id>/?variant_id=null` — clicking it fails.

## Expected

The link should omit the variant query param entirely when there is no variant (falling back to the plain question-preview URL).

## Fix

Build the variant query param conditionally (`variant_id != null ? … : ''`) for both `variant_id` and `variant_seed`. A fix with a red→green regression test is in the linked PR.
