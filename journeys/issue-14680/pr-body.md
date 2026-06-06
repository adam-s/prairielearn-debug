# Description

**What this fixes:** a unique short name (TID) is no longer given a `_n` suffix just because the long name (title) is duplicated.

**Upstream issue:** [`PrairieLearn/PrairieLearn#14680`](https://github.com/PrairieLearn/PrairieLearn/issues/14680)

**Root cause:** `getUniqueNames` computes `number = Math.max(numberShortName, numberLongName)` and then suffixes **both** names whenever `number > 1`. So a long-name collision (`numberLongName = 2`) forces a suffix onto a unique short name (`numberShortName = 1`). (`apps/prairielearn/src/lib/editorUtil.shared.ts`)

**The change:** suffix the short name only when the short name itself collides (`numberShortName > 1`) or is the default `New`; the long name keeps its existing behavior. A unique TID — used to build file paths — should not change because a human-readable title clashes.

**Alternatives considered:**
- Fully decouple the short and long numbering (each uses its own number) — a broader change to the both-collide cases; rejected as larger than the report needs.
- Leave it coupled — rejected; the reporter is right that a unique TID shouldn't be suffixed.

**Scope / risk:** one pure function. The long-name behavior and the both-collide number coupling are unchanged. `getNamesForCopy` has a similar `Math.max` coupling but is out of scope (copies always get a suffix anyway). Low risk.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** with a unique short name and a duplicated long name, `getUniqueNames` returned `<shortName>_2` instead of leaving the short name unchanged.

**Regression test added/updated:** `apps/prairielearn/src/lib/editorUtil.test.ts` — a new case for the issue scenario (unique TID + duplicated title → TID unchanged), plus three existing cases that had codified the buggy behavior now assert the corrected output. Fails on the base branch, passes with this change.
Run it: `pnpm test apps/prairielearn/src/lib/editorUtil.test.ts`

**Neighbors:** the full `editorUtil.test.ts` suite (21 cases) passes; the app `tsgo` typecheck passes.

**Manual verification:** create an assessment with a duplicate title but a unique TID — the TID stays unchanged and only the title gets "(2)".
