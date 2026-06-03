# PrairieLearn Debug Harness

Reproduce, trace, and fix one PrairieLearn issue/PR at a time. Clone PL into a git worktree, take full control of the code, drive it with Playwright, and stitch every layer into **one timestamped timeline** so you can see what ran where and when.

PL is a multi-process, multi-language system (Node/Express → Python zygote → grader/workspace hosts → Postgres/Redis/S3). Bugs hide *between* layers. The harness exists to make those seams observable.

## Pipeline: PRE-FLIGHT → GATHER → SCAN → CLASSIFY → BUILD

One journey, start to finish, no skipping. The **debug-issue** skill drives it; the rules file is the contract.

1. **PRE-FLIGHT** — read the issue, write `reproduction.md`, name the **ring-0 suspect file** (code closest to the bug). No execution yet.
2. **GATHER** — `spawn-journey.sh` makes the worktree + journey; edit `setup.sh` to seed the broken state.
3. **SCAN** — write `scenario.ts`, inject tracing closest to the issue, `run-journey.sh` to reproduce.
4. **CLASSIFY** — root cause from the sorted trace + screenshots + DB diff. Widen the trace field only if the narrow ring missed.
5. **BUILD** — fix in the worktree, re-run with `--variant after-fix`, compare before/after.

**Gates:** don't SCAN until GATHER reproduces the setup; don't BUILD until SCAN reproduces the *bug* and CLASSIFY names the cause with evidence.

## Load-Bearing Invariants

- **One journey at a time.** No parallel debugging. Finish, tear down, then the next. Clarity > speed.
- **Three spaces, one mutable.** Harness repo (here) and **PL main** (`$PL_MAIN`, default `/Users/adamsohn/Projects/Temp/PrairieLearn`) are read-only. *All* PL edits go in the worktree `/tmp/prairielearn-debug-worktrees/<id>/prairielearn/`. A hook hard-blocks writes to PL main — that's not a guideline, it's enforced.
- **Total license inside the worktree.** The boundary above says *where* you may edit; this says *how freely*: **anything goes in the worktree to make setup work and reproduce/fix the bug.** Rewrite PL source, patch the Dockerfile, pin or add dependencies, edit migrations, change config, add a shim, stub a flaky external call, or temporarily disable a check that blocks boot. The worktree is disposable and the trace injection is reverted at the end — so don't be conservative. If the app won't start or the bug won't reproduce, changing PL's own code is the expected move, not a last resort. This license is the freedom to **get unstuck** — touch anything to make it boot and reproduce. It does not change the *shape* of the eventual bug fix, which still follows **Smallest sufficient fix** below; nor does it loosen surgical *trace* injection, which still follows the concentric ring model.
- **Concentric tracing.** Start at ring 0 (the suspect code). Widen to ring 1 (its boundary) / ring 2 (whole layer) *only on a miss*. A 5000-line trace you can't read is a failure. See `packages/debug/README.md`.
- **One timeline.** Every layer appends to `/tmp/prairielearn-debug/<id>/logs/trace.log` with an ISO-ms timestamp first and a correlation id. `sort` it for true cross-process order. Carry the `call_id` across the TS⇄Python boundary or you can't line up the two sides — `inject-trace.sh --seam` wires that carry (server request-id → code-caller stamp → zygote read), validated on the warm stack.
- **Boot once; reset state, not containers.** The running stack is the backbone — build the image once for the commit under test (run-journey rebuilds it only when that commit changes) and keep it **warm** across iterations (a cold boot is minutes). Get *fresh state* each run by resetting the DB from a **golden template** (+ flush Redis/S3) — seconds, not a `down`/`up`. Stale *state* causes false repros; stale *containers* just waste time. A boot that won't work is a **P0 harness bug to fix** (override the Dockerfile/config in our space — never PL main), never a reason to downgrade to reading code. See [reference/boot-and-state.md](./reference/boot-and-state.md).
- **Render-gate the browser.** Never screenshot a blank/500 and call it fine. Never wait on `networkidle` — PL's socket keeps it from firing.
- **Empirical evidence, not reasoning.** This harness exists to *run PL under your control and watch what happens.* Reproduce and verify by **running the code with injected timestamped trace logs** (ring 0 first) and, for any rendered surface, **before/after image capture** — the trace timeline and the screenshots are the evidence. Reasoning from source is a *hypothesis to test by running*, never a substitute. You have total license to inject logs and change any code to make the behavior observable (see "Total license"). If you cannot run it, the harness is broken — fix the harness (boot path, deps) rather than fall back to reading code and calling it done.
- **Reproduce before you fix; verify after.** A fix without an empirical before/after — trace evidence, and an image diff for any visual bug — is a guess.
- **Smallest sufficient layer.** Run-and-observe at the smallest layer that *exhibits* the bug. The default move is **slice isolation** (the **slice** skill): pull the suspect function/module out of the app and drive it directly with crafted inputs, tracing its **inputs, intermediates, and return** against expected values — the first intermediate that diverges is the bug. Use the rendered page with screenshots when the bug is visual (you cannot see a rendering bug without rendering); the full browser/DB journey only when the bug *needs* the browser or DB. "Smallest" scales the layer; it never means *don't run it*. When you isolate a slice, **replicate its runtime assumptions** (working directory, resource paths, env), and if its module pulls heavy deps you can't load, cut the function free or stub them — "won't import" is not a reason to fall back to reasoning.
- **Smallest sufficient fix.** Find the smallest change that makes the symptom disappear — often that is *removing* code, not adding it. But smallest ≠ partial: also **retire what the fix makes redundant** and keep a **single source of truth** — when you change how a condition is represented, trace its existing consumers and consolidate rather than leaving two fields that encode the same fact. Don't add machinery the fix is meant to remove; do leave the code coherent. A param now passed one constant value, or a branch that can no longer execute, is **dead code the fix created — remove it** ("defensive" is for inputs that can still occur, not an impossible state). Then red-team your own fix against sibling inputs in the same class: does it re-create the failure for a neighbor?

