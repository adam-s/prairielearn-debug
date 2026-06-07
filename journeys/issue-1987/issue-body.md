### Appears resolved on master

**Upstream issue:** [`PrairieLearn/PrairieLearn#1987`](https://github.com/PrairieLearn/PrairieLearn/issues/1987) — *"Deleting a question does not remove it from assessments"* (OPEN, filed 2020-01-19, labeled `enhancement`)

**Summary:** The reported *sync-correctness* failure — deleting a question that an assessment references left the assessment with a **silent dangling reference** ("they will not sync correctly") — no longer reproduces on current `master`. Deleting a referenced question now records a **clear, per-assessment sync error**, and the leftover `assessment_questions` link is a transient, benign artifact that **self-heals** on the next sync. This is a close-suggestion with empirical proof; the separate *enhancement* the maintainers acknowledged (a web-UI "delete-all-references" convenience) is out of scope.

**Affected area:** course sync → assessment question references (`apps/prairielearn/src/sync`).

### What was reported (2020)
> Renaming a question's QID fixes all the assessments that reference it. However, deleting a question leaves the assessments unchanged, so they will not sync correctly.

The two maintainer comments re-classified it the same day: the web-UI "make delete mean delete-all references" idea is an **enhancement**, not a bug ([#1987 comment](https://github.com/PrairieLearn/PrairieLearn/issues/1987#issuecomment-576028649)). The verifiable **sync-correctness** half is what is checked here.

### Steps to reproduce (the reported flow)
1. Course has a question `Q`; an assessment `A` references `Q` by `id`.
2. Sync → `A` syncs cleanly; an `assessment_questions` row links `A`→`Q`.
3. Delete `Q`'s directory from the course (so `Q` is gone from disk).
4. Sync again.
5. Observe whether sync flags the now-missing reference, or silently keeps it.

### Expected vs actual (current master, `e21c3f14`)
- **Expected:** sync surfaces a clear, per-assessment error naming the missing question rather than silently keeping a stale reference.
- **Actual (now):** ✅ resolved — `A.sync_errors` = *"The following questions do not exist in this course: "<qid>""* (shown on the course "Sync errors" page). Once the dead reference is removed from `infoAssessment.json`, the next sync clears the error and soft-deletes the dangling link.

### Proof (empirical — PrairieLearn's own sync test, idiom-matched)

DB-state lifecycle across the reported flow (vitest, run in a warm dev stack):

| stage | `assessment.sync_errors` | `question.deleted_at` | `assessment_questions` row |
|---|---|---|---|
| initial sync | `null` | `null` | link present, `deleted_at = null` |
| **question deleted, re-sync** | **`"…do not exist…: "test""`** | `<set>` | link `deleted_at = null` *(transient)* |
| dead reference removed, re-sync | `null` | `<set>` | link `deleted_at = <set>` *(self-healed)* |

The transient leftover `assessment_questions` row is **benign**: it carries no `instance_questions`, and is gated out of the structural consumer queries by `q.deleted_at IS NULL` (`lib/assessment-question.sql` `select_assessment_questions`; `models/question.sql` `select_questions_used_in_other_courses`), so it never surfaces to students or in the instructor question/assessment listings; it is removed automatically on the next sync.

**Red↔green** (proves the resolution *and* that the bug was once real): a regression test asserting the resolved behavior is **GREEN** on master; toggling off the single resolving line in `apps/prairielearn/src/sync/course-db.ts` —
```ts
if (missingQids.size > 0) {
  errors.push(`The following questions do not exist in this course: ${formatValues(missingQids)}`);
}
```
— turns it **RED** (`expected null to not equal null`: `sync_errors` is null — the silent pre-rewrite behavior).

**Red-team (siblings):** deleting a question used by *no* assessment raises no error; delete-then-re-add recovers and re-links; a question shared by two assessments flags **both**.

### The resolving change
`git log -S "do not exist in this course"` → first introduced by **`1f2d0a15` "Syncing rewrite, part 2" (#1640, 2020-08-18)** — the sync-engine rewrite that added per-assessment error collection, ~7 months after this issue was filed.

### Suggested regression test (PL idiom)
Added to `apps/prairielearn/src/tests/sync/assessmentsSync.test.ts` to pin the resolved behavior so it cannot silently regress:

```ts
it('records an error when a referenced question is deleted, and recovers when the reference is removed', async () => {
  const courseData = util.getCourseData();
  const assessment = makeAssessment(courseData);
  assessment.zones?.push({ title: 'zone 1', questions: [{ id: util.QUESTION_ID, points: 5 }] });
  courseData.courseInstances[util.COURSE_INSTANCE_ID].assessments['newexam'] = assessment;

  // First sync: question exists, assessment references it -> clean sync with a link.
  const { courseDir } = await util.writeAndSyncCourseData(courseData);
  let syncedData = await getSyncedAssessmentData('newexam');
  assert.isNull(syncedData.assessment.sync_errors);
  const linkedQuestion = syncedData.assessment_questions.find((aq) => aq.question.qid === util.QUESTION_ID);
  assert.isOk(linkedQuestion);
  assert.isNull(linkedQuestion.deleted_at);

  // Delete the question from the course and re-sync -> per-assessment error.
  delete courseData.questions[util.QUESTION_ID];
  await util.overwriteAndSyncCourseData(courseData, courseDir);
  const erroredAssessment = await findSyncedAssessment('newexam');
  assert.isNotNull(erroredAssessment.sync_errors);
  assert.match(erroredAssessment.sync_errors, /The following questions do not exist in this course: "test"/);

  // Remove the dead reference -> error clears and the dangling link is soft-deleted.
  assessment.zones = [];
  await util.overwriteAndSyncCourseData(courseData, courseDir);
  syncedData = await getSyncedAssessmentData('newexam');
  assert.isNull(syncedData.assessment.sync_errors);
  const cleanedLink = syncedData.assessment_questions.find((aq) => aq.question.qid === util.QUESTION_ID);
  assert.isOk(cleanedLink);
  assert.isNotNull(cleanedLink.deleted_at);
});
```
Neighbors stay green: `assessmentsSync.test.ts` 169 passed (168 existing + this one); `courseDb.test.ts` + `questionsSync.test.ts` 52 passed.

**Environment:** reproduced on upstream `master` @ `e21c3f14383b2a05ac3f01abb1a45c478cee96c6`; sync layer (no browser); PrairieLearn dev stack.

### Suggestion
The **sync-correctness** report can be closed as resolved (with the regression test above to lock it in). If desired, keep #1987 open *only* for the acknowledged **enhancement** — a web-UI question delete that also removes its references from all assessments — which is a separate feature, not a sync bug.
