# Description

**What this fixes:** The instructor Issues page no longer crashes (HTTP 500 / `ZodError`) when an issue is associated with a deleted assessment whose assessment set was removed; the issue is shown with an "Unknown assessment" badge and the inaccessible assessment links hidden.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-13608/evidence-assets/before-fix-issues-page.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-13608/evidence-assets/after-fix-issues-page.jpg) |
| *The whole Issues page is replaced by a 500 "Error processing request" (ZodError: assessment.label / assessment.color expected string, received null) — every issue becomes unviewable.* | *The page renders; the affected issue is listed with a neutral "Unknown assessment" badge and only the "instructor view" link (the assessment-scoped links are hidden).* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#13608`](https://github.com/PrairieLearn/PrairieLearn/issues/13608)
closes #89

**Root cause:** In `apps/prairielearn/src/pages/instructorIssues/instructorIssues.sql` (BLOCK `select_issues`) the `assessment` JSONB is built whenever the issue's `assessment_id` FK is non-null. Soft-delete does not clear that FK, but deleting an assessment whose `set` was not in `infoCourse.json` makes the implicit set unused; sync removes it and `assessments.assessment_set_id` (FK `ON DELETE SET NULL`) becomes NULL. The `LEFT JOIN assessment_sets` then yields NULL, so `aset.abbreviation || a.number` (label) and `aset.color` (color) are NULL. `IssueRowSchema.assessment` in `instructorIssues.html.tsx` declared these as non-nullable `z.string()`, so `queryRows(..., IssueRowSchema)` parses the whole row array, throws a `ZodError`, and the route returns 500 — taking down every issue, not just the broken one.

**The change (before → after):**

```ts
// schema (instructorIssues.html.tsx) — before
assessment: z.object({ label: z.string(), assessment_id: IdSchema, color: AssessmentSetSchema.shape.color }).nullable(),
// after — label/color can legitimately be null for a deleted assessment; carry a deleted flag
assessment: z.object({
  label: z.string().nullable(),
  assessment_id: IdSchema,
  color: AssessmentSetSchema.shape.color.nullable(),
  deleted: z.boolean(),
}).nullable(),
```

```sql
-- query (instructorIssues.sql) — add a deleted flag (projection-only)
'color', aset.color,
'deleted', a.deleted_at IS NOT NULL
```

```tsx
// render (instructorIssues.html.tsx) — deleted/unresolvable assessment → neutral badge, links hidden
{issue.assessment && issue.course_instance_id &&
  (issue.assessment.deleted || issue.assessment.label == null || issue.assessment.color == null
    ? <span className="badge text-bg-secondary">Unknown assessment</span>
    : <AssessmentBadge courseInstanceId={issue.course_instance_id} hideLink={issue.hideAssessmentLink}
        assessment={{ assessment_id: issue.assessment.assessment_id, label: issue.assessment.label, color: issue.assessment.color }} />)}
```

For a deleted assessment the student-view / manual-grading / assessment-details links would all 404, so only the "instructor view" link is shown (by `variant_id` if the user has student data access, otherwise by `variant_seed`), preserving the existing "No student data access" warning. That warning markup was extracted into a small `NoStudentDataAccessBadge` component to avoid duplication.

**Why this is correct:**
- The NULL `label`/`color` are real states (a deleted assessment can have no set), so the schema should accept them rather than crash; one malformed row must not take down the whole list.
- A deleted assessment is no longer viewable, so its assessment-scoped links must be hidden — matching the maintainer guidance in the issue thread ("Unknown assessment" + hide the inaccessible links).

**Regression check (blast radius):**
- **Changed symbols:** the `select_issues` `assessment` projection, `IssueRowSchema.assessment`, and the `IssueRow` render — all confined to the instructorIssues page. `IssueRowSchema`/`IssueRow` are not consumed outside this module.
- **`AssessmentBadge` (shared component) is unchanged** — it is still called only with non-null `label`/`color` (narrowed before the call), so no other page is affected.
- **SQL performance:** the only query change is adding `a.deleted_at IS NOT NULL` to the SELECT list — a **projection-only** change on an already-joined row. No new WHERE/JOIN/ORDER/GROUP, no new table, no plan change (same index usage, same cost).
- **Red-team (siblings in the same class), all verified:**
  - Live assessment → real badge + full links (asserted in the regression test).
  - Issue with no assessment (`assessment_id` NULL) → no badge (existing tests cover this).
  - Deleted assessment whose set survived → still "Unknown assessment" + links hidden (deleted ⇒ inaccessible regardless of set).
  - Hard-delete edge (object built but joined row absent) → the `label == null || color == null` guard still yields "Unknown assessment" (no crash).
  - Deleted question → `question_qid` was already nullable; untouched.

