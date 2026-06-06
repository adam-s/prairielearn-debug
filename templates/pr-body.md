<!--
PR body for the FORK (branch -> fork default branch). Mirrors PrairieLearn's real
PR template (Description / Testing / AI-disclosure checkbox) so it is copy-paste
ready upstream. Keep PL's voice: sentence case, PL vocabulary, terse bullets.
Link the upstream issue with a clickable markdown link (GitHub generally suppresses
fork->parent cross-references). Fill every <...>, then delete this comment.

The PR must JUSTIFY the fix, not just describe it: show the change as code, say why
it is correct, and bound its blast radius (what it could break, and why it doesn't).
Keep the prose minimal — the code block, the screenshots, and the regression check
carry the argument.
-->
# Description

**What this fixes:** <one plain-language sentence>

<!-- VISUAL CHANGE -> before/after screenshots are REQUIRED (they are the proof; lead with them).
     Capture them in the journey, then host with `scripts/upload-evidence.sh --issue <N> <imgs>`
     (prints raw URLs that render inline; images live on an evidence/<id> branch, never in the fix
     diff). OMIT this block ONLY when the change is genuinely non-visual (backend/logic/SQL/grading
     internals) — there the code block + regression test are the proof. -->
| Before | After |
| --- | --- |
| ![before](<evidence-url>) | ![after](<evidence-url>) |
| *<caption: what's wrong>* | *<caption: what's fixed>* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#<N>`](https://github.com/PrairieLearn/PrairieLearn/issues/<N>)
closes #<FORK_ISSUE_N>   <!-- the FORK issue (same-repo link). -->

**Root cause:** <the single mechanism, in PL terms, with file:line>

**The change (before → after):**

```ts
// before — <the faulty behavior, in a few lines>
// after  — <the corrected behavior>
```

**Why this is correct:**
- <1–3 bullets tying the change to the root cause — why this behavior is the right one, not just different>

**Regression check (blast radius):**
- **Changed symbol(s):** <what>, called by <enumerate every caller / consumer you actually checked, file:line> — <how each is affected>.
- **Unchanged behavior:** <the sibling cases the change deliberately leaves alone>, covered by <neighboring tests — all green>.
- **Not touched:** <adjacent code that looks related but is out of scope — and why it's safe to leave>.
- **Red-team (siblings in the same class):** <the neighboring inputs you tried; none re-create the failure>.

**Alternatives considered:**
- <option> — <why not>

<!-- OPTIONAL diagram — include ONLY when a flow / sequence / state is clearer as a picture than
     prose (e.g. a cross-process or multi-step interaction). GitHub renders ```mermaid blocks;
     pick the fitting type (flowchart / sequenceDiagram / stateDiagram). Skip when prose is clearer. -->

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @<your-gh-user>.

# Testing

**Reproduction (before the fix):** <the exact steps, or the failing assertion>

**Regression test added:** `<path>.test.ts` | `<path>_test.py` — fails on the base branch, passes with this change.
Run it: `pnpm test <path>`  /  `uv run pytest <path>`  <!-- use PL's current package manager -->

**Neighbors:** existing `<area>` tests still pass.

**Manual verification:** <what a reviewer clicks to see it fixed — persona + URL; for a visual fix, the before/after above>

<!-- Keep this section high-signal (PL convention): no routine lint/typecheck/CI mentions. -->
