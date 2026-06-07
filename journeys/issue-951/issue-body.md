### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#951`](https://github.com/PrairieLearn/PrairieLearn/issues/951) — "Re-adding assessment questions does not re-create alternative groups" (filed 2017-12-16, still open, no linked PR)

**Summary:** This appears to be **resolved on current `master`**. Removing the questions that make up an `alternativeGroup` from an assessment, re-syncing, then re-adding them now correctly re-creates the alternative group and re-links the re-added assessment questions to it — so they no longer go missing on the student assessment-instance overview.

**Affected area:** Course sync (disk `infoAssessment.json` -> DB), specifically the `sync_assessments` sproc's handling of `alternative_groups` / `assessment_questions` on re-add.

**Steps to reproduce (from the original issue):**
1. Start from a fresh DB.
2. Have an assessment whose zone contains an `alternativeGroup` (a question block with `alternatives: [...]`).
3. Edit `infoAssessment.json`, delete those questions and replace them with some other question. Resync.
4. Edit `infoAssessment.json` back to its original state (re-adding the alternative group). Resync.
5. Reload the assessment-instance overview as a student.

**Expected:** All questions are present; the alternative group is re-created on the re-sync.

**Actual (in 2017):** The re-added questions were missing on the overview because the alternative group was not re-created and the questions kept a stale / missing `alternative_group_id`.

**Actual (now, current master):** Correct — the alternative group is re-created and the re-added questions are live and re-linked. **Cannot reproduce the bug.**

---

### Why it is resolved (empirical proof)

I reproduced the issue's exact steps at the sync layer (PL's own `syncCourseData` -> `sync_assessments`, driven against a real Postgres) and inspected the resulting DB rows after each sync. `agid` = `alternative_group_id`, `niag` = `number_in_alternative_group`.

```
STEP 1  initial sync, zone has alternativeGroup {test, test2}
  alt_groups: [{ number: 1, json_has_alternatives: true }]
  questions:  test  -> agid 1, niag 1, live
              test2 -> agid 1, niag 2, live

STEP 2  replaced the alt-group block with a different plain question (test_manual)
  alt_groups: [{ number: 1, json_has_alternatives: false }]
  questions:  test        -> soft-deleted
              test2       -> soft-deleted
              test_manual -> agid 1, niag 1, live

STEP 3  restored the alternativeGroup block  (the re-add the issue reported broken)
  alt_groups: [{ number: 1, json_has_alternatives: true }]   <- re-created
  questions:  test        -> agid 1, niag 1, LIVE again        <- re-linked
              test2       -> agid 1, niag 2, LIVE again        <- re-linked
              test_manual -> soft-deleted
```

**Resolving change:** [`Syncing rewrite` (#1581)](https://github.com/PrairieLearn/PrairieLearn/pull/1581) (`78df114cf`, 2019-07-12), which postdates this issue (2017-12-16). It rewrote the sync to the upsert / two-fold-identifier algorithm now described in the `sync_assessments` sproc header. The relevant mechanism is the `assessment_questions` `ON CONFLICT (question_id, assessment_id) DO UPDATE` that, on re-add, sets `deleted_at = EXCLUDED.deleted_at` (un-soft-deletes) and `alternative_group_id = EXCLUDED.alternative_group_id` (re-links to the freshly upserted group), together with the alternative-group upsert `ON CONFLICT (number, assessment_id) DO UPDATE`.

**Pre-fix proof (red ↔ green):** Toggling those two reconciliation lines off in the sproc recreates the old orphaning — STEP 3 then leaves the re-added questions soft-deleted with stale links (0 live alternative-group questions == "missing on the overview"). Restoring them returns the behavior to correct. This pins the exact mechanism.

**Regression test (PL idiom, green on master):** I added a test that locks this in — it follows the issue's replace-then-restore steps and asserts the alternative group is re-created and both re-added questions are live and linked:

`apps/prairielearn/src/tests/sync/assessmentsSync.test.ts`
→ `it('re-creates an alternative group when its questions are removed and added again')`

- Green on current `master`.
- Red when the sproc reconciliation is toggled off (the pre-fix behavior).
- All 169 tests in `assessmentsSync.test.ts` pass (168 existing + this one).

**Red-team (sibling inputs):** Verified the re-creation also holds for a **mixed zone** (a plain question plus an alternative group in the same zone, dropping then re-adding just the alternative group): the plain question is untouched and the alternative group is correctly re-created and re-linked on re-add. The existing test *"reuses assessment questions when questions are removed and added again"* covers the plain-question re-add path, and *"adds/removes a zone"* cover zone add/remove.

### Suggested action

Close as resolved by [#1581](https://github.com/PrairieLearn/PrairieLearn/pull/1581). The regression test above can be adopted to guard against future regressions of the alternative-group re-creation path (which is currently exercised only for plain questions, not alternative groups).

**Environment:** reproduced on `master` @ `e21c3f14` (current upstream at time of writing) · persona: instructor (sync) / student (overview).
</content>
