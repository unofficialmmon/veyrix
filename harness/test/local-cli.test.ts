import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import { watch } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { localFixture } from './local-fixture.ts';
import { terminal } from './terminal-fixture.ts';
import { taskStatus } from '../src/tasks.ts';
import { TaskStore } from '../src/task-store.ts';
import { SessionLeases } from '../src/session-lease.ts';
import { digest } from '../src/config.ts';
import { diagnose } from '../src/diagnose.ts';
const cli = fileURLToPath(new URL('../dist/src/cli.js', import.meta.url));
function launch(cwd: string, args: string[]) {
  const child = spawn(process.execPath, [cli, ...args], { cwd, env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR }, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '', stderr = ''; child.stdout.on('data', b => stdout += b); child.stderr.on('data', b => stderr += b);
  return { child, closed: new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => { child.once('error', reject); child.once('close', code => resolve({ code, stdout, stderr })); }) };
}

test('compiled local CLI: explicit PTY operator assumption, immutable approval/baseline, red/green and per-process session release', async () => {
  const f = await localFixture(); let p: ReturnType<typeof terminal> | undefined;
  try {
    const common = ['--id', 'local-cli', '--state-dir', f.state];
    p = terminal(f.workspace, ['task', 'start', ...common, '--goal', '로컬 검증', '--trust-profile', 'local-operator-v1', '--max-verification-ms', '30000', '--attempt-window-ms', '10000']);
    const text = await p.until('[y/N]:'); assert.match(text, /별도 운영자 CLI/); assert.match(text, /인간 인증 증거가 아니며/); assert.match(text, /누적 verification window 30000ms/);
    assert.equal((await taskStatus(f.context, 'local-cli')).local?.approvalId, null);
    p.send({ input: 'yes\n' }); const approved = await p.closed; assert.equal(approved.code, 0, approved.output);
    await f.put('test/pass.test.mjs', "import{test}from'node:test';test('red',()=>{throw Error('red')});");
    const red = await launch(f.workspace, ['task', 'run', ...common, '--json']).closed; assert.equal(red.code, 1, red.stdout); const a = JSON.parse(red.stdout);
    assert.equal(a.result.session.epoch, 1); assert.equal(a.task.local.admission, null); assert.equal(a.task.history[0].current.freshness, 'STALE'); assert.equal(a.task.local.hostModelUsage, 'UNKNOWN');
    await f.put('test/pass.test.mjs', "import{test}from'node:test';test('green',()=>{});");
    const green = await launch(f.workspace, ['task', 'run', ...common, '--json']).closed; assert.equal(green.code, 0, green.stdout); const b = JSON.parse(green.stdout);
    assert.equal(b.result.session.epoch, 2); assert.ok(b.task.local.budget.chargedMs > a.task.local.budget.chargedMs); assert.equal(b.task.local.approvalId, a.task.local.approvalId); assert.equal(b.task.baseline.id, a.task.baseline.id);
    assert.equal(await new SessionLeases(f.state).read(digest(f.workspace)), null);
  } finally { await p?.stop(); await f.archive('cli-red-green'); }
});

test('local CLI decline leaves no operator record; policy expansion while confirming is not approved', async () => {
  for (const kind of ['decline', 'drift']) {
    const f = await localFixture(); let p: ReturnType<typeof terminal> | undefined;
    try {
      p = terminal(f.workspace, ['task', 'start', '--id', 'draft', '--goal', 'goal', '--state-dir', f.state, '--trust-profile', 'local-operator-v1']);
      await p.until('[y/N]:'); if (kind === 'drift') { f.config.gates.unit.timeoutMs++; await f.save(); }
      p.send({ input: kind === 'decline' ? 'n\n' : 'yes\n' }); const r = await p.closed; assert.equal(r.code, 2); if (kind === 'drift') assert.match(r.output, /PLAN_DRIFT/);
      const state = await new TaskStore(f.state, f.workspace).read('draft'); assert.equal(state.state.approval, null); assert.equal(state.state.local?.approvalId, null);
      await assert.rejects(fs.stat(path.join(new TaskStore(f.state, f.workspace).location('draft'), 'local-approvals')), { code: 'ENOENT' });
    } finally { await p?.stop(); await f.archive('cli-' + kind); }
  }
});

