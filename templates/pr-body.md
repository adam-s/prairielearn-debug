<!--
PR body for the FORK (branch -> fork default branch). Mirrors PrairieLearn's real
PR template (Description / Testing / AI-disclosure checkbox) so it is copy-paste
ready upstream. Keep PL's voice: sentence case, PL vocabulary, terse bullets.
Reference any upstream issue/PR ONLY backticked (e.g. `PrairieLearn/PrairieLearn#1234`).
The PR title (set separately) is "<Verb> <effect>" in sentence case, e.g. "Fix …".
Fill every <...>, then delete this comment.
-->
# Description

**What this fixes:** <one plain-language sentence>

closes #<FORK_ISSUE_N>   <!-- the FORK issue (same-repo link). Upstream, if any, backticked: `PrairieLearn/PrairieLearn#<N>` -->

**Root cause:** <the single mechanism, in PL terms, with file:line>

**The change:** <what changed, and why it is the smallest sufficient fix>

**Alternatives considered:**
- <option> — <why not>

**Scope / risk:** <what this does NOT touch · who is affected · any behavior change>

<!-- For a visual change, embed before/after. Host the images on a SEPARATE evidence
     ref (not the fix branch) so the diff a maintainer copies stays clean. -->
| Before | After |
| --- | --- |
| ![before](<evidence-url>) | ![after](<evidence-url>) |

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @<your-gh-user>.

# Testing

**Reproduction (before the fix):** <the exact steps, or the failing assertion>

**Regression test added:** `<path>.test.ts` | `<path>_test.py` — fails on the base branch, passes with this change.
Run it: `yarn test <path>`  /  `uv run pytest <path>`

**Neighbors:** existing `<area>` tests still pass.

**Manual verification:** <what a reviewer clicks to see it fixed — persona + URL>

<!-- Keep this section high-signal (PL convention): no routine lint/typecheck/CI mentions. -->
