# Fix summary — issue-14506

Upstream: https://github.com/PrairieLearn/PrairieLearn/issues/14506 (open, label `feature: manual grading`, no open PR)

## Problem (plain language)
In the manual-grading **Rubric settings** panel, the **Positive grading / Negative grading**
radio group is always shown. That choice only sets the rubric's *starting points* (0 for
positive; the mode's max points for negative). When the rubric applies to a points total of
**0** — e.g. a question with auto points only (`max_manual_points = 0`) where "Apply rubric to
manual points" is selected — both options start at 0, so the choice is meaningless and the user
can't actually switch between them. The negative option even reads "start at 0", identical to
positive.

## Root cause
`apps/prairielearn/src/components/RubricSettings.tsx` rendered the Positive/Negative grading
radio group unconditionally. The original (pre-TSX) implementation hid this group when the
selected mode's max points were 0 — the EJS template wrapped both radios in
`div.js-rubric-max-points-positive`, and the client script
`updateSettingsPointValues()` set `style.display = points ? '' : 'none'` for those nodes. The
conditional visibility was dropped during the migration to the shared TSX component (the issue
author's exact hypothesis).

## What changed and why
Introduced one derived value and gated the radio group on it (single source of truth):

```tsx
// before — duplicated inline in two places; radio group always rendered
const maxPoints = roundPoints(
  (replaceAutoPoints ? (max_points ?? 0) : (max_manual_points ?? 0)) + (maxExtraPoints ?? 0),
);
<div className="col-12 col-xl-4"> {/* Positive/Negative radios — always */} </div>

// after — named base max; radios only when it can differ from 0
const startingPointsBaseMax = replaceAutoPoints
  ? (assessmentQuestion.max_points ?? 0)
  : (assessmentQuestion.max_manual_points ?? 0);
const maxPoints = roundPoints(startingPointsBaseMax + (maxExtraPoints ?? 0));
{startingPointsBaseMax > 0 && (
  <div className="col-12 col-xl-4"> {/* Positive/Negative radios */} </div>
)}
```

This restores the original behavior (hide when meaningless) with the smallest change, and
**consolidates** the `replaceAutoPoints ? max_points : max_manual_points` expression that was
duplicated in the `maxPoints` calc, the negative-radio `onChange`, and the negative-radio label.
The hidden `starting_points` input is unchanged and still submits the (always-0 in this case)
value, so persistence is correct.

## Evidence (empirical before/after — warm PL on port 3013)
- **Before (bug):** with "Apply rubric to manual points (out of 0)" selected, the radios are
  shown and "Negative grading (start at **0**)" — same as positive.
  `screenshots/06-after-select-apply-manual.jpg`
- **After (fix):** the radio group is gone; the rest of the panel (mode radios, min score, extra
  credit, guidelines, item table) is intact. `screenshots-after/06-after-select-apply-manual.jpg`
- **After (fix), total-points mode (max=6):** radios reappear, now meaningful — "Negative
  grading (start at **6**)". `screenshots-redteam/02-mode-total-max5.jpg`

## Regression test (PL idiom, red→green)
`apps/prairielearn/src/tests/e2e/manualGradingRubric.spec.ts` — new Playwright test
"starting-points radios hide when rubric applies to manual points (max_manual_points = 0)":
- Student submits to the auto-only question `manualGrade/addingNumbers2`; staff opens its
  manual-grading instance question; expands Rubric settings.
- Total mode (max_points=6) → radios SHOWN. Switch to manual mode (max=0) → radios HIDDEN.
  Switch back → SHOWN.
- **Base (fix reverted): RED 3/3** (`toBeHidden` fails — radios stay visible).
  **With fix: GREEN 6/6** (isolated). Lint + prettier clean.
- Added a test-only SQL block `select_latest_instance_question` to `manualGradingRubric.spec.sql`
  (auto-only questions aren't auto-tagged `requires_manual_grading`, so the existing block
  doesn't find them). Test-only lookup; EXPLAIN: index scan on `assessment_instances`, PK scans;
  no production impact.

## Red-team (siblings in the same class)
- **Nonzero manual points** (manual-only question) → radios shown (existing `codeUpload` neighbor
  test exercises this; passes).
- **Total-points mode, max>0** → radios shown ("start at 6"). Verified.
- **State consistency:** set negative grading in total mode (`starting_points`→6), then switch to
  apply-to-manual (max=0) → radios hide **and** `starting_points` resets to 0 (verified live), so
  no stale non-zero value is ever submitted while the choice is hidden.
- **Neighbor:** existing `submission panel updates after rubric settings change` passes serially.
- e2e flakiness observed under host memory pressure (browser OOM crashes — `Target crashed`,
  `ECONNREFUSED`) is ENVIRONMENTAL, identical on the unchanged neighbor test; the orchestrator's
  capped serialized sweep handles this.

## Files changed
- `apps/prairielearn/src/components/RubricSettings.tsx` (the fix)
- `apps/prairielearn/src/tests/e2e/manualGradingRubric.spec.ts` (regression test)
- `apps/prairielearn/src/tests/e2e/manualGradingRubric.spec.sql` (test-only IQ lookup block)

## Double-up
No open upstream PR (timeline empty; PR search only matched unrelated dependabot/old PRs). Not a
double-up.
