# issue-951 — fix summary

**Issue:** [PrairieLearn/PrairieLearn#951](https://github.com/PrairieLearn/PrairieLearn/issues/951) —
"Re-adding assessment questions does not re-create alternative groups" (sync; filed 2017-12-16; open; no linked PR).

**Outcome: ALREADY RESOLVED on current master.** No production fix needed. Deliverable = a fork
close-suggestion **issue** + a red↔green regression test (no PR, per policy).

## Root cause (one sentence)
The pre-2019 sync deleted-and-reinserted assessment content, so re-adding an `alternativeGroup`'s
questions orphaned them (stale/NULL `alternative_group_id`, left soft-deleted) and the group was not
re-created; the [Syncing rewrite #1581](https://github.com/PrairieLearn/PrairieLearn/pull/1581)
(`78df114cf`, 2019-07-12) replaced this with an upsert that, on re-add, un-soft-deletes
(`deleted_at = EXCLUDED.deleted_at`) and re-links (`alternative_group_id = EXCLUDED.alternative_group_id`)
each assessment question and upserts the alternative group — which fixes it.

## Empirical evidence (REAL runs against warm Postgres, pl-issue-951)
Reproduction layer = PL's own sync (`syncCourseData` -> `sync_assessments` sproc), the smallest
layer that exhibits the bug (the "missing on overview" symptom is purely downstream of DB state).
Full DB-state timeline: `/tmp/prairielearn-debug/issue-951/db-evidence.md`.

- Issue's exact steps (alternativeGroup -> replace with plain question -> restore): after restore the
  alternative group is re-created (`json_has_alternatives` true) and both re-added questions are LIVE
  and re-linked (agid = group id, niag 1/2). => RESOLVED.
- Red toggle (Part I): commenting out the two reconciliation lines in the sproc makes the re-add leave
  0 live alt-group questions (== missing on overview) — the 2017 mechanism, reproduced. Restoring ->
  green. Pins the exact resolving mechanism.

## Regression test (PL idiom)
`apps/prairielearn/src/tests/sync/assessmentsSync.test.ts`
→ `it('re-creates an alternative group when its questions are removed and added again')`
- GREEN on master (base e21c3f14). RED on sproc toggle. Closes a real coverage gap: the existing
  remove/re-add test uses plain questions only, not alternative groups.

## Tests run (warm container, run-pl-tests.sh)
- Target test: PASS (green on master), FAIL on red-toggle, PASS again on restore.
- Neighbor suite `assessmentsSync.test.ts` (the changed file): **169/169 PASS** (168 existing + new).
- Red-team siblings: mixed zone (plain + alt group, drop+re-add the alt group) — re-created correctly;
  plain-question re-add and zone add/remove already covered by existing green tests.

## SQL-perf audit
N/A — the diff touches **no SQL** (only adds one TS test). The sproc was toggled for the red proof
then restored to byte-identical; final `git diff` = +68 lines in one test file.

## Files changed (worktree)
- `apps/prairielearn/src/tests/sync/assessmentsSync.test.ts` (+68; one added test). No production code.

## Double-up?
No. The only "951" PR matches are dependabot substring noise; no open or merged PR references this
issue. Not a double-up.

## Resolving commit
`78df114cf` "Syncing rewrite (#1581)" (2019-07-12) — upsert / two-fold-identifier sync algorithm.

## REFLECT / generalize candidate
NONE. Every lesson this probe surfaced is already encoded:
- Part I already prescribes the in-place red-toggle (calling it more precise than a bisect) and
  resolving-commit identification via git log/blame — used verbatim here.
- My one misstep (first test draft *emptied* the zone instead of *replacing* the questions per the
  issue's actual steps, yielding different sync behavior) was caught within minutes by the mandated
  empirical loop (diagnostic DB dump) and is already guarded by the SCAN gate + "don't trust a
  passing/parallel scenario until it shows the reported failure." Adding a rule here would duplicate
  existing instructions, not reduce contradictions or length.
Per the Generalization Law, silence is the correct, leaner outcome — change nothing.
</content>
