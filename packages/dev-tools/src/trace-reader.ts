/**
 * Read back the merged trace timeline produced by @pldebug/trace.
 *
 * Lines are `<ISO ts> <corr> r<ring> <location> <message> <json?>`. Node, SQL,
 * code-caller, and Python all append here, so a plain time sort already
 * interleaves the processes. This reader parses, sorts, and lets the trace
 * skill slice by correlation id / ring and find the slow spans.
 *
 *   tsx trace-reader.ts /tmp/prairielearn-debug/logs/trace.log --corr req_8f3a1c
 */
import { readFileSync } from 'node:fs';

export interface TraceLine {
  ts: string;
  epoch: number;
  corr: string;
  ring: number;
  location: string;
  message: string;
  data?: Record<string, unknown>;
  raw: string;
}

const LINE_RE = /^(\S+)\s+(\S+)\s+r(\d+)\s+(\S+)\s+(.*)$/;

export function parse(content: string): TraceLine[] {
  const out: TraceLine[] = [];
  for (const raw of content.split('\n')) {
    if (!raw.trim()) continue;
    const m = LINE_RE.exec(raw);
    if (!m) continue;
    const [, ts, corr, ring, location, rest] = m;
    // message is up to the first " {" that parses as JSON; keep it simple
    let message = rest;
    let data: Record<string, unknown> | undefined;
    const brace = rest.indexOf(' {');
    if (brace >= 0) {
      const maybe = rest.slice(brace + 1);
      try {
        data = JSON.parse(maybe);
        message = rest.slice(0, brace);
      } catch {
        /* leave message as-is */
      }
    }
    out.push({
      ts,
      epoch: Date.parse(ts),
      corr,
      ring: Number(ring),
      location,
      message,
      data,
      raw,
    });
  }
  return out.sort((a, b) => a.epoch - b.epoch || a.raw.localeCompare(b.raw));
}

export function read(file: string): TraceLine[] {
  return parse(readFileSync(file, 'utf-8'));
}

/** All lines for one correlation id, in time order. */
export function byCorrelation(lines: TraceLine[], corr: string): TraceLine[] {
  return lines.filter((l) => l.corr === corr);
}

/** Lines at or below a ring (the concentric field). */
export function withinRing(lines: TraceLine[], maxRing: number): TraceLine[] {
  return lines.filter((l) => l.ring <= maxRing);
}

/** Distinct correlation ids with their line counts and wall-clock span. */
export function correlations(
  lines: TraceLine[],
): { corr: string; count: number; ms: number }[] {
  const byId = new Map<string, TraceLine[]>();
  for (const l of lines) {
    if (l.corr === '-') continue;
    (byId.get(l.corr) ?? byId.set(l.corr, []).get(l.corr)!).push(l);
  }
  return [...byId.entries()]
    .map(([corr, ls]) => ({
      corr,
      count: ls.length,
      ms: ls[ls.length - 1].epoch - ls[0].epoch,
    }))
    .sort((a, b) => b.ms - a.ms);
}

/** Largest gaps between consecutive events for a correlation id (find the stall). */
export function gaps(
  lines: TraceLine[],
  corr: string,
  top = 5,
): { ms: number; from: string; to: string }[] {
  const seq = byCorrelation(lines, corr);
  const out: { ms: number; from: string; to: string }[] = [];
  for (let i = 1; i < seq.length; i++) {
    out.push({
      ms: seq[i].epoch - seq[i - 1].epoch,
      from: `${seq[i - 1].location} ${seq[i - 1].message}`,
      to: `${seq[i].location} ${seq[i].message}`,
    });
  }
  return out.sort((a, b) => b.ms - a.ms).slice(0, top);
}

// CLI: print a slice for quick inspection
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop() ?? '')) {
  const file = process.argv[2];
  const corrFlag = process.argv.indexOf('--corr');
  if (!file) {
    console.error('usage: trace-reader <file> [--corr <id>] [--ring <n>]');
    process.exit(1);
  }
  let lines = read(file);
  const ringFlag = process.argv.indexOf('--ring');
  if (ringFlag >= 0) lines = withinRing(lines, Number(process.argv[ringFlag + 1]));
  if (corrFlag >= 0) {
    const corr = process.argv[corrFlag + 1];
    for (const l of byCorrelation(lines, corr)) console.log(l.raw);
    console.error('\nslowest gaps:');
    for (const g of gaps(lines, corr)) console.error(`  ${g.ms}ms  ${g.from} → ${g.to}`);
  } else {
    console.error('correlations (slowest first):');
    for (const c of correlations(lines).slice(0, 20))
      console.error(`  ${c.corr}  ${c.count} lines  ${c.ms}ms`);
  }
}
