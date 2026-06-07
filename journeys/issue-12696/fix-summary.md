# Fix summary — issue-12696: Issues can have invalid mailto links

Upstream: [PrairieLearn/PrairieLearn#12696](https://github.com/PrairieLearn/PrairieLearn/issues/12696)

## Root cause

The issue-report UI builds a `mailto:` link by interpolating the recipient
address **raw** into the URL template, while only the `body` is run through
`encodeURIComponent`:

```ts
const mailtoLink = `mailto:${
  issue.user_email || issue.user_uid || '-'
}?subject=Reported%20PrairieLearn%20Issue&body=${encodeURIComponent(msgBody)}`;
```

`user_email`/`user_uid` come straight from the DB (`u.email`/`u.uid`,
unvalidated free text). When the value contains a URL-reserved character the
link is malformed:
- `#` → starts a URL fragment; the recipient is truncated and `subject`/`body`
  are lost.
- `?` → starts the query early; the rest of the address is dropped.
- `&` → splits/injects query parameters.
- space / non-ASCII → invalid URI characters.

Duplicated in **two** places (same defect):
- `apps/prairielearn/src/components/QuestionContainer.tsx` (~L322)
- `apps/prairielearn/src/pages/instructorIssues/instructorIssues.html.tsx` (~L222)

## Fix

A single shared helper in `apps/prairielearn/src/lib/url.ts` that percent-encodes
the recipient and each header value:

```ts
export function formatMailtoLink(recipient: string, headers: Record<string, string>): string {
  const query = Object.entries(headers)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
  const base = `mailto:${encodeURIComponent(recipient)}`;
  return query ? `${base}?${query}` : base;
}
```

Both call sites now call `formatMailtoLink(...)` instead of hand-building the
string. `encodeURIComponent` (not `URLSearchParams`) is used for headers so a
space becomes `%20` rather than `+` (a mail client renders `+` literally in a
`mailto:` body).

## Empirical before/after (live UI — instructor issues page)

Seeded a course-level open issue whose reporter uid is `hax#er@example.com`,
then read the rendered `<a href>` from the running page.

| | recipient (parsed) | subject | body | fragment |
|---|---|---|---|---|
| **before** | `hax` | `null` | `null` | `#er@example.com?subject=…&body=…` |
| **after** | `hax#er@example.com` | `Reported PrairieLearn Issue` | `Hello Hax Er,…` | *(empty)* |

before href: `mailto:hax#er@example.com?subject=…`
after href:  `mailto:hax%23er%40example.com?subject=…`

The rendered page is visually identical (the link *text* is the uid either way);
the defect lives in the `href` attribute, so the constructed-URL before/after is
the load-bearing evidence. Screenshots (context):
`/tmp/prairielearn-debug/issue-12696/screenshots-before-fix/01-issues-mailto.jpg`
and `…/screenshots-after-fix/01-issues-mailto.jpg`.

## Tests

- New `apps/prairielearn/src/lib/url.test.ts` (8 cases). On the pre-fix
  behavior **5/8 fail** (the `?`/`#`/`&`/space/empty-query cases); with the fix
  **8/8 pass**.
- Neighbor `apps/prairielearn/src/tests/issues.test.ts` — 6/6 pass (exercises
  the issue report + render flow).

## Blast radius

`formatMailtoLink` is a **new** export — no existing export of `lib/url.ts` was
changed, so the 100+ other importers are unaffected by construction. The only
new callers are the two issue panels, both rendering the same `<a href>`, both
covered by the tests above. No SQL, no Python, no routes, no shared types.

## Red-team

Exercised siblings in the same class: normal email (unchanged, valid), uid with
space / `#` / `?` / `&` (all now valid + intact), fallback `-`, empty headers
(`mailto:<addr>` with no query), and a body containing a literal `+` (preserved,
not turned into a space). None re-create the failure.

## Alternatives considered

- **Preserve `@` in the address** (`encodeURIComponent(addr).replace(/%40/g,'@')`)
  for a more readable href — rejected: adds a regex post-process for no
  correctness gain (`%40` round-trips correctly and is permitted by RFC 6068;
  all major mail clients decode it). Plain `encodeURIComponent` is the smaller,
  more obviously-correct primitive.
- **`URLSearchParams` for the query** — rejected: encodes space as `+`, wrong
  for a `mailto:` body.

## Published

- Fork issue: https://github.com/adam-s/PrairieLearn/issues/108
- Fork PR: https://github.com/adam-s/PrairieLearn/pull/109 (base `master`, head
  `issue-12696`, `closes #108`)

## Full-suite triage

`vitest run --maxWorkers=1`: **15102/15106 tests pass**. The only 4 failures are
in `gradingMethods.test.ts` ("External" grading) — all `connect ENOENT
/var/run/docker.sock` (no Docker-in-Docker for the external grader in the warm
container). Proven environmental: ran the same test on the base commit
(e21c3f14) → identical 4 failures (`4 failed | 68 passed`). My change touches no
grading code, so the bar "no failures absent on the base branch" holds.

## REFLECT — GENERALIZE candidate: none (GENERALIZED=n/a, changed nothing)

Every candidate was already covered by existing instructions; adding any would
duplicate/bloat the set:
- "Fix the duplicated defect as a class via a shared helper" → already in
  CLAUDE.md ("fix the class, not just the instance" + "single source of truth").
- "Triage full-suite failures against base; an external-dependency error absent
  on both is environmental" → already Part D triage class (a).
- "For an attribute-only render fix (href/value), the parsed-value before/after
  is the proof since the screenshot can be byte-identical" → already covered by
  the per-surface evidence rule ("decide by what the fix changes").

One harness-*template* friction worth a maintainer note (not a `.claude`
instruction, and not edited mid-journey): the scaffolded `setup.sh` shows
`psql ... -d postgres`, but the app DB is `prairielearn_<workspace>`; seeding
into the bare `postgres` DB silently lands rows in the wrong place and FK-fails.
Deriving the DB name from `CONDUCTOR_WORKSPACE_NAME` (as this journey's setup.sh
now does) would make the template correct by default.

Per generalize.md, silence is the correct, common result — nothing applied.