test('local creation flags are not accepted as run-time budget/approval expansion or piped human proof', async () => {
  const f = await localFixture(); try {
    const flags = ['--id', 'draft', '--state-dir', f.state];
    const noProfile = await launch(f.workspace, ['task', 'create', ...flags, '--goal', 'goal', '--max-verification-ms', '30000', '--json']).closed;
    assert.equal(noProfile.code, 2); assert.match(noProfile.stdout, /LOCAL_POLICY_REQUIRED/); await assert.rejects(fs.stat(f.state), { code: 'ENOENT' });
    const c = await f.create('draft');
    assert.equal((await launch(f.workspace, ['task', 'approve', ...flags]).closed).code, 2);
    for (const args of [['--max-verification-ms', '999999'], ['--trust-profile', 'local-operator-v1'], ['--approve', c.integrityDigest]]) {
      const r = await launch(f.workspace, ['task', 'run', ...flags, ...args, '--json']).closed; assert.equal(r.code, 2); assert.match(r.stdout, /INVALID_CLI_ARGUMENTS/);
    }
    assert.equal((await taskStatus(f.context, c.id)).approved, false);
  } finally { await f.archive('cli-injection'); }
});

async function waitForStart(f: Awaited<ReturnType<typeof localFixture>>, id: string, run: ReturnType<typeof launch>, markerName = 'started', watchdogMs = 60_000) {
  const marker = path.join(f.workspace, markerName), since = performance.now();
  // CLI startup and plan checks precede the Gate budget. Wait for readiness or actual CLI exit;
  // the independent fixture watchdog is only for a wedged child.
  const watcher = watch(f.workspace, { signal: AbortSignal.timeout(watchdogMs) });
  const markerOrWatchdog = new Promise<'ready' | 'watchdog'>((resolve, reject) => {
    const check = () => fs.stat(marker).then(() => resolve('ready'), e => { if (e.code !== 'ENOENT') reject(e); });
    watcher.on('change', (_, name) => { if (name === markerName || name === null) void check(); });
    watcher.once('error', reject);
    watcher.once('close', () => resolve('watchdog'));
    void check(); // Subscribe before checking: the child may already have published the marker.
  });
  const event = await Promise.race([markerOrWatchdog, run.closed]).finally(() => watcher.close());
  if (event === 'ready') return;
  const closed = event === 'watchdog' ? undefined : event;

  // Capture what was observed before cleanup; neither a timeout nor a reservation proves dispatch.
  const elapsedMs = Math.round(performance.now() - since);
  const code = run.child.exitCode, signal = run.child.signalCode;
  let status: string | null = null, reasonCodes: string[] = [], spawned: boolean | null = null;
  if (closed) {
    try {
      const json = JSON.parse(closed.stdout);
      const result = json?.recordType === 'verifier-task-run-result' ? json.result : json;
      if (result?.recordType === 'verification-result' && ['BLOCKED', 'ACTUAL_FAIL', 'ACTUAL_PASS'].includes(result.status)) {
        status = result.status;
        reasonCodes = Array.isArray(result.reasonCodes) ? result.reasonCodes.filter((s: unknown) => typeof s === 'string' && /^[A-Z0-9_]{1,80}$/.test(s)).slice(0, 8) : [];
        spawned = typeof result.execution?.spawned === 'boolean' ? result.execution.spawned : null;
      }
    } catch { /* A signal or non-JSON exit can have no result. Do not dump raw child output. */ }
  }
  const outcome = code === 2 && status === 'BLOCKED' ? 'CLI_REPORTED_BLOCKED' :
    closed || code !== null || signal !== null ? 'CLI_EXITED' : 'NO_CLI_EXIT_OBSERVED';
  const recorded = await new TaskStore(f.state, f.workspace).read(id).then(({ state }) => ({
    approved: !!state.approval, admitted: !!state.local?.admissionId, reserved: !!state.active, attempts: state.attempts.length,
  }), () => 'UNAVAILABLE');
  throw Error(`Missing Gate start marker: ${outcome} ${JSON.stringify({ elapsedMs, code, signal, status, reasonCodes, spawned, recorded })}`);
}

test('missing start marker distinguishes a blocked CLI, no observed exit, and a Gate that failed without a marker', async () => {
  const f = await localFixture();
  try {
    // Handshake in the fixture's private parent, outside the observed workspace.
    await f.put('wait.mjs', "import {existsSync} from 'node:fs'; const t=setInterval(()=>{if(existsSync('../release')){clearInterval(t);process.exitCode=7}},20);");
    const gate = f.config.gates.unit; delete gate.minimumTests;
    Object.assign(gate, { claimKind: 'check', parser: 'exit-code-v1', argv: ['wait.mjs'], timeoutMs: 10000 }); await f.save();
    const c = await f.create(); const args = ['task', 'run', '--id', c.id, '--state-dir', f.state, '--json'];
    const draft = launch(f.workspace, args);
    assert.equal((await draft.closed).code, 2);
    await assert.rejects(waitForStart(f, c.id, draft), /CLI_REPORTED_BLOCKED.*TASK_NOT_APPROVED/);

    await f.approve(c); const active = launch(f.workspace, args);
    try { await assert.rejects(waitForStart(f, c.id, active, 'started', 20), /NO_CLI_EXIT_OBSERVED/); }
    finally { await fs.writeFile(path.join(f.root, 'release'), 'yes'); await active.closed; }
    assert.equal((await active.closed).code, 1);
    await assert.rejects(waitForStart(f, c.id, active), /CLI_EXITED.*ACTUAL_FAIL.*EXIT_NONZERO.*"spawned":true.*"attempts":1/);
  } finally { await f.clean(); }
});

