---
description: PRE-FLIGHT → GATHER → SCAN → CLASSIFY → BUILD contract for debugging one PrairieLearn issue/PR
---

# Journey Workflow — the five-phase contract

Each issue/PR is one journey. Five phases, in order, with a gate between each — plus an **opt-in sixth, CONTRIBUTE**, when the user wants to publish the fix. The **debug-issue** skill drives the five; the **contribute** skill adds the sixth. This file is the contract they follow. No skipping — each gate prevents a specific failure.

Journey id is `issue-N` or `pr-N`. Canonical paths:
- Journey dir: `journeys/<id>/`
- Worktree: `/tmp/prairielearn-debug-worktrees/<id>/prairielearn/`
- Artifacts: `/tmp/prairielearn-debug/<id>/` (`logs/`, `screenshots/`, `db-*.sql`)

---

## 1. PRE-FLIGHT — knowledge, no execution

Read the issue. Form a hypothesis. Write `journeys/<id>/reproduction.md`: problem, reproduce steps, expected vs actual, **root-cause hypothesis**, and the **ring-0 suspect file** — the single file/function closest to the bug. Use [reference/control-surfaces.md](../reference/control-surfaces.md) to map the hypothesis to a layer (HTTP / SQL / TS⇄Python / socket / migration).

**GATE:** reproduction.md names a hypothesis *and* a suspect file. Nothing runs yet.

## 2. GATHER — make the environment reproduce the setup

`./scripts/spawn-journey.sh --issue N` creates the worktree + journey templates — for a real issue, based on current `origin/master` (spawn-journey fetches first), so you reproduce what users actually have; the tune eval pins the case's own commit instead. Edit `setup.sh` to seed the exact broken state (course, users, assessment). Keep it idempotent — it runs fresh every time. Confirm the worktree branch: `git -C <worktree> status`.

**You have total license inside the worktree.** If the app won't build or boot, change whatever it takes there — patch the `Dockerfile`, pin/add dependencies, fix or skip a broken migration, adjust config, add a shim, disable a check that blocks startup. Getting it running is part of GATHER; editing PL's own code to do so is expected, not a workaround. The same license **opens a gated reproduction path**: when the bug is only reachable through something the app fences off — a read-only fixture, a disabled feature flag, a fixture that isn't a git repo — open it in `setup.sh` (flip the DB flag, enable the feature, initialize the repo). The bug lives in the logic the path reaches, not the gate. (The boundary still holds: edits live in the worktree, never in `$PL_MAIN`.)

**GATE:** `setup.sh` runs clean and leaves the DB in the state the bug needs.

## 3. SCAN — reproduce the bug with Playwright + trace

Reproduce at the **smallest layer that shows the bug**. If the bug lives in a pure function or single module, a unit test or a short runnable snippet at that layer reproduces it faster and more reliably than the full journey — do that first. Reach for the browser/DB journey (`scenario.ts` + `run-journey.sh`) only when the bug *needs* the browser or DB. For a browser journey: write `scenario.ts` (mechanics → **journey-run** skill: persona, render-gate, numbered screenshots) and inject tracing **closest to the issue first** (→ **trace** skill): `inject-trace.sh --worktree <wt>`, then ring-0 `trace()` calls in the suspect file.

Reproduction must be **empirical**: actually run the code with injected ring-0 trace logs and read the timeline; for any rendered/UI surface, capture a screenshot of the broken state. Reading the source and asserting the bug is a hypothesis, not a reproduction. If the stack won't run (boot blockers, missing deps), fix the harness so it does — that is the work, not a reason to fall back to static reasoning.

**GATE:** the run produced evidence — a trace line and/or a screenshot — that *shows* the reported failure. If it doesn't reproduce: for a real issue on current master it may be **already fixed** (verify at a pre-fix commit, then take the resolved path) — otherwise the repro is wrong, re-read the issue. Don't proceed on a green that should be red, or on reasoning without a run.

## 4. CLASSIFY — root cause from the timeline

Read `/tmp/prairielearn-debug/<id>/`: the sorted `logs/trace.log`, screenshots, `db-before/after.sql` diff. `tsx packages/dev-tools/src/trace-reader.ts <trace.log> --corr <id>` shows one request across Node/SQL/Python and the slowest gap (the stall). If ring 0 didn't reveal it, **widen** (ring 1 → boundary, ring 2 → whole layer) and re-run. Concentric, not all-at-once.

Read the **tests neighboring the suspect code** before deciding the fix — they encode invariants your change must preserve, and reveal whether the surrounding behavior is intentional or incidental. A fix that passes the reported case but breaks a neighbor is not a fix.

