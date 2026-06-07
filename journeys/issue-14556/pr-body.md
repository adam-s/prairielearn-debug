# Description

**What this fixes:** A publicly shared assessment (`shareSourcePublicly: true`) that imports a question from *another* course is now rejected at sync time unless that imported question is itself publicly shared — closing a gap that let such assessments sync cleanly and then 404 for public viewers.

**Upstream issue:** [`PrairieLearn/PrairieLearn#14556`](https://github.com/PrairieLearn/PrairieLearn/issues/14556)

**Root cause:** Sync validates that a public assessment's questions are public only for **same-course** questions — `checkInvalidSharedAssessments` (`apps/prairielearn/src/sync/course-db.ts:1963`) filters to `qid in courseData.questions`, which never contains cross-course `@` references. The DB-side validator that *does* see imports, `validateAssessmentSharedQuestions` (`apps/prairielearn/src/sync/fromDisk/assessments.ts:724`), only checked that an `@` question is **reachable** (shared via a sharing set OR public), not that it is **public**. So a question shared to the consuming course via a sharing set passed, even though the public question page (`publicQuestionPreview.ts:28`) requires `share_publicly OR share_source_publicly` — hence the 404.

**The change (before → after):**

```ts
// validateAssessmentSharedQuestions(), apps/prairielearn/src/sync/fromDisk/assessments.ts
// get_imported_questions now also selects q.share_publicly, q.share_source_publicly.

// before — imported questions were only checked for existence/reachability:
const missingQids = new Set([...importedQids].filter((qid) => !(qid in questionIds)));
if (config.checkSharingOnSync) {
  for (const [tid, qids] of assessmentImportedQids.entries()) {
    const assessmentMissingQids = qids.filter((qid) => missingQids.has(qid));
    if (assessmentMissingQids.length > 0) {
      infofile.addError(assessments[tid], `... does not exist within that course: ...`);
    }
    // (no publicness check for cross-course imports)
  }
}

// after — a public assessment's imports must themselves be public:
const publicImportedQids = new Set<string>();
for (const row of importedQuestions) {
  // ...
  if (row.share_publicly || row.share_source_publicly) publicImportedQids.add(fullQid);
}
// ...same missing-QID error as before, then:
if (assessments[tid].data?.shareSourcePublicly) {
  const nonPublicImportedQids = qids.filter(
    (qid) => !missingQids.has(qid) && !publicImportedQids.has(qid),
  );
  if (nonPublicImportedQids.length > 0) {
    infofile.addError(
      assessments[tid],
      'Assessment is publicly shared but contains questions which are not publicly shared',
    );
  }
}
```

**Why this is correct:**
- "Public" is defined here exactly as the runtime public-question access check defines it — `share_publicly OR share_source_publicly` (`publicQuestionPreview.ts:28`) — so an assessment that passes sync is precisely one whose imported questions a public viewer can actually open. No more silent 404.
- It reuses the **same error message** the same-course check already emits, so the rule reads identically to a user whether the offending question is local or imported.
- It is gated by `config.checkSharingOnSync` and only fires for `shareSourcePublicly` assessments, mirroring the surrounding validations.

**Regression check (blast radius):**
- **Changed symbol(s):** `get_imported_questions` (SQL) — single caller `validateAssessmentSharedQuestions` (`assessments.ts:784`); result is parsed only by the Zod schema in that call, which I extended with the two booleans. `validateAssessmentSharedQuestions` itself — single non-test caller `syncFromDisk.ts:181`; its return type is unchanged (only added `infofile.addError` side-effects), so its consumer `preValidateAssessmentPreferences` is unaffected.
- **Unchanged behavior:** non-public assessments importing sharing-set-only questions still sync; public assessments importing publicly shared questions still sync; same-course publicness is still enforced by `checkInvalidSharedAssessments`. All covered by existing `questionSharing.test.ts` / `assessmentsSync.test.ts` (green).
- **Not touched:** `course-db.ts::checkInvalidSharedAssessments` — it correctly handles same-course questions and cannot see cross-course imports; leaving it as-is avoids encoding the same fact twice (the cross-course case has no `courseData.questions` entry to inspect).
- **Red-team (siblings in the same class):** public + public import → ok; non-public + sharing-set import → ok; public + same-course non-public → still errors via the existing path (no double error); public + missing import → only the existing "does not exist" error fires; `shareSourcePublicly`-only question → accepted. None re-create the failure.

**Alternatives considered:**
- *Validate in `checkInvalidSharedAssessments` (the same-course check).* Rejected: that runs purely over the in-memory `courseData` of the course being synced and has no access to another course's `share_publicly` state; the cross-course check genuinely needs the DB query that `validateAssessmentSharedQuestions` already performs.
- *Return public-ness from `get_imported_questions` as a single derived flag.* Rejected as less transparent; selecting the two existing columns keeps the SQL plan unchanged (projection only) and the predicate explicit at the call site.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** With sharing validation on, sync a consuming course whose `shareSourcePublicly: true` assessment imports `@sharing-course/<q>` where `<q>` is shared to the consuming course via a sharing set only. On `master` the sync completes with `assessment.sync_errors == null`.

**Regression test added:** `apps/prairielearn/src/tests/questionSharing.test.ts` — new describe "Test publicly sharing an assessment that imports questions from another course" (3 cases). The failing case ("Fail to sync a public assessment importing a question shared only via a sharing set") is **red on `master`** (`expected null to not equal null`) and **green with this change**; the two sibling cases (public import of a publicly shared question; non-public assessment importing the sharing-set-only question) pass on both.

Empirical before/after captured via the harness (no rendered surface changes, so trace/test output is the proof, not screenshots):
- Before: `questionSharing.test.ts` → 1 failed / 57 passed.
- After: `questionSharing.test.ts` → 58 passed.

**Neighbors:** `sync/assessmentsSync.test.ts` (168) and `sync/courseDb.test.ts` (8) pass with the change.

**Query performance:** `get_imported_questions` change is projection-only (two columns from the `questions` rows already scanned/joined). `EXPLAIN` shows the plan is structurally unchanged — branch 1 already seq-scans `questions`; branch 2 still uses `questions_course_id_publicly_shared_idx`, whose predicate already includes both columns. No new scan, no lost index, no N+1.

**Out of scope / follow-up:** the issue's second paragraph notes the course-instance/question copy path (`editors.ts:861-875`) assumes a shared assessment's questions are same-course. That is a separate symptom; rejecting these assessments at sync (this PR) stops the invalid state from being created. Hardening the copy path is left as a follow-up rather than bundled here.
