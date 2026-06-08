# Remove assessment group-membership backwards-compatibility code

Tracking the upstream task: **https://github.com/PrairieLearn/PrairieLearn/issues/15071**

## Background

PR #15063 (*Improve instructor group work management*, merged) moved the instructor **Groups** tab to a parent-owned tRPC `membership` query that the client refetches after each mutation. To avoid breaking browser tabs still running the previous JS bundle during rollout, it left the old response fields on the group mutations in place and added a temporary `refreshGroups` shim. Each site is marked with a `// TODO:` comment to be removed once the change has been deployed.

This issue tracks removing that now-superseded compatibility code.

## What to remove

In `apps/prairielearn/src/trpc/assessment/assessment-groups.ts`:

- The `refreshGroups` mutation (a shim that only serves in-flight old-bundle tabs) and its router registration, plus `RefreshGroups` from the `AssessmentGroupsError` map.
- The compatibility payloads returned by `addGroup`, `editGroup`, `deleteGroup`, `deleteAll`, and `enableGroupWork` (`group` / `notAssigned` / `groups`). `editGroup` should return only `failures`.

In `apps/prairielearn/src/models/group.ts`:

- `selectNotAssignedForAssessment`, which exists solely to build those compat payloads and has no other callers.

## Why it's safe

The current client already uses the new path exclusively — after each mutation it invalidates and refetches the `membership` query rather than reading the mutation response (`addGroup` / `deleteGroup` / `deleteAll` use `onSuccess: () => onGroupMembershipChanged()`, `editGroup` reads only `failures`, `enableGroupWork`'s consumer destructures only `{ origHash, groupConfig, groupSettingsDefaults }` and its prop type declares only those three). No test reads the removed fields or calls `refreshGroups`. This is **wire-protocol** backcompat only — it branches on no stored data, so removal is behavior-preserving for existing data (no migration needed) and touches no SQL, schema, or rendered surface.

## Note on timing

The shim was a grace period for users mid-session on the old bundle during the #15063 rollout. This should land **once that change has been fully deployed** — happy to hold the PR until that's confirmed.

---
*Linked upstream task: https://github.com/PrairieLearn/PrairieLearn/issues/15071*
