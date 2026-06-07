# Fix summary — issue-2334: showClosedAssessment missing on instructor Access page

Upstream: https://github.com/PrairieLearn/PrairieLearn/issues/2334 (open, no PR; mwest1066, 2020-04-01)

## Problem (plain language)
On an assessment's instructor **Access** tab, the table of access rules lists Mode, UIDs,
Start date, End date, Active, Credit, Time limit, Password, and PrairieTest — but it has
**no column for `showClosedAssessment`** (the rule that hides a closed exam's contents from
students), nor for the related `showClosedAssessmentScore`. So when staff configure either
flag, the Access page shows no sign of it; they have to open the raw `infoAssessment.json`.

## Root cause
Pure rendering omission in the legacy access-rules table.
`apps/prairielearn/src/pages/instructorAssessmentAccess/instructorAssessmentAccess.html.tsx`,
function `InstructorAssessmentAccess`: the `<thead>`/`<tbody>` emit a cell for each shown
field but never for `show_closed_assessment` / `show_closed_assessment_score`. The data is
already present — the page's query does `SELECT TO_JSONB(aar) AS rule` (`-- BLOCK
assessment_access_rules`), so every row carries both columns (both are
`boolean not null default true`, and `AssessmentAccessRuleSchema` types them as non-null).

This is the legacy/default render path. A newer React UI (`InstructorAssessmentAccessNew`)
exists but is gated behind the `enhanced-access-control` feature flag + `modern_access_control`;
the legacy table is what courses see by default, and it is where the bug lives.

## The change
Add two columns to the legacy table, mirroring the adjacent boolean `Active` column exactly
(single source of truth = the rule's own boolean):

```tsx
// thead — after <th>Active</th>
<th>Show closed assessment</th>
<th>Show closed assessment score</th>

// tbody — after the Active cell
<td>${access_rule.rule.show_closed_assessment ? 'True' : 'False'}</td>
<td>${access_rule.rule.show_closed_assessment_score ? 'True' : 'False'}</td>
```

4-line diff, one file. No SQL change (data already selected). No new imports.

## Why correct
- The flags are non-null booleans on the same `rule` object the table already iterates, so
  reading them needs no new query and can't be null.
- Rendered as `True`/`False` identically to the sibling `Active` column, so the page stays
  consistent and every rule (including those at the default `true`) shows its real value.

## Evidence (empirical before/after)
- **Before** (`/tmp/prairielearn-debug/issue-2334/screenshots/01-access-table.jpg`): exampleCourse
  `exam/activeAccessRestriction` Access table — columns end at PrairieTest; the rule that sets
  `showClosedAssessment:false` gives no visible indication. Scenario log: `"Show closed
  assessment" header present: false`.
- **After** (`/tmp/prairielearn-debug/issue-2334/screenshots-after-fix/01-access-table.jpg`): two new
  columns after Active; the configured rule shows `Show closed assessment: False`,
  `score: True`; default rules show `True`/`True`. Scenario log: `present: true`; scenario passes.

## Dual test
- **Regression (their idiom):** `apps/prairielearn/src/tests/instructorAssessmentAccess.test.ts`
  (helperServer + fetchCheerio against testCourse `exam11-activeAccessRestriction`, which sets
  both flags false). **RED on base** (`expected [ 'Mode','UIDs','Start date', …(6) ] to include
  'Show closed assessment'`) → **GREEN with fix**.
- **Neighbors (green):** `activeAccessRestriction.test.ts` 47/47, `accessControlSave.test.ts` 7/7.
  The e2e `accessControl.spec.ts` covers only the new React UI (it calls
  `features.enable('enhanced-access-control')`), which this diff does not touch.

## Red-team (siblings in the same class) — all hold
- Rule that omits the setting → defaults to `true` → renders `True` (rows 1 & 3 in the after shot).
- Multiple rules → each row reads its own field independently (3 rows, correct per-row values).
- `showClosedAssessmentScore` → added alongside; renders `False` for the rule that sets it.
- Comment column (`showComments`) prepends a `<th>`/`<td>` to both head and body together, so
  the inserted columns stay aligned whether or not comments show.
- Blast radius: `InstructorAssessmentAccess` has exactly one caller (its own `.ts` controller,
  line 188). The only other "access rules" surface, `LegacyAccessRuleCard.tsx`, is just a banner
  and renders no per-rule fields — not a sibling that omits the flag.

## Query perf
No query changed (projection already selects the whole row). No plan impact.

OUTCOME: FIXED + fork PR.
