# Description

On the instructor **Issues** page, an issue whose variant no longer exists renders a link ending in `variant_id=null` — an invalid URL. Reported upstream: [`PrairieLearn/PrairieLearn#1980`](https://github.com/PrairieLearn/PrairieLearn/issues/1980).

## Root cause

`issues.variant_id` is nullable (the page's SQL `LEFT JOIN`s `variants`, and the FK clears it when a variant is deleted). The links interpolate it unconditionally, so a null value becomes the literal string `null` in the URL. (`apps/prairielearn/src/pages/instructorIssues/instructorIssues.html.tsx`)

## The change (before → after)

```tsx
// before — renders `...?variant_id=null` when the issue has no variant
<a href={`${questionPreviewUrl}?variant_id=${issue.variant_id}`}>instructor view</a>

// after — only add the query param when there is a value
const variantIdQuery   = issue.variant_id   != null ? `?variant_id=${issue.variant_id}`   : '';
const variantSeedQuery = issue.variant_seed != null ? `?variant_seed=${issue.variant_seed}` : '';
<a href={`${questionPreviewUrl}${variantIdQuery}`}>instructor view</a>
```

When there is no variant the link falls back to the plain question-preview URL (a fresh variant), which is the sensible target.

## Why this is correct

- A query param with no value (`variant_id=null`) is never a valid link; the only correct options are the real value or no param at all.
- The fix is presentational only — it changes the rendered `href`, not what data is shown or any server behavior.

## Regression check (blast radius)

- **Changed file:** `instructorIssues.html.tsx` — the issue-row links only.
- **All four interpolations covered:** the two "instructor view" links and the "student view" link (`variant_id`), plus the no-student-data-access "instructor view" link (`variant_seed`, the same bug class).
- **Unchanged behavior:** when a variant exists the URLs are byte-for-byte identical to before.
- **Red-team — sibling inputs:**

  | field | value | before | after |
  |---|---|---|---|
  | variant_id | present | `?variant_id=<id>` | `?variant_id=<id>` (unchanged) |
  | variant_id | null | `?variant_id=null` ❌ | (omitted) ✅ |
  | variant_seed | present | `?variant_seed=<seed>` | `?variant_seed=<seed>` (unchanged) |
  | variant_seed | null | `?variant_seed=null` ❌ | (omitted) ✅ |

- No SQL or data change; `variant_id` is already nullable by design.

## Alternatives considered

- Drop the link entirely when there's no variant — rejected; the question-preview link is still useful (it shows the question), just without pinning a (now-gone) variant.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Regression test added:** `apps/prairielearn/src/tests/instructorIssuesVariantLink.test.ts` — inserts an issue with `variant_id = NULL`, loads the instructor Issues page, and asserts the rendered HTML contains no `variant_id=null`. **Fails on the base branch (the broken link is present), passes with this change.**
Run it: `pnpm test apps/prairielearn/src/tests/instructorIssuesVariantLink.test.ts`

**Neighbors:** `issues.test.ts` (6/6) passes.
