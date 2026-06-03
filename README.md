# PrairieLearn Debug Harness

Reproduce, **trace**, and fix one [PrairieLearn](https://github.com/PrairieLearn/PrairieLearn) bug at a
time — empirically, by running a **real** PL under your control. Boot it in Docker, run your worktree's
code with hot-reload, inject precise-timestamped logs across every layer (Node · SQL · the TS⇄Python
code-caller · the Python zygote), drive it with Playwright, and read **one merged timeline** plus
token-cheap screenshots.

PL is multi-process and multi-language; bugs hide *between* the layers. This harness makes those seams
observable — by running it, not by reading it.

> **The product is the instructions, not any single fix.** `.claude/` (skills + invariants) is what
> drives Claude Code; `scripts/` and `packages/` are the tools it reaches for.

## How it was developed

An **eval-driven tuning loop** (the `tune` skill):

1. A **blind** Claude sub-agent is dropped in a `/tmp` workspace with only the curated `.claude/`
   instructions and a *scrubbed* bug report — no access to the merged fix, the eval frame, or this
   repo's history.
2. It must reproduce the bug **empirically** (run it, slice it, trace it, screenshot it) and produce a fix.
3. A **blind judge** compares its diff to the accepted PR.
4. Wherever the blind agent went wrong, *some instruction* was too soft, missing, or contradictory —
   fix that **generally** (never overfit to the probe), throw the code away, and repeat.

Run across many subsystems (render, grading, authz, elements, date logic, the TS⇄Python seam) until a
fresh agent solves cleanly. The harness you see is the residue of that loop.

## Use it with Claude Code

One-time:

```bash
./scripts/build-image.sh                 # build pl-debug:base (once; ~5GB)
npm install && npx playwright install chromium
```

Then just ask Claude Code — the skills drive everything:

- **`/debug-issue N`** — the full journey: reproduce → trace → classify → fix → verify.
- **`/slice`** — pull one function/module out and exercise it with instrumented I/O; the fast inner loop.
- **`/trace`** — concentric timestamped logging across the running app.
- **`/journey-run`** — host Playwright: personas, render-gating, before/after screenshots.
- **`/red-team`** — adversarial bug-hunt of a diff before you trust it.

Under the hood (Claude runs these for you): `spawn-journey.sh` (worktree + scaffold) → `inject-trace.sh`
(the trace spine; `--seam` wires the TS⇄Python boundary, `--wide` the whole logging layer) →
`run-journey.sh` (warm boot + golden-template state reset + Playwright + capture). Evidence lands in
`/tmp/prairielearn-debug/<id>/` (screenshots + the merged `logs/trace.log`).

## The ideas that make it work

- **Empirical, not static** — reproduce and verify by *running* the code, at the smallest layer that
  exhibits the bug (often a **slice**: one function, crafted inputs), up to the full browser journey.
- **One timeline** — every layer appends `<ISO-ms> <corr> <ring> <where> <what>` to one file; `sort`
  gives true cross-process order, and a shared **call_id** lines up the Node and Python sides of a
  code-caller call (`inject-trace.sh --seam`).
- **Boot once, reset state** — build the image once, keep the stack warm, reset from a golden-template
  DB in ~14s; never `down`/`up` per run.
- **Token-cheap evidence** — screenshots are ~1024px low-quality JPEGs (Claude tokenizes by dimensions).
- **Three spaces, one mutable** — the harness repo and PL main are read-only (a hook *hard-blocks*
  writes to PL main); all PL edits go in a disposable worktree, where anything goes to get it running.

## Layout

```text
.claude/   CLAUDE.md (invariants) · skills/ · rules/ · reference/ (architecture-patterns · control-surfaces · boot-and-state)
scripts/   build-image · spawn-journey · inject-trace (+ seam-patch) · run-journey · db-reset · load-course · cleanup
packages/  debug (@pldebug/trace — TS + Python spine) · dev-tools (journey helpers + trace-reader)
evals/     tuning cases (scrubbed issue + ground-truth) · bin/setup-blind.sh
```

## Requirements

Docker · Git · Node · `gh` CLI · `jq` · ~5GB disk for the image. Host port defaults to `127.0.0.1:3010`
(IPv4, free port — a process on `[::1]:PORT` could otherwise shadow `localhost` and make a `200` lie).
