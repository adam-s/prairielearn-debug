# Description

**What this fixes:** Adds a regression test for the alternative-group re-creation path on re-sync. This is a **test-only** change — issue #951 is already resolved on `master`; the test locks the fix in. (No production code changes.)

**Upstream issue:** [`PrairieLearn/PrairieLearn#951`](https://github.com/PrairieLearn/PrairieLearn/issues/951)
closes #<FORK_ISSUE_N>   <!-- the fork close-suggestion issue -->

**Background:** Issue #951 (2017) reported that removing the questions of an `alternativeGroup` and re-adding them did not re-create the alternative group, so the questions went missing on the student overview. This was fixed by [`Syncing rewrite` (#1581)](https://github.com/PrairieLearn/PrairieLearn/pull/1581) (`78df114cf`, 2019), which made `sync_assessments` upsert-based. The re-creation path is currently exercised by tests only for **plain** questions (`reuses assessment questions when questions are removed and added again`), not for alternative groups — this PR closes that coverage gap.

**The behavior under test (current, correct):**

```
Following the issue's steps at the sync layer (alternativeGroup -> replace with a plain
question -> restore the alternativeGroup):
  - after restore, alternative_groups has the group again (json_has_alternatives = true)
  - both re-added questions are live (deleted_at IS NULL) and point at that group's id
    with number_in_alternative_group 1 and 2
```

**Why this is the right assertion:** it mirrors the exact failure #951 described (re-added alt-group questions orphaned / soft-deleted), at the layer the bug lives in (the `sync_assessments` sproc's `ON CONFLICT ... DO UPDATE` reconciliation of `deleted_at` and `alternative_group_id`).

**Regression check (blast radius):**
- **Changed file:** `apps/prairielearn/src/tests/sync/assessmentsSync.test.ts` — one added `it(...)`. No production code touched, so there is no runtime blast radius.
- **Proof the test is meaningful:** toggling off the sproc reconciliation lines (`deleted_at = EXCLUDED.deleted_at`, `alternative_group_id = EXCLUDED.alternative_group_id`) makes it fail (0 live alt-group questions after re-add); restoring them makes it pass.
- **Neighbors:** all 169 tests in `assessmentsSync.test.ts` pass (168 existing + this one).
- **Red-team:** also verified the mixed-zone case (plain question + alternative group in one zone, drop+re-add the alternative group) re-creates correctly.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, and tested with Claude Code via the PrairieLearn debug harness.

# Testing

**Reproduction (pre-fix behavior):** at a state before #1581, or with the `sync_assessments` reconciliation toggled off, the new test's final assertions fail — the re-added alternative-group questions remain soft-deleted with a stale/NULL `alternative_group_id`.

**Regression test added:** `apps/prairielearn/src/tests/sync/assessmentsSync.test.ts` → `re-creates an alternative group when its questions are removed and added again`. Green on `master`; red when the resolving sproc lines are toggled off.

**Neighbors:** existing sync tests still pass.
</content>