**Alternatives considered:**
- *Exclude deleted-assessment issues from the list* (the issue's first suggestion) — rejected by maintainers: the issue may be an unaddressed question bug worth seeing.
- *Keep label non-null via `COALESCE(label, tid)` / `COALESCE(color,'red3')` and show "`<label>` (deleted)"* — this is the approach in the open draft PR #14261 (see comparison below). It shows a richer label but keeps the schema masking a genuinely-null value and (in that PR) also refactors the shared `AssessmentBadge`. This PR keeps the change smaller and the typing honest; the labelled-badge idea could be folded in if preferred.

# Comparison with open PR #14261

A draft upstream PR, [`PrairieLearn/PrairieLearn#14261`](https://github.com/PrairieLearn/PrairieLearn/pull/14261) ("Show deleted assessment label on issues page", by @reteps), also fixes this. It was solved here **blind** (without reading that PR) and then compared.

| Aspect | This PR | #14261 |
| --- | --- | --- |
| SQL | adds `deleted` boolean; label/color pass through (nullable) | `WHEN a.id IS NOT NULL`; `COALESCE(label, a.tid)`, `COALESCE(color, 'red3')`, adds `deleted_at` |
| Schema | label/color **nullable** + `deleted` boolean | label/color stay non-null (COALESCEd) + `deleted_at` |
| Deleted badge | neutral grey **"Unknown assessment"** | red **"`<label>` (deleted)"** (TID fallback) |
| Shared component | `AssessmentBadge` **untouched** | refactors `AssessmentBadge` props into a discriminated union (touches all callers) |
| Links hidden | yes (instructor-view only) | yes (also extracts a `NoStudentDataAccessBadge`) |
| Tests | unit `issues.test.ts`, demonstrated red→green | e2e `instructorIssues.spec.ts` + `fixtures.ts` worker-fixture refactor |
| Size | 4 files, ~+90/−11 | 7 files, +241/−54 |

**Verdict (honest):** Both are correct and both hide the inaccessible links. #14261 shows a *more informative* label when the assessment label is still resolvable (`"E1 (deleted)"`), and its `AssessmentBadge` typing cleanup is reasonable. This PR is **more contained** — it does not modify the shared `AssessmentBadge` or the e2e fixtures, keeps the typing honest (label/color really can be null), and ships a fast unit test with an explicit red→green plus an in-test live-assessment sibling check. The label text here ("Unknown assessment") matches the maintainer's literal suggestion in the issue. If maintainers prefer the labelled badge from #14261, that single idea folds cleanly into this smaller change.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via a PrairieLearn debug harness; reviewed by the author.

# Testing

**Reproduction (before the fix):** With an issue tied to a soft-deleted assessment whose `assessment_set_id` is NULL, `GET /pl/course/:id/course_admin/issues` returns HTTP 500 with `ZodError` at `assessment.label` / `assessment.color` (expected string, received null). Confirmed via a route-level test and a browser run (before screenshot above).

**Regression test added:** `apps/prairielearn/src/tests/issues.test.ts` (+ `issues.test.sql`) — reports an issue, attaches it to a real assessment and confirms it renders a normal badge, then soft-deletes that assessment and nulls its set and asserts the Issues page returns **200** and shows **"Unknown assessment"** (for both the course and course-instance URLs). Fails on the base branch (`expected 500 to equal 200`), passes with this change.

**Neighbors:** the other tests in `issues.test.ts` (report / close / close-matching, course and course-instance) stay green.

**Manual verification:** as an instructor, open the course Issues page with such an issue present — it renders with an "Unknown assessment" badge and only the "instructor view" link (after screenshot above).
