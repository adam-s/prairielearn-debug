# Allow a zone with no questions

> Fixes upstream **PrairieLearn/PrairieLearn#5919** — https://github.com/PrairieLearn/PrairieLearn/issues/5919
> Proposed on a fork (this PR is fork-internal and is **not** opened against the upstream repository).

## What & why

Instructors want to draft an assessment section-by-section: lay out the zones first, add questions later. Today PrairieLearn rejects a zone with no questions at sync time with either `REQUIRED should have required property 'questions'` (omitted key) or `MINITEMS should NOT have fewer than 1 items` (`questions: []`).

The assessment schema is the single Zod source `apps/prairielearn/src/schemas/infoAssessment.ts`. The `questions` array was `.min(1)` and (implicitly) required. The sibling `zones` array is already `optional().default([])`; this PR applies the **same idiom** to `questions`, which removes **both** constraints at once.

## Before / after (instructor Assessments list)

A `Homework` assessment whose first zone is `{ "title": "...", "questions": [] }`, viewed on the instructor course-instance Assessments list.

**Before** — sync rejects the empty zone, so the assessment row carries `sync_errors` and shows a red "Sync Errors" indicator (the title can't even be parsed). The popover is the exact `minItems` error:

![before-sync-error-banner.jpg](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-5919/evidence-assets/before-sync-error-banner.jpg)

**After** — the same assessment syncs cleanly: no error indicator, the title renders, and both zones (the empty one and the one with a question) persist:

![after-clean-sync.jpg](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-5919/evidence-assets/after-clean-sync.jpg)

## The change

```diff
   questions: z
     .array(ZoneQuestionBlockJsonSchema)
-    .min(1)
-    .describe('Array of questions in the zone.'),
+    .describe('Array of questions in the zone.')
+    .optional()
+    .default([]),
```

- `.optional()` removes `required: ["questions"]` → fixes the omitted-key error.
- removing `.min(1)` removes `minItems: 1` → fixes the empty-list error.
- `.default([])` keeps the **parsed/output** type `questions: ZoneQuestionBlockJson[]` so all sync-time consumers still receive an array (never `undefined`).

The generated `apps/prairielearn/src/schemas/schemas/infoAssessment.json` is regenerated to match (`make update-jsonschema`): `questions` loses `minItems`, gains `default: []`, and `ZoneAssessmentJsonSchema` loses its `required` key. The CI gate `make check-jsonschema` passes (the regenerated JSON is byte-exact).

## Why it's correct

Mirrors the already-shipping `zones` sibling idiom; `.default([])` guarantees consumers always see an array after parse.

- **Sync DB insertion** (`sprocs/sync_assessments.sql`): the zone row is inserted unconditionally; the per-zone alternative-pool loop (`jsonb_array_elements(... 'alternativePools'->zone_index)`) yields zero rows for an empty zone, so no alternative-group / assessment-question rows are created. `zone_index` increments per zone, so zone↔pool index alignment is preserved (both arrays are built by the same `assessment.zones.map(...)` in `sync/fromDisk/assessments.ts`). An empty zone is a valid `zones` row with no children. *(Verified empirically: after the fix the empty zone persists as a real `zones` row alongside a normal zone — both zone titles present in the DB, the assessment's `sync_errors` is null.)*
- **Validation** (`sync/course-db.ts`): every zone/question traversal is `.forEach/.some/.reduce/.flatMap` over the (defaulted) array — no-ops for an empty zone. A bare empty zone (just a title) produces **zero errors and zero warnings**.
- **Instance creation / points / lockpoints** (`lib/assessment.sql`): all driven by rows in `assessment_questions`; an empty zone contributes none, so it is a no-op.

## Blast radius (callers traced)

Making `questions` optional changes the **input** type. Production consumers that read the raw/input-typed `zone.questions` now guard with the same defensive `?? []` the surrounding code already uses for `zones`:

- `lib/infoAssessment-edits.ts` (×2), `trpc/assessment/assessment-settings.ts`, `lib/group-config.ts`, `lib/editors.ts` (shared-course copy path).

Existing **tests** that index a known-non-empty zone's questions (`zone.questions[0]`) use the non-null assertion `!` they already use for the optional `zones` field (`zones![0]` / `zones?.[0]`) — `group-config.test.ts`, `dataTransform.test.ts`, `instructorAssessmentTypeChange.test.ts`, `assessmentsSync.test.ts`. This preserves each test's intent (those zones do have questions) without weakening any assertion. The full app typechecks clean (`tsgo --build` on `apps/prairielearn`, 0 errors).

Deliberately **unchanged** (verified safe):
- The assessment-editor utils use `ZoneAssessmentForm`, which redefines `questions` as a required array independent of the schema (`pages/instructorAssessmentQuestions/types.ts`).
- All parsed/output-type consumers (`sync/`, `templateQuestions.ts`, `dataTransform.ts`) get an array via `.default([])`.

## Note on rendering (scope)

This PR makes an empty zone **sync and persist**. The instructor Questions tab and the student assessment page build their lists from `assessment_questions` / `instance_questions` (joined up to zones), so an empty zone is **not displayed** in those question lists (no error — just nothing to list). Surfacing empty zones in the editor/list is a separate, larger change; this PR scopes to the requested sync acceptance.

## Tests

`apps/prairielearn/src/tests/sync/assessmentsSync.test.ts` (modeled on the existing "adds a new zone" test):

- **`syncs a zone with an empty questions list`** — empty zone + a normal zone; asserts no `sync_errors`, both zones persist, only the non-empty zone produces an alternative group + assessment question.
- **`syncs a zone that omits the questions property entirely`** — title-only zone; asserts no `sync_errors`, the zone persists with zero questions.

Verified in a live container (Postgres/Redis up, PL's own vitest):

- **Red on base**: both new tests fail on `master` with exactly the issue's errors — `expected 'MINITEMS must NOT have fewer than 1 items' to equal null` and `expected 'REQUIRED must have required property 'questions'' to equal null`.
- **Green with the fix**: both pass.
- **No regressions**: the full `assessmentsSync.test.ts` suite is green (170/170), as are the touched neighbors `group-config.test.ts` (34), `dataTransform.test.ts` (35), `infoAssessment-edits.test.ts` (7), and `instructorAssessmentTypeChange.test.ts` (13).

## Query performance

No SQL query or DB schema was changed (the sproc and selection queries are untouched) — this is a Zod/JSON-schema validation change only. Performance audit N/A.

## Docs

`docs/assessment/configuration.md`: the zone `questions` row changes from "(Required; no default)" to "(Optional; default: empty)". The generated schema reference page updates automatically from the regenerated JSON schema.
