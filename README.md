# PrairieLearn Debug Harness

A debugging harness for [PrairieLearn](https://github.com/PrairieLearn/PrairieLearn), driven by Claude Code. Point it at a bug and it boots a **real** PrairieLearn, reproduces the bug by *running* it — timestamped trace logs across every layer, screenshots, one merged timeline — and fixes it in a throwaway worktree.

No mocks. No reading-the-source-and-hoping. Just a real, multi-process PL under your control, instrumented so you can see what ran where and when.

The product is the **instructions**, not any single fix. `.claude/` — the skills and invariants Claude Code reads on startup — *is* the harness; `scripts/` and `packages/` are the tools it reaches for. And the instructions weren't hand-written — they were tuned by a loop (below).

## Getting started

The harness branches throwaway worktrees off a **read-only PrairieLearn checkout**, so clone PL beside this repo (or point `$PL_MAIN` at an existing checkout):

```bash
git clone https://github.com/PrairieLearn/PrairieLearn   # the source under test (a sibling dir; or set $PL_MAIN)
git clone <this-repo> && cd prairielearn-debug
./scripts/build-image.sh        # build the PL image, our way (once; ~5GB)
claude
```

That's it. Claude Code reads `.claude/` automatically. Then tell it what to debug:

```
> /debug-issue 14739
```

It reproduces the bug empirically, names the root cause from the evidence, fixes it in an isolated worktree, and shows you before vs. after.

## What it does

- **Boots a real PL** in Docker and runs *your* code with hot-reload — Node, the Python zygote, Postgres, the works.
- **Traces every layer** into one sortable timeline (`<time> <corr-id> <where> <what>`). A shared `call_id` even lines up the Node and Python sides of a single grading call across the process boundary.
- **Slices** — pulls one function out and drives it with crafted inputs when that's the smallest thing that shows the bug. The fast inner loop.
- **Drives the browser** with Playwright — personas, render-gating, token-cheap before/after screenshots.
- **Stays clean** — the harness and PL's source are read-only (a hook *hard-blocks* writes to them); every edit lands in a disposable worktree.

## The skills

Type `/` in Claude Code:

- **`/debug-issue N`** — the full journey: reproduce → trace → classify → fix → verify.
- **`/slice`** — isolate one function and exercise it with instrumented inputs and outputs.
- **`/trace`** — concentric timestamped logging across the running app (`--seam` wires the TS⇄Python boundary).
- **`/journey-run`** — host Playwright: personas, render-gating, before/after shots.
- **`/red-team`** — adversarial bug-hunt of a diff before you trust it.

## How it was built

The `.claude/` instructions are the residue of an **eval-driven tuning loop**:

1. A **blind** Claude sub-agent gets a `/tmp` workspace with only the instructions and a *scrubbed* bug report — no access to the real fix, the loop, or this repo's history.
2. It has to reproduce and fix the bug **empirically**.
3. A **blind judge** compares its diff to the actually-merged fix.
4. Wherever the blind agent went wrong, some instruction was too soft — fix it **generally** (never overfit to the one bug), throw the code away, repeat.

Run it across many subsystems until a fresh agent solves cleanly:

```
manual-grading breadcrumb    browser journey   → exact-match fix; enabled the whole browser path
rubric save reload           browser (reused)  → solved with zero new setup; +1 generalized rule
pl-drawing numeric label     host slice        → cheapest solve, no Docker; no change needed
access-control date parsing  TS slice          → essentially the exact merged fix; no change needed
```

Two no-change solves in a row is the goal: the instructions are good enough that a fresh agent lands the fix on its own.

## How it works

Claude Code reads `.claude/` on startup:

- **CLAUDE.md** — the always-loaded invariants: *empirical, not static* · *smallest sufficient layer* · *one timeline* · *boot once, reset state*.
- **skills/** — the slash commands above.
- **rules/** — the journey contract, the worktree boundary, and the generalization law that keeps the instructions from overfitting.
- **reference/** — how PL flows (*what* you trace), every trace seam (*where* to inject), and the boot model (*how* to run it).
- **hooks/** — write-guards and cleanup.

The runtime: build the image once (keyed to the commit under test), keep the stack **warm**, and reset state from a golden-template DB in ~14s between runs — never `down`/`up`. Bugs reproduce at the smallest layer that shows them: a host slice, a unit test, or the full browser-and-DB journey.

## Layout

```
.claude/   CLAUDE.md · skills/ · rules/ · reference/ · hooks/
scripts/   build-image · spawn-journey · inject-trace · run-journey · db-reset · ...
packages/  debug (@pldebug/trace — the TS + Python trace spine) · dev-tools (journey helpers + trace-reader)
evals/     the tuning cases (scrubbed bug + accepted fix) that built the instructions
```

## Requirements

Docker · Git · Node · the `gh` CLI · `jq` · ~5GB disk · Claude Code (installed + authenticated) · a **PrairieLearn checkout** beside this repo (or `$PL_MAIN`).
