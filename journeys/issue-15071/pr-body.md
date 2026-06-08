<!--
Etiquette and expectations for contributions can be found here:
https://docs.prairielearn.com/contributing
-->

# Description

Removes the assessment group-membership backwards-compatibility code that PR #15063 left in place for browser tabs running the previous JS bundle. The instructor Groups tab already drives state through the parent-owned `membership` tRPC query (refetched after every mutation), so the extra fields on the mutation responses and the `refreshGroups` shim are dead.

Addresses upstream task: **https://github.com/PrairieLearn/PrairieLearn/issues/15071**

Net change: **+4 / −90**, server-only (no client files changed — the client already ignores the removed fields).

# What changed

`apps/prairielearn/src/trpc/assessment/assessment-groups.ts`:
- Deleted the `refreshGroups` mutation + its router entry and the `RefreshGroups` entry in `AssessmentGroupsError` (the shim only ever served old-bundle tabs).
- Dropped the compatibility payloads from `addGroup`, `editGroup`, `deleteGroup`, `deleteAll`, and `enableGroupWork`. `editGroup` now returns just `{ failures }`; `enableGroupWork` returns just `{ origHash, groupConfig, groupSettingsDefaults }`; the delete mutations return nothing. Removed the now-unused `course_instance` destructures (in the two delete mutations) and the `createGroup` result capture in `addGroup`.
- Removed the now-unused `selectNotAssignedForAssessment` import.

`apps/prairielearn/src/models/group.ts`:
- Removed `selectNotAssignedForAssessment` (its only callers were the compat payloads above; no other importers).

# Before → after (representative)

```ts
// addGroup — before
let createdGroupId: string;
try {
  const group = await createGroup({ /* … */ });
  createdGroupId = group.id;
} catch (err) { /* … */ }

// TODO: Drop this compatibility payload once old Groups UI bundles no longer consume it…
const [group, notAssigned] = await Promise.all([
  selectGroupById({ group_id: createdGroupId, assessment_id: assessment.id }),
  selectNotAssignedForAssessment({ assessment_id: assessment.id, course_instance_id: course_instance.id }),
]);
return { group, notAssigned };

// addGroup — after
try {
  await createGroup({ /* … */ });
} catch (err) { /* … */ }
```

```ts
// editGroup — before
return { group, notAssigned, failures };
// editGroup — after
return { failures };
```

# Why it's correct

These were **wire-protocol** compatibility fields, recomputed on every call from the same live queries the new path uses — they branch on no stored data, so removing them changes only what each response *carries*, never what is computed or persisted. Behavior is preserved for all existing data; no migration is needed.

# Regression check / blast radius

Every consumer of these procedures already uses the new path, so no caller reads a removed field:

- `addGroup` / `deleteGroup` / `deleteAll`: client `onSuccess: () => onGroupMembershipChanged()` → `invalidateQueries(membership)` (`pages/instructorAssessmentGroups/components/GroupsCard.tsx`, `…/instructorAssessmentGroups.html.tsx`).
- `editGroup`: client reads only `failures`.
- `enableGroupWork`: its consumer destructures only `{ origHash, groupConfig, groupSettingsDefaults }`; the `onEnable` prop type declares only those three.
- `refreshGroups`: zero callers in the repo.
- `selectNotAssignedForAssessment`: zero callers outside the removed sites.
- **Kept (the new path):** the `membership` query, `selectGroupMembership`, `selectGroupsForConfig`, `selectUidsNotInGroup`, `selectGroupById` (still used by `editGroup`'s diff logic), `selectGroupConfigForAssessment`, the `failures` field, and the server-render initial-data props (these are not the mutation payloads).

TypeScript is the backstop: with `noUnusedLocals` on, a clean app typecheck proves both that no consumer still references a removed field/procedure and that the removal left no dangling imports or unused destructures. The app typecheck (`tsgo --build`) passes clean.

# Testing

Verified in a containerized PrairieLearn at the issue's base, with the patch applied to the live, served source:

- App typecheck (`tsgo --build --incremental` for `apps/prairielearn`): **clean (exit 0)** — the removal-safety proof.
- `apps/prairielearn/src/tests/instructorAssessmentGroups.test.ts` — **14/14 passed** (exercises add/edit/delete/deleteAll/enable; reads state via `membership.query()`; asserts `editGroup` → `failures`).
- `apps/prairielearn/src/tests/groupScoreAndSync.test.ts` — **30/30 passed**.
- `apps/prairielearn/src/tests/instructorAssessmentDownloads.test.ts` — **100/100 passed**.

No test needed updating (none asserts on the removed fields or calls `refreshGroups`). No SQL/schema/migration change → no performance audit applies (the patch only removes query calls, so each affected mutation now issues strictly fewer queries). No rendered surface changes → no screenshots apply (the Groups UI renders from the untouched `membership` query and page-load props).

# Note on timing

The shim was a grace period for users mid-session on the old bundle during the #15063 rollout. Whether enough time/releases have passed since that merge is a deploy-timing judgement for the maintainers — happy to hold this until that change is confirmed fully deployed.

- [x] I have disclosed the level of AI assistance used (implementation by AI with human review and direction).

---
*Linked upstream task: https://github.com/PrairieLearn/PrairieLearn/issues/15071*

🤖 Generated with [Claude Code](https://claude.com/claude-code)
