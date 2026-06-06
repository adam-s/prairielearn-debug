# Description

A unique short name (TID/QID) is no longer given a `_n` suffix just because the **long name** (title) is a duplicate. Reported upstream: [`PrairieLearn/PrairieLearn#14680`](https://github.com/PrairieLearn/PrairieLearn/issues/14680).

## Before / after

Adding an assessment with a **duplicate title** (`Question templates`) and a **unique short name** (`myhw`) in the example course:

**Before** — the title clash leaks onto the short name: the TID becomes `myhw_2`.
![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14680/evidence-assets/14680-before-tid-suffixed.jpg)

**After** — the title still de-duplicates to `Question templates (2)`, but the unique TID stays `myhw`.
![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14680/evidence-assets/14680-after-tid-preserved.jpg)

## Root cause

`getUniqueNames` computes one shared `number = Math.max(numberShortName, numberLongName)` and then suffixes **both** names whenever `number > 1`. So a long-name collision (`numberLongName = 2`) forces a suffix onto an already-unique short name (`numberShortName = 1`). (`apps/prairielearn/src/lib/editorUtil.shared.ts`)

## The change (before → after)

```ts
// before — a duplicated long name (number > 1) suffixes BOTH names
if (number === 1 && shortName !== 'New' && longName !== 'New') {
  return { shortName, longName };
} else {
  return { shortName: `${shortName}_${number}`, longName: `${longName} (${number})` };
}

// after — suffix the short name only when the short name itself collides (or is 'New')
const shortNameNeedsNumber = numberShortName > 1 || shortName === 'New';
const longNameNeedsNumber = number > 1 || shortName === 'New' || longName === 'New';
return {
  shortName: shortNameNeedsNumber ? `${shortName}_${number}` : shortName,
  longName: longNameNeedsNumber ? `${longName} (${number})` : longName,
};
```

## Why this is correct

- The short name is the **TID/QID — it builds the on-disk folder path**; the long name is the human-readable title. They de-duplicate against **different** existing sets, so they should be decided **independently**.
- A `_n` suffix exists to avoid a **path collision**. A unique short name has no path collision, so it must be left alone — only a long-name collision was driving the suffix.
- The long name keeps its existing behavior (still de-duplicates to `… (n)`), so the visible title is unchanged.

## Regression check (blast radius)

- **One symbol changes:** `getUniqueNames` (a pure function).
- **Both callers are "add" editors** that turn a user-entered short name into a folder name; the fix corrects them **identically** — no third behavior exists to break:
  - `AssessmentAddEditor` → assessment **TID** (the reported case)
  - `QuestionAddEditor` → question **QID** (same class: a unique QID was also being suffixed by a title clash)
- **Unchanged behavior, covered by the existing suite (21 cases, all green):** a short-name collision still suffixes; the both-collide case still shares one number via `Math.max`; the `'New'` defaults still get a number; long-name suffixing is untouched.
- **Not touched:** `getNamesForCopy` (separate function) — copies always get a suffix by design, so the same decoupling doesn't apply.
- **Red-team — sibling inputs in the same class:**

  | short name | long name | TID before | TID after |
  |---|---|---|---|
  | unique | duplicated | `aid_2` ❌ | `aid` ✅ (fixed) |
  | duplicated | unique | `aid_2` | `aid_2` (unchanged, correct) |
  | duplicated | duplicated | `aid_2` | `aid_2` (unchanged) |
  | unique | unique | `aid` | `aid` (unchanged) |

  Only the reported row changes; every neighbor is unchanged.

## Alternatives considered

- **Fully decouple** the two numbers (each name uses its own) — a broader change to the both-collide cases; rejected as larger than the report needs.
- **Leave it coupled** — rejected; the reporter is right that a unique TID shouldn't be suffixed by a title clash.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

- **Regression test** — `apps/prairielearn/src/lib/editorUtil.test.ts`: a new case for the issue (unique short name + duplicate long name → short name unchanged), plus three existing cases that had codified the buggy behavior, now assert the corrected output. **Red on the base branch, green with this change.** Run: `pnpm test apps/prairielearn/src/lib/editorUtil.test.ts`
- **Neighbors** — the full `editorUtil.test.ts` suite (21 cases) passes; the app `tsgo` typecheck passes.
- **Harness before/after (the screenshots above)** — driven through the real instructor **Add assessment** flow with a duplicate title + unique short name; the assessments list's TID column reads `myhw_2` before the fix and `myhw` after. Inputs used:
  ![inputs](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14680/evidence-assets/14680-inputs-modal.jpg)
