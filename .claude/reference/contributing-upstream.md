# Contributing a Fix — Fork-Only, Maintainer-Ready

The contract for the **contribute** use case: take a real PrairieLearn bug, fix it in the harness, and publish it as an issue + PR **on the user's own fork** — packaged so an upstream maintainer could review and copy it over. This is the *what* and *why*; the **contribute** skill is the sequence; `scripts/share-journey.sh` is the tool.

> **Prime directive: never *actively* touch upstream.** No issues, PRs, comments, or reviews on `PrairieLearn/PrairieLearn`. Everything lands on the fork. A passive reference **link** to the upstream issue is fine (GitHub generally suppresses fork→parent cross-references). Sharing the result with maintainers is a separate, human-initiated step the harness never takes on its own.

---

## Part A — Discovery funnel (how to pick a candidate)

Optimize for what the harness is uniquely good at: **empirical reproduction + before/after evidence.** A great candidate reproduces deterministically, lives in one place, and takes a *small* fix.

1. **Pull candidates by keyword, not label.** PL has **no `bug` label** — search titles/bodies for `bug`, `broken`, `incorrect`, `wrong`, `fails`, `error`, `crash`, `unexpected`. Skip feature requests, RFCs, redesigns, epics, tracking issues.
2. **Check for an existing PR (prefer none).** Use the GraphQL timeline + PR search below. **Preference: no open PR.** A bug with an existing **open, unmerged** PR is allowed as a **double-up** — solve it *blind*, then judge ours vs theirs (Part H). **Skip** only issues already fixed by a **merged** PR, and anything a maintainer is actively driving. **Difficulty is not a filter** — harder bugs are welcome; keep the fix smallest-sufficient.
   ```bash
   gh api graphql -f query='query{repository(owner:"PrairieLearn",name:"PrairieLearn"){issue(number:NNN){timelineItems(last:50,itemTypes:[CROSS_REFERENCED_EVENT,CONNECTED_EVENT]){nodes{__typename ... on CrossReferencedEvent{source{... on PullRequest{number state url}}}}}}}}'
   gh pr list -R PrairieLearn/PrairieLearn --search "NNN in:title,body" --state all
   ```
3. **Score harness-fit (1–5 each; prefer the highest total):**
   - **Reproducibility** — clear, deterministic steps a fresh agent could follow; no proprietary *data*. External services (AI/LLM, AWS SQS/Lambda, etc.) are **fine** — emulate/proxy/stub them (Part J); only prod-scale or flaky-timing bugs are out.
   - **Localization** — smells like one function/module/layer (sliceable).
   - **Fix-size** — a smallest-sufficient fix, not a refactor or a design change.
   - **Observability** — produces visible evidence: a render bug to screenshot, or a logic bug to capture on the trace timeline.
   - **Still-valid & receptive** — reproduces on current default branch; maintainers seem open to a fix.
4. **Shortlist 2–3, then SPIKE the top pick** (fastest possible reproduction) *before* committing or filing an issue.
5. **Avoid:** auth/security-owned areas (maintainers often want to drive these), flaky/heisenbugs, infra/deploy-only, and anything where "what's correct?" is an open design question.

