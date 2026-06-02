---
description: PRE-FLIGHT → GATHER → SCAN → CLASSIFY → BUILD contract for debugging one PrairieLearn issue/PR
---

# Journey Workflow — the five-phase contract

Each issue/PR is one journey. Five phases, in order, with a gate between each. The **debug-issue** skill drives this; this file is the contract it follows. No skipping — each gate prevents a specific failure.

Journey id is `issue-N` or `pr-N`. Canonical paths:
- Journey dir: `journeys/<id>/`
- Worktree: `/tmp/prairielearn-debug-worktrees/<id>/prairielearn/`
- Artifacts: `/tmp/prairielearn-debug/<id>/` (`logs/`, `screenshots/`, `db-*.sql`)

---

## 1. PRE-FLIGHT — knowledge, no execution

Read the issue. Form a hypothesis. Write `journeys/<id>/reproduction.md`: problem, reproduce steps, expected vs actual, **root-cause hypothesis**, and the **ring-0 suspect file** — the single file/function closest to the bug. Use [reference/control-surfaces.md](../reference/control-surfaces.md) to map the hypothesis to a layer (HTTP / SQL / TS⇄Python / socket / migration).

**GATE:** reproduction.md names a hypothesis *and* a suspect file. Nothing runs yet.

## 2. GATHER — make the environment reproduce the setup

`./scripts/spawn-journey.sh --issue N` creates the worktree + journey templates. Edit `setup.sh` to seed the exact broken state (course, users, assessment). Keep it idempotent — it runs fresh every time. Confirm the worktree branch: `git -C <worktree> status`.

**You have total license inside the worktree.** If the app won't build or boot, change whatever it takes there — patch the `Dockerfile`, pin/add dependencies, fix or skip a broken migration, adjust config, add a shim, disable a check that blocks startup. Getting it running is part of GATHER; editing PL's own code to do so is expected, not a workaround. (The boundary still holds: edits live in the worktree, never in `$PL_MAIN`.)

**GATE:** `setup.sh` runs clean and leaves the DB in the state the bug needs.

## 3. SCAN — reproduce the bug with Playwright + trace

Write `scenario.ts` (mechanics → **journey-run** skill: persona, render-gate, numbered screenshots). Inject tracing **closest to the issue first** (→ **trace** skill): `inject-trace.sh --worktree <wt>`, then ring-0 `trace()` calls in the suspect file. Run: `./scripts/run-journey.sh --issue N`.

**GATE:** the scenario actually shows the reported failure. If it passes, the repro is wrong — re-read the issue. Don't proceed on a green that should be red.

## 4. CLASSIFY — root cause from the timeline

Read `/tmp/prairielearn-debug/<id>/`: the sorted `logs/trace.log`, screenshots, `db-before/after.sql` diff. `tsx packages/dev-tools/src/trace-reader.ts <trace.log> --corr <id>` shows one request across Node/SQL/Python and the slowest gap (the stall). If ring 0 didn't reveal it, **widen** (ring 1 → boundary, ring 2 → whole layer) and re-run. Concentric, not all-at-once.

**GATE:** root cause stated in one sentence, backed by a concrete artifact (a trace line, a screenshot, a DB diff). No guessing into BUILD.

## 5. BUILD — fix in the worktree, verify before/after

Edit **only** in the worktree — the write-guard hook blocks PL main. Re-run: `./scripts/run-journey.sh --issue N --variant after-fix`. Compare before/after screenshots + traces: the failing assertion now passes, no new errors. Optionally run the **red-team** skill on the diff before trusting it.

**GATE:** before/after evidence shows the fix works and regresses nothing.

---

## Why the gates

- PRE-FLIGHT gate → no debugging on a wrong assumption.
- GATHER gate → no brittle setup that doesn't trigger the bug.
- SCAN gate → no scenario that passes on luck.
- CLASSIFY gate → no fixing the wrong thing.
- BUILD gate → no blind fix that regresses.

One journey at a time, fully understood, then `cleanup.sh --issue N`.
