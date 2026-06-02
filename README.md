# PrairieLearn Debug Harness

Reproduce, **trace**, and fix one [PrairieLearn](https://github.com/PrairieLearn/PrairieLearn) issue/PR at a time. Clone PL into a git worktree, take full control of the code, drive it with Playwright, and stitch every layer — Node, SQL, the TS⇄Python boundary, the zygote — into **one timestamped timeline** so you can see what ran where and when.

PL is a multi-process, multi-language system. Bugs hide *between* layers (a swallowed Python exception, a race across the code-caller, an N+1 in a query). This harness makes those seams observable.

## Quick start

```bash
./scripts/spawn-journey.sh --issue 12345     # worktree + journey scaffold (or --pr N)
# fill in journeys/issue-12345/{reproduction.md, setup.sh, scenario.ts}
./scripts/inject-trace.sh --worktree /tmp/prairielearn-debug-worktrees/issue-12345/prairielearn
# add ring-0 trace() calls in the suspect file
./scripts/run-journey.sh --issue 12345       # containers + seed + scenario + capture
# inspect /tmp/prairielearn-debug/issue-12345/  (screenshots, logs/trace.log, db-*.sql)
# fix in the worktree, then:
./scripts/run-journey.sh --issue 12345 --variant after-fix
./scripts/cleanup.sh --issue 12345
```

With Claude Code: `/debug-issue 12345` drives the whole thing.

## The two ideas that make it work

**1. One timeline.** Every layer appends to `/tmp/prairielearn-debug/<id>/logs/trace.log` with an ISO-millisecond timestamp first and a correlation id. `sort` gives a true cross-process order; the shared `call_id` lines up the Node and Python sides of a single grading call. See [packages/debug/README.md](packages/debug/README.md).

**2. Concentric tracing.** Don't instrument the whole app. Start at **ring 0** — the code closest to the issue — read the timeline, and widen to ring 1 (its boundary) or ring 2 (the whole layer) *only on a miss*. `inject-trace.sh --wide` opens the full field when you need it.

## Skills (Claude-driven)

| Skill | Drives |
|---|---|
| **debug-issue** | the full PRE-FLIGHT → BUILD journey |
| **trace** | concentric timestamped logging — the core loop |
| **journey-run** | Playwright: personas, render-gating, before/after shots |
| **red-team** | adversarial bug-hunt of a diff/PR before you trust a fix |

## Layout

```text
.claude/  CLAUDE.md · settings.json · hooks/ · reference/ · rules/ · skills/
scripts/  spawn-journey · inject-trace · run-journey · cleanup
packages/ debug (@pldebug/trace) · dev-tools (journey helpers + trace-reader)
templates/ setup.sh · scenario.ts · journey.json
docker-compose.yml   journeys/<id>/
```

## How it stays clean

Three spaces, one mutable: the **harness repo** and **PL main** (`$PL_MAIN`) are read-only; all edits go in the **worktree**. A PreToolUse hook *hard-blocks* writes to PL main — enforced, not just documented. Containers are torn down between runs for fresh state.

## Requirements

Docker · Git · Node (Playwright ships with PL) · `gh` CLI · `jq` · ~5GB disk per journey.

## Reference

- [.claude/reference/control-surfaces.md](.claude/reference/control-surfaces.md) — every trace seam + Playwright surface (read before designing a journey).
- [.claude/CLAUDE.md](.claude/CLAUDE.md) — orientation + load-bearing invariants.
- [.claude/rules/journey-workflow.md](.claude/rules/journey-workflow.md) — the five-phase contract.

## Note on first run

The Docker layer builds PL from the worktree (heavy, version-dependent). The scripts encode corrected paths and trace wiring, but the first end-to-end build against a given PL revision should be validated live — PL's Dockerfile and ports can drift. Port mapping assumes PL listens on container `:3000` (host `:3001`).
