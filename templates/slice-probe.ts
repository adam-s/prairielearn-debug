/**
 * Slice probe (TS/JS) — isolate ONE function and exercise it with full I/O
 * observability. The fastest empirical layer for a localized TS/JS bug.
 *
 * Setup:
 *   1. ./scripts/inject-trace.sh --worktree <wt>   // installs pldebug-trace.ts
 *   2. Put this probe where it can import the spine + the slice. Edit IMPORT + CASES.
 *   3. Run:  PL_TRACE=1 tsx slice-probe.ts
 *
 * To see WHERE a value goes wrong (not just that it did), also add ring-0
 * `trace(...)` calls INSIDE the slice's own source at each transform/branch.
 * If the slice's module pulls heavy deps you can't load, import only the
 * function or copy its body here and stub the deps — exercise the logic.
 */
import { trace, withCorrelation } from './pldebug-trace'; // installed by inject-trace.sh

// --- 1. import the slice (EDIT the path + name) ----------------------------
import { targetFunction as SLICE } from './path/to/slice';

// --- 2. cases: args -> expected (EDIT; add the BUG case first — it must fail) -
const CASES: { name: string; args: unknown[]; expect: unknown }[] = [
  { name: 'happy-path', args: ['input'], expect: 'output' },
  // { name: 'bug-repro', args: [/* … */], expect: /* … */ },
];

// --- 3. exercise with input / output tracing -------------------------------
let fails = 0;
for (const c of CASES) {
  withCorrelation(c.name, () => {
    trace('slice', 'input', () => ({ case: c.name, args: c.args }), 0);
    const start = Date.now();
    const got = (SLICE as (...a: unknown[]) => unknown)(...c.args);
    const ok = JSON.stringify(got) === JSON.stringify(c.expect);
    if (!ok) fails++;
    trace('slice', 'output', () => ({ case: c.name, ms: Date.now() - start, got, expect: c.expect, ok }), 0);
  });
}
console.error(`\n${CASES.length - fails}/${CASES.length} cases match expected`);
process.exit(fails ? 1 : 0);
