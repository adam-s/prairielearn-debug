# issue-7320: Add more NOT NULL constraints to DB schema

Source: https://github.com/PrairieLearn/PrairieLearn/issues/7320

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
The original PL DB schema did not have NOT NULL constraints in all the places where we are in fact assuming it. The constraints are especially helpful as we start to move to TypeScript and we want to add types that mirror the DB schema. As @nwalters512 [pointed out](https://github.com/PrairieLearn/PrairieLearn/pull/7273#discussion_r1122430984), PostgreSQL 12 now allows cheap addition of NOT NULL constraints. We should use this to add NOT NULL constraints to:
* All foreign keys that maintain the [object hierarchy](https://github.com/PrairieLearn/PrairieLearn/blob/bd3924d4de09c911173215b16dc6659f517458f0/docs/models.pdf). For example: https://github.com/PrairieLearn/PrairieLearn/blob/1643adce9537d2e46d6e4b9cf03abe91b39600c2/database/tables/assessments.pg#L6
* All columns where we have a DEFAULT value (and where we never want to set the value to NULL). For example: https://github.com/PrairieLearn/PrairieLearn/blob/1643adce9537d2e46d6e4b9cf03abe91b39600c2/database/tables/assessments.pg#L9
* Other columns where we never want the value to be NULL. In this case we should both add NOT NULL and also add a DEFAULT. For example: https://github.com/PrairieLearn/PrairieLearn/blob/1643adce9537d2e46d6e4b9cf03abe91b39600c2/database/tables/assessments.pg#L24
```