## Layout

```text
.claude/
  CLAUDE.md            (this — orientation + invariants)
  settings.json        (hooks: write-guard, cleanup-on-stop)
  hooks/               (guard-worktree-writes, track-pid, cleanup-on-stop)
  reference/
    architecture-patterns.md (how PL flows: request/question/grading/sync — WHAT you're tracing)
    control-surfaces.md     (every trace seam + Playwright surface — WHERE to inject)
    boot-and-state.md       (boot PL once + warm + golden-template reset — HOW to run it)
  rules/               (journey-workflow, worktree-boundaries, generalize)
  skills/              (debug-issue, slice, trace, journey-run, red-team)
scripts/
  build-image.sh       (build pl-debug image our way — overrides PL's Dockerfile in our space)
  spawn-journey.sh     (issue/PR → worktree + journey templates)
  inject-trace.sh      (install trace spine; --wide for whole-layer; --revert)
  run-journey.sh       (warm boot + golden reset + host Playwright + capture; --variant, --ring N, --teardown)
  db-reset.sh          (golden-template state reset, ~14s) · pl-entrypoint.sh (boot override: named DB)
  cleanup.sh           (down + worktree remove + artifacts)
packages/
  debug/               (@pldebug/trace — TS + Python trace spine)
  dev-tools/           (Playwright journey helpers + trace-reader)
docker-compose.yml     (postgres, redis, s3, app built from the worktree)
templates/             (journey scaffolding: setup.sh, scenario.ts)
journeys/<id>/         (per-journey: journey.json, reproduction.md, setup.sh, scenario.ts)
```

## Skills

- **debug-issue** — the full-journey orchestrator (`/debug-issue N`).
- **slice** — isolate a function/module and exercise it with instrumented inputs/intermediates/outputs; the fastest empirical (inner) loop.
- **trace** — concentric timestamped logging; the core debugging loop.
- **journey-run** — Playwright: personas, render-gating, before/after screenshots.
- **red-team** — adversarial bug-hunt of a diff/PR before you trust a fix.

## Commands

```bash
./scripts/build-image.sh                          # once (+ npm install + npx playwright install chromium)
./scripts/spawn-journey.sh --issue 12345          # or --pr 67890 | --local (self-contained workspace: in-tree PL + issue.md)
./scripts/inject-trace.sh  --worktree <wt>        # spine; --seam wires the TS⇄Python boundary; --wide for ring 2
./scripts/run-journey.sh   --issue 12345          # warm; --variant after-fix | --ring 1 | --teardown
./scripts/cleanup.sh       --issue 12345          # --keep-artifacts
```

## Don't

- Don't edit PL main, or the harness repo while debugging an issue (worktree only).
- Don't parallelize journeys or skip health checks. *Do* keep the stack warm and reset state from the golden template between runs — don't cold `down`/`up` each time.
- Don't trace the whole app first — go ring 0 outward.
- Don't trust a passing scenario as a repro until it has actually shown the reported failure.
- Don't create, finish, or post a GitHub PR/issue without the user's explicit go-ahead. Produce the human-readable fix summary; stop there.

## Reference first

Before designing a journey's logging or scenario, read both: **[reference/architecture-patterns.md](./reference/architecture-patterns.md)** for *what* the code does and how it flows (request/question/grading/sync lifecycles and the seams where bugs hide), and **[reference/control-surfaces.md](./reference/control-surfaces.md)** for *where* to inject (every trace seam + Playwright surface) and how to correlate them.

---
*Keep this file under 250 lines. It's the always-loaded index, not a manual — generalize, prioritize invariants over detail, and push specifics into `reference/`, `rules/`, or a skill. When a section grows past a few lines, move it out and link it.*
