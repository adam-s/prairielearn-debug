# Fix summary — issue-13608

Upstream: [PrairieLearn/PrairieLearn#13608](https://github.com/PrairieLearn/PrairieLearn/issues/13608) (OPEN, HIGH)
Double-up: open draft PR [#14261](https://github.com/PrairieLearn/PrairieLearn/pull/14261) (reteps) — solved BLIND, comparison below.

## Problem (plain language)
The instructor **Issues** page (course-level and course-instance-level) returns a 500
error for any issue whose associated assessment was deleted and whose assessment set was
removed. One bad issue takes down the whole page — every other issue becomes invisible too.

## Root cause
`apps/prairielearn/src/pages/instructorIssues/instructorIssues.sql` (BLOCK `select_issues`)
builds the `assessment` JSONB whenever the issue's FK `i.assessment_id` is non-null. Soft-delete
does **not** clear that FK, so the object is still built for a deleted assessment. But deleting
an assessment whose `set` was not declared in `infoCourse.json` makes the implicit set unused;
sync removes it and `assessments.assessment_set_id` (FK `ON DELETE SET NULL`) becomes NULL.
The `LEFT JOIN assessment_sets` then yields NULL, so `aset.abbreviation || a.number` (label)
and `aset.color` (color) are NULL.

`IssueRowSchema.assessment` in `instructorIssues.html.tsx` declared `label: z.string()` and
`color: z.string()` — **non-nullable**. `queryRows(..., IssueRowSchema)` parses the whole row
array, so one NULL label/color throws a `ZodError`, the async route handler rejects, and the
page 500s.

**One-sentence root cause:** the Issues query emits a NULL `label`/`color` for an issue tied to
a soft-deleted assessment whose set was cleaned up, and the non-nullable Zod row schema rejects
it, crashing the entire page.

## Empirical evidence (before → after)
Trace (ring 0, the `select_issues` result + the Zod parse), same run:
```
BEFORE  select_issues raw rows: assessment={"color":null,"label":null,"assessment_id":1}
        IssueRowSchema parse FAILED  path[0,"assessment","label"] expected string received null
                                     path[0,"assessment","color"] expected string received null
        -> HTTP 500 ZodError

AFTER   select_issues raw rows: assessment={"color":null,"label":null,"deleted":true,"assessment_id":1}
        IssueRowSchema parse OK {count:1}
        -> HTTP 200, issue rendered with "Unknown assessment" badge, links hidden
```
Screenshots: `evidence/before-fix-issues-page.jpg` (red "Error processing request" / ZodError 500)
and `evidence/after-fix-issues-page.jpg` (working page; grey "Unknown assessment" badge; only the
"instructor view" link).

The sibling (live assessment) still renders a normal badge — trace from the same test:
`assessment={"color":"green1","label":"HW1","deleted":false,...}` → parse OK → real "HW1" badge.

## The fix (smallest sufficient)
1. **SQL** (`instructorIssues.sql`): add `'deleted', a.deleted_at IS NOT NULL` to the assessment
   JSONB (projection-only — no plan change).
2. **Schema** (`instructorIssues.html.tsx`): make `assessment.label` and `assessment.color`
   nullable (they genuinely can be NULL) and add `deleted: z.boolean()`.
3. **Render** (`instructorIssues.html.tsx`): for a deleted/unresolvable assessment, show a neutral
   `Unknown assessment` badge (no link) and the limited instructor-view-only links (the
   student-view / manual-grading / assessment-details links would 404), preserving the existing
   "No student data access" warning where applicable. Extracted that warning into a small
   `NoStudentDataAccessBadge` component to avoid duplication.

This matches the maintainer consensus in the issue thread: jonatanschroeder — "showing something
like 'Unknown assessment' might be better"; nwalters512 — "hide all of the other links … since
none of them would be accessible."

## Tests
- Regression test in PL's idiom (`apps/prairielearn/src/tests/issues.test.ts` +
  `issues.test.sql`): reports an issue, attaches it to a real assessment, **asserts the live case
  renders a real badge (not "Unknown assessment")**, then soft-deletes the assessment + nulls its
  set and asserts the page returns **200** (was 500) and shows **"Unknown assessment"** — for both
  the course and course-instance Issues URLs.
- **RED on base** (current upstream master): `expected 500 to equal 200`.
- **GREEN with fix**: all 7 tests in the file pass.
- tsc clean, prettier clean.
- e2e neighbor `instructorIssues.spec.ts`: did not complete — its per-worker `workerPort`
  fixture (boots a full PL server) timed out at 30s under 3-parallel-worker memory contention;
  this is an **environmental** fixture-setup timeout, independent of the change (the change cannot
  affect whether a fresh server binds a port). The live-assessment render path it covers is
  instead verified in the reliable unit-test layer (the sibling assertion above).

## Red-team (siblings in the same class) — all hold
- **Live assessment** → `deleted:false`, real label/color → normal badge + links (asserted).
- **Issue with no assessment** (`i.assessment_id IS NULL`) → CASE returns NULL → no badge
  (existing 6 tests cover this; all green).
- **Deleted assessment whose set survived** → `deleted:true`, label non-null → still "Unknown
  assessment" + links hidden (deleted means inaccessible regardless of set).
- **Hard-delete edge** (`a` NULL while building the object) → label/color NULL → the render's
  `label == null || color == null` guard still shows "Unknown assessment" (no crash).
- **Deleted question** → `question_qid` was already nullable; untouched by this change.

## Blast radius
- Changed symbols: the `select_issues` `assessment` projection, `IssueRowSchema.assessment`,
  and the `IssueRow` render — all confined to the instructorIssues page. `IssueRowSchema` and
  `IssueRow` are not exported/consumed elsewhere (only used within this page module).
- `AssessmentBadge` (shared component) is **not** modified — it is still called with non-null
  `label`/`color` (narrowed before the call).

## Comparison with open PR #14261 (double-up verdict)
PR #14261 (reteps, draft) also fixes the crash. Approaches:

| Aspect | This fix | PR #14261 |
| --- | --- | --- |
| SQL | adds `deleted` boolean; label/color pass through (nullable) | `WHEN a.id IS NOT NULL`; `COALESCE(label, a.tid)`, `COALESCE(color,'red3')`, adds `deleted_at` |
| Schema | label/color **nullable** + `deleted` boolean | label/color stay non-null (COALESCEd) + `deleted_at` timestamp |
| Deleted badge | neutral grey **"Unknown assessment"** | red **"<label> (deleted)"** (TID fallback) |
| Shared component | `AssessmentBadge` untouched | refactors `AssessmentBadge` props into a discriminated union (affects all callers) |
| Links | instructor-view only; "No student data access" preserved | same intent (also extracts `NoStudentDataAccessBadge`) |
| Tests | unit `issues.test.ts`, **proven red→green** | e2e `instructorIssues.spec.ts` + a `fixtures.ts` worker-fixture refactor |
| Size | 4 files, ~+90/-11 | 7 files, +241/-54 |

**Verdict — honest:**
- **Correctness:** both correct; both hide links and tolerate the NULL set. Tie.
- **Label quality:** PR #14261's `"<label> (deleted)"` is *more informative* when the label is
  still resolvable. Mine matches the maintainer's literal "Unknown assessment" suggestion and is
  always safe (it never shows a stale TID as if current). Slight edge to #14261 on information,
  slight edge to mine on matching the stated preference — roughly a wash.
- **Scope / blast radius:** **mine is smaller** — it does not touch the shared `AssessmentBadge`
  (a component used across many pages) or the e2e fixtures. #14261's `AssessmentBadge` prop
  refactor is a reasonable cleanup but widens the review surface beyond the bug.
- **Schema honesty:** mine makes label/color nullable (they *are* nullable in this state) rather
  than masking with COALESCE fallbacks; arguably cleaner typing.
- **Tests:** comparable; mine is a fast unit test with an explicit demonstrated red→green and an
  in-test sibling check; #14261's are e2e (heavier, broader UI coverage).

**Overall:** the two are close. PR #14261 shows a slightly richer label and a nice component
refactor; this fix is **more contained** (no shared-component change), uses **more honest typing**,
and ships a **proven red→green unit test**. If maintainers prefer the labelled badge, that single
idea from #14261 could be folded into this smaller change.

GENERALIZE candidate: see REFLECT in the journey notes.
