<!--
PR body for the FORK (branch -> fork default branch). Mirrors PrairieLearn's real
PR template (Description / Testing / AI-disclosure checkbox) so it is copy-paste
ready upstream. Keep PL's voice: sentence case, PL vocabulary, terse bullets.
Link the upstream issue with a clickable markdown link (GitHub generally suppresses
fork->parent cross-references). Fill every <...>, then delete this comment.
-->
# Description

**What this fixes:** <one plain-language sentence>

<!-- LEAD WITH THE VISUAL when the bug shows in the UI and a picture conveys it faster than
     words — so a reader grasps it without reading first. Give each image a one-line caption.
     Host images on a SEPARATE evidence ref so the fix diff stays clean. OMIT this whole block
     when the change isn't visual (most backend/logic fixes — don't force a screenshot). -->
| Before | After |
| --- | --- |
| ![before](<evidence-url>) | ![after](<evidence-url>) |
| *<caption: what's wrong>* | *<caption: what's fixed>* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#<N>`](https://github.com/PrairieLearn/PrairieLearn/issues/<N>)
closes #<FORK_ISSUE_N>   <!-- the FORK issue (same-repo link). -->

**Root cause:** <the single mechanism, in PL terms, with file:line>

**The change:** <what changed, and why it is the smallest sufficient fix>

**Alternatives considered:**
- <option> — <why not>

**Scope / risk:** <what this does NOT touch · who is affected · any behavior change>

<!-- OPTIONAL diagram — include ONLY when a flow / sequence / state is clearer as a picture than
     prose (e.g. a cross-process or multi-step interaction). GitHub renders ```mermaid blocks;
     pick the fitting type (flowchart / sequenceDiagram / stateDiagram). Skip when prose is clearer. -->

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @<your-gh-user>.

# Testing

**Reproduction (before the fix):** <the exact steps, or the failing assertion>

**Regression test added:** `<path>.test.ts` | `<path>_test.py` — fails on the base branch, passes with this change.
Run it: `pnpm test <path>`  /  `uv run pytest <path>`  <!-- use PL's current package manager -->


**Neighbors:** existing `<area>` tests still pass.

**Manual verification:** <what a reviewer clicks to see it fixed — persona + URL>

<!-- Keep this section high-signal (PL convention): no routine lint/typecheck/CI mentions. -->
