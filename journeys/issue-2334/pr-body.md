# Description

**What this fixes:** The instructor Access tab now shows each access rule's `showClosedAssessment` and `showClosedAssessmentScore` settings, so staff can see them without opening `infoAssessment.json`.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-2334/evidence-assets/before-access-table.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-2334/evidence-assets/after-access-table.jpg) |
| *Access table ends at PrairieTest — the rule with `showClosedAssessment: false` shows no sign of the setting.* | *Two new columns after Active — the configured rule reads `Show closed assessment: False`; default rules read `True`.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#2334`](https://github.com/PrairieLearn/PrairieLearn/issues/2334)

**Root cause:** The legacy access-rules table renders a cell per shown field but never emits one for `show_closed_assessment` / `show_closed_assessment_score`, even though both are already on every row. `apps/prairielearn/src/pages/instructorAssessmentAccess/instructorAssessmentAccess.html.tsx` (`InstructorAssessmentAccess`); the page's query (`-- BLOCK assessment_access_rules`) does `SELECT TO_JSONB(aar) AS rule`, so both columns (`boolean not null default true`) are present on `access_rule.rule`.

**The change (before → after):**

```tsx
// thead — before: Active is the last boolean column
<th>Active</th>
// after:
<th>Active</th>
<th>Show closed assessment</th>
<th>Show closed assessment score</th>

// tbody — before:
<td>${access_rule.rule.active ? 'True' : 'False'}</td>
// after:
<td>${access_rule.rule.active ? 'True' : 'False'}</td>
<td>${access_rule.rule.show_closed_assessment ? 'True' : 'False'}</td>
<td>${access_rule.rule.show_closed_assessment_score ? 'True' : 'False'}</td>
```

**Why this is correct:**
- The flags are non-null booleans on the same `rule` object the table already iterates — no new query, and they can't be null.
- Rendered as `True`/`False` exactly like the sibling `Active` column, so the table stays consistent and every rule (including those left at the default `true`) shows its real value.

**Regression check (blast radius):**
- **Changed symbol:** the `InstructorAssessmentAccess` table markup. Its only caller is the page controller `instructorAssessmentAccess.ts` (line 188), which already passes the full access-rule rows — unaffected.
- **Unchanged behavior:** the modern `enhanced-access-control` React UI (`InstructorAssessmentAccessNew`) is a separate code path and is not touched; its e2e (`accessControl.spec.ts`, which enables that flag) is unaffected. Covered neighbors `activeAccessRestriction.test.ts` (47) and `accessControlSave.test.ts` (7) stay green.
- **Not touched:** `LegacyAccessRuleCard.tsx` (the only other "access rules" surface) renders a banner, not per-rule fields, so it has no analogous omission.
- **Red-team (siblings in the same class):** rule that omits the setting → `True` (default); multiple rules → each row reads its own field; `showClosedAssessmentScore` → `False` for the rule that sets it; the optional comment column prepends a cell to head and body together, so columns stay aligned.

**Alternatives considered:**
- Show the flag only when non-default (i.e. only `False`) — rejected: the sibling `Active` column always renders True/False, and showing it for every rule is consistent and unambiguous.
- Fix it only in the new React UI — rejected: that path is feature-flagged off by default, so most courses would still not see the setting; the bug is in the legacy table users actually get.

**Query performance:** No query changed — the page already selects the whole access-rule row (`SELECT TO_JSONB(aar)`); this is a projection-only (render) change with no plan impact.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** Open the Access tab of an assessment whose `allowAccess` sets `showClosedAssessment: false` (e.g. testCourse `exam11-activeAccessRestriction`); the access-rules table has no column for it. The added test fails on the base branch with `expected [ 'Mode', 'UIDs', 'Start date', …(6) ] to include 'Show closed assessment'`.

**Regression test added:** `apps/prairielearn/src/tests/instructorAssessmentAccess.test.ts` — renders the Access page for `exam11-activeAccessRestriction` and asserts the table has the `Show closed assessment` / `Show closed assessment score` columns and that the configured rule renders `False` while default rules render `True`. Fails on the base branch, passes with this change. Run it: `pnpm test apps/prairielearn/src/tests/instructorAssessmentAccess.test.ts`.

**Neighbors:** `activeAccessRestriction.test.ts` (47) and `accessControlSave.test.ts` (7) pass.

**Manual verification:** As instructor, open `/pl/course_instance/:id/instructor/assessment/:id/access` for the assessment above — see the before/after screenshots.
