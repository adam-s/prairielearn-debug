## Add `is_administrator` to `PlainAuthzData`

Implements **PrairieLearn/PrairieLearn#13636** — https://github.com/PrairieLearn/PrairieLearn/issues/13636
(fork issue: https://github.com/adam-s/PrairieLearn/issues/140)

### What & why

`PlainAuthzData` didn't carry whether the acting user is a site administrator, so code holding only a `PlainAuthzData` had to pass a separate `is_administrator` boolean alongside it (e.g. `makePageAuthzData({ authzData, is_administrator })`, added in #13632 as an explicit stopgap). The flag is already available where `PlainAuthzData` is built (`constructCourseOrInstanceContext` takes it as a parameter), so we add it to the type and populate it at construction.

This is the enabling change called out by the `makePageAuthzData` docstring ("a temporary solution until we can add `is_administrator` to `PlainAuthzData` directly"). Follow-ups it unlocks (migrating manual `res.locals.authz_data` construction; teaching model functions to accept both authz-data shapes) are intentionally **left for separate PRs**, matching the upstream issue's "once we do this, we can …" sequencing.

> **Naming note for the maintainer:** the upstream issue *title* says "administrator", but the field is named **`is_administrator`** to match the existing `PageAuthzData.is_administrator`, `res.locals.is_administrator`, and the `makePageAuthzData` docstring — so the field is spelled identically across all authz-data variants. Happy to rename to `administrator` if preferred (3 prod spots + 2 test assertions).

### Before → after (core change)

`apps/prairielearn/src/lib/authz-data-lib.ts`:
```ts
 interface RawPlainAuthzData {
   user: User;
+  is_administrator: boolean;

   course_role: EnumCourseRole;
```

`apps/prairielearn/src/lib/authz-data.ts` (`constructCourseOrInstanceContext` — `is_administrator` is already a parameter of this function):
```ts
   const authzData = {
     user,
+    is_administrator,
     mode,
     course_role,
     ...calculateCourseRolePermissions(course_role),
```

`apps/prairielearn/src/middlewares/authzCourseOrInstance.ts` (the synthetic "no access" authz built when the effective user is denied — mirrors the adjacent `user:` selection and the `is_administrator` argument passed to `constructCourseOrInstanceContext` just above):
```ts
         authzData: withBrand<PlainAuthzData>({
           user: effectiveUserData ? effectiveUserData.user : authnAuthzData.user,
+          is_administrator: effectiveUserData
+            ? effectiveUserData.is_administrator
+            : res.locals.is_administrator,
           course_role: 'None',
```

### Why it's correct

`is_administrator` is sourced exactly where the rest of each authz object is already sourced: for the canonical constructor it's the function's own `is_administrator` parameter (already used to grant admins `Owner` / `Student Data Editor` roles); for the synthetic object it's `effectiveUserData ? effectiveUserData.is_administrator : res.locals.is_administrator`, the same expression the surrounding middleware already uses for `res.locals.is_administrator` and `res.locals.authz_data.is_administrator` (see `authzCourseOrInstance.ts` lines 554–556, 658, 685).

### Regression check / blast radius

- **All constructors covered.** The only two sites that build a `PlainAuthzData` are the two `withBrand<PlainAuthzData>(...)` calls above (grep-verified); both now set the field. (Every other `PlainAuthzData` reference is a type annotation or the `Brand<>` definition, not a constructor.)
- **Consumers unaffected.** `PlainAuthzData` has no runtime Zod schema (`withBrand` is a type-only cast), and no consumer parses it `.strict()` or destructures it exhaustively. `hasRole` / `assertHasRole` / model functions read named role booleans and ignore extra fields.
- **`makePageAuthzData` unchanged in behavior:** it does `{ ...authzData, is_administrator, ... }`; the spread now includes `is_administrator`, immediately overwritten by the explicit param with the **same value** both callers pass. (Dropping the now-redundant param is a follow-up.)
- **Type union is strictly unified:** the `*PageAuthzData` members already have `is_administrator`; adding it to `PlainAuthzData` only widens availability. `DangerousSystemAuthzData` is always narrowed away (`isDangerousFullSystemAuthz`) before any permission access.
- **No DB migration, no production query change, no API/socket payload change.** `res.locals.authz_data` (the serialized object) is the separate `PageAuthzData` and is untouched. (The test SQL only adds a read-only PK lookup used by the test seed.)

### Tests / verification (run in a Docker container at upstream master `e21c3f14`)

Added to `apps/prairielearn/src/lib/authz-data.test.ts` (using the existing `helperDb` + seed harness already in that file), with a `select_user` block in `authz-data.test.sql`:

- `constructCourseOrInstanceContext` sets `is_administrator: false` for a non-administrator.
- `constructCourseOrInstanceContext` sets `is_administrator: true` for an administrator.

**Acceptance RED → GREEN (verified in-container):**
- **RED on base** (production hunks reverse-applied, test kept): both new tests fail — `AssertionError: expected undefined to be false` / `expected undefined to be true` (the field is `undefined` without the change). Other 28 tests in the file pass.
- **GREEN with the fix:** `authz-data.test.ts` — 30/30 pass (the 2 new + 28 existing).

**Neighbors GREEN (changed-module consumers):**
- `authz-data-lib.test.ts` — 25/25 pass (exercises `hasRole` / `assertHasRole` / `makePageAuthzData`, the consumers of the changed type module).
- `client/page-context.test.ts` — 22/22 pass (`makePageAuthzData` consumer).
- (No dedicated `authzCourseOrInstance.test.ts` exists in the repo; that middleware is covered by full-server e2e/integration tests.)

**Typecheck GREEN:** `tsgo --build` on `apps/prairielearn` exits 0 — confirms the new field is type-correct across the `PlainAuthzData` union, both constructors satisfy the type, and the `makePageAuthzData` spread-then-overwrite has no type conflict.

No rendered surface changes (screenshots N/A) and no production query change (perf audit N/A).

### Out of scope (separate PRs)

- Replacing manual `res.locals.authz_data = { user }` on `publicQuestionPreview` (+ `publicQuestionFileBrowser`, `publicQuestionFileDownload`) with `constructCourseOrInstanceContext(...)`.
- Teaching `selectCourseInstancesWithStaffAccess(...)` (and siblings) to accept both `PlainAuthzData` and `PageAuthzData`.
