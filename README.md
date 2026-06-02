# PrairieLearn Debug Harness

Reproduce, **trace**, and fix one [PrairieLearn](https://github.com/PrairieLearn/PrairieLearn) issue/PR at a time. Take total control of a **real, running** PrairieLearn: boot it in Docker, run *your* worktree's code with hot-reload, inject precise-timestamped debug logs across every layer — Node, SQL, the TS⇄Python boundary, the zygote — and drive it with Playwright, capturing token-optimized screenshots and one merged timeline so you can see what ran where and when.

PL is a multi-process, multi-language system; bugs hide *between* layers (a swallowed Python exception, a race across the code-caller, an N+1 query). This harness makes those seams observable — empirically, by running it, not by reading code.

## One-time setup

```bash
./scripts/build-image.sh              # build pl-debug:base our way (~5GB, once)
npm install                           # host-side journey runner (Playwright + sharp)
npx playwright install chromium
```

## Quick start (a journey)

```bash
./scripts/spawn-journey.sh --issue 12345     # worktree + journey scaffold (or --pr N)
# in journeys/issue-12345/: fill reproduction.md, setup.sh, scenario.ts
./scripts/inject-trace.sh --worktree /tmp/prairielearn-debug-worktrees/issue-12345/prairielearn
# add ring-0 trace() calls in the suspect file
./scripts/run-journey.sh --issue 12345       # boots warm, resets state, runs the scenario, captures
# inspect /tmp/prairielearn-debug/issue-12345/  (screenshots/*.jpg, logs/trace.log)
# fix in the worktree (hot-reloads), then:
./scripts/run-journey.sh --issue 12345 --variant after-fix
./scripts/run-journey.sh --issue 12345 --teardown   # stop the warm stack when done
```

With Claude Code: `/debug-issue 12345` drives the whole thing.

## The ideas that make it work

- **Empirical, not static.** Reproduce and verify by *running* the code with injected timestamped logs and screenshots — reading source is a hypothesis to test. Reach for the smallest layer that *exhibits* the bug (often **slice isolation**: pull one function out and exercise it; the `slice` skill), up to the full browser journey.
- **One timeline.** Every layer appends to `…/logs/trace.log` with an ISO-ms timestamp first and a correlation id; `sort` gives true cross-process order, and a shared `call_id` lines up the Node and Python sides of a grading call. See [packages/debug/README.md](packages/debug/README.md).
- **Concentric tracing.** Start at **ring 0** (closest to the issue); widen to ring 1/2 *only on a miss*. `inject-trace.sh --wide` opens the whole-layer field.
- **Boot once, reset state.** Build the image once; keep the stack **warm**; reset state from a golden template DB in ~14s — never `down`/`up` per run. See [.claude/reference/boot-and-state.md](.claude/reference/boot-and-state.md).
- **Token-cheap evidence.** Screenshots are downscaled (~1024px) low-quality JPEGs — Claude tokenizes by dimensions, so a shot costs ~hundreds of tokens, not thousands.

## Skills (Claude-driven)

| Skill | Drives |
|---|---|
| **debug-issue** | the full PRE-FLIGHT → BUILD journey |
| **slice** | isolate a function/module, exercise it with instrumented I/O — the fast inner loop |
| **trace** | concentric timestamped logging across the running app |
| **journey-run** | host Playwright: personas, render-gating, token-optimized before/after shots |
| **red-team** | adversarial bug-hunt of a diff/PR before you trust a fix |
| **tune** | eval-driven self-improvement: a blind agent solves a closed issue, we improve the harness |

## Layout

```text
.claude/   CLAUDE.md · settings.json · hooks/ · reference/ (architecture-patterns, control-surfaces,
           boot-and-state) · rules/ (journey-workflow, worktree-boundaries, generalize) · skills/
scripts/   build-image · spawn-journey · inject-trace · run-journey · db-reset · pl-entrypoint · cleanup
packages/  debug (@pldebug/trace, TS+Python spine) · dev-tools (journey helpers + trace-reader)
templates/ setup.sh · scenario.ts · slice-probe.{py,ts} · journey.json
docker-compose.yml · package.json · playwright.config.ts · evals/ (tuning cases) · journeys/<id>/
```

## How it stays clean

Three spaces, one mutable: the **harness repo** and **PL main** (`$PL_MAIN`) are read-only; all PL edits go in the **worktree** (full license there — patch anything to get it running). A PreToolUse hook *hard-blocks* writes to PL main. We never modify PL's image/Dockerfile in place — `build-image.sh` overrides it in our space. State (not containers) is reset between runs via the golden template.

## Requirements

Docker · Git · Node · `gh` CLI · `jq` · `npm install` brings the host-side runner (Playwright + chromium + sharp) · ~5GB disk for the image.

## Reference

- [.claude/reference/architecture-patterns.md](.claude/reference/architecture-patterns.md) — how PL flows (what you're tracing).
- [.claude/reference/control-surfaces.md](.claude/reference/control-surfaces.md) — every trace seam + Playwright surface (where to inject).
- [.claude/reference/boot-and-state.md](.claude/reference/boot-and-state.md) — boot PL + golden-template reset (how to run it).
- [.claude/CLAUDE.md](.claude/CLAUDE.md) — orientation + load-bearing invariants.

## Notes

- The image build is heavy (~5GB) but one-time; rebuild only when PL's Dockerfile/deps change. Code changes reach the container via the worktree source mount (hot-reload) — no rebuild.
- Host port defaults to `127.0.0.1:3010` (IPv4, free port — a process on `[::1]:PORT` would otherwise shadow `localhost` and a `200` could lie; the harness verifies the page title).
