# Description

**What this fixes:** adds a regression test that locks in correct
`showClosedAssessment` behavior for **password-protected** assessments — a case
reported in #2491 and silently fixed by later refactors but never covered by a
test.

| Before (historical buggy ordering) | After (current `master`) |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-2491/evidence-assets/01-before-closed-rendered.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-2491/evidence-assets/02-after-fix-closed-rendered.jpg) |
| *Closed, password-protected exam with `showClosedAssessment: false` still shows the content (HTTP 200) — the flag is ignored.* | *Same exam now shows "Assessment is closed and is no longer available" (HTTP 403) — the flag is honored.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#2491`](https://github.com/PrairieLearn/PrairieLearn/issues/2491)
closes #30

**Status:** This issue (filed 2020) **appears already resolved on current
`master`**. This PR does not change runtime behavior; it adds the missing
regression coverage and the fixture it needs, with empirical before/after proof.

**Root cause (historical):** In `apps/prairielearn/src/middlewares/studentAssessmentAccess.ts`,
the original `showClosedAssessment` implementation (PR #2208) ran the **password
gate before** the `showClosedAssessment` check, and short-circuited a *closed*,
password-protected instance to a separate page **before** the
`showClosedAssessment` branch could run. So the flag was never consulted for
password-protected assessments.

**The change (before → after) — already present on `master`, shown for context:**

```ts
// before (PR #2208 ordering): password gate first; a closed password-protected
// instance is short-circuited before showClosedAssessment is ever checked.
if (res.locals.authz_result?.password) {
  if (!assessment_instance.open) return /* separate page */;   // flag ignored
  if (!checkPasswordOrRedirect(req, res)) return false;
}
if (!showClosedAssessment && (!open || !active)) { /* closed page */ }

// after (current master): showClosedAssessment FIRST; password gate only runs
// for an OPEN instance, so a closed instance always reaches the closed branch.
if (!showClosedAssessment && (!assessmentInstanceOpen || !assessmentActive)) {
  return /* 403 closed page */ false;
}
if (res.locals.assessment_instance?.open && !checkPasswordOrRedirect(req, res)) {
  return false;
}
```

**Why this is correct:**
- The closed-assessment decision is independent of password protection;
  evaluating it first means `showClosedAssessment` is always honored.
- Gating the password check on `assessment_instance.open` is sound: a closed
  instance has no submission surface to protect, so there is nothing for the
  password to guard once it is closed.

**Regression check (blast radius):**
- **Symbol under test:** `checkStudentAssessmentAccess`
  (`apps/prairielearn/src/middlewares/studentAssessmentAccess.ts`). Consumers:
  the `studentAssessmentAccess` middleware (line ~85) used by
  `studentAssessmentInstance` and `studentInstanceQuestion` routers, and
  `checkPasswordOrRedirect` reused by the `studentAssessment` (start) page. The
  test exercises the middleware path end-to-end via HTTP.
- **Unchanged behavior:** open + password (password still required),
  closed + no-password + `showClosedAssessment:false` (403),
  `showClosedAssessment:true` (content shown), `showClosedAssessmentScore`
  withholding — all covered by `activeAccessRestriction.test.ts` (56 tests) and
  `showClosedAssessmentScore.test.ts` (65 tests), green.
- **Red-team (siblings in the same class):** verified the neighboring access-rule
  combinations (closed w/o password, open w/ password, score-withholding) still
  behave correctly; none re-create the failure.

**Alternatives considered:**
- Only add the test (no fixture) — rejected: the scenario needs a
  password + time-limit + `showClosedAssessment:false` exam, which no existing
  fixture provides.

- [x] I have disclosed the level of AI assistance used: **majority of
  implementation** — reproduced, diagnosed, and tested with Claude Code via the
  PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (historical buggy ordering):** with the password gate restored to
run before the `showClosedAssessment` check, the new test fails — the closed,
password-protected instance returns **HTTP 200 with content** and no
`[data-testid="assessment-closed-message"]`.

**On current `master`:** the new test passes (6/6) — the closed instance returns
**HTTP 403** with the closed-assessment message and no password prompt or
content.

**Commands:**

```bash
# new regression test
vitest run apps/prairielearn/src/tests/passwordShowClosedAssessment.test.ts   # 6 passed

# neighbors (no regression)
vitest run apps/prairielearn/src/tests/activeAccessRestriction.test.ts        # 56 passed
vitest run apps/prairielearn/src/tests/showClosedAssessmentScore.test.ts      # 65 passed
```

**Files added:**
- `apps/prairielearn/src/tests/passwordShowClosedAssessment.test.ts` — regression test.
- `testCourse/courseInstances/Sp15/assessments/exam6-passwordShowClosed/infoAssessment.json`
  — Exam fixture (password `diamond`, `timeLimitMin: 50`,
  `showClosedAssessment: false`, `showClosedAssessmentScore: false`).
