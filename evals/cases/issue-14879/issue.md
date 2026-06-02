# Legacy access-control dates with fractional seconds or a timezone specifier migrate incorrectly

## Problem

PrairieLearn migrates legacy assessment `allowAccess` rules into the modern access-control format.
A legacy rule's `startDate` / `endDate` is normally a plain local date like `2019-09-03T08:00:00`.
But when the legacy value carries **fractional seconds** (e.g. `2019-09-03T08:00:00.179Z`) or a
**timezone specifier** (a trailing `Z`, or a space-separated form like `2020-01-01 12:34:56.789Z`),
the migration mishandles it — the resulting modern date is wrong, and differs from what the
equivalent plain date would produce.

## Expected

A legacy rule whose date includes fractional seconds and/or a timezone marker should migrate to the
**same** modern access-control date as the same rule given the plain date — the extra fractional/zone
text should not change the migrated result.

## Actual

The fractional-seconds / timezone variants are not handled like plain dates; the migrated value is
malformed or inconsistent with the plain-date result.
