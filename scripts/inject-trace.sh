#!/usr/bin/env bash
#
# inject-trace.sh — install the @pldebug/trace spine into a PL worktree.
#
# Concentric / adaptive model (the load-bearing idea):
#   DEFAULT (spine only): copy the trace primitives into the worktree so Claude
#     can place ring-0 trace() calls at the code CLOSEST to the issue. Start narrow.
#   --wide: also auto-wire the WHOLE-LAYER field (ring 2) — route every existing
#     PL logger call into the trace file (timestamped) and enable DEBUG=prairielearn:*.
#     Use only when the narrow ring didn't reveal the bug.
#
# Everything is reversible: --revert strips the inserted blocks and copied files.
#
# Usage:
#   ./scripts/inject-trace.sh --worktree /tmp/.../issue-N/prairielearn          # spine only
#   ./scripts/inject-trace.sh --worktree /tmp/.../issue-N/prairielearn --wide   # + whole layer
#   ./scripts/inject-trace.sh --worktree /tmp/.../issue-N/prairielearn --revert
#
set -euo pipefail

HARNESS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORKTREE=""
WIDE=0
SEAM=0
REVERT=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --worktree) WORKTREE="$2"; shift 2 ;;
    --wide) WIDE=1; shift ;;
    --seam) SEAM=1; shift ;;
    --revert) REVERT=1; shift ;;
    *) echo "unknown arg: $1" >&2; exit 1 ;;
  esac
done

[[ -n "$WORKTREE" ]] || { echo "error: --worktree required" >&2; exit 1; }
[[ -d "$WORKTREE/apps/prairielearn" ]] || {
  echo "error: $WORKTREE doesn't look like a PL checkout (no apps/prairielearn)" >&2
  exit 1
}

TS_DST="$WORKTREE/apps/prairielearn/src/lib/pldebug-trace.ts"
PY_DST="$WORKTREE/apps/prairielearn/python/pldebug_trace.py"
SERVER_TS="$WORKTREE/apps/prairielearn/src/server.ts"
MARK_BEGIN="// PLDEBUG-TRACE-BEGIN (remove with inject-trace.sh --revert)"
MARK_END="// PLDEBUG-TRACE-END"

strip_block() {
  # delete the marked block from $1 in place (portable sed)
  local f="$1"
  [[ -f "$f" ]] || return 0
  if grep -qF "$MARK_BEGIN" "$f"; then
    sed -i.pldebak "/PLDEBUG-TRACE-BEGIN/,/PLDEBUG-TRACE-END/d" "$f"
    rm -f "$f.pldebak"
    echo "  stripped wide-field block from $(basename "$f")"
  fi
}

if [[ "$REVERT" == "1" ]]; then
  echo "Reverting trace injection in $WORKTREE"
  rm -f "$TS_DST" "$PY_DST" && echo "  removed copied trace primitives"
  strip_block "$SERVER_TS"
  python3 "$HARNESS_DIR/scripts/seam-patch.py" revert "$WORKTREE"
  echo "Done. Verify with: git -C \"$WORKTREE\" diff --stat"
  exit 0
fi

# --- 1. install the spine (always) ----------------------------------------
echo "Installing trace spine into $WORKTREE"
cp "$HARNESS_DIR/packages/debug/src/index.ts" "$TS_DST"
cp "$HARNESS_DIR/packages/debug/trace.py" "$PY_DST"
echo "  TS : apps/prairielearn/src/lib/pldebug-trace.ts"
echo "  PY : apps/prairielearn/python/pldebug_trace.py"
echo ""
echo "Ring-0 (closest to the issue): import and place calls at the suspect code, e.g."
echo "    import { trace } from './pldebug-trace';        // TS"
echo "    from pldebug_trace import trace, span            // Python (same dir / on path)"

# --- 2. wide field (opt-in) ------------------------------------------------
if [[ "$WIDE" == "1" ]]; then
  echo ""
  echo "Wiring the WHOLE-LAYER field (ring 2)..."
  if ! grep -qF "$MARK_BEGIN" "$SERVER_TS"; then
    # Insert right after the existing logger import (stable, unique anchor).
    ANCHOR="import { addFileLogging, logger } from '@prairielearn/logger';"
    if grep -qF "$ANCHOR" "$SERVER_TS"; then
      # Build the block in a temp file, then splice it in after the anchor.
      # Write the block to a temp file; awk reads it via getline after the anchor
      # line (no multiline -v, which BSD awk rejects). index() = literal match.
      BLOCKFILE="$(mktemp)"
      cat > "$BLOCKFILE" <<'EOF'
// PLDEBUG-TRACE-BEGIN (remove with inject-trace.sh --revert)
if (process.env.PL_TRACE === '1') {
  // Route every existing PL logger call into the merged trace file, timestamped.
  // This is the wide field — the whole logging layer at once. Pair with ring-0
  // trace() calls for the parts closest to the issue.
  addFileLogging({
    filename: process.env.PL_TRACE_FILE ?? '/tmp/prairielearn-debug/logs/trace.log',
    level: process.env.PL_TRACE_LEVEL ?? 'debug',
  });
}
// PLDEBUG-TRACE-END
EOF
      awk -v anchor="$ANCHOR" -v blockfile="$BLOCKFILE" '
        { print }
        index($0, anchor) && !done {
          while ((getline l < blockfile) > 0) print l
          close(blockfile)
          done = 1
        }
      ' "$SERVER_TS" > "$SERVER_TS.pldebnew" && mv "$SERVER_TS.pldebnew" "$SERVER_TS"
      rm -f "$BLOCKFILE"
      if grep -qF "PLDEBUG-TRACE-BEGIN" "$SERVER_TS"; then
        echo "  inserted addFileLogging auto-wire after the logger import in server.ts"
      else
        echo "  ERROR: splice failed — place the addFileLogging() block manually (reference A1)." >&2
      fi
    else
      echo "  WARN: logger-import anchor not found in server.ts (PL may have changed)."
      echo "        Place the addFileLogging() call manually — see reference/control-surfaces.md A1."
    fi
  else
    echo "  wide-field block already present (skipping)"
  fi
  echo "  Also enable the debug module for internal state: export PL_DEBUG=prairielearn:*  (compose maps it to the container's DEBUG)"
fi

# --- 3. seam wiring (opt-in): correlate the TS<->Python code-caller boundary -----
# Stamps one corr id (the request id) into every Python call so the merged trace
# lines up across processes. The seam the harness exists for. Reversible (--revert).
if [[ "$SEAM" == "1" ]]; then
  echo ""
  echo "Wiring the TS<->Python code-caller SEAM (one corr id flows Node -> Python)..."
  python3 "$HARNESS_DIR/scripts/seam-patch.py" apply "$WORKTREE"
fi

echo ""
echo "Activate at runtime (run-journey.sh sets these in the app container):"
echo "    PL_TRACE=1  PL_TRACE_FILE=/workspace/artifacts/logs/trace.log  [PL_TRACE_RING=1]"
echo "Inspect: sort \$PL_TRACE_FILE   |   tsx packages/dev-tools/src/trace-reader.ts \$PL_TRACE_FILE"
