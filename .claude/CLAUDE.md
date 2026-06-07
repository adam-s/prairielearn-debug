# PrairieLearn Debug Harness

Reproduce, trace, and fix one PrairieLearn issue/PR at a time. Clone PL into a git worktree, take full control of the code, drive it with Playwright, and stitch every layer into **one timestamped timeline** so you can see what ran where and when.

PL is a multi-process, multi-language system (Node/Express → Python zygote → grader/workspace hosts → Postgres/Redis/S3). Bugs hide *between* layers. The harness exists to make those seams observable.

## Pipeline: PRE-FLIGHT → GATHER → SCAN → CLASSIFY → BUILD → REFLECT · (+CONTRIBUTE before REFLECT, opt-in)

One journey, start to finish, no skipping. The **debug-issue** skill drives it; the rules file is the contract.

1. **PRE-FLIGHT** — read the issue, write `reproduction.md`, name the **ring-0 suspect file** (code closest to the bug). No execution yet.
2. **GATHER** — `spawn-journey.sh` makes the worktree + journey; edit `setup.sh` to seed the broken state.
3. **SCAN** — write `scenario.ts`, inject tracing closest to the issue, `run-journey.sh` to reproduce.
4. **CLASSIFY** — root cause from the sorted trace + screenshots + DB diff. Widen the trace field only if the narrow ring missed.
5. **BUILD** — fix in the worktree, re-run with `--variant after-fix`, compare before/after.
6. **CONTRIBUTE** *(opt-in — the **contribute** skill)* — prove it with PL's own tests + harness evidence (**any change a user sees rendered — layout *or* text/label/message/hint — → required before/after screenshots, even when the same fix also changes logic**; hosted via `upload-evidence.sh`), **justify correctness and bound the blast radius** in the PR (before→after code, why-correct, callers traced), then publish an issue + PR **on your fork** (each linking to the original upstream issue), and **tear down** after. Off by default; runs only on explicit go-ahead.
7. **REFLECT** *(always — [rules/generalize.md](./rules/generalize.md))* — close every journey (real issues too) by asking what **generalized** instruction change would help a future blind agent; apply only what generalizes, adds no contradiction, and leaves the set leaner — else change nothing.

**Gates:** don't SCAN until GATHER reproduces the setup; don't BUILD until SCAN reproduces the *bug* and CLASSIFY names the cause with evidence.

## Load-Bearing Invariants

