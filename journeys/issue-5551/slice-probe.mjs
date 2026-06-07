// Slice probe for issue #5551: "Throw an error if extra params are passed to a database query"
//
// We isolate the EXACT param-handling logic from
//   packages/postgres/src/pool.ts :: paramsToArray()
// and drive it directly with crafted inputs, with no DB needed.
//
// The function's third arg `errorOnUnusedParameters` is the toggle the
// resolving PR (#9841) added. We prove:
//   (A) toggle OFF  -> extra/unused params SILENTLY pass (the OLD buggy behavior #5551 reported)
//   (B) toggle ON   -> extra/unused params THROW       (the requested behavior)
//   (C) missing params still throw in both modes       (pre-existing behavior, unchanged)
//
// Run: node journeys/issue-5551/slice-probe.mjs

const ts = () => new Date().toISOString();
const log = (...a) => console.log(`${ts()} [slice]`, ...a);

// es-toolkit difference, inlined so the slice has zero deps.
const difference = (a, b) => a.filter((x) => !b.includes(x));

// ---- BEGIN verbatim copy of paramsToArray from packages/postgres/src/pool.ts ----
function paramsToArray(sql, params, errorOnUnusedParameters) {
  if (typeof sql !== 'string') throw new Error('SQL must be a string');
  if (Array.isArray(params)) {
    return { processedSql: sql, paramsArray: params };
  }
  if (params == null || typeof params !== 'object') {
    throw new Error('params must be array or object');
  }

  const re = /\$([-_a-zA-Z0-9]+)/;
  let result;
  let processedSql = '';
  let remainingSql = sql;
  let nParams = 0;
  const map = {};
  let paramsArray = [];
  while ((result = re.exec(remainingSql)) !== null) {
    const v = result[1];
    if (!(v in map)) {
      if (!(v in params)) throw new Error(`Missing parameter: ${v}`);
      if (Array.isArray(params[v])) {
        map[v] = 'ARRAY[' + params[v].map((_, n) => '$' + (n + nParams + 1)).join(',') + ']';
        nParams += params[v].length;
        paramsArray = paramsArray.concat(params[v]);
      } else {
        nParams++;
        map[v] = '$' + nParams;
        paramsArray.push(params[v]);
      }
    }
    processedSql += remainingSql.slice(0, result.index) + map[v];
    remainingSql = remainingSql.slice(result.index + result[0].length);
  }
  processedSql += remainingSql;
  remainingSql = '';
  if (errorOnUnusedParameters) {
    const unusedKeys = difference(Object.keys(params), Object.keys(map));
    if (unusedKeys.length > 0) {
      throw new Error(`Unused parameters in SQL query: ${JSON.stringify(unusedKeys)}`);
    }
  }
  return { processedSql, paramsArray };
}
// ---- END verbatim copy ----

function probe(name, fn, expect) {
  let outcome;
  try {
    const r = fn();
    outcome = `RETURNED ${JSON.stringify(r)}`;
  } catch (e) {
    outcome = `THREW "${e.message}"`;
  }
  const ok = outcome.includes(expect) || (expect === 'RETURNED' && outcome.startsWith('RETURNED'));
  log(`${ok ? 'PASS' : 'FAIL'} | ${name} -> ${outcome}`);
  return ok;
}

log('=== issue #5551 slice probe: extra params to a DB query ===');

let allOk = true;

// (A) OLD behavior: toggle OFF, extra param silently accepted (the bug)
allOk &= probe(
  'A: extra param, errorOnUnusedParameters=FALSE (old/buggy: silently OK)',
  () => paramsToArray('SELECT 33;', { unused_param: true }, false),
  'RETURNED',
);

// (B) FIX: toggle ON, extra param throws
allOk &= probe(
  'B: extra param, errorOnUnusedParameters=TRUE (fix: throws)',
  () => paramsToArray('SELECT 33;', { unused_param: true }, true),
  'THREW "Unused parameters in SQL query: ["unused_param"]"',
);

// (B2) FIX: a used param alongside an unused one -> only the unused is reported
allOk &= probe(
  'B2: one used + one unused, TRUE (fix: throws naming only unused)',
  () => paramsToArray('SELECT $a;', { a: 1, b: 2 }, true),
  'THREW "Unused parameters in SQL query: ["b"]"',
);

// (B3) FIX: all params used, TRUE -> OK (no false positive)
allOk &= probe(
  'B3: all params used, TRUE (fix: returns, no false positive)',
  () => paramsToArray('SELECT $a, $b;', { a: 1, b: 2 }, true),
  'RETURNED',
);

// (C) UNCHANGED: missing param throws regardless of toggle
allOk &= probe(
  'C: missing param, FALSE (unchanged: throws Missing parameter)',
  () => paramsToArray('SELECT $missing;', {}, false),
  'THREW "Missing parameter: missing"',
);
allOk &= probe(
  'C2: missing param, TRUE (unchanged: throws Missing parameter)',
  () => paramsToArray('SELECT $missing;', {}, true),
  'THREW "Missing parameter: missing"',
);

// (D) array params bypass named-param checking (unchanged contract)
allOk &= probe(
  'D: positional array params, TRUE (unchanged: returns, no unused check)',
  () => paramsToArray('SELECT $1;', [42], true),
  'RETURNED',
);

log(`=== RESULT: ${allOk ? 'ALL PASS' : 'SOME FAIL'} ===`);
process.exit(allOk ? 0 : 1);
