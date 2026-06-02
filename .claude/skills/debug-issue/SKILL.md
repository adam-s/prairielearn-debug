---
name: debug-issue
description: Drive one PrairieLearn GitHub issue or PR end-to-end through the harness — PRE-FLIGHT → GATHER → SCAN → CLASSIFY → BUILD. Spawns an isolated worktree + Docker journey, reproduces the bug with Playwright, injects the trace spine closest to the suspect code, classifies root cause from the merged timeline, then verifies a fix with before/after evidence. Runs inline. Use when the user says "debug issue N", "repro this PR", "investigate #N", "/debug-issue", or hands you a PrairieLearn issue/PR link.
---

# debug-issue

Orchestrates a full debugging journey for **one** PrairieLearn issue/PR. One journey at a time — finish and tear down before the next.

Invoke: `/debug-issue 12345` · `/debug-issue --pr 67890`

## The five phases (gate between each — no skipping)

### 1. PRE-FLIGHT — understand before running anything
- `./scripts/spawn-journey.sh --issue N` (or `--pr N`) — creates the journey + worktree + templates.
- Read the issue and `journeys/<id>/reproduction.md`. Fill it in: problem, reproduce steps, expected vs actual, **root-cause hypothesis**, and the **ring-0 suspect file(s)** — the code closest to the bug. That file is where tracing starts.
- Use [reference/control-surfaces.md](../../reference/control-surfaces.md) to map the hypothesis to a layer (HTTP / SQL / TS⇄Python / socket / migration).
- **GATE:** don't run anything until reproduction.md names a hypothesis and a suspect file.

### 2. GATHER — make the environment reproduce the bug
- Edit `setup.sh` to seed the exact broken state (course, users, assessment). Keep it idempotent.
- Confirm the worktree is on the right branch: `git -C <worktree> status`.

### 3. SCAN — reproduce with Playwright + trace
- Write `scenario.ts` (use the **journey-run** skill for the Playwright mechanics: persona, render-gate, screenshots).
- Inject tracing **closest to the issue first** (use the **trace** skill): `./scripts/inject-trace.sh --worktree <wt>` then place ring-0 `trace()` calls in the suspect file.
- `./scripts/run-journey.sh --issue N` — spins containers, seeds, runs the scenario, captures screenshots + the merged trace timeline.
- **GATE:** the scenario must actually reproduce the reported failure. If it passes, you have the wrong repro — re-read the issue.

### 4. CLASSIFY — root cause from the timeline
- Read `/tmp/prairielearn-debug/<id>/`: screenshots, `logs/trace.log` (sorted), `db-before/after.sql` diff.
- `tsx packages/dev-tools/src/trace-reader.ts <trace.log> --corr <id>` to see one request across Node/SQL/Python and find the stall or the swallowed error.
- If ring-0 didn't reveal it, **widen the field** (trace skill: `--wide` / higher ring), re-run. Concentric, not all-at-once.
- **GATE:** state the root cause in one sentence with evidence (a trace line, a screenshot, a DB diff) before editing code.

### 5. BUILD — fix in the worktree, verify with before/after
- Edit **only** in the worktree (`/tmp/prairielearn-debug-worktrees/<id>/prairielearn/`). The write-guard hook blocks edits to PL main.
- Re-run: `./scripts/run-journey.sh --issue N --variant after-fix`.
- Compare before/after screenshots + traces. Confirm the failing assertion now passes and no new errors appear.

## Output
A short report: hypothesis → repro → root cause (with evidence) → fix → before/after. Offer to post to the issue/PR (don't post without the user's go-ahead).

## Cleanup
`./scripts/cleanup.sh --issue N` (add `--keep-artifacts` to retain evidence). Then `git -C <PL_MAIN> worktree list` to confirm it's gone. Remove trace injection from the worktree with `inject-trace.sh --revert` if you'll keep the branch.
