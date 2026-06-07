# Description

**What this fixes:** In the manual-grading rubric settings, the Positive/Negative grading
(starting-points) radio group is now hidden when the points the rubric applies to are 0 — where
both options mean the same thing — instead of being shown as an inert, unchangeable setting.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14506/evidence-assets/01-before-bug-radios-shown-start-at-0.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14506/evidence-assets/02-after-fix-radios-hidden.jpg) |
| *"Apply rubric to manual points (out of 0)" selected: Positive/Negative radios shown, but "Negative grading (start at **0**)" is identical to positive — the setting is meaningless and can't be changed.* | *Same state with the fix: the meaningless radio group is hidden; the rest of the panel is unchanged.* |

When the rubric instead applies to a nonzero total, the choice is meaningful and still shows:

![after-total](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14506/evidence-assets/03-after-fix-total-mode-radios-shown-start-at-6.jpg)
*Switching to "Apply rubric to total points (out of 6)" on the same question: the radios reappear, now with a meaningful "Negative grading (start at **6**)".*

**Upstream issue:** [`PrairieLearn/PrairieLearn#14506`](https://github.com/PrairieLearn/PrairieLearn/issues/14506)

**Root cause:** `apps/prairielearn/src/components/RubricSettings.tsx` renders the
Positive/Negative grading radio group unconditionally. The original (pre-TSX) implementation hid
it when the selected mode's max points were 0 (EJS wrapped the radios in
`.js-rubric-max-points-positive`; the client script set `display:none` when `points` was 0). That
conditional visibility was lost in the migration to this shared component — exactly as the issue
hypothesizes.

**The change (before → after):**

```tsx
// before — the base max was computed inline (and duplicated in the radio onChange/label);
//          the Positive/Negative grading radios were always rendered.
const maxPoints = roundPoints(
  (replaceAutoPoints ? (max_points ?? 0) : (max_manual_points ?? 0)) + (maxExtraPoints ?? 0),
);
<div className="col-12 col-xl-4"> {/* Positive/Negative grading radios — always shown */} </div>

// after — name the base max once, and render the radios only when it can differ from 0.
const startingPointsBaseMax = replaceAutoPoints
  ? (assessmentQuestion.max_points ?? 0)
  : (assessmentQuestion.max_manual_points ?? 0);
const maxPoints = roundPoints(startingPointsBaseMax + (maxExtraPoints ?? 0));
{startingPointsBaseMax > 0 && (
  <div className="col-12 col-xl-4"> {/* Positive/Negative grading radios */} </div>
)}
```

**Why this is correct:**
- The Positive/Negative grading toggle's *only* effect is the rubric's starting points: 0 for
  positive, `startingPointsBaseMax` for negative. When that base is 0 the two options are
  identical, so offering the choice is misleading — hiding it is the right behavior (and the
  historical one), not merely a different one.
- `startingPointsBaseMax` is the same expression the negative option already used for its starting
  value and label, so gating on `> 0` is exactly "hide when the two radios coincide".
- The hidden `starting_points` input is untouched and submits 0 in this case, so saved rubric
  state stays correct.

**Regression check (blast radius):**
- **Changed symbol:** `startingPointsBaseMax` (new local) consolidates the
  `replaceAutoPoints ? max_points : max_manual_points` expression previously inlined in three
  places (the `maxPoints` calc, the negative-grading `onChange`, and its label). All three now
  read the same value — no behavior change for nonzero points.
- **Unchanged behavior:** the mode radios ("apply to manual / total points"), min score, extra
  credit, grader guidelines, the rubric item table, import/export, save/discard — all untouched.
  Covered by the existing `manualGradingRubric` e2e suite (green).
- **Not touched:** the grading math in `lib/manualGrading.ts` (`computeRubricResult`,
  `insertRubric`/`update_rubric`) is out of scope — it already clamps via min/max and reads
  `starting_points` from the DB, which remains 0 in the hidden case.
- **Red-team (siblings):** nonzero manual points → radios shown; total-points mode (max 6) →
  radios shown; **state consistency** — selecting negative grading in total mode then switching to
  apply-to-manual hides the radios *and* resets `starting_points` to 0 (verified live), so no
  stale non-zero value is ever submitted while the choice is hidden.

**Alternatives considered:**
- Replace the radios with an info box explaining the zero-points case (the issue's other
  suggestion). Hiding is simpler, matches the original behavior, and removes the dead control
  rather than adding new copy; an info box can be layered on later if desired.
- Force `starting_points` to 0 on render whenever the base max is 0 (belt-and-suspenders). Not
  needed: the mode-switch handler already coerces it to 0 (confirmed by the red-team state check),
  so this would be dead defensive code for a state the UI can't produce.

# Testing

**Reproduction (before the fix):** as instructor, open the manual grading page of an auto-only
question (`max_manual_points = 0`), expand Rubric settings, select "Apply rubric to manual points
(out of 0)" — the Positive/Negative grading radios remain shown with "Negative grading (start at
0)".

**Regression test added:** `apps/prairielearn/src/tests/e2e/manualGradingRubric.spec.ts` — new
test "starting-points radios hide when rubric applies to manual points (max_manual_points = 0)".
It submits to the auto-only question `manualGrade/addingNumbers2`, opens its manual-grading
instance question, and asserts the radios are shown in total-points mode, hidden in
apply-to-manual mode, and shown again after switching back. **Fails on `master` (radios stay
visible), passes with this change.** A test-only SQL block `select_latest_instance_question` was
added to `manualGradingRubric.spec.sql` because auto-only questions aren't auto-tagged
`requires_manual_grading`, so the existing lookup doesn't find them (test-only; EXPLAIN shows an
index scan on `assessment_instances` + PK scans, no production path affected).

Run it:
`pnpm --filter @prairielearn/prairielearn test:e2e src/tests/e2e/manualGradingRubric.spec.ts`

**Neighbors:** the existing `submission panel updates after rubric settings change` test in the
same spec still passes.

**Manual verification:** the before/after screenshots above were captured against a running
PrairieLearn (instructor persona). Switching modes is fully reactive — the radios appear/disappear
as the applicable max points cross 0.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** —
  reproduced, diagnosed, fixed, and tested with Claude Code via a PrairieLearn debug harness;
  reviewed by @adam-s.
