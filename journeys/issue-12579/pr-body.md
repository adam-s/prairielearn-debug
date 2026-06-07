# Description

**What this fixes:** On the legacy access-control path, a student's exam score no longer leaks on the gradebook during the post-reservation PrairieTest (CBTF) grace period when every access rule sets `showClosedAssessmentScore: false`.

Student gradebook, same student, same exam, in the Exam-mode grace period (reservation ended, still `mode: Exam`):

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-12579/evidence-assets/before-01-gradebook-leak.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-12579/evidence-assets/after-01-gradebook-fixed.jpg) |
| *Score `87%` shown though every rule sets `showClosedAssessmentScore: false`* | *"Score not shown" — the score is hidden* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#12579`](https://github.com/PrairieLearn/PrairieLearn/issues/12579)

**Root cause:** `apps/prairielearn/src/sprocs/check_assessment_access.sql` — when no access rule grants access, the fallback (`IF active_access_rule_id IS NULL`) defaulted `show_closed_assessment` and `show_closed_assessment_score` to `TRUE`. In the grace period no rule matches (the PrairieTest `examUuid` rule has no active reservation; the `active: false` fallback rule is rejected because Exam mode disallows non-PrairieTest rules), so a **denied** student gets the score-visible defaults.

**The change (before → after):**

```sql
-- in the "no access rule granted access" fallback:
-- before — a denied student gets score-visible defaults
show_closed_assessment = TRUE;
show_closed_assessment_score = TRUE;
-- after — a denied student sees no completed work
show_closed_assessment = FALSE;
show_closed_assessment_score = FALSE;
```

**Why this is correct:**
- A student who is **not authorized** (the fallback only runs when `authorized = FALSE`) must never see more than an authorizing rule would have granted. Hiding completed work by default is the safe, correct posture for a denied user.
- This brings the legacy path in line with the modern access-control path, which #15137 fixed to return `HIDDEN` (both flags false) for exactly this grace-period state (`resolver.ts`, the `#12579` comment).

**Regression check (blast radius):**
- **Changed symbol:** the `active_access_rule_id IS NULL` fallback in `check_assessment_access`. Consumers of its `show_closed_assessment_score` output: `authz_assessment` → `authz_assessment_instance` (legacy authz), the student gradebook (`lib/gradebook.ts`), the assessments list (`pages/studentAssessments`), and the closed-assessment 403 page (`middlewares/studentAssessmentAccess.ts`). All receive the corrected (hidden) flag only when the student is **denied**; the authorized path is untouched.
- **Unchanged behavior:** when a rule matches, the matched rule's `show_closed_assessment_score` is used (fallback never runs) — covered by `showClosedAssessment.test.ts` and `showClosedAssessmentScore.test.ts` (both green). The staff override (later in the sproc) still sets both flags TRUE — instructors still see closed scores (verified in-browser and by a new test).
- **Not touched:** the modern path (`assessment-access-control/*`) — already fixed by #15137; this PR only changes the legacy SQL fallback.
- **Red-team (siblings in the same class):** active reservation (exam_uuid rule matches → score shown); Public mode (the `active: false` rule matches and already hides the score); dated `active: false` rules with an always-on catch-all (`activeAccessRestriction`, the fallback never fires → all 47 tests pass); staff/instructor view (score still shown). None re-create the leak.

**Performance:** SQL change is two scalar assignments (`TRUE` → `FALSE`) inside a PL/pgSQL `IF`; no query, table, join, or index is touched, so no query-plan impact.

**Alternatives considered:**
- *Hide only `show_closed_assessment_score`, leave `show_closed_assessment` TRUE.* Rejected: a denied student seeing the closed assessment body (questions) is also wrong, and the modern path hides both. Hiding both keeps the two paths consistent and is the smaller conceptual surface ("denied ⇒ reveal nothing").
- *Patch the PrairieTest grace-period mode logic (`exam-mode.sql`) so the student isn't in Exam mode.* Rejected: the grace period is intentional (it prevents exfiltration via Public-mode assessments). The bug is the visibility default for a denied student, not the mode.

## Relation to merged PR #15137

[#15137](https://github.com/PrairieLearn/PrairieLearn/pull/15137) ("Fix access control override ordering and PrairieTest visibility", merged) fixed the **modern** access-control resolver for this grace-period case — `resolver.ts` now returns `HIDDEN` for an Exam-mode request with no matching PrairieTest reservation, and carries a `#12579` comment. It did **not** touch the **legacy** SQL path. The legacy path is still the default for assessments without `modern_access_control`, so the leak persisted for them. This PR closes the same hole in the legacy path; together the two paths now deny-by-default for closed-assessment visibility.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness.

# Testing

**Reproduction (before the fix):** with the issue's `allowAccess` (PrairieTest `examUuid` rule + `active: false` fallback, both hiding the closed score), a closed assessment instance, and the student in Exam mode with no active reservation, the student gradebook renders the score bar / `87%`. The regression test `does not reveal the closed score when no rule matches` observes `show_closed_assessment_score = true` on the base branch.

**Regression test added:** `apps/prairielearn/src/tests/sprocs/check_assessment_access.test.ts` (with fixtures in the co-located `.test.sql`) — a `post-reservation Exam-mode grace period (issue #12579)` block. Fails on the base branch, passes with this change. It also asserts access stays denied and that course staff still see the score.
Run it: `pnpm test apps/prairielearn/src/tests/sprocs/check_assessment_access.test.ts`

**Neighbors:** `activeAccessRestriction.test.ts` (47), `showClosedAssessmentScore.test.ts` (9), `showClosedAssessment.test.ts` (7) — all pass.

**Manual verification:** as a student in Exam mode (the grace period) viewing `/pl/course_instance/:id/gradebook` for a finished CBTF exam — before: `87%` with a score bar; after: "Score not shown" (see the before/after above). Instructor view of the same exam still shows the score.
