# @pldebug/trace

The cross-process trace spine. One sortable timeline across **Node, SQL, the TS⇄Python code-caller boundary, and Python**.

## Line format

```
<ISO-8601 ms>  <corr>  r<ring>  <location>  <message>  <json?>
2025-06-02T14:23:45.123Z  req_8f3a1c  r0  freeform:grade  start  {"qid":"addNumbers"}
```

The timestamp is the **first token**, so the merged file sorts into a true cross-process order:

```bash
sort /tmp/prairielearn-debug/logs/trace.log        # already timestamp-first
tail -F /tmp/prairielearn-debug/logs/trace.log      # watch live
```

## The two things that make it work for PL

1. **Correlation id (`corr`)** — a `request_id` (HTTP) or `call_id` (one zygote round-trip) carried across the boundary. The Node `wrapPool`/code-caller traces and the Python `trace()` lines share it, so "Node sent call X at T1" lines up with "Python ran X at T2, returned T3."
2. **Ring tag (`r<n>`) — the concentric/adaptive model.** Don't instrument the whole app at once. Start at **ring 0**: the code *closest to the issue* (the named function/element/route). Widen only if ring 0 doesn't show it:

   | Ring | Field | Example |
   |---|---|---|
   | 0 | The suspect code itself | the specific element's `grade()`, the route handler in the issue |
   | 1 | Its immediate boundary | the code-caller call it makes, the 2–3 SQL queries it runs |
   | 2 | The whole layer | `addFileLogging()` for all logs, `wrapPool` for all SQL, every zygote call |

   `PL_TRACE_RING=1` emits rings 0–1 only. Keeps the trace readable; expands on demand.

## Usage (TS — injected into the PL worktree)

```ts
import { trace, withCorrelation, newCorrelationId, wrapPool } from '@pldebug/trace';

// ring 0 — right at the suspect code
trace('freeform:grade', 'enter', () => ({ qid }), 0);

// bind a correlation id at the request edge (ring 2, whole-layer)
app.use((req, res, next) => withCorrelation(newCorrelationId('req'), next));

// whole SQL layer (ring 2) — only when you need the wide field
wrapPool(sqldb);
```

## Usage (Python — injected into zygote/elements)

```python
from pldebug_trace import trace, span  # PL_TRACE* env already set by the harness

trace('zygote:call', 'recv', {'file': file, 'fcn': fcn}, ring=0, corr=call_id)

with span('element:render', ring=1, corr=call_id, data={'name': name}):
    ...  # auto enter/exit + elapsed ms
```

## Control (env — set by `run-journey.sh`, no code config)

| Env | Default | Meaning |
|---|---|---|
| `PL_TRACE` | off | `1` enables; off makes every call ~free |
| `PL_TRACE_FILE` | `/tmp/prairielearn-debug/logs/trace.log` | converge target |
| `PL_TRACE_RING` | `99` | max ring to emit |
| `PL_TRACE_STDERR` | on | also mirror Node traces to stderr |
| `PL_TRACE_LEVEL` | `debug` | file log level for the `--wide` whole-layer field (routes all PL logger output) |

Injection is done by [`scripts/inject-trace.sh`](../../scripts/inject-trace.sh) and driven by the **trace** skill — see [reference/control-surfaces.md](../../.claude/reference/control-surfaces.md) for every seam.
