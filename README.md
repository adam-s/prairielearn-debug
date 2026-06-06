# PrairieLearn Debug Harness

A debugging harness for [PrairieLearn](https://github.com/PrairieLearn/PrairieLearn), driven by Claude Code. Point it at a bug and it boots a **real** PrairieLearn, reproduces the bug by *running* it — timestamped trace logs across every layer, screenshots, one merged timeline — and fixes it in a throwaway worktree. When you want to, it can package that fix as an issue + pull request **on your own fork**.

No mocks. No reading-the-source-and-hoping. Just a real, multi-process PL under your control, instrumented so you can see what ran where and when.

The product is the **instructions**, not any single fix. `.claude/` — the skills and invariants Claude Code reads on startup — *is* the harness; `scripts/` and `packages/` are the tools it reaches for. And the instructions weren't hand-written — they were tuned by a loop (below).

## Getting started

The harness branches throwaway worktrees off a **read-only PrairieLearn checkout**, so clone PL beside this repo. The default location is a sibling directory named **`PrairieLearn/`** (capital P) — if you name it anything else, point `$PL_MAIN` at it.

```bash
git clone https://github.com/PrairieLearn/PrairieLearn   # sibling dir named PrairieLearn/ (or set $PL_MAIN)
git clone <this-repo> && cd prairielearn-debug
./scripts/build-image.sh        # build the PL image, our way (once; ~4–5GB)
gh auth status                  # the gh CLI must be authenticated (used to read issues; required for the fork flow)
claude
```

That's it. Claude Code reads `.claude/` automatically. Then tell it what to do.

## Two ways to use it

**1. Debug an issue** — reproduce, trace, classify, fix, verify. Stops at a human-readable fix summary.

```text
> /debug-issue <issue-number>
```

**2. Contribute a fix (fork-only)** — find a real bug with no open PR, fix it, and publish it as an issue + PR **on your own fork** (never upstream PrairieLearn), packaged as a proposal a maintainer could copy over.

```text
> /contribute              # discover a candidate, or:
> /contribute <issue-number>
```

The contribute flow is **opt-in** and **fork-only by construction**: it pushes to a `fork` remote and runs `gh` against your fork, and a hook (`guard-upstream-push.sh`) hard-blocks any push/PR/issue to upstream. It proves the fix two ways — PL's **own** vitest/pytest (a regression test that fails before and passes after) plus the harness's before/after evidence — before anything is published, and only on your explicit go-ahead. See [.claude/reference/contributing-upstream.md](.claude/reference/contributing-upstream.md).

## What it does

- **Boots a real PL** in Docker and runs *your* code with hot-reload — Node, the Python zygote, Postgres, the works.
- **Traces every layer** into one sortable timeline (`<time> <corr-id> <where> <what>`). A shared `call_id` even lines up the Node and Python sides of a single grading call across the process boundary.
- **Slices** — pulls one function out and drives it with crafted inputs when that's the smallest thing that shows the bug. The fast inner loop.
- **Drives the browser** with Playwright — personas, render-gating, token-cheap before/after screenshots.
- **Proves & proposes** — runs PL's own test suite against the fix and packages a human-readable issue + PR on your fork.
- **Stays clean** — the harness and PL's source are read-only (hooks *hard-block* writes to PL main and pushes to upstream); every edit lands in a disposable worktree.

## The skills

Type `/` in Claude Code:

- **`/debug-issue N`** — the full journey: reproduce → trace → classify → fix → verify.
- **`/contribute [N]`** — discover (or take) a no-PR bug, fix it, and open a fork-only issue + PR with dual-test proof.
- **`/slice`** — isolate one function and exercise it with instrumented inputs and outputs.
- **`/trace`** — concentric timestamped logging across the running app (`--seam` wires the TS⇄Python boundary).
- **`/journey-run`** — host Playwright: personas, render-gating, before/after shots.
- **`/red-team`** — adversarial bug-hunt of a diff before you trust it.
- **`/tune`** — one eval-driven instruction-tuning iteration on the harness itself.

## How it was built

The `.claude/` instructions are the residue of an **eval-driven tuning loop** (the `/tune` skill + `evals/`):

1. A **blind** Claude sub-agent gets a `/tmp` workspace with only the instructions and a *scrubbed* bug report — no access to the real fix, the loop, or this repo's history.
2. It has to reproduce and fix the bug **empirically**.
3. A **blind judge** compares its diff to the actually-merged fix (`evals/bin/grade-oracle.sh` can grade against the merged PR's own test).
4. Wherever the blind agent went wrong, some instruction was too soft — fix it **generally** (never overfit to the one bug), throw the code away, repeat.

Two no-change solves in a row is the goal: the instructions are good enough that a fresh agent lands the fix on its own.

## How it works

Claude Code reads `.claude/` on startup:

- **CLAUDE.md** — the always-loaded invariants: *empirical, not static* · *smallest sufficient layer* · *one timeline* · *boot once, reset state*.
- **skills/** — the slash commands above.
- **rules/** — the journey contract, the worktree boundary, and the generalization law that keeps the instructions from overfitting.
- **reference/** — how PL flows (*what* you trace), every trace seam (*where* to inject), the boot model (*how* to run it), and the contribute contract (*how* to propose a fix on your fork).
- **hooks/** — write-guard (no edits to PL main), upstream-push-guard (no pushes/PRs to upstream), and cleanup.

The runtime: build the image once (keyed to the commit under test), keep the stack **warm**, and reset state from a golden-template DB in ~14s between runs — never `down`/`up`. Bugs reproduce at the smallest layer that shows them: a host slice, a unit test, or the full browser-and-DB journey. The app runs on host **127.0.0.1:3010**.

## Layout

```text
.claude/   CLAUDE.md · skills/ · rules/ · reference/ · hooks/
scripts/   build-image · spawn-journey · inject-trace · run-journey · run-pl-tests · share-journey · db-reset · cleanup · ...
packages/  debug (@pldebug/trace — the TS + Python trace spine) · dev-tools (journey helpers + trace-reader)
templates/ journey scaffolding (setup.sh, scenario.ts, slice-probe.*) + contribute bodies (issue-body.md, pr-body.md)
evals/     the tuning cases (scrubbed bug + accepted fix) + bin/ that built the instructions
journeys/  per-journey history (tracked in git): reproduction.md, setup.sh, scenario.ts, issue-body.md, pr-body.md
```

## Requirements

Docker · Git · Node · the `gh` CLI (**authenticated**) · `jq` · ~5GB disk · Claude Code (installed + authenticated) · a **PrairieLearn checkout** beside this repo named `PrairieLearn/` (or `$PL_MAIN`). For the contribute flow: a GitHub account (a fork of PrairieLearn is created automatically on first use).
