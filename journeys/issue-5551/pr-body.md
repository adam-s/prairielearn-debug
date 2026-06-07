# No PR — issue #5551 is the "already resolved" path

There is **no code change and therefore no pull request** for issue
PrairieLearn/PrairieLearn#5551.

The behavior the issue requests ("throw an error if extra params are passed to a
database query") is **already implemented, enabled, and tested** on current
upstream `master`. It was added by upstream **PR #9841** (merged 2024-05-17),
which never referenced #5551 — which is why the issue stayed open.

Per the harness's Part I (already-resolved) flow, the deliverable is a fork-only
**close-suggestion issue**, not a PR. See `issue-body.md` for the full empirical
proof (slice probe + PL's own test toggled red↔green).

Publish with:

```
./scripts/share-journey.sh --issue 5551 --stage issue \
  --title "Appears resolved on master: Throw an error if extra params are passed to a database query" \
  --issue-body journeys/issue-5551/issue-body.md
```
