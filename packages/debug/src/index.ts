/**
 * @pldebug/trace — the cross-process trace spine.
 *
 * One sortable timeline across every layer of PrairieLearn. Every event is a
 * single line: `<ISO-8601 ms> <corr> <ring> <location> <message> <json?>`.
 * The ISO timestamp is the first token, so `sort` on the merged file yields a
 * true cross-process ordering (Node, SQL, code-caller, Python all append here).
 *
 * Mirrors the waypoint debug pattern (single dated file, timestamp-first), with
 * two additions PL needs: a **correlation id** (request_id / call_id) carried
 * across the TS⇄Python boundary, and a **ring** tag for the concentric/adaptive
 * injection model — ring 0 = code closest to the issue, widening outward.
 *
 * Control via env (so injected code needs no config):
 *   PL_TRACE=1                          enable (off → all calls are ~free)
 *   PL_TRACE_FILE=/path/trace.log       converge target (default below)
 *   PL_TRACE_STDERR=1                   also mirror to stderr (default on)
 *   PL_TRACE_RING=2                     max ring to emit (default 99 = all)
 */
import { appendFile, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';

const ENABLED = process.env.PL_TRACE === '1';
const FILE =
  process.env.PL_TRACE_FILE ?? '/tmp/prairielearn-debug/logs/trace.log';
const TO_STDERR = process.env.PL_TRACE_STDERR !== '0';
const MAX_RING = Number(process.env.PL_TRACE_RING ?? '99');

// Correlation id flows implicitly through async call stacks. The code-caller
// reads it back out (getCorrelationId) to stamp the Python-side payload, so the
// stdin/FD3 round-trip stays attributable to the originating request.
const corrStore = new AsyncLocalStorage<string>();

let dirReady = false;
function ensureDir(): void {
  if (dirReady) return;
  try {
    mkdirSync(dirname(FILE), { recursive: true });
  } catch {
    /* best effort */
  }
  dirReady = true;
}

type DataFactory = () => Record<string, unknown>;

/**
 * Emit one trace line. `data` is a factory so expensive payloads are never
 * built when tracing is off or the ring is filtered out.
 *
 * @param location  where it fired, e.g. "code-caller-native:call" or "freeform:render"
 * @param message   short human-readable event
 * @param data      optional lazy structured payload
 * @param ring      0 = closest to the issue; higher = wider field (default 0)
 */
export function trace(
  location: string,
  message: string,
  data?: DataFactory,
  ring = 0,
): void {
  if (!ENABLED || ring > MAX_RING) return;
  const ts = new Date().toISOString();
  const corr = corrStore.getStore() ?? '-';
  let payload = '';
  if (data) {
    try {
      payload = ' ' + JSON.stringify(data());
    } catch {
      payload = ' {"_trace_error":"unserializable"}';
    }
  }
  const line = `${ts} ${corr} r${ring} ${location} ${message}${payload}\n`;
  if (TO_STDERR) process.stderr.write(line);
  ensureDir();
  appendFile(FILE, line, () => {});
}

/** Run `fn` with a correlation id bound to the async context. */
export function withCorrelation<T>(id: string, fn: () => T): T {
  return corrStore.run(id, fn);
}

/** Read the active correlation id (for stamping the Python payload). */
export function getCorrelationId(): string | undefined {
  return corrStore.getStore();
}

/** Generate a short correlation id without pulling in a uuid dep. */
export function newCorrelationId(prefix = 'req'): string {
  const rand = Math.abs(hashStr(`${prefix}${process.pid}${process.hrtime.bigint()}`))
    .toString(36)
    .slice(0, 8);
  return `${prefix}_${rand}`;
}

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}

/**
 * Wrap a PrairieLearn Postgres pool so every `queryAsync` is traced with timing
 * and row count. Patches in place and is idempotent. Ring 2 (whole-layer).
 *
 *   import { wrapPool } from '@pldebug/trace';
 *   wrapPool(sqldb); // sqldb = default pool / PostgresPool instance
 */
const PATCHED = Symbol.for('pldebug.pool.patched');
export function wrapPool(pool: any): void {
  if (!pool || pool[PATCHED]) return;
  const orig = pool.queryAsync?.bind(pool);
  if (!orig) return;
  pool.queryAsync = async (sql: string, params: unknown) => {
    const start = Date.now();
    try {
      const res = await orig(sql, params);
      trace(
        'postgres:query',
        'ok',
        () => ({ ms: Date.now() - start, rows: res?.rowCount, sql: oneLine(sql) }),
        2,
      );
      return res;
    } catch (err: any) {
      trace(
        'postgres:query',
        'error',
        () => ({ ms: Date.now() - start, sql: oneLine(sql), err: String(err?.message ?? err) }),
        2,
      );
      throw err;
    }
  };
  pool[PATCHED] = true;
}

function oneLine(sql: string): string {
  return sql.replace(/\s+/g, ' ').trim().slice(0, 200);
}