**GATE:** root cause stated in one sentence, backed by a concrete artifact (a trace line, a screenshot, a DB diff). No guessing into BUILD.

## 5. BUILD — fix in the worktree, verify before/after

Edit **only** in the worktree — the write-guard hook blocks PL main. Make the **smallest change** that removes the symptom — often that means *deleting* the offending code, not adding around it; don't rebuild behavior the fix is meant to remove. But smallest ≠ partial: **retire what the fix makes redundant** and keep one source of truth — when you change how a condition is represented, trace its existing consumers and consolidate rather than leaving two fields encoding the same fact. Verify at the same layer you reproduced on (re-run the unit test/snippet, or `./scripts/run-journey.sh --issue N --variant after-fix` for a browser case). Before trusting the fix, **red-team your own diff against sibling inputs in the same class** — does it re-create the failure for a neighbor? — then optionally run the **red-team** skill on it.

**GATE:** *empirical* before/after evidence at the reproduction layer — the same trace re-run, plus **before/after screenshots whenever the fix touches a rendered surface** (decide by what the *fix* changes, not by whether the bug first looked visual) — shows the failure is gone, neighbors still pass, and nothing regressed. No before/after run, no fix.

## 6. CONTRIBUTE — publish to the fork *(opt-in; only when the user asks)*

Most journeys stop at BUILD with `fix-summary.md`. To **propose** the fix, the **contribute** skill drives this phase — full contract in [reference/contributing-upstream.md](../reference/contributing-upstream.md). It is **fork-only** (never upstream; `guard-upstream-push.sh` enforces it) and demands the dual-test proof:

- **Their tests.** Add a regression test in PL's idiom; run it **red on the base branch, green with the fix**, plus the changed module's **neighbors** — `./scripts/run-pl-tests.sh --issue N <path>` (warm container). **Then, before publishing, run PL's full suite** (`--cmd 'vitest run'`, `--cmd 'uv run pytest'`, and e2e when the change can affect it): the bar is **no failures absent on the base branch** (single tests are for iteration; the full suite is the pre-publish gate).
- **Our evidence.** The journey's before/after — trace timeline for logic bugs; **whenever the fix changes any rendered surface a user sees — layout *or* text/label/message/hint — captioned before/after screenshots are REQUIRED** (they are the proof; lead the PR with them), hosted via `./scripts/upload-evidence.sh --issue N <imgs>` so they render inline but never enter the fix diff. The rule is **per-surface, not per-PR**: a fix that changes grading/logic *and* a rendered string still owes screenshots for that string; "skip" applies only to a diff with **zero** user-facing rendered output. Add a **Mermaid** diagram only when a flow/sequence is clearer as a picture.
- **Justify it.** The PR argues correctness, not just describes: a before → after **code block**, a one-line **why it's correct**, and a **regression check that bounds the blast radius** — every caller/consumer of the changed symbol traced, neighbors left unchanged (with their passing tests), red-team siblings. Minimal prose, but the argument is explicit.
- **Publish.** Revert trace injection, commit (title `<Verb> <effect>`, `Co-Authored-By: Claude` trailer), then `./scripts/share-journey.sh` forks → files the issue → pushes → opens the fork-internal PR from `templates/{issue-body,pr-body}.md`. Both the issue and the PR carry a **visible, clickable** link to the original upstream issue.

**GATE:** regression test red→green + neighbors green + **full suite shows no failures absent on the base branch** + red-team clean + PR justifies correctness & bounds blast radius + **explicit user go-ahead**. No publish otherwise — and never to upstream. Then **always tear down**: `./scripts/cleanup.sh --issue N --keep-artifacts` (don't leave the stack/worktree running).

---

## Why the gates

- PRE-FLIGHT gate → no debugging on a wrong assumption.
- GATHER gate → no brittle setup that doesn't trigger the bug.
- SCAN gate → no scenario that passes on luck.
- CLASSIFY gate → no fixing the wrong thing.
- BUILD gate → no blind fix that regresses.
- CONTRIBUTE gate → no half-proven or upstream-touching publish.

One journey at a time, fully understood, then `cleanup.sh --issue N`. To propose the fix, the **contribute** skill takes it from BUILD to a fork-only issue + PR — never upstream.

## Reflect (always, last)

Close every journey — real issues included — with the self-improvement reflex (→ [generalize.md](./generalize.md)): ask what **generalized** instruction change would help a future blind agent, and apply only what generalizes, adds no contradiction, and leaves the instruction set leaner (often: nothing).
