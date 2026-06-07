# Not applicable — ALREADY-RESOLVED path (no PR)

Issue [`PrairieLearn/PrairieLearn#1987`](https://github.com/PrairieLearn/PrairieLearn/issues/1987)'s reported **sync-correctness** failure does **not reproduce on current upstream master** (`e21c3f14`). It was resolved by the 2020 sync-engine rewrite ([#1640](https://github.com/PrairieLearn/PrairieLearn/pull/1640)), so there is **no product fix to propose** — hence no pull request.

Per the harness "already resolved" contract (reference Part I), this journey publishes a fork **close-suggestion issue only** (`share-journey.sh --stage issue`), carrying the empirical red↔green proof and a suggested regression test. See:

- `journeys/issue-1987/issue-body.md` — the close-suggestion issue (filed on the fork).
- `journeys/issue-1987/fix-summary.md` — full diagnosis + evidence.
- `/tmp/prairielearn-debug/issue-1987/logs/empirical-evidence.txt` — DB-state lifecycle trace, red/green, red-team.

The only worktree change is a **regression test** (`apps/prairielearn/src/tests/sync/assessmentsSync.test.ts`) that locks in the resolved behavior; it is referenced inline in the issue body rather than shipped as a fix PR.
