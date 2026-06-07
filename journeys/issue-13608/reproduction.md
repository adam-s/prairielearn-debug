# issue-13608 — Issues page breaks for some issues associated with deleted assessments

Upstream: [PrairieLearn/PrairieLearn#13608](https://github.com/PrairieLearn/PrairieLearn/issues/13608) (OPEN, HIGH)
Double-up: open draft PR #14261 targets this (solve BLIND first).

## Problem
The instructor **Issues** page (course-level or course-instance-level) returns a 500 / crashes
with a `ZodError` for any issue whose associated assessment has been deleted **and** whose
assessment set no longer resolves (label/color come back NULL):

```
ZodError: [
  { code:"invalid_type", expected:"string", received:"null", path:[0,"assessment","label"] },
  { code:"invalid_type", expected:"string", received:"null", path:[0,"assessment","color"] }
]
```

## Reproduce steps (from the issue)
1. In the test course, change an assessment's `set` to something not in `infoCourse.json`
   (e.g. `hw1-automaticTestSuite` -> `set: "Homework2"`). Sync creates an *implicit* set "Homework2".
2. Open the assessment as a student and report an issue (issue row gets `assessment_id`).
3. Delete the assessment (soft-delete: `deleted_at = now()`).
4. Open the course **Issues** page.

## Expected vs actual
- **Expected:** page renders; the issue for the deleted assessment is shown (maintainers want
  "Unknown assessment" shown, NOT the row excluded -- and the assessment links hidden, since the
  assessment no longer exists / links would 404).
- **Actual:** whole Issues page 500s with the ZodError above -- every other issue is hidden too,
  because one bad row breaks the whole-list parse.

## Root-cause hypothesis
`apps/prairielearn/src/pages/instructorIssues/instructorIssues.sql` (BLOCK `select_issues`)
builds the `assessment` JSONB whenever the **issue's FK** `i.assessment_id IS NOT NULL`:

```sql
CASE WHEN i.assessment_id IS NOT NULL THEN JSONB_BUILD_OBJECT(
  'label', aset.abbreviation || a.number,   -- NULL if aset is NULL
  'assessment_id', a.id,
  'color', aset.color                        -- NULL if aset is NULL
) END AS assessment
```

`issues.assessment_id` is `ON DELETE SET NULL`, but **soft-delete only sets `deleted_at`** --
the FK still points at the deleted assessment, so the CASE fires. Meanwhile the assessment's
`assessment_set_id` FK is also `ON DELETE SET NULL`: when the assessment is deleted, the
now-**unused implicit set "Homework2"** is removed by the next sync (`assessmentSets.ts`
`deleteUnused`), nulling the assessment's `assessment_set_id`. So the
`LEFT JOIN assessment_sets aset` yields NULL -> `aset.abbreviation || a.number` = NULL `label`,
`aset.color` = NULL `color`.

The Zod row schema in `instructorIssues.html.tsx` declares these **non-nullable**:

```ts
assessment: z.object({
  label: z.string(),                          // <-- gets null
  assessment_id: IdSchema,
  color: AssessmentSetSchema.shape.color      // z.string() <-- gets null
}).nullable(),
```

`queryRows(sql.select_issues, ..., IssueRowSchema)` parses the **whole array** -> one bad row
throws ZodError -> the route's async handler rejects -> 500. The entire page is unusable.

### Why it needs BOTH delete + missing set
A soft-deleted assessment whose set still resolves would yield a valid (non-null) label/color --
no crash. A live assessment with a bad set: sync keeps the implicit set while the assessment
exists, so label/color are non-null. The crash needs the assessment gone AND its set gone (the
orphan-set cleanup that delete triggers).

## Ring-0 suspect files
- **`apps/prairielearn/src/pages/instructorIssues/instructorIssues.sql`** -- BLOCK `select_issues`,
  the `assessment` JSONB CASE (the source of the NULLs; primary).
- **`apps/prairielearn/src/pages/instructorIssues/instructorIssues.html.tsx`** -- `IssueRowSchema.assessment`
  (the non-nullable schema that throws) + `IssueRow` render (links to hide).

## Injection layer
- SQL -> row schema (Zod) -> route render. Ring 0 = the `select_issues` query result + the Zod parse
  in `instructorIssues.tsx` (`queryRows`). Reproduce at the **route layer** (helperServer +
  fetch the Issues URL -> 500), matching the existing `issues.test.ts` idiom.

## Fix direction (per maintainer consensus in the issue thread)
Do **not** exclude the row. Show "Unknown assessment": detect a deleted/unresolved assessment
and render a neutral badge with the assessment links hidden -- mirroring the existing
"No student data access" treatment that already hides links. Smallest sufficient: make the query +
schema tolerate the missing set, and have the render hide the assessment links / show a fallback
label when the assessment is no longer resolvable.