test('local CLI cooperative stop cancels active verifier, settles budget and releases only its own session', async () => {
  const f = await localFixture(); let child: ReturnType<typeof launch> | undefined;
  try {
    await f.put('wait.mjs', "import fs from'node:fs';fs.writeFileSync('started','yes');setInterval(()=>{},1000);");
    const g = f.config.gates.unit; delete g.minimumTests; Object.assign(g, { claimKind: 'check', parser: 'exit-code-v1', argv: ['wait.mjs'], timeoutMs: 10000 }); await f.save();
    const c = await f.create(); await f.approve(c); const flags = ['--id', c.id, '--state-dir', f.state, '--json']; child = launch(f.workspace, ['task', 'run', ...flags]);
    await waitForStart(f, c.id, child);
    assert.equal((await launch(f.workspace, ['task', 'stop', ...flags]).closed).code, 0);
    const r = await child.closed; assert.equal(r.code, 1, r.stdout); const result = JSON.parse(r.stdout); assert.deepEqual(result.result.reasonCodes, ['CANCELLED']); assert.equal(result.task.local.admission, null); assert.ok(result.task.local.budget.chargedMs > 0); assert.equal(result.task.phase, 'STOPPED');
    assert.equal(await new SessionLeases(f.state).read(digest(f.workspace)), null);
  } finally { if (child?.child.exitCode === null) child.child.kill('SIGTERM'); await child?.closed; await f.archive('cli-stop'); }
});

test('local CLI SIGKILL leaves session, active reservation and full time debit even after fixture child termination', async () => {
  const f = await localFixture(); let child: ReturnType<typeof launch> | undefined, pid: number | undefined;
  try {
    await f.put('wait.mjs', "import fs from'node:fs';fs.writeFileSync('pid.tmp',String(process.pid));fs.renameSync('pid.tmp','pid');setInterval(()=>{},1000);");
    const g = f.config.gates.unit; delete g.minimumTests; Object.assign(g, { claimKind: 'check', parser: 'exit-code-v1', argv: ['wait.mjs'], timeoutMs: 10000 }); await f.save();
    const c = await f.create(); await f.approve(c); child = launch(f.workspace, ['task', 'run', '--id', c.id, '--state-dir', f.state, '--json']);
    await waitForStart(f, c.id, child, 'pid');
    const candidate = Number(await fs.readFile(path.join(f.workspace, 'pid'), 'utf8')); assert.ok(Number.isSafeInteger(candidate) && candidate > 1);
    assert.equal(await fs.readlink(`/proc/${candidate}/cwd`), f.workspace); pid = candidate; child.child.kill('SIGKILL'); await child.closed;
    process.kill(-pid, 'SIGKILL'); pid = undefined; // Disposable test-owned group only; not product recovery.
    const state = await new TaskStore(f.state, f.workspace).read(c.id); assert.ok(state.state.active); assert.equal(state.state.local?.chargedMs, 10000); assert.equal(state.state.attempts.length, 0);
    const lease = await new SessionLeases(f.state).read(digest(f.workspace)); assert.equal(lease?.admissionId, state.state.local?.admissionId);
    const coreRuns = await fs.readdir(path.join(f.state, 'runs')); const d = await diagnose({ stateRoot: f.state, workspace: f.workspace, id: coreRuns[0] }); assert.equal(d.sessionLease?.admissionId, lease?.admissionId); assert.equal(d.ownerLiveness, 'UNKNOWN');
    const repeat = await launch(f.workspace, ['task', 'run', '--id', c.id, '--state-dir', f.state, '--json']).closed; assert.equal(repeat.code, 2); assert.match(repeat.stdout, /TASK_BUSY_OR_UNRECONCILED/);
  } finally { if (pid) try { process.kill(-pid, 'SIGKILL'); } catch {} if (child?.child.exitCode === null) child.child.kill('SIGKILL'); await child?.closed; await f.archive('cli-parent-death'); }
});
