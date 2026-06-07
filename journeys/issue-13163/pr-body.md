## Fix manual grading "Next" stranding graders when not skipping graded submissions

Fixes the redirect bug in **PrairieLearn/PrairieLearn#13163** — https://github.com/PrairieLearn/PrairieLearn/issues/13163
(filed on my fork: see the companion issue in this repo).

### Before / after behavior
With "Skip graded submissions" **unchecked**, clicking **"Next"** from the
highest-stable-order submission:

| Before | After |
|---|---|
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-13163/evidence-assets/03-after-next-click-BROKEN.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-13163/evidence-assets/03-after-next-click-FIXED.jpg) |
| Redirects to the **assessment-question overview** (grader stranded). | Advances to the **next student submission's grading panel**. |

### Root cause
`select_next_instance_question` (`apps/prairielearn/src/lib/manualGrading.sql`),
used by `nextInstanceQuestionUrl`, filtered candidates after the CTE:

```sql
WHERE ($skip_graded_submissions
       OR prior_iq_stable_order IS NULL
       OR iq_stable_order > prior_iq_stable_order)
```

In non-skip mode this keeps only submissions with a stable order *strictly greater*
than the prior submission's, with no wrap-around. Once the prior submission has the
maximum stable order in the set, no candidate qualifies → the query returns NULL →
`nextInstanceQuestionUrl` falls back to the overview URL, and every lower-order
submission becomes unreachable via "Next".

`stable_order(id) = ((id % 21317) * 45989) % 3767` — deterministic per id, hence
the bug is data-dependent ("not reproducible locally", seen in production).

### The change
```diff
 SELECT id FROM instance_questions_to_grade
-WHERE (
-  $skip_graded_submissions
-  OR prior_iq_stable_order IS NULL
-  OR iq_stable_order > prior_iq_stable_order
-)
 ORDER BY
   CASE ... END ASC,
   iq_stable_order > prior_iq_stable_order DESC,  -- next-greater first
   iq_stable_order ASC,                            -- then wrap to lowest
   id ASC
 LIMIT 1
```

### Why it's correct
The existing ORDER BY was already written for wrap-around: `iq_stable_order >
prior_iq_stable_order DESC` puts next-greater candidates first, then `iq_stable_order
ASC` falls through to the lowest stable order when none is greater. The removed WHERE
clause was *defeating* that ordering. The prior submission is still excluded inside
the CTE (`iq.id != $prior_instance_question_id`), so a single "Next" click never
returns to the current submission — unless it is the only candidate, in which case
there genuinely is no next and the overview fallback is the correct result.

### Blast radius
- `select_next_instance_question` has exactly one caller: `nextInstanceQuestionUrl`
  in `manualGrading.ts`. Its callers are the manual-grading routes
  (`instanceQuestion.ts` POST `add_manual_grade` / `next_instance_question`,
  `assessmentQuestion.tsx` GET `next_ungraded`). All pass through the same query;
  no signature change.
- `skip_graded_submissions = true` (the default "next ungraded" path) is unaffected:
  that mode restricts to `requires_manual_grading` via a separate clause inside the
  CTE and never relied on the removed filter.
- `prior_iq_stable_order` is still referenced by the ORDER BY, so it is not dead.

### Red-team (sibling inputs in the same class)
- **Only one submission, prior = it, skip=false** → 0 candidates → overview
  (correct: nothing else to go to; no self-loop).
- **prior = NULL (entered from overview), skip=false** → lowest stable order.
- **prior = middle / prior = min** → next-greater stable order.
- **skip=true** (next ungraded) → still returns the next submission requiring
  grading. All verified against the live DB.

### Query performance audit
`EXPLAIN (ANALYZE, BUFFERS)` on the seeded data, base vs. fixed:

- Identical plan shape: index scans on
  `instance_questions_assessment_question_id_assessment_instan_key`,
  `variants_instance_question_id_number_key`, `submissions_variant_id_idx`, a
  Nested Loop Semi Join, then `Sort → Limit 1`.
- Cost essentially unchanged (~26.28 both). Removing a post-CTE filter adds no work
  and drives no index; the `LIMIT 1` still short-circuits the sort.

### Tests
- **Regression test** added to `apps/prairielearn/src/tests/manualGrading.test.ts`
  ("Next with skip graded submissions unchecked"): creates several ungraded
  submissions, POSTs `next_instance_question` with `skip_graded_submissions=false`
  from the highest-stable-order submission, and asserts the 302 `Location` points to
  another `instance_question`, not the overview.
  - **RED on base:** `Location` = `.../assessment_question/214` → assertion fails.
  - **GREEN with fix:** `Location` = `.../instance_question/1003`.
- **Neighbors:** all **152** tests in `manualGrading.test.ts` pass with the fix
  (including the existing `next ungraded` and closed-instance redirect tests).