**Triage fields to capture per candidate** (standard bug-triage, for the catalog): **severity** (impact — data-loss / crash / broken-feature / cosmetic) · **domain** (Python · client TS/React · server TS · SQL+DB · Docker/infra · sync · grading · workspace · migration · build) · **PR status** (none / open #N) · **already-resolved?** (a *proven* non-repro is a close-suggestion — Part I; a duplicate, or a suspect file changed by a merged PR, is a hint) · **difficulty** (easy/medium/hard) · **reproducibility** (always / sometimes) · **age/engagement** (created·updated·comments) · **suspect file/area**.

---

## Part B — Never cross-post to upstream (the rules + the enforcement)

- **Reference the original upstream issue with a visible, clickable link** in both the fork issue and the PR, e.g. `[PrairieLearn/PrairieLearn#1234](https://github.com/PrairieLearn/PrairieLearn/issues/1234)`. GitHub generally suppresses fork→parent cross-references, so reviewers get one-click context without spamming upstream (a stray passive backlink, if any, is acceptable). Don't bury the reference in an HTML comment. `closes #N` stays fork-internal (same-repo).
- **Push only to the `fork` remote.** The worktree's `origin` points at upstream (it is branched from PL main). `share-journey.sh` adds a dedicated `fork` remote and pushes there; it never pushes to `origin`.
- **Run `gh` with `-R <fork>`.** Without it, `gh` defaults to the cwd repo — upstream, from a PL worktree.
- **Enforced, not just documented.** `.claude/hooks/guard-upstream-push.sh` (PreToolUse on Bash) hard-denies any `git push` to `origin`/`upstream`/an upstream URL and any `gh pr|issue` write that names upstream or omits `-R`. The fork-only path passes; the dangerous shapes are blocked.

---

## Part C — PrairieLearn conventions (speak their language)

- **Default branch is `master`** (not `main`). Branch off a recent `master`; the fork PR targets the fork's `master`.
- **Base the fix on CURRENT upstream master.** `spawn-journey` fetches `origin` and branches off `origin/master` (override with `--base <ref>`); `share-journey` syncs the fork's `master` to upstream at publish. So the PR is clean and the fix applies to what maintainers actually have. **Never base on a stale local checkout** — it causes merge conflicts and a fix that no longer matches the current file (the failure mode that produced a 50-commits-behind, conflicting PR).
- **PR title: `<Verb> <effect>`, sentence case** — e.g. `Fix enrollment filtering queries`, `Add support for X`. (Upstream auto-labels: `Fix`/`correctly` → bug-fix.)
- **PR body = two H1 sections + one checkbox** (their template): `# Description`, `# Testing`, and a mandatory **AI-assistance disclosure** checkbox. Link the fork issue with `closes #N`.
  - **Description:** summarize the change + rationale; **alternatives considered** with why-not; link the issue; screenshots/video for UI.
  - **Testing — keep it HIGH SIGNAL.** Do **not** list routine lint/typecheck/test commands or "CI will run." Mention only: how to reproduce the original bug, the regression test you added, special coverage, manual/accessibility verification, and reviewer test instructions.
- **AI disclosure is required.** State the level honestly (none / specific portions / **majority of implementation**). This is both compliance and how we credit Claude.
- **Changesets:** required **only** when touching a public package under `packages/*` (not `"private": true`). Fixes in `apps/*` (e.g. `apps/prairielearn`) need **none**. If needed, add `.changeset/<name>.md` — `patch` (bug fix) / `minor` (feature) / `major` (breaking).
- **Tests expected** for any bug fix.
- **Docs stay in sync:** element property/option change → update `docs/elements/<name>.md`; `schemas/` Zod change → `make update-jsonschema`; DB change → `database/` + `apps/prairielearn/src/lib/db-types.ts`.
- **Commit messages** are meaningful (`fix rate limiting`, not `fix`). Upstream squash-merges; don't rebase after review.
- **Security issues are never public** — they go to `security@prairielearn.com`, not an issue. Don't pick one as a contribute candidate.
- **Style:** ESLint + Prettier (JS/TS), Ruff + pyright `strict` (Python). No `as any`; no extra defensive try/catch beyond local norms; comments explain *why*, not *what*; prefer existing `models/` helpers over raw SQL; SQL lives in `.sql` files with `-- BLOCK name` delimiters, loaded via `sqldb.loadSqlEquiv` (never inlined). Sentence case for UI text.

---

## Part D — Dual-test proof (prove it works, no side effects)

Two independent halves; **both** required before publishing.

**1. Their testing — the maintainer-trusted half.** A regression test in PL's own idiom that **fails on the base branch and passes with the fix**, plus the neighboring tests for the changed module. Run in the warm container with `./scripts/run-pl-tests.sh`:

| Scope | Command (repo root, in-container) |
|---|---|
| One JS/TS unit/integration test | `pnpm test <path>.test.ts` |
| One Playwright e2e test | `pnpm --filter @prairielearn/prairielearn test:e2e <path>.spec.ts` |
| One Python test | `uv run pytest <path>` |

- Use PL's current package manager (check `package.json`'s `packageManager` field — it has changed before). `run-pl-tests.sh` sidesteps this by calling the test bins directly (they're on the container PATH).
- Vitest + Playwright need Postgres/Redis/S3 — the **warm journey container already has them** (PL's `make start-support` runs at boot). Python tests don't need the DB.
- During **iteration / debugging**, run **single** tests for fast feedback.
- **Neighbors must pass — but triage every neighbor failure before reacting.** Re-run a failing neighbor on the **pre-fix baseline** (stash your change, or check out the base) and classify it: **(a)** fails *without* your change too → **pre-existing / environmental** (e.g. no external-grader host, no in-process browser) — not yours; note it. **(b)** fails *only* with your change and the test **encoded the old behavior your fix deliberately changes** → update it **preserving its intent** (adapt the input/expectation; don't delete the coverage), and call the update out in the PR. **(c)** fails *only* with your change and is neither of the above → a **true regression** — rethink the fix. Never make a neighbor pass by weakening what it checks.

**Full-suite check — no new failures vs base.** Targeted+neighbors only checks where you thought to look; the change must also not regress anything CI would catch. Run PL's whole suite — `./scripts/run-pl-tests.sh --issue N --cmd 'vitest run --maxWorkers=2'` and `--cmd 'uv run pytest'`; add e2e when the change can affect a route/render/client flow. **Cap the workers** (`--maxWorkers=2`): each vitest worker boots its own PL server, so full parallelism OOMs a memory-limited host; capped, the whole suite still runs in minutes. The bar is **no failures absent on the base branch** (apply the same triage — environmental failures are fine only if identical on base). Record the result in the PR's Testing section. **When publishing many fixes in parallel under a memory cap, run this as one serialized capped sweep across all fix branches before review** rather than a concurrent full suite per PR — concurrent full suites exhaust memory.

**Query performance audit — REQUIRED whenever the change touches a DB query.** Correctness is not enough; a query that's right but slow is a regression. Before acceptance, read every changed query and check: no new **full-table / sequential scan**, no **lost index usage**, no **N+1** (a query moved into a loop), no accidental **cross join / row multiplication**, no expensive **per-row** work on a large set. Classify the edit: a **SELECT-list / projection** change (a new output column, a cheap transform of one) does **not** alter the plan and is usually safe — note that and move on; a **WHERE / JOIN / ORDER BY / GROUP BY / new table** change **can**, so run `EXPLAIN (ANALYZE, BUFFERS)` on representative data and compare the plan + cost to the base branch. State the finding in the PR (even "projection-only, no plan impact" or "EXPLAIN: same index scan, cost unchanged"). Watch especially for queries on hot paths or unbounded tables (submissions, logs, enrollments). **Beyond the plan, run a performance test:** measure the query's actual execution time (the `EXPLAIN ANALYZE` runtime, or a timed run) on representative-scale data, **before vs after**, and document the speed delta in the PR — correct-but-slower is a regression to address, not merely note. (Any **schema** change — new/changed column, constraint, index, type — gets the same before→after timing review of the queries it touches.)

**How to add a test in PL's idiom** (match the changed layer):
- **Pure function / lib** → co-located `<name>.test.ts` (Vitest `describe`/`it`/`assert`; import source with a **`.js`** suffix even from `.ts`).
- **Route / rendered page** → `apps/prairielearn/src/tests/<name>.test.ts`: `await helperServer.before(TEST_COURSE_PATH)()`, hit a URL with `fetchCheerio(url)` → `{ status, $ }`, assert on the parsed HTML. **There are no `.test.tsx`** — React components are exercised through a rendered route or Playwright, not in isolation. Reuse the existing test course; enable flags with `withConfig({ features: {...} }, ...)`.
- **Python element** → next to the element, `importlib.import_module("pl-<name>")`, named `<name>_test.py` or `test_<name>.py`.

**2. Our testing — the harness evidence.** The empirical before/after the journey already produced: the sorted **trace timeline** for logic bugs, **before/after screenshots** for visual bugs, and a **red-team** pass over the diff against sibling inputs to rule out side effects. **Transcribe this verification into the issue/PR — the reviewer never ran your harness, so any evidence or judgment you don't write down is thrown away, and the journey's rigor becomes invisible.** Embed the *concrete observed* result, not a claim that one exists: for a logic bug, the actual before/after behaviors you saw (e.g. *before* → blocked with an error panel, no Grade button; *after* → fresh gradable variant, panel gone) and the deciding trace line; for a visual bug, the screenshots. State the **red-team outcome** explicitly — which sibling inputs you exercised and that each held. The regression test is what runs in their CI; this is everything *you* verified that CI can't show — include it.

**3. Justify it — argue correctness and bound the blast radius.** The tests prove it works; the PR must *show why it's right and why it's safe*. Keep the prose minimal but always include: **(a)** the key change as a **before → after code block** — a reviewer should see the decision, not infer it from a diff; **(b)** a one-line **why this is correct**, tied to the root cause (why this behavior is the right one, not merely different); **(c)** a **regression check that bounds the blast radius** — name the changed symbol(s) and **every caller/consumer you actually traced**, the sibling behaviors the change deliberately leaves unchanged (and which neighboring tests cover them), what adjacent-looking code is out of scope and why, and the red-team siblings you tried. The discipline is "I checked area X; it's unaffected because Y" for **each** code area the change can reach — derived from tracing the change's consumers, not asserted.

---

## Part E — Glossary (use these exact terms)

- **Course** — top-level content container (`infoCourse.json`).
- **Course instance** — one offering/term of a course (two words, lowercase "instance"; `infoCourseInstance.json`).
- **Assessment** — a homework or exam; a set of questions (`infoAssessment.json`; types `Homework`, `Exam`).
- **Assessment instance** — one student's attempt at an assessment.
- **Question** — a single randomizable, self-grading problem (`info.json`).
- **Variant** — one randomized realization of a question for a student.
- **Submission** — a student's submitted answer to a variant.
- **Element** — a reusable `pl-*` question component (lowercase, hyphenated; in `apps/prairielearn/elements/`).
- **Zone** — a grouping of questions within an assessment.
- **Rubric** — manual-grading scoring structure.
- **Autograder / external grading** — sandboxed student-code execution (`apps/grader-host`).
- **Workspace** — in-browser containerized dev environment (`apps/workspace-host`).
- **Zygote** — the persistent Python worker that runs element/question code (`apps/prairielearn/python/zygote.py`).
- **Sync** — importing course content from a Git repo/disk into the DB.
- **Enrollment** — a student's membership in a course instance.
- People: **instructor**, **student**, **administrator** (course roles: None / Previewer / Viewer / Editor / Owner).

**Tone:** terse, checklist-driven, imperative; courteous but precise; lead with reproduction + evidence, not narrative. Bullets over paragraphs. Sentence case for titles, buttons, and the PR title.

---

## Part F — Make it legible without reading (screenshots, captions, diagrams)

- **If the fix changes anything a user sees, before/after screenshots are REQUIRED in the PR** — they are the proof, and they **lead** the Description so a reviewer grasps it before reading a line. Give **each image a one-line caption** (what's wrong / what's fixed); host them on a **separate evidence ref** (not the fix branch) so the diff stays clean. Skip screenshots **only** when the diff has **zero** user-facing rendered output (pure backend/logic/SQL/grading-math/error-handling/data integrity) — there the trace timeline + regression test are the proof. The exception is **per-surface, not per-PR**: a fix that changes grading/logic **and** a rendered string (a hint, label, message, badge) still owes before/after screenshots for that string. **Decision rule:** if your diff changes any output a user can see — markup, class, **or text** — you owe before/after screenshots, even when it also changes logic; decide by what the *fix* changes, not by whether the bug first looked visual. If a fix touches a rendered surface and you cannot produce the screenshots, the journey isn't done.
- **How to host them (automatable, fork-only):** `./scripts/upload-evidence.sh --issue N <images…>` pushes the images to a dedicated `evidence/<id>` branch on the fork and prints paste-ready `raw.githubusercontent.com` markdown lines. Those URLs serve `image/*`, so GitHub renders them **inline**; the branch is never part of the PR diff (PR = fix-branch vs master). Mechanism choice is empirical: GitHub release-asset URLs serve `application/octet-stream` (they **download**, don't render inline), so they're for *attaching documents*, not screenshots — use the branch for inline images. gh has **no** command for the web drag-drop `user-attachments` uploader (browser/session only); the evidence branch is the automatable equivalent.
- **For a UI repro, drive a currently-accessible fixture.** Example-course access windows can be expired (an `allowAccess` `endDate` in the past) and full DB seeding is heavy, so a screenshot run may need a fixture that's live *now* — pick one whose window includes today, or adjust the window in the worktree (total license; revert before committing). If the visual costs too much to stage and the upstream issue already shows it (e.g. a reporter's video), lead with the regression test instead and reference that.
- **Add a Mermaid diagram only when a flow / sequence / state is clearer as a picture than prose** — e.g. a cross-process interaction or a multi-step state change. GitHub renders fenced `mermaid` blocks; pick the fitting type (`flowchart`, `sequenceDiagram`, `stateDiagram`, …). Never decorative — if prose is clearer, use prose.

## Part G — Tear down after solving

When the journey is done — published, or stopped — **always clean up**: `./scripts/cleanup.sh --issue N --keep-artifacts` stops the warm stack and removes the worktree (the branch + issue + PR stay on the fork; artifacts are retained). Don't leave stacks or worktrees running between journeys. One journey at a time.

## Part H — Double-up: blind solve, then judge (when the bug already has an open PR)

Most candidates have no PR. When one **does** have an open, unmerged upstream PR, we still fix it — as a controlled experiment that trains the harness:

1. **Solve blind.** The agent that produces the fix gets **only the issue** — never the existing PR, its diff, or its discussion. In practice: dispatch a sub-agent with the issue alone; the orchestrator does not leak the PR. Reproduce → fix → dual-test exactly as normal.
2. **Then judge.** Only after our fix is verified, fetch the upstream PR and compare the two on: correctness (does each actually fix it?), scope (smallest-sufficient vs over/under-reach), test quality, and side-effects. State **which is better and why** — ours or theirs — honestly, even when theirs wins.
3. **Record the verdict — in `fix-summary.md` AND in the published PR.** `fix-summary.md` captures it as training signal for the reflex ([generalize.md](../rules/generalize.md)). The **PR must also carry a dedicated "Comparison with open PR #N" section** — link that PR, summarize each approach in a line, and state the verdict across correctness / scope / test quality / side-effects and *why*, honestly even when theirs wins. This is the "alternatives considered" the PR description already owes (Part C); omitting it discards the experiment's main result and leaves the reviewer unaware a competing fix exists — the same waste as throwing out any verification you performed. A loss names a gap to close and is as valuable as a win.

This is the `tune` eval's blind-solve-then-judge, applied to a live open PR instead of a merged one.

## Part I — Already resolved? Prove it, then file a close-suggestion

A candidate may **not reproduce on current master** — it was fixed in the meantime (we base on current master, so this is common). Don't silently drop it; that's useful information. **Prove the resolution** empirically, then file a fork issue as a *close-suggestion* (the user decides whether to relay it upstream):

- **Non-reproduction:** run the issue's exact repro on current master in the harness → the bug does not occur. Capture render-gated evidence (screenshot / trace) with the same rigor as a real repro.
- **Behavior test, red↔green:** write a test (PL idiom) asserting the now-correct behavior; show it **passes on current master**. Then prove the bug *was* real by forcing it red — either at a pre-fix commit (`spawn-journey --base <old-sha>`), or, when that commit won't build or the fix is diffuse, by **toggling the resolving code in the worktree** (disable the suspected line → the test goes red; restore → green). The in-place toggle pins the *exact* mechanism more precisely than a date-based bisect.
- **The resolving change (if findable):** `git log` / blame the suspect path between the issue's date and now to name the commit/PR that fixed it. If the symptom's code was **refactored or renamed away**, blaming the current path misses it — use `git log --all -S "<literal symptom string>"` instead; the symptom text (a URL fragment, message, class name) survives moves/renames where a file path does not.

File it with `share-journey.sh --stage issue` (no PR), title *"Appears resolved on master: <original title>"*, body = clickable upstream reference + repro + the proof above. **Serious proof only** — a hunch is not proof; if you can neither reproduce it nor prove resolution, drop the candidate.

## Part J — Satisfying external dependencies (fake them, don't skip)

A bug that touches an external service is **in scope** — reproduce it by **emulating, proxying, or stubbing** the external in our space (total license; building the fake is part of GATHER):

- **AI / LLM** (AI grading, AI question generation): route PL's model call through a **proxy** to an available endpoint (e.g. a Modal-hosted model using on-hand credits) or a **deterministic mock** returning canned responses keyed to the input. The bug is usually in PL's *handling* of the response, not the model — a mock often suffices and is fully reproducible.
- **AWS (SQS / Lambda / S3 / …)**: emulate with **localstack** or PL's dev-mode local path, or stub the client. (S3 already runs locally via s3rver.)
- **Any external**: build the smallest fake that triggers the bug; **record what you faked** in the PR so a maintainer can map it to the real service.
- **Engine/library-specific behavior** (a browser-version regression, a dependency quirk, a spec edge): a **web search** (WebSearch/WebFetch — available) for the exact symptom + version often pinpoints the cause and any known fix/workaround. Occasional, not routine — then still reproduce in the harness (Playwright drives Chromium/Firefox/WebKit channels).

Only exclude a bug when the external's *own* behavior is the defect and can't be faithfully emulated. A missing external is a harness problem to solve, not a reason to skip — get creative.

---

Templates: [`templates/issue-body.md`](../../templates/issue-body.md) (mirrors PL's bug form) and [`templates/pr-body.md`](../../templates/pr-body.md) (mirrors PL's PR template + our evidence). Tools: [`scripts/share-journey.sh`](../../scripts/share-journey.sh) (fork-only publish) and [`scripts/run-pl-tests.sh`](../../scripts/run-pl-tests.sh) (PL's tests in-container).
