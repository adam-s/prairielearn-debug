### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#757`](https://github.com/PrairieLearn/PrairieLearn/issues/757) — *appears resolved on current master*

**Summary:** For Homework assessments, changing a question's points/maxPoints in course content and re-syncing now **does** update the max_points of an already-open student assessment instance the next time the student views it — the bug reported in 2018 no longer reproduces on current master.

**Affected area:** student → assessment instance page (Homework) → live points/maxPoints after a re-sync

**Steps to reproduce (and what now happens):**
1. Sync a course with a Homework assessment; as a student, open an instance (it snapshots `assessment_instances.max_points`).
2. As an instructor, raise a question's `maxPoints` in course content and re-sync (net DB effect: `assessment_questions.max_points` / `max_auto_points` increase).
3. As the student, view the instance page again.
4. **Now:** the instance's "Total points" and the per-question max update to the new values (in 2018: they did not).

**PrairieLearn URL (if applicable):** `/pl/course_instance/:id/assessment_instance/:id`

**Expected:** the live Homework instance reflects the re-synced points/maxPoints.

**Actual (current master):** it does — matches expected. Resolved.

---

### Why it's resolved (mechanism)

The student assessment-instance GET handler recomputes live Homework instances on every view:

`apps/prairielearn/src/pages/studentAssessmentInstance/studentAssessmentInstance.ts`
```ts
if (res.locals.assessment.type === 'Homework') {
  await ensureUpToDate(res.locals);   // -> updateAssessmentInstance(...)
}
```
`updateAssessmentInstance` (`apps/prairielearn/src/lib/assessment.ts`) recomputes the instance's
`max_points` from the current `assessment_questions` rows (BLOCK `update_assessment_instance_max_points`
in `apps/prairielearn/src/lib/assessment.sql`) and regrades. Since this runs on every Homework
instance page view, re-synced points/maxPoints are picked up automatically.

### Proof (empirical, both directions)

A regression test (`apps/prairielearn/src/tests/homeworkLiveMaxPointsUpdate.test.ts`, see the linked
fork PR) drives the real server:

- **Passes on current master:** open a HW instance (`max_points` 112), raise question #1's
  `max_points`/`max_auto_points` by 10 (the net effect of a re-sync) → instance `max_points` becomes
  122 after the next GET; decreasing it back → 112.
- **Fails when the resolving call is disabled** (`if (false && ...Homework)`): the same test fails with
  `expected 112 to equal 122` — the live instance keeps the OLD max, i.e. the exact 2018 symptom. This
  pins `ensureUpToDate`-on-GET as the resolving code.

Rendered before/after (student view): "Total points: 0/68" → "0/78" and a question's "/5" → "/15".

### Sibling behavior (intentional, verified)
- **Exams** are not updated live on view (the GET gate is `type === 'Homework'`) — an exam's max is fixed at start.
- **Decreases** propagate too (the SQL uses `IS DISTINCT FROM`, not `>`).
- **Closed/submitted instances** are not retroactively changed (`updateAssessmentInstance` returns early when not open).

**Suggested action:** close #757 as resolved. (A fork PR adds the regression test above so the
behavior stays locked in.)

**Environment:** reproduced on upstream master @ e21c3f14 · persona: student (+ instructor for re-sync) · Chromium.
