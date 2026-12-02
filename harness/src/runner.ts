import { spawn } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import type { Gate, Binding } from './config.ts';
import type { DockerIdentity } from './docker-backend.ts';

export interface Execution {
  startedAt: string; endedAt: string; durationMs: number;
  exitCode: number | null; signal: string | null;
  outcome: 'exited' | 'spawn-error' | 'timeout' | 'cancelled' | 'output-limit' | 'descendants' | 'unknown';
  outputBytes: number; cleanupConfirmed: boolean; spawned: boolean;
  cleanupScope: 'observed-linux-process-group-only' | 'owned-docker-resources-only';
  backend?: DockerIdentity;
}
export interface Observation { execution: Execution; stdout: string; stderr: string }
const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

// Linux process-group observation only. Detached/session-changing descendants are NOT contained.
async function livingGroup(group: number): Promise<boolean> {
  for (const entry of await fs.readdir('/proc')) {
    if (!/^\d+$/u.test(entry)) continue;
    try {
      const stat = await fs.readFile(`/proc/${entry}/stat`, 'utf8');
      const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
      if (Number(fields[2]) === group && fields[0] !== 'Z') return true;
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT' && (error as NodeJS.ErrnoException).code !== 'ESRCH') throw error; }
  }
  return false;
}
export async function runCommand(gate: Gate, binding: Binding, signal?: AbortSignal): Promise<Observation> {
  const startedAt = new Date().toISOString(); const start = performance.now();
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'vh-home-'));
  let outcome: Execution['outcome'] = 'exited'; let outputBytes = 0; let closed = false; let cleanupConfirmed = false; let spawned = false;
  let exitCode: number | null = null; let exitSignal: string | null = null;
  const stdout: Buffer[] = [], stderr: Buffer[] = [];
  let child: ReturnType<typeof spawn> | undefined;
  const kill = (sig: NodeJS.Signals): void => {
    if (child?.pid) { try { process.kill(-child.pid, sig); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') outcome = 'unknown'; } }
  };
  let escalation: NodeJS.Timeout | undefined;
  let stopDeadline: NodeJS.Timeout | undefined;
  let forceEnd: (() => void) | undefined;
  const stop = (reason: Execution['outcome']): void => {
    if (outcome !== 'exited') return;
    outcome = reason; kill('SIGTERM'); escalation = setTimeout(() => kill('SIGKILL'), 200);
    stopDeadline = setTimeout(() => forceEnd?.(), 1500);
  };
  const abort = () => stop('cancelled');
  const capture = (chunks: Buffer[]) => (chunk: Buffer): void => {
    outputBytes += chunk.length;
    if (outputBytes > gate.maxOutputBytes) { stop('output-limit'); return; }
    chunks.push(Buffer.from(chunk));
  };
  try {
    if (signal?.aborted) { outcome = 'cancelled'; cleanupConfirmed = true; }
    else {
      child = spawn(binding.executable, [...(binding.executionArgv ?? gate.argv)], {
        cwd: binding.cwd, shell: false, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
        env: { PATH: `${path.dirname(binding.executable)}:/usr/bin:/bin`, HOME: home, TMPDIR: home, ...gate.env },
      });
      const c = child;
      c.once('spawn', () => { spawned = true; });
      const ended = new Promise<void>(resolve => {
        c.once('error', () => { outcome = 'spawn-error'; });
        c.once('close', (code, sig) => { closed = true; exitCode = code !== null && code >= 0 ? code : null; exitSignal = sig; resolve(); });
      });
      c.stdout!.on('data', capture(stdout)); c.stderr!.on('data', capture(stderr));
      signal?.addEventListener('abort', abort, { once: true }); if (signal?.aborted) abort();
      const deadline = setTimeout(() => stop('timeout'), gate.timeoutMs);
      let hard: NodeJS.Timeout | undefined;
      await Promise.race([ended, new Promise<void>(resolve => { forceEnd = resolve; hard = setTimeout(resolve, gate.timeoutMs + 1500); })]);
      clearTimeout(deadline); clearTimeout(hard);
      if (!closed) { kill('SIGKILL'); c.stdout?.destroy(); c.stderr?.destroy(); outcome = 'unknown'; }
      if (!c.pid) cleanupConfirmed = closed;
      else {
        let alive = await livingGroup(c.pid);
        if (alive) {
          if (outcome === 'exited') outcome = 'descendants';
          kill('SIGKILL');
          for (let i = 0; i < 20 && alive; i++) { await pause(25); alive = await livingGroup(c.pid); }
        }
        cleanupConfirmed = closed && !alive;
        if (!cleanupConfirmed) outcome = 'unknown';
      }
    }
  } catch {
    if (!child?.pid) { outcome = 'spawn-error'; cleanupConfirmed = true; }
    else { kill('SIGKILL'); outcome = 'unknown'; cleanupConfirmed = false; }
  } finally {
    clearTimeout(escalation); clearTimeout(stopDeadline); signal?.removeEventListener('abort', abort);
    // Only our newly-created HOME; leave it for reconciliation if an owned writer may remain.
    if (cleanupConfirmed) await fs.rm(home, { recursive: true, force: true }).catch(() => {});
  }
  return { execution: { startedAt, endedAt: new Date().toISOString(), durationMs: performance.now() - start, exitCode, signal: exitSignal, outcome, outputBytes, cleanupConfirmed, spawned, cleanupScope: 'observed-linux-process-group-only' },
    stdout: Buffer.concat(stdout).toString('utf8'), stderr: Buffer.concat(stderr).toString('utf8') };
}
