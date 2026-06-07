# issue-12696 — Issues can have invalid mailto links

Upstream: [PrairieLearn/PrairieLearn#12696](https://github.com/PrairieLearn/PrairieLearn/issues/12696)
(Originally raised by @reteps in PR #12689 review.)

## Problem

The issue-report UI builds a `mailto:` link that interpolates the recipient
address **raw**, without URL-encoding. The reported snippet:

```ts
const mailtoLink = `mailto:${
    issue.user_email || issue.user_uid || '-'
  }?subject=Reported%20PrairieLearn%20Issue&body=${encodeURIComponent(msgBody)}`;
```

The `body` is correctly run through `encodeURIComponent`, but the **address**
(`issue.user_email || issue.user_uid || '-'`) is not. The address comes straight
from the DB:

- `user_uid` = `u.uid` — `z.string()` (NOT validated as an email). UIDs are
  auth-provider-defined and may contain spaces, `#`, `?`, `&`, non-ASCII, etc.
- `user_email` = `u.email` — `z.string().nullable()`, likewise unvalidated free
  text.

If that value contains a character reserved in a URL, the `href` produces a
**malformed / invalid `mailto:` link**:

- A space or non-ASCII char → invalid URI characters in the path.
- A `?` in the uid → it is parsed as the start of the query string, so the
  hard-coded `?subject=...` becomes a second `?` and the real recipient is lost.
- A `#` in the uid → everything after it is treated as a fragment, truncating
  `?subject=...&body=...` from the link the mail client sees.
- An `&` in the uid → injects/splits query parameters.
- Even the **fallback** `'-'` yields `mailto:-?...`, where `-` is not a valid
  email address.

## Reproduce (smallest layer)

This is a **pure string-construction bug** — no browser or DB needed to see the
defect. SCAN reproduces it with a TS **slice probe** that builds the URL exactly
as the component does, for an adversarial uid, and parses the result with the
WHATWG `URL` parser to show the recipient/subject/body are mangled. A UI
screenshot of the rendered `<a href>` is captured as confirming evidence.

## Expected vs actual

- **Expected:** `href` is a valid `mailto:` whose recipient is exactly the
  user's address and whose `subject`/`body` are intact, regardless of what
  characters the uid/email contains.
- **Actual:** for a uid containing a URL-reserved character, the recipient is
  corrupted and/or the subject/body are dropped — an invalid mailto link.

## Root-cause hypothesis

The recipient segment of the `mailto:` template literal is interpolated without
encoding, while the `body` segment is encoded — an asymmetry. The address must
be percent-encoded, and the query (`subject`, `body`) built so reserved
characters cannot leak out of the address into the query.

## Ring-0 suspect file(s)

- `apps/prairielearn/src/components/QuestionContainer.tsx` (~L322) — `mailtoLink`
  in `IssueDisplay` (question page issue panel).
- `apps/prairielearn/src/pages/instructorIssues/instructorIssues.html.tsx`
  (~L222) — identical `mailtoLink` in `IssueRow` (instructor issues list).

Same defect duplicated in two places → fix the **class** (a shared helper), not
just one instance.

## Layer

Pure server-rendered TS string construction (HTTP-rendered `href`). No SQL, no
Python, no socket.
