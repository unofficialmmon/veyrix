import { closeSync, mkdirSync, openSync, readFileSync, rmSync, writeSync } from "node:fs";
import { join } from "node:path";
import { VeyrixError } from "./library.js";
import { veyrixHome } from "./platform.js";

/**
 * One Veyrix write at a time on this PC. Two agent sessions (or terminals) share the same library clone,
 * `global.json`, `~/.veyrix/state.json` and Git index; without this, concurrent runs lost selections and
 * left files no state recorded. The lock is `~/.veyrix/lock`, created exclusively. A lock whose process is
 * gone is taken over. Nested calls in the same process run inside the lock already held.
 */
let depth = 0;

const lockPath = () => join(veyrixHome(), "lock");
const waitMs = () => Number(process.env.VEYRIX_LOCK_WAIT_MS ?? 30_000);
const sleep = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

interface Holder { pid: number; command: string; since: string }

function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; }
}

function readHolder(path: string): Holder | null {
  try { return JSON.parse(readFileSync(path, "utf8")) as Holder; } catch { return null; }
}

function acquire(command: string): void {
  const path = lockPath();
  mkdirSync(veyrixHome(), { recursive: true });
  const deadline = Date.now() + waitMs();
  for (;;) {
    try {
      const fd = openSync(path, "wx");
      writeSync(fd, JSON.stringify({ pid: process.pid, command, since: new Date().toISOString() } satisfies Holder));
      closeSync(fd);
      return;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
    const holder = readHolder(path);
    // A holder that is gone (crash, kill) or a lock file still being written by its owner.
    if (holder && !alive(holder.pid)) { rmSync(path, { force: true }); continue; }
    if (Date.now() >= deadline) {
      throw new VeyrixError("BUSY", `다른 Veyrix 실행이 진행 중입니다${holder ? `: ${holder.command} (pid ${holder.pid}, ${holder.since}부터)` : ""}`,
        `그 실행이 끝난 뒤 다시 실행하세요. 그 프로세스가 없는데도 남아 있으면 ${path}를 지우세요.`);
    }
    sleep(200);
  }
}

/** Runs `fn` while holding the PC-wide Veyrix lock. */
export function withLock<T>(command: string, fn: () => T): T {
  if (depth === 0) acquire(command);
  depth++;
  try {
    return fn();
  } finally {
    depth--;
    if (depth === 0) rmSync(lockPath(), { force: true });
  }
}