- **One journey at a time.** No parallel debugging. Finish, tear down, then the next. Clarity > speed.
- **Three spaces, one mutable.** Harness repo (here) and **PL main** (`$PL_MAIN`, default: a sibling `PrairieLearn/` checkout) are read-only. *All* PL edits go in the worktree `/tmp/prairielearn-debug-worktrees/<id>/prairielearn/`. A hook hard-blocks writes to PL main — that's not a guideline, it's enforced.
- **Total license inside the worktree.** The boundary above says *where* you may edit; this says *how freely*: **anything goes in the worktree to make setup work and reproduce/fix the bug.** Rewrite PL source, patch the Dockerfile, pin or add dependencies, edit migrations, change config, add a shim, stub a flaky external call, or temporarily disable a check that blocks boot. The worktree is disposable and the trace injection is reverted at the end — so don't be conservative. If the app won't start or the bug won't reproduce, changing PL's own code is the expected move, not a last resort. This license is the freedom to **get unstuck** — touch anything to make it boot and reproduce. **The same total license extends to observability**, and that is its most important use: to *see* what actually happens, rewrite **any and all** code to force the real subject into an observable state — make the genuine shapes/canvas/page/widget actually **render** so you can screenshot *them* (force-draw the canvas, disable a guard or feature-flag that suppresses the render, hard-code inputs, inline a client asset, mount a package, add a route) and **emit debug logs to file** at exactly the points you need (write timestamped lines to the artifacts dir). The bar is: real visual rendering you can screenshot **and** real execution traces in a file. If the true artifact won't render or won't reveal its state, that is a code problem to **fix by editing code until it does** — never substitute a mockup, a static HTML reconstruction, a stubbed/blank canvas, or reasoning for an actual rendered-and-screenshotted / logged-to-file observation. It does not change the *shape* of the eventual bug fix, which still follows **Smallest sufficient fix** below; nor does it loosen surgical *trace* injection, which still follows the concentric ring model.
- **Concentric tracing.** Start at ring 0 (the suspect code). Widen to ring 1 (its boundary) / ring 2 (whole layer) *only on a miss*. A 5000-line trace you can't read is a failure. See `packages/debug/README.md`.
- **One timeline.** Every layer appends to `/tmp/prairielearn-debug/<id>/logs/trace.log` with an ISO-ms timestamp first and a correlation id. `sort` it for true cross-process order. Carry the `call_id` across the TS⇄Python boundary or you can't line up the two sides — `inject-trace.sh --seam` wires that carry (server request-id → code-caller stamp → zygote read), validated on the warm stack.
- **Boot once; reset state, not containers.** The running stack is the backbone — build the image once for the commit under test (run-journey rebuilds it only when that commit changes) and keep it **warm** across iterations (a cold boot is minutes). Get *fresh state* each run by resetting the DB from a **golden template** (+ flush Redis/S3) — seconds, not a `down`/`up`. Stale *state* causes false repros; stale *containers* just waste time. A boot that won't work is a **P0 harness bug to fix** (override the Dockerfile/config in our space — never PL main), never a reason to downgrade to reading code. See [reference/boot-and-state.md](./reference/boot-and-state.md).
- **Real issues run against current upstream master.** Reproduce and fix a real bug on `origin/master` (current upstream) — `spawn-journey --issue` fetches and bases the branch there (override with `--base`), so the repro matches what users have and a fork PR applies cleanly. **Exception:** the **tune** eval deliberately pins each case's own commit (training on a closed issue, not real-issue work).
- **Render-gate the browser — on the actual subject.** Never screenshot a blank/500 and call it fine. A screenshot is evidence only if it shows the **real artifact under discussion, drawn by the running application** — if the subject is a shape/canvas/plot/chart/diagram/widget, that artifact must be visibly *drawn* (gate on it: the `<canvas>` has non-blank pixels, the expected shape / SVG / DOM node is present) before you capture, and you screenshot **that element**. **Never reconstruct the artifact in a static or mock page, never stub the canvas, never screenshot a text stand-in for a visual thing** — an image that doesn't actually render what you're claiming is a *false positive*, the worst possible evidence. If the real thing won't render, that's a code/observability problem to **fix** (see Total license — force it to render), not to paper over with an approximation. **For anything involving shapes/geometry (drawing, canvas, plot, coordinates), the bar is pixel-perfect: guarantee the drawn output matches the expected geometry exactly — verify with a pixel-level before/after image comparison or exact coordinate/tolerance assertions, never "looks about right."** Never wait on `networkidle` — PL's socket keeps it from firing.
- **Empirical evidence, not reasoning.** This harness exists to *run PL under your control and watch what happens.* Reproduce and verify by **running the code with injected timestamped trace logs** (ring 0 first) and, for any rendered surface, **before/after image capture** — the trace timeline and the screenshots are the evidence. Reasoning from source is a *hypothesis to test by running*, never a substitute. **Web search** (WebSearch/WebFetch) is available and is occasionally the fastest way to pin an *external* cause — a browser-engine version regression, a library quirk, a spec edge — but it too only informs the hypothesis; you still reproduce empirically. You have total license to inject logs and change any code to make the behavior observable (see "Total license"). If you cannot run it, the harness is broken — fix the harness (boot path, deps) rather than fall back to reading code and calling it done.
- **Reproduce before you fix; verify after.** A fix without an empirical before/after — trace evidence, and **before/after screenshots whenever the fix touches a rendered surface** (judged by what the *fix* changes, not by whether the bug first looked visual) — is a guess.
- **Detect systemic problems; escalate and widen the blast radius (then re-test wider).** Two signals mean the problem is bigger than your current framing: (a) the **same operation fails the same way ~2–3 times** — a failure *loop* is information, not a reason to retry it again; and (b) the **same defect appears in more than one place** (duplicated logic, two fields encoding one fact, a value that's wrong wherever it's read). When either fires, **stop grinding the narrow path and change altitude**: diagnose the root cause with observability (logs-to-file; see Total license) or a more reliable layer (slice/unit instead of a flaky UI), then **deliberately widen the scope to fix the class, not just the instance** — and let the change, and (when publishing) the PR, grow to match the real problem. **Escalation is allowed and expected** for systemic bugs; a forced narrow fix that leaves siblings broken, or an hour spent re-running a crashing step, is the worse outcome. A wider blast radius **demands wider verification**: re-run the **existing tests broadly** (the full suite, compared against base — not just the one test you wrote) so widening fixes the class without regressing neighbors.
- **Smallest sufficient layer.** Run-and-observe at the smallest layer that *exhibits* the bug. The default move is **slice isolation** (the **slice** skill): pull the suspect function/module out of the app and drive it directly with crafted inputs, tracing its **inputs, intermediates, and return** against expected values — the first intermediate that diverges is the bug. Use the rendered page with screenshots when the bug is visual (you cannot see a rendering bug without rendering); the full browser/DB journey only when the bug *needs* the browser or DB. "Smallest" scales the layer; it never means *don't run it*. When you isolate a slice, **replicate its runtime assumptions** (working directory, resource paths, env), and if its module pulls heavy deps you can't load, cut the function free or stub them — "won't import" is not a reason to fall back to reasoning.
- **Smallest sufficient fix.** Find the smallest change that makes the symptom disappear — often that is *removing* code, not adding it. But smallest ≠ partial: also **retire what the fix makes redundant** and keep a **single source of truth** — when you change how a condition is represented, trace its existing consumers and consolidate rather than leaving two fields that encode the same fact. Don't add machinery the fix is meant to remove; do leave the code coherent. A param now passed one constant value, or a branch that can no longer execute, is **dead code the fix created — remove it** ("defensive" is for inputs that can still occur, not an impossible state). Then red-team your own fix against sibling inputs in the same class: does it re-create the failure for a neighbor?

