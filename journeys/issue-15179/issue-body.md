### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#15179`](https://github.com/PrairieLearn/PrairieLearn/issues/15179)

**Summary:** PrairieLearn's question `info.json` Zod schema places no numeric limits on the integer fields `workspaceOptions.port` and `externalGradingOptions.timeout`, so a course can declare an impossible value (a negative or > 65535 port, a zero/negative timeout) and sync accepts it.

**Affected area:** Course content validation — the JSON schemas generated from Zod (`apps/prairielearn/src/schemas/`), used for `info.json` validation, editor auto-completion, and the published docs.

**Steps to reproduce:**
1. In a question's `info.json`, set `"workspaceOptions": { "image": "...", "port": 999999, "home": "/home/user" }` (or `"externalGradingOptions": { "image": "...", "timeout": -1 }`).
2. Validate it against `QuestionJsonSchema` / sync the course.
3. The schema accepts the out-of-range value — no error is raised.

**PrairieLearn URL (if applicable):** N/A (schema / sync-time validation, not a page).

**Expected:** The schema rejects values outside the field's sensible domain (a TCP port is 0–65535; a grading timeout in seconds must be > 0).

**Actual:** Both are accepted; the only bounds present are the JS safe-integer sentinels Zod stamps on every `.int()` (`±9007199254740991`).

**Scope:** This issue tracks a small, safe first slice (`infoQuestion`'s `port` and `timeout`, the field the upstream Nit pointed at). The broader sweep — string-length caps and the other schemas — is scoped as follow-up.

**Environment:** reproduced on `master` (commit `e21c3f14`); validation path, no persona/browser involved.
