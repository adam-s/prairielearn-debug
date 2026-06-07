# Description

**What this fixes:** The instructor Issues views built the reporter `mailto:` link by interpolating the user's email/uid into the URL without encoding, so a uid/email containing a URL-reserved character (`#`, `?`, `&`, a space, …) produced a malformed `mailto:` link — the recipient and/or subject/body were corrupted.

**Upstream issue:** [`PrairieLearn/PrairieLearn#12696`](https://github.com/PrairieLearn/PrairieLearn/issues/12696)

**Root cause:** the recipient segment of the `mailto:` template literal was interpolated raw while only `body` was encoded — an asymmetry. `apps/prairielearn/src/components/QuestionContainer.tsx:322` and `apps/prairielearn/src/pages/instructorIssues/instructorIssues.html.tsx:222` (identical code in both).

**The change (before → after):**

```ts
// before — recipient interpolated raw; reserved chars in the uid/email break the URL
const mailtoLink = `mailto:${
  issue.user_email || issue.user_uid || '-'
}?subject=Reported%20PrairieLearn%20Issue&body=${encodeURIComponent(msgBody)}`;

// after — a shared helper percent-encodes the recipient and every header
const mailtoLink = formatMailtoLink(issue.user_email || issue.user_uid || '-', {
  subject: 'Reported PrairieLearn Issue',
  body: msgBody,
});
```

```ts
// apps/prairielearn/src/lib/url.ts
export function formatMailtoLink(recipient: string, headers: Record<string, string>): string {
  const query = Object.entries(headers)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
  const base = `mailto:${encodeURIComponent(recipient)}`;
  return query ? `${base}?${query}` : base;
}
```

**Why this is correct:**
- RFC 6068 requires reserved characters (`?`, `&`, `#`, …) in a `mailto:` addr-spec to be percent-encoded — "they just may not appear in unencoded form." Encoding the recipient is exactly what was missing.
- Headers use `encodeURIComponent`, not `URLSearchParams`, so a space becomes `%20` rather than `+` — a mail client renders `+` literally in a `mailto:` body.
- The fix removes the duplicated hand-built string in favour of one source of truth.

**Empirical before/after** (live instructor Issues page, reporter uid `hax#er@example.com`, `href` read from the rendered page):

| | recipient (parsed) | subject | body | fragment |
|---|---|---|---|---|
| **before** | `hax` | `null` | `null` | `#er@example.com?subject=…&body=…` |
| **after** | `hax#er@example.com` | `Reported PrairieLearn Issue` | `Hello Hax Er,…` | *(empty)* |

The rendered page looks identical (the link *text* is the uid in both); the defect is in the `href` attribute, so the parsed-URL comparison above is the proof. Context screenshot of the rendered link on the Issues page (the same pixels before and after — the difference is the `href`):

![Issues page with the reporter mailto link (uid hax#er@example.com)](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-12696/evidence-assets/issues-mailto-after.jpg)
*The reporter link `(hax#er@example.com)` on the Issues page. Before the fix its `href` is `mailto:hax#er@example.com?…` — the browser truncates the recipient to `hax` and drops subject/body into a fragment. After, the `href` is `mailto:hax%23er%40example.com?…` and the link is valid.*

**Regression check (blast radius):**
- **Changed symbol(s):** new `formatMailtoLink` in `lib/url.ts` (additive — no existing export of that module changed, so its 100+ importers are unaffected by construction). New callers: `QuestionContainer.tsx:322` (question issue panel) and `instructorIssues.html.tsx:222` (issue list) — both render the same `<a href>`.
- **Unchanged behavior:** a normal email address still produces the same valid link; the subject text and body content are unchanged. Covered by `apps/prairielearn/src/tests/issues.test.ts` (report + render flow) — all green.
- **Not touched:** no SQL, no Python, no routes, no shared types; the `mailto:support@prairielearn.com` static links are literal and out of scope.
- **Red-team (siblings in the same class):** normal email, uid with space / `#` / `?` / `&`, fallback `-`, empty headers, and a body with a literal `+` — each produces a valid, intact link; none re-create the failure.

**Alternatives considered:**
- Preserve `@` in the address for a more readable href (`…replace(/%40/g,'@')`) — rejected: a regex post-process for no correctness gain; `%40` round-trips and is permitted by RFC 6068.
- `URLSearchParams` for the query — rejected: encodes a space as `+`, wrong for a `mailto:` body.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** report a course-caused issue from a user whose uid contains `#` (e.g. `hax#er@example.com`), open the Issues page, and inspect the reporter link's `href` — the recipient parses as `hax` and the subject/body are dropped into a fragment.

**Regression test added:** `apps/prairielearn/src/lib/url.test.ts` — fails on the base branch (5/8 cases, the `?`/`#`/`&`/space/empty-query ones), passes with this change (8/8).

**Neighbors:** `apps/prairielearn/src/tests/issues.test.ts` still passes (6/6).

**Manual verification:** as an instructor open `/pl/course/:id/course_admin/issues` for a course with such a reporter; the `mailto:` link is now valid (recipient and subject/body intact).
