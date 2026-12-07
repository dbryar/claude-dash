// Status-line command for Claude Code (design/concepts/usage-limits.md).
// Saves the plan's five-hour and seven-day usage from the status-line input to a
// snapshot the board reads, on a cadence, and prints nothing. Makes no network request.
import { readFileSync, writeFileSync, renameSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const DIR = join(homedir(), "Library", "Caches", "session-board");
const SNAPSHOT = join(DIR, "usage.json");
const SEEN = join(DIR, "seen.json");
const SESSIONS = join(homedir(), ".claude", "sessions");
const MAX_AGE_MS = 5 * 60_000;
const NEAR_LIMIT = 90;
const MAX_SEEN = 50;

function readJson(path: string): any {
  try { return JSON.parse(readFileSync(path, "utf8")); } catch { return undefined; }
}

function writeAtomic(path: string, data: unknown) {
  mkdirSync(DIR, { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data));
  renameSync(tmp, path);
}

function registryStatus(sessionId: string): string | undefined {
  let best: { status: string; updatedAt: number } | undefined;
  let names: string[] = [];
  try { names = readdirSync(SESSIONS); } catch { return undefined; }
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const e = readJson(join(SESSIONS, name));
    if (e?.sessionId !== sessionId || typeof e.status !== "string") continue;
    const at = Number(e.updatedAt) || 0;
    if (!best || at > best.updatedAt) best = { status: e.status, updatedAt: at };
  }
  return best?.status;
}

function pct(w: any): number | undefined {
  const v = w?.used_percentage ?? w?.utilization;
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function main() {
  let input: any;
  try { input = JSON.parse(readFileSync(0, "utf8")); } catch { return; }
  const rl = input?.rate_limits;
  const sessionId = typeof input?.session_id === "string" ? input.session_id : undefined;

  // Track this session's status, so a turn that has just finished can be seen.
  let finishedTurn = false;
  if (sessionId) {
    const status = registryStatus(sessionId);
    if (status) {
      const seen: Record<string, { status: string; at: number }> = readJson(SEEN) ?? {};
      const before = seen[sessionId]?.status;
      finishedTurn = before === "busy" && (status === "idle" || status === "waiting" || status === "shell");
      if (before !== status) {
        seen[sessionId] = { status, at: Date.now() };
        const kept = Object.entries(seen).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_SEEN);
        writeAtomic(SEEN, Object.fromEntries(kept));
      }
    }
  }

  if (!rl || typeof rl !== "object") return;
  const next = { five_hour: rl.five_hour ?? undefined, seven_day: rl.seven_day ?? undefined };
  if (!next.five_hour && !next.seven_day) return;

  const prev = readJson(SNAPSHOT);
  const changed = !prev
    || JSON.stringify(prev.five_hour) !== JSON.stringify(next.five_hour)
    || JSON.stringify(prev.seven_day) !== JSON.stringify(next.seven_day);
  // Near the limit, in the new figures or the saved ones, every change is written, including the drop at a reset.
  const nearLimit = Math.max(pct(next.five_hour) ?? 0, pct(next.seven_day) ?? 0, pct(prev?.five_hour) ?? 0, pct(prev?.seven_day) ?? 0) >= NEAR_LIMIT;
  const old = !(typeof prev?.capturedAt === "number") || Date.now() - prev.capturedAt >= MAX_AGE_MS;

  if (!prev || (nearLimit && changed) || old || finishedTurn) {
    writeAtomic(SNAPSHOT, { capturedAt: Date.now(), ...next });
  }
}

try { main(); } catch { /* never disturb the terminal */ }
