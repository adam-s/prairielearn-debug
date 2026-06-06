# Description

**What this fixes:** a column filter that stays active on a Tanstack table (especially on a hidden column) now shows a clearly visible "Filtered" indicator instead of only a muted circled-x.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-15050/evidence-assets/15050-before-filtered.png) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-15050/evidence-assets/15050-after-filtered.png) |
| *Filter active (12 of 210): the only sign is a muted `⊗`, the same colour/size as the count text.* | *Filter active: an evident amber **Filtered** pill with a clear (×).* |

When nothing is filtered, no badge is shown (the count is clean):

![unfiltered](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-15050/evidence-assets/15050-after-unfiltered.png)

**Upstream issue:** [`PrairieLearn/PrairieLearn#15050`](https://github.com/PrairieLearn/PrairieLearn/issues/15050)
closes #14

**Root cause:** the shared table card's toolbar (`packages/ui/src/components/TanstackTable.tsx`, the `ms-auto` status block) rendered the active-filter control as a muted `btn-link text-muted` circled-x, styled identically to the adjacent "Showing X of Y" text. The control is already correctly gated on active state — `onResetColumnFilters` is `undefined` when every filter is at its default (`hooks/use-column-filters.ts`) — so the defect was purely that the affordance was visually indistinguishable from no-filter.

**The change (before → after):**

```tsx
// before — muted, text-styled circled-x, only distinguishable on close inspection
<button className="btn btn-link btn-sm text-muted p-0" aria-label="Clear filters" onClick={onResetColumnFilters}>
  <i className="bi bi-x-circle" aria-hidden="true" />
</button>

// after — evident pill: funnel-fill (PL's "filter active" idiom) + label + clear (×)
<button
  className="btn btn-sm d-inline-flex align-items-center gap-1 py-0 px-2 rounded-pill bg-warning-subtle text-warning-emphasis border border-warning-subtle"
  aria-label="Active filters — click to clear"
  data-testid="active-filters-indicator"
  onClick={onResetColumnFilters}
>
  <i className="bi bi-funnel-fill" aria-hidden="true" />
  <span>Filtered</span>
  <i className="bi bi-x-lg" aria-hidden="true" />
</button>
```

**Why this is correct:**
- It reuses the existing single source of truth (`onResetColumnFilters`), so it renders exactly when a column filter is active and nothing when none is — no new state, no double-encoding.
- `bi-funnel-fill` + a warning-subtle background is the same "filter is active" idiom PL already uses for per-column filter buttons (gradebook, `RubricItemsFilter`); this adds the table-level equivalent that survives hiding the filtered column.
- Presentation-only: it changes the affordance's markup/styling and keeps its clear-filters action; no data, query, or table behaviour changes.

**Regression check (blast radius):**
- **Changed symbol:** `TanstackTableCard`'s toolbar indicator in `packages/ui/src/components/TanstackTable.tsx`. Consumers: Questions, gradebook, manual grading, students, staff tables — all pass `onResetColumnFilters` the same way, so each gains the evident badge with no behavioural change.
- **Unchanged behavior:** filtering, the row count, the global search "clear" control, and the per-column header filter buttons are untouched; the unfiltered toolbar is byte-for-byte the same (badge not rendered).
- **Red-team (siblings in the same class):** verified the badge appears only with a non-default column filter and disappears when cleared (clicking it), across filtered/unfiltered states.

**Alternatives considered:**
- Naming the specific filtered column(s) in the badge — rejected for now: the shared component can't reliably determine which columns are non-default (some tables map every enabled column into `columnFilters`), so a generic, always-correct "Filtered" indicator is the safe minimal fix.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** on `/pl/course/1/course_admin/questions`, apply a column filter (e.g. Topic) — the toolbar shows only a muted `⊗` + count, indistinguishable from the unfiltered state.

**Regression test added:** `apps/prairielearn/src/tests/e2e/questionsTableFilterIndicator.spec.ts` — asserts no `active-filters-indicator` when unfiltered, that it becomes visible with a `?topic=Algebra` column filter, and that clicking it clears the filter. **Fails on the base branch (no indicator), passes with this change.**
Run it: `pnpm --filter @prairielearn/prairielearn exec playwright test src/tests/e2e/questionsTableFilterIndicator.spec.ts`

**Neighbors:** the existing gradebook/manual-grading e2e specs that exercise the same shared table still pass.

**Manual verification:** instructor → Questions → apply a column filter, then hide that column — the amber **Filtered** pill remains visible (see before/after above); clear it via the pill.
