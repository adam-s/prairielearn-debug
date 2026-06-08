## Add an `is_administrator` boolean to `PlainAuthzData`

Tracks upstream: **PrairieLearn/PrairieLearn#13636** — https://github.com/PrairieLearn/PrairieLearn/issues/13636

### Problem

The `PlainAuthzData` type (`apps/prairielearn/src/lib/authz-data-lib.ts`) does not carry whether the acting user is a site administrator, even though the sibling `PageAuthzData` variants already expose `is_administrator`. Today, callers that have only a `PlainAuthzData` must thread a separate `is_administrator` boolean alongside it (e.g. `makePageAuthzData({ authzData, is_administrator })`, introduced in #13632 as an explicit temporary workaround).

The admin flag is **already available at the single place `PlainAuthzData` is constructed** — `constructCourseOrInstanceContext(...)` takes `is_administrator` as a parameter — so the field can be populated with no new lookups.

The `makePageAuthzData` docstring already names this as the intended fix:

> This function is a temporary solution until we can add `is_administrator` to `PlainAuthzData` directly, and teach model functions how to work with both `PlainAuthzData` and `PageAuthzData`.

### Proposed change (this issue)

Add `is_administrator: boolean` to `PlainAuthzData` and populate it at both construction sites:

1. `constructCourseOrInstanceContext(...)` in `apps/prairielearn/src/lib/authz-data.ts` — the `is_administrator` parameter is already in scope.
2. The synthetic "no access" authz object in `middlewares/authzCourseOrInstance.ts` (the `effectiveAuthResult === null` branch).

Field name `is_administrator` (matching `PageAuthzData.is_administrator`, `res.locals.is_administrator`, and the `makePageAuthzData` docstring), rather than the bare `administrator` in the upstream title — so the field is identical across all authz-data variants.

### Out of scope (separate follow-ups, as the upstream issue sequences them with "once we do this …")

- Migrating pages that manually set `res.locals.authz_data` (e.g. `publicQuestionPreview`) to use `constructCourseOrInstanceContext(...)`.
- Teaching model functions (e.g. `selectCourseInstancesWithStaffAccess(...)`) to accept both `PlainAuthzData` and `PageAuthzData`.

This issue delivers the enabling change those follow-ups depend on.

### Acceptance

`constructCourseOrInstanceContext(...)` returns an `authzData` whose `is_administrator` is `true` for an administrator and `false` otherwise. Verified with two new tests in `apps/prairielearn/src/lib/authz-data.test.ts` (red on the base branch, green with the change).