## Layout

```text
.claude/
  CLAUDE.md            (this — orientation + invariants)
  settings.json        (hooks: write-guard, upstream-push-guard, cleanup-on-stop)
  hooks/               (guard-worktree-writes, guard-upstream-push, track-pid, cleanup-on-stop)
  reference/
    architecture-patterns.md (how PL flows: request/question/grading/sync — WHAT you're tracing)
    control-surfaces.md     (every trace seam + Playwright surface — WHERE to inject)
    boot-and-state.md       (boot PL once + warm + golden-template reset — HOW to run it)
    contributing-upstream.md (discover → fix → fork-only issue+PR; PL conventions — the CONTRIBUTE contract)
  rules/               (journey-workflow, worktree-boundaries, generalize)
  skills/              (debug-issue, contribute, slice, trace, journey-run, red-team, tune)
scripts/
  build-image.sh       (build pl-debug image our way — overrides PL's Dockerfile in our space)
  spawn-journey.sh     (issue/PR → worktree + journey templates; --local)
  inject-trace.sh      (install trace spine; --seam for TS⇄Python; --wide for whole-layer; --revert)
  run-journey.sh       (warm boot + golden reset + host Playwright + capture; --variant, --ring N, --package, --teardown)
  run-pl-tests.sh      (run PL's OWN vitest/pytest in the warm container — the maintainer-trusted test half)
  share-journey.sh     (CONTRIBUTE: fork-only push + issue + PR; never upstream)
  db-reset.sh          (golden reset, ~14s) · pl-entrypoint.sh · load-course.sh · slice-run.sh · seam-patch.py
  cleanup.sh           (down + worktree remove + artifacts)
packages/
  debug/               (@pldebug/trace — TS + Python trace spine)
  dev-tools/           (Playwright journey helpers + trace-reader)
docker-compose.yml     (single warm `pl` service; worktree source mounted over the baked image)
templates/             (journey scaffolding: setup.sh, scenario.ts, slice-probe.*; contribute: issue-body.md, pr-body.md)
evals/                 (tuning cases + bin/ — drives the tune skill; the instructions are the product)
journeys/<id>/         (per-journey: journey.json, reproduction.md, setup.sh, scenario.ts; contribute: issue-body.md, pr-body.md)
```

