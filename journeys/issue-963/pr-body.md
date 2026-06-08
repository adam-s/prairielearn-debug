# Description

**What this fixes:** Adds a sync-time warning when an assessment's `allowAccess` date range falls outside its course instance's access window — the enhancement requested in upstream #963 ("Warn on sync?").

Before/after on the instructor **Assessments** page (exampleCourse `SectionA`, demo assessment HW999 whose access ends `2500` while the course instance access ends `2400`):

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-963/evidence-assets/01-before-assessments-no-warning.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-963/evidence-assets/01-after-assessments-with-warning.jpg) |
| *No signal: the out-of-range assessment syncs clean — the instructor never learns its access dates can't take effect.* | *A sync warning (⚠) now appears on the assessment row.* |

The warning text, in the row's "Sync Warnings" popover:

![warning popover](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-963/evidence-assets/03-after-warning-popover-text.jpg)

> Assessment access rule date range is outside the course instance access date range. Students will be unable to access the assessment outside the course instance dates.

**Upstream issue:** [`PrairieLearn/PrairieLearn#963`](https://github.com/PrairieLearn/PrairieLearn/issues/963)
closes #148

**Root cause / gap:** `validateAssessment` in `apps/prairielearn/src/sync/course-db.ts` validates an assessment's `allowAccess` rules in isolation (date order, examUuid/mode, credit) but never compares them against the *course instance's* access window. Since a student can only reach an assessment while the course instance is itself accessible, an assessment range that exceeds the course instance range is dead configuration — and nothing surfaced it.

**The change (before → after):**

```ts
// before — validateAssessment checked allowAccess rules in isolation; the
// course instance's own access window was never passed in or compared.
function validateAssessment({ assessment, /* ... */ courseInstanceExpired }) {
  // ...checks date order, examUuid/mode, credit — but nothing cross-checks
  //    the assessment range against the course instance range.
}

// after — loadFullCourse computes the course instance's effective access range
// once and threads it down; validateAssessment warns when an explicit assessment
// bound exceeds a bounded course-instance edge.
const courseInstanceAccessRange = getCourseInstanceAccessRange(courseInstance.data);
// ...passed through loadAssessments -> validateAssessment, where:
warnings.push(
  ...checkAssessmentAccessWithinCourseInstance(
    assessment.allowAccess,
    courseInstanceAccessRange,
  ),
);
```

`getCourseInstanceAccessRange` derives the effective window from whichever access model the course instance uses: legacy `allowAccess` (the **union** of all rules — earliest start, latest end, and unbounded on a side as soon as any rule omits that bound) or modern `publishing` dates. `checkAssessmentAccessWithinCourseInstance` warns when an assessment rule's explicit `startDate` is before a bounded course-instance start, or its explicit `endDate` is after a bounded course-instance end.

**Why this is correct:**
- An assessment is only reachable while its course instance is accessible, so an assessment bound *strictly outside* a bounded course-instance edge can never take effect — flagging it is exactly the misconfiguration #963 asks about.
- It only ever **warns** (never errors), so it can never block a sync — matching the issue's "warn" framing and how sibling access-rule problems are reported.
- Conservative by design to avoid false positives: only **explicit, valid** assessment bounds are compared, and only against **bounded** course-instance edges (a `null`/unbounded edge can't be exceeded). Omitted assessment bounds (the common "defer to the course dates" idiom) are never flagged; invalid dates are skipped (they're reported separately by the existing `checkAllowAccessDates`); and it rides the existing `!courseInstanceExpired` gate, so past course instances stay quiet like the neighbouring warnings.

**Regression check (blast radius):**
- **Changed symbol(s):** `validateAssessment` / `loadAssessments` / `loadFullCourse` gain one new param, `courseInstanceAccessRange`. The only callers are within `course-db.ts`'s own load chain (`loadFullCourse` → `loadAssessments` → `validateAssessment`); each was updated to pass the value through. New pure helpers `getCourseInstanceAccessRange` and `checkAssessmentAccessWithinCourseInstance` have a single call site each. No public/sync API shape changed.
- **Unchanged behavior:** every pre-existing assessment validation (date-order error, examUuid/mode, credit, group roles, points) is untouched; the new code only **appends** to `warnings`. Covered by the full `assessmentsSync.test.ts` suite — all 174 tests green with the change.
- **Not touched:** modern `accessControl` (release/due-date) rules are intentionally **not** cross-checked — those semantics don't map cleanly onto a single "accessible" window, so comparing them would risk spurious warnings. Out of scope for #963's "access dates" framing.
- **Red-team (siblings in the same class):** assessment rule with an omitted bound → no warning (defers to course); rule fully inside the window → no warning; expired course instance → no warning; fully unbounded course instance → no warning; `publishing`-based course instance with an out-of-range assessment → warning. Each is covered by a dedicated test below; none re-create a false positive.

**Alternatives considered:**
- Make it a hard sync **error** — rejected: it would block syncs on a configuration that, while wrong, is recoverable, and the issue explicitly asks to *warn*.
- Compare assessment bounds against the *intersection* rather than the *union* of `allowAccess` rules — rejected: access is granted if **any** rule matches, so the union is the true reachable window; the intersection would over-warn.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, implemented, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the change):** add an assessment whose `allowAccess.endDate` (e.g. `2500-01-01`) is after the course instance's access end (e.g. `2400-05-13`), sync, and observe **no** warning on the Assessments page (first screenshot above). With the change, the warning appears (second/third screenshots).

**Regression tests added:** `apps/prairielearn/src/tests/sync/assessmentsSync.test.ts` — 6 cases. They are RED on the base branch and GREEN with this change. Proven by reverse-applying only the `course-db.ts` hunk (logic removed, tests kept): the 3 warn-expecting cases fail, the 3 negative guards still pass; restoring the hunk makes all 174 green.

- warns when an access rule **end** is after the course instance end *(red→green)*
- warns when an access rule **start** is before the course instance start *(red→green)*
- warns against a **publishing**-based course instance *(red→green)*
- does **not** warn when an access rule omits a bound (defers to the course) *(guard)*
- does **not** warn when the access rule range is within the course instance range *(guard)*
- does **not** warn for an **expired** course instance *(guard)*

Run them: `pnpm --filter @prairielearn/prairielearn exec vitest run apps/prairielearn/src/tests/sync/assessmentsSync.test.ts`

**Neighbors:** the full `assessmentsSync.test.ts` file (174 tests, including all existing access-rule and validation tests) passes with the change.

**Performance:** N/A — this is sync-time TypeScript validation over already-loaded JSON (one extra pass over a course instance's access rules and each assessment's `allowAccess` array). No SQL query, index, or schema change, so there is no query plan to audit.

**Manual verification:** instructor / Dev User → `/pl/course_instance/:id/instructor/instance_admin/assessments` → the out-of-range assessment row shows the ⚠ "Sync Warnings" badge with the message above (screenshots).
