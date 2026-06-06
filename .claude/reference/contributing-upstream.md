# Contributing a Fix — Fork-Only, Maintainer-Ready

The contract for the **contribute** use case: take a real PrairieLearn bug, fix it in the harness, and publish it as an issue + PR **on the user's own fork** — packaged so an upstream maintainer could review and copy it over. This is the *what* and *why*; the **contribute** skill is the sequence; `scripts/share-journey.sh` is the tool.

> **Prime directive: never touch upstream.** No issues, PRs, comments, reviews, or cross-references on `PrairieLearn/PrairieLearn`. Everything lands on the fork. Sharing the result with maintainers is a separate, human-initiated step the harness never takes on its own.

---

## Part A — Discovery funnel (how to pick a candidate)

Optimize for what the harness is uniquely good at: **empirical reproduction + before/after evidence.** A great candidate reproduces deterministically, lives in one place, and takes a *small* fix.

1. **Pull candidates by keyword, not label.** PL has **no `bug` label** — search titles/bodies for `bug`, `broken`, `incorrect`, `wrong`, `fails`, `error`, `crash`, `unexpected`. Skip feature requests, RFCs, redesigns, epics, tracking issues.
2. **Verify NO PR.** Check the issue timeline for linked PRs (GraphQL `CONNECTED` / `CROSS_REFERENCED` events) **and** search the PR queue for the number. Skip anything assigned to / claimed by a maintainer.
   ```bash
   gh api graphql -f query='query{repository(owner:"PrairieLearn",name:"PrairieLearn"){issue(number:NNN){timelineItems(last:50,itemTypes:[CROSS_REFERENCED_EVENT,CONNECTED_EVENT]){nodes{__typename ... on CrossReferencedEvent{source{... on PullRequest{number state url}}}}}}}}'
   gh pr list -R PrairieLearn/PrairieLearn --search "NNN in:title,body" --state all
   ```
3. **Score harness-fit (1–5 each; prefer the highest total):**
   - **Reproducibility** — clear, deterministic steps a fresh agent could follow; no proprietary data / prod scale / external SaaS.
   - **Localization** — smells like one function/module/layer (sliceable).
   - **Fix-size** — a smallest-sufficient fix, not a refactor or a design change.
   - **Observability** — produces visible evidence: a render bug to screenshot, or a logic bug to capture on the trace timeline.
   - **Still-valid & receptive** — reproduces on current default branch; maintainers seem open to a fix.
4. **Shortlist 2–3, then SPIKE the top pick** (fastest possible reproduction) *before* committing or filing an issue.
5. **Avoid:** auth/security-owned areas (maintainers often want to drive these), flaky/heisenbugs, infra/deploy-only, and anything where "what's correct?" is an open design question.

---

## Part B — Never cross-post to upstream (the rules + the enforcement)

- **Backtick every upstream reference.** Writing `PrairieLearn/PrairieLearn#1234`, `#1234` (when the cwd repo resolves to upstream), or pasting an upstream issue/PR **URL** makes GitHub post a cross-reference comment on their issue. Always wrap it in a code span — `` `PrairieLearn/PrairieLearn#1234` `` — or use plain words ("upstream issue 1234"). `closes #N` is fine **only** for the fork's own issue (same-repo link).
- **Always reference the original upstream issue — visibly.** Both the fork issue and the PR carry a visible line identifying the source, e.g. `Upstream issue (reference, not cross-posted):` followed by `` `PrairieLearn/PrairieLearn#<N>` ``. Keep it backticked so it's visible but not auto-linked (no cross-reference on upstream); don't bury it in an HTML comment — a reader should see where the bug came from. A clickable backlink would notify upstream, so that's a human's call, never the harness's.
- **Push only to the `fork` remote.** The worktree's `origin` points at upstream (it is branched from PL main). `share-journey.sh` adds a dedicated `fork` remote and pushes there; it never pushes to `origin`.
- **Run `gh` with `-R <fork>`.** Without it, `gh` defaults to the cwd repo — upstream, from a PL worktree.
- **Enforced, not just documented.** `.claude/hooks/guard-upstream-push.sh` (PreToolUse on Bash) hard-denies any `git push` to `origin`/`upstream`/an upstream URL and any `gh pr|issue` write that names upstream or omits `-R`. The fork-only path passes; the dangerous shapes are blocked.

---

## Part C — PrairieLearn conventions (speak their language)

- **Default branch is `master`** (not `main`). Branch off a recent `master`; the fork PR targets the fork's `master`.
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
| One JS/TS unit/integration test | `yarn test <path>.test.ts` |
| One Playwright e2e test | `yarn test:e2e <path>.spec.ts` |
| One Python test | `uv run pytest <path>` |

- Vitest + Playwright need Postgres/Redis/S3 — the **warm journey container already has them** (PL's `make start-support` runs at boot). Python tests don't need the DB.
- Run **single** tests, not the full suite.

**How to add a test in PL's idiom** (match the changed layer):
- **Pure function / lib** → co-located `<name>.test.ts` (Vitest `describe`/`it`/`assert`; import source with a **`.js`** suffix even from `.ts`).
- **Route / rendered page** → `apps/prairielearn/src/tests/<name>.test.ts`: `await helperServer.before(TEST_COURSE_PATH)()`, hit a URL with `fetchCheerio(url)` → `{ status, $ }`, assert on the parsed HTML. **There are no `.test.tsx`** — React components are exercised through a rendered route or Playwright, not in isolation. Reuse the existing test course; enable flags with `withConfig({ features: {...} }, ...)`.
- **Python element** → next to the element, `importlib.import_module("pl-<name>")`, named `<name>_test.py` or `test_<name>.py`.

**2. Our testing — the harness evidence.** The empirical before/after the journey already produced: the sorted **trace timeline** for logic bugs, **before/after screenshots** for visual bugs, and a **red-team** pass over the diff against sibling inputs to rule out side effects. This is the supporting evidence embedded in the PR (especially screenshots); the regression test is what runs in their CI.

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

- **Lead with a before/after image when the bug is UI-representable** and a picture conveys it faster than words — so a reviewer grasps it before reading a line. Give **each image a one-line caption** (what's wrong / what's fixed). Host images on a **separate evidence ref** (not the fix branch) so the diff stays clean. This is conditional: when the change isn't visual (most backend/logic fixes), **don't force a screenshot** — the trace timeline and the regression test carry it.
- **Add a Mermaid diagram only when a flow / sequence / state is clearer as a picture than prose** — e.g. a cross-process interaction or a multi-step state change. GitHub renders fenced `mermaid` blocks; pick the fitting type (`flowchart`, `sequenceDiagram`, `stateDiagram`, …). Never decorative — if prose is clearer, use prose.

## Part G — Tear down after solving

When the journey is done — published, or stopped — **always clean up**: `./scripts/cleanup.sh --issue N --keep-artifacts` stops the warm stack and removes the worktree (the branch + issue + PR stay on the fork; artifacts are retained). Don't leave stacks or worktrees running between journeys. One journey at a time.

---

Templates: [`templates/issue-body.md`](../../templates/issue-body.md) (mirrors PL's bug form) and [`templates/pr-body.md`](../../templates/pr-body.md) (mirrors PL's PR template + our evidence). Tools: [`scripts/share-journey.sh`](../../scripts/share-journey.sh) (fork-only publish) and [`scripts/run-pl-tests.sh`](../../scripts/run-pl-tests.sh) (PL's tests in-container).