## Skills

- **debug-issue** — the full-journey orchestrator (`/debug-issue N`).
- **contribute** — opt-in, **fork-only**: discover a no-PR bug, fix it, and publish an issue + PR on your fork (never upstream) with dual-test proof. Wraps debug-issue (`/contribute`). See [reference/contributing-upstream.md](./reference/contributing-upstream.md).
- **slice** — isolate a function/module and exercise it with instrumented inputs/intermediates/outputs; the fastest empirical (inner) loop.
- **trace** — concentric timestamped logging; the core debugging loop.
- **journey-run** — Playwright: personas, render-gating, before/after screenshots.
- **red-team** — adversarial bug-hunt of a diff/PR before you trust a fix.
- **tune** — eval-driven instruction-tuning iteration on the harness itself (the instructions are the product).

## Commands

```bash
./scripts/build-image.sh                          # once (+ npm install + npx playwright install chromium)
./scripts/spawn-journey.sh --issue 12345          # or --pr 67890 | --local (self-contained workspace: in-tree PL + issue.md)
./scripts/inject-trace.sh  --worktree <wt>        # spine; --seam wires the TS⇄Python boundary; --wide for ring 2
./scripts/run-journey.sh   --issue 12345          # warm; --variant after-fix | --ring 1 | --teardown
./scripts/cleanup.sh       --issue 12345          # --keep-artifacts

# Contribute flow (opt-in, fork-only — see the contribute skill):
./scripts/run-pl-tests.sh  --issue 12345 <test-path>   # PL's own vitest/pytest in the warm container
./scripts/share-journey.sh --issue 12345 --title "Fix …" \
    --issue-body journeys/issue-12345/issue-body.md --pr-body journeys/issue-12345/pr-body.md   # --dry-run first
```

## Don't

- Don't edit PL main, or the harness repo while debugging an issue (worktree only).
- Don't parallelize journeys or skip health checks. *Do* keep the stack warm and reset state from the golden template between runs — don't cold `down`/`up` each time.
- Don't trace the whole app first — go ring 0 outward.
- Don't trust a passing scenario as a repro until it has actually shown the reported failure.
- Default to stopping at the human-readable fix summary — don't create or post a GitHub PR/issue. Publishing is an **opt-in** step the **contribute** skill performs **fork-only** (never upstream `PrairieLearn/PrairieLearn`) and only on explicit go-ahead; `guard-upstream-push.sh` hard-blocks any push/PR/issue to upstream.
- Don't use the out-of-repo file memory (`~/.claude/.../memory/`). It drifts stale as the code changes and misleads. Keep durable context **in-repo**, versioned beside the code: `.claude/` (skills/rules/reference), `docs/`, or `temp/` (scratch).

## Reference first

Before designing a journey's logging or scenario, read both: **[reference/architecture-patterns.md](./reference/architecture-patterns.md)** for *what* the code does and how it flows (request/question/grading/sync lifecycles and the seams where bugs hide), and **[reference/control-surfaces.md](./reference/control-surfaces.md)** for *where* to inject (every trace seam + Playwright surface) and how to correlate them.

---
*Keep this file under 250 lines. It's the always-loaded index, not a manual — generalize, prioritize invariants over detail, and push specifics into `reference/`, `rules/`, or a skill. When a section grows past a few lines, move it out and link it.*
