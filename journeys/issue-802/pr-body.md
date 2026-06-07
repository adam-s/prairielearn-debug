# Description

**What this fixes:** Switching a Homework question to `singleVariant: true` after a student has already answered it no longer throws away the student's answered variant — the same variant (and their correct submission) is reused instead of being replaced by a fresh one with different numbers.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-802/evidence-assets/bug-03-after-flip-DIFFERENT-numbers.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-802/evidence-assets/fixed-03-after-flip-SAME-variant-preserved.jpg) |
| *After the flip to `singleVariant: true`, the same instance question shows DIFFERENT numbers (a=5, b=7) with an empty input — a brand-new variant replaced the one the student answered (a=6, b=10, graded 100%).* | *After the flip, the SAME variant (a=9, b=8) is reused and the student's correct submission (c=17, 100%, 10/10) is preserved.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#802`](https://github.com/PrairieLearn/PrairieLearn/issues/802)

**Root cause:** For Homework, `getAndRenderVariant` calls `ensureVariant` with `require_open: true` (`apps/prairielearn/src/lib/question-render.ts`). Homework closes a non-single-variant variant once it is graded correct (`apps/prairielearn/src/models/grading-job.sql`, `updated_variant.open`). After a question is switched to `single_variant`, `select_variant_for_instance_question` (`apps/prairielearn/src/lib/question-variant.sql`) filters on `v.open`, so the closed answered variant is skipped and a new one is generated.

**The change (before → after):**

```ts
// apps/prairielearn/src/lib/question-render.ts (ensureVariant call in getAndRenderVariant)

// before — Homework always requires an OPEN variant; a single_variant question's
// answered variant is closed after a correct grade, so it gets regenerated.
require_open: !!locals.assessment && locals.assessment.type !== 'Exam',

// after — a single_variant question reuses its one variant regardless of open state.
require_open:
  !!locals.assessment &&
  locals.assessment.type !== 'Exam' &&
  !locals.question.single_variant,
```

**Why this is correct:**
- A `single_variant` question is defined by reusing a single variant for the student forever; its open/closed state is irrelevant to selection, so requiring it be open is the bug. Reusing the answered variant preserves the student's grade and keeps the question they actually answered.
- For non-single-variant questions the condition is unchanged, so the normal "fresh variant per Homework attempt" behavior is preserved exactly.
- Exam already evaluated to `require_open = false` (via `type !== 'Exam'`), so Exam is unaffected.

**Regression check (blast radius):**
- **Changed symbol(s):** the `require_open` argument to `ensureVariant` at `question-render.ts` (student/instructor question render). The other two `ensureVariant` callers pass `require_open: true` as a hardcoded literal and are untouched: `apps/prairielearn/src/lib/question-testing.ts:363` (instructor "Test" flow) and `apps/prairielearn/src/admin_queries/generate_submissions.ts:90` (admin tooling).
- **Query impact:** no SQL changed. `require_open = false` takes the existing `NOT $require_open OR v.open` branch of `select_variant_for_instance_question` — the same branch already used for Exam — so there is no new query shape and no performance change (no EXPLAIN delta).
- **Unchanged behavior:** non-single-variant Homework (fresh variant per attempt) and Exam, both covered by `apps/prairielearn/src/tests/homework.test.ts` (3654 tests, all green with this change).
- **Red-team (siblings in the same class):** `false → true` with an *incorrect* prior answer (variant stays open, reused either way), `true → false` (closed variant again skipped, fresh one generated — asserted in the regression test's revert step), multiple attempts and "single_variant from the start" (single_variant variants are never closed by grading, so always reused), and Exam (short-circuited). None re-create the failure.

**Alternatives considered:**
- Reopen the variant on sync when a question becomes `single_variant` — rejected: it mutates stored grading state on a content change and would need to be undone on the reverse flip; gating selection is smaller and keeps a single source of truth.

**Comparison with open PRs:** none found. No open or historical PR touches `single_variant` variant selection / `require_open` / issue #802, so this was solved from the issue alone.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** Submit a correct answer to a `singleVariant: false` Homework question, flip the question to `singleVariant: true`, re-sync, reload — a new variant with different parameters appears. The added regression test fails on base with `expected '2' to equal '1'` (a new variant id replaced the answered one).

**Regression test added:** `apps/prairielearn/src/tests/singleVariantFlip.test.ts` (with fixture course `apps/prairielearn/src/tests/singleVariantCourse/`) — fails on the base branch, passes with this change.
Run it: `pnpm --filter @prairielearn/prairielearn exec vitest run apps/prairielearn/src/tests/singleVariantFlip.test.ts`

**Neighbors:** existing `apps/prairielearn/src/tests/homework.test.ts` still passes (3654 tests).

**Manual verification:** As a student on a Homework `singleVariant: false` question, submit the correct answer; as course staff set the question to `singleVariant: true` and re-sync; reload the question as the student — it shows the same numbers and the preserved correct submission (see before/after above). Browser+DB evidence: `V1=(a=6,b=10) → reload=(a=5,b=7)` before the fix vs `V1=(a=9,b=8) → reload=(a=9,b=8)` after.
