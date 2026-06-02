"""pldebug trace — Python side of the cross-process trace spine.

Same line format as the TS side (`@pldebug/trace`), so the merged file sorts
into one true timeline across Node, SQL, the code-caller boundary, and Python:

    <ISO-8601 ms> <corr> <ring> <location> <message> <json?>

In the zygote, stderr is captured by Node and folded back into the app log, so
writing to stderr alone is usually enough — the line reaches the same place the
TS traces do. We also append to PL_TRACE_FILE when set, for direct sorting.

Control via env (injected code needs no config):
    PL_TRACE=1                     enable
    PL_TRACE_FILE=/path/trace.log  converge target (optional; stderr always)
    PL_TRACE_RING=2                max ring to emit (default 99)

The correlation id is passed in per-call (the code-caller stamps it into the
stdin payload); pass it through as `corr=` so Python lines line up with the
Node "sent call X" line that triggered them.
"""

import datetime
import json
import os
import sys

_ENABLED = os.environ.get("PL_TRACE") == "1"
_FILE = os.environ.get("PL_TRACE_FILE")
_MAX_RING = int(os.environ.get("PL_TRACE_RING", "99"))


def trace(location, message, data=None, ring=0, corr="-"):
    """Emit one trace line. Cheap no-op when tracing is off or ring filtered.

    location  where it fired, e.g. "zygote:call" or "element:render"
    message   short human-readable event
    data      optional dict payload (kept small)
    ring      0 = closest to the issue; higher = wider field
    corr      correlation id stamped by the code-caller for this call
    """
    if not _ENABLED or ring > _MAX_RING:
        return
    ts = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="milliseconds")
    # match the TS format: trailing Z rather than +00:00
    ts = ts.replace("+00:00", "Z")
    payload = ""
    if data is not None:
        try:
            payload = " " + json.dumps(data, default=str)
        except Exception:
            payload = ' {"_trace_error":"unserializable"}'
    line = f"{ts} {corr} r{ring} {location} {message}{payload}\n"
    # stderr is captured by Node in the zygote → lands in the app trace stream
    sys.stderr.write(line)
    sys.stderr.flush()
    if _FILE:
        try:
            os.makedirs(os.path.dirname(_FILE), exist_ok=True)
            with open(_FILE, "a", encoding="utf-8") as f:
                f.write(line)
        except Exception:
            pass  # best effort


class span:
    """Context manager that traces enter/exit with elapsed ms.

    with span("element:render", ring=1, corr=call_id, data={"file": file}):
        ...
    """

    def __init__(self, location, message="span", data=None, ring=0, corr="-"):
        self.location = location
        self.message = message
        self.data = data
        self.ring = ring
        self.corr = corr

    def __enter__(self):
        self._start = datetime.datetime.now()
        trace(self.location, f"{self.message} start", self.data, self.ring, self.corr)
        return self

    def __exit__(self, exc_type, exc, tb):
        ms = (datetime.datetime.now() - self._start).total_seconds() * 1000
        d = dict(self.data or {})
        d["ms"] = round(ms, 1)
        if exc_type is not None:
            d["err"] = repr(exc)
        trace(self.location, f"{self.message} end", d, self.ring, self.corr)
        return False  # never suppress
