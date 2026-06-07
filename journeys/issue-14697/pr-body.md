# Description

**What this fixes:** instructor assessment routes now return a standard error for a missing/denied assessment, instead of the student-facing "Assessment unavailable" access-rules page.

| Before — student access page on an instructor route | After — standard 404 (instructor nav) |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14697/evidence-assets/14697-before.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14697/evidence-assets/14697-after.jpg) |
| *"This assessment's configuration does not allow you to access it right now… based on the current time" — wrong audience (note the student nav + badge).* | *"Assessment not found", status 404, with the instructor nav.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#14697`](https://github.com/PrairieLearn/PrairieLearn/issues/14697)
closes #35

**Root cause:** `apps/prairielearn/src/middlewares/selectAndAuthzAssessment.ts` guards both student and instructor assessment routes, but on denial it always sent the student `AccessDenied` page (navContext `type: 'student'`, time-based wording). On instructor routes that's the wrong audience.

**The change (before → after):**

```ts
// before — student access page on every route, including instructor routes
res.status(403).send(AccessDenied({ resLocals: res.locals }));

// after — instructor routes get a standard error; student routes keep the page
const isInstructorRoute = req.originalUrl.includes('/instructor/');
// row === null (missing/deleted):
if (isInstructorRoute) throw new HttpStatusError(404, 'Assessment not found');
res.status(403).send(AccessDenied({ resLocals: res.locals }));
// !authorized:
if (isInstructorRoute) throw new HttpStatusError(403, 'Access denied');
res.status(403).send(AccessDenied({ resLocals: res.locals }));
```

**Why this is correct:**
- The decision is **route-based** (the URL), matching the issue ("instructor routes vs student routes"): an instructor *previewing a student route* still correctly gets the student page, while genuine instructor routes get a standard error.
- 404 for a missing/deleted assessment row, 403 for a real authorization denial — the semantically correct codes.
- Student behavior is byte-for-byte unchanged (the `AccessDenied` path is only skipped on instructor routes); the tRPC branch is untouched.

**Regression check (blast radius):**
- **Changed:** the two denial branches in `selectAndAuthzAssessment.ts` (used by every assessment route). Only the *denied + instructor-route* case changes; authorized access and student routes are unchanged.
- **Tests:** added route test passes (instructor route → 404; student route → still the page); the assessment-access cluster — `access` (43), `accessControlSave` (7), `accessAsStudent` (3) = **53 tests** — stays green.
- **Red-team:** an instructor on a *student* route (preview) still gets the student page (route-based, verified by the second test assertion).

**Related:** [#14834](https://github.com/PrairieLearn/PrairieLearn/issues/14834) reports the same *symptom* (student message on instructor pages) but via a different code path (cross-institution access on a jobSequence page, not assessment-gated) — out of scope for this fix.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Regression test added:** `apps/prairielearn/src/tests/selectAndAuthzAssessmentAccess.test.ts` — an instructor route to a missing assessment returns 404 (and not the student page); a student route still returns the student page. **The instructor assertion fails on the base branch (403 + student page), passes with this change.**

**Neighbors:** the assessment-access cluster (`access`, `accessControlSave`, `accessAsStudent` — 53 tests) passes.

**Manual verification:** the before/after above are real renders of an instructor assessment route to a missing assessment.
