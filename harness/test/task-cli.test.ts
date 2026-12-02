import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture } from './helpers.ts';
import { terminal } from './terminal-fixture.ts';
import { createTask, approveTask, taskStatus, stopTask, runTask } from '../src/tasks.ts';

const cli = fileURLToPath(new URL('../dist/src/cli.js', import.meta.url));
const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
function launch(cwd: string, args: string[], input = '') {
  const child = spawn(process.execPath, [cli, ...args], { cwd, env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR }, stdio: ['pipe', 'pipe', 'pipe'] });
  let stdout = '', stderr = ''; child.stdout.setEncoding('utf8'); child.stdout.on('data', b => stdout += b); child.stderr.on('data', b => stderr += b);
  child.stdin.on('error', () => {}); child.stdin.end(input);
  const closed = new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    child.once('error', reject); child.once('close', code => resolve({ code, stdout, stderr }));
  });
  return { child, closed };
}

test('compiled task CLI: PTY start, persisted confirmation, red/green run, JSON status/list and stop', async () => {
  const f = await fixture(); let p: ReturnType<typeof terminal> | undefined;
  try {
    await f.save(); const bytes = await fs.readFile(f.configPath);
    const common = ['--id', 'regression', '--state-dir', f.state];
    p = terminal(f.workspace, ['task', 'start', ...common, '--goal', '회귀 수정 기록', '--scope', 'src,test', '--max-attempts', '2']);
    const text = await p.until('[y/N]:'); assert.match(text, /지금 테스트를 실행하지는 않습니다/); assert.match(text, /반복 검증/);
    assert.deepEqual(await fs.readdir(path.join(f.state, 'runs')), []);
    p.send({ input: 'y\n' }); const approved = await p.closed; assert.equal(approved.code, 0, approved.output); assert.match(approved.output, /APPROVED/);
    await f.put('test/pass.test.mjs', "import{test}from'node:test';test('red',()=>{throw Error('fixture')});");
    const red = await launch(f.workspace, ['task', 'run', ...common, '--json']).closed;
    assert.equal(red.code, 1, red.stdout); assert.equal(JSON.parse(red.stdout).result.status, 'ACTUAL_FAIL');
    await f.put('test/pass.test.mjs', "import{test}from'node:test';test('green',()=>{});");
    const green = await launch(f.workspace, ['task', 'run', ...common, '--json']).closed;
    assert.equal(green.code, 0, green.stdout); const pass = JSON.parse(green.stdout);
    const report = await launch(f.workspace, ['report', '--id', pass.result.evidenceId, '--state-dir', f.state]).closed;
    assert.equal(report.code, 0); assert.equal(JSON.parse(report.stdout).recordType, 'verification-result');
    const status = await launch(f.workspace, ['task', 'status', ...common, '--json']).closed;
    const s = JSON.parse(status.stdout); assert.equal(s.phase, 'ATTEMPT_LIMIT'); assert.equal(s.history.length, 2); assert.equal(s.completion, 'UNAVAILABLE');
    assert.equal((await launch(f.workspace, ['task', 'run', ...common, '--json']).closed).code, 2);
    const list = await launch(f.workspace, ['task', 'list', '--state-dir', f.state, '--json']).closed;
    assert.equal(JSON.parse(list.stdout).tasks[0].taskId, 'regression');
    const stopped = await launch(f.workspace, ['task', 'stop', ...common, '--json']).closed;
    assert.equal(stopped.code, 0); assert.equal(JSON.parse(stopped.stdout).phase, 'STOPPED');
    assert.deepEqual(await fs.readFile(f.configPath), bytes);
  } finally { await p?.stop(); await f.clean(); }
});

test('compiled task CLI: decline stays DRAFT; pipes, unknown fields and implicit approvals rejected', async () => {
  const f = await fixture(); let p: ReturnType<typeof terminal> | undefined;
  try {
    await f.save(); const common = ['--id', 'draft', '--state-dir', f.state];
    const pipe = await launch(f.workspace, ['task', 'start', ...common, '--goal', 'goal'], 'y\n').closed;
    assert.equal(pipe.code, 2); assert.match(pipe.stdout, /INTERACTIVE_TTY_REQUIRED/); await assert.rejects(fs.stat(f.state));
    p = terminal(f.workspace, ['task', 'start', ...common, '--goal', 'goal']); await p.until('[y/N]:'); p.send({ input: 'n\n' });
    assert.equal((await p.closed).code, 2);
    const ctx = { workspace: f.workspace, stateRoot: f.state }; assert.equal((await taskStatus(ctx, 'draft')).phase, 'DRAFT');
    const noConfirm = await launch(f.workspace, ['task', 'approve', ...common], 'yes\n').closed;
    assert.equal(noConfirm.code, 2); assert.match(noConfirm.stdout, /INTERACTIVE_TTY_REQUIRED/);
    for (const args of [['run', '--command', 'id'], ['approve', '--approve', 'fake'], ['approve', '--yes'], ['run', '--scope', '.'], ['resume']]) {
      const call = await launch(f.workspace, ['task', ...args, ...common]).closed; assert.equal(call.code, 2);
    }
    assert.equal((await taskStatus(ctx, 'draft')).approved, false); assert.deepEqual(await fs.readdir(path.join(f.state, 'runs')), []);
    const created = await launch(f.workspace, ['task', 'create', '--id', 'another', '--goal', 'metadata only', '--state-dir', f.state, '--json']).closed;
    assert.equal(created.code, 0); assert.equal(JSON.parse(created.stdout).phase, 'DRAFT');
  } finally { await p?.stop(); await f.clean(); }
});

test('compiled task approval does not authorize plan drift while waiting at actual PTY', async () => {
  const f = await fixture(); let p: ReturnType<typeof terminal> | undefined;
  try {
    await f.save(); p = terminal(f.workspace, ['task', 'start', '--id', 'drift', '--goal', 'goal', '--state-dir', f.state]);
    await p.until('[y/N]:'); f.config.gates.unit.timeoutMs++; await f.save(); p.send({ input: 'yes\n' });
    const result = await p.closed; assert.equal(result.code, 2); assert.match(result.output, /PLAN_DRIFT/);
    const state = await taskStatus({ workspace: f.workspace, stateRoot: f.state }, 'drift');
    assert.equal(state.approved, false); assert.equal(state.attemptsUsed, 0); assert.deepEqual(await fs.readdir(path.join(f.state, 'runs')), []);
  } finally { await p?.stop(); await f.clean(); }
});

test('separate CLI stop requests cancel the foreground task runner without PID signalling', async () => {
  const f = await fixture(); let running: ReturnType<typeof launch> | undefined;
  try {
    f.config.gates.unit = await f.program('wait.mjs', "import fs from'node:fs';fs.writeFileSync('started','yes');setTimeout(()=>{},8000);");
    f.config.gates.unit.timeoutMs = 10000; await f.save();
    const ctx = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath };
    const c = await createTask(ctx, { id: 'stop-test', title: 'stop', goal: 'cooperative stop', declaredModifyPaths: [], gateIds: ['unit'], maxAttempts: 2 }); await approveTask(ctx, c.id, c.integrityDigest);
    const flags = ['--id', c.id, '--state-dir', f.state, '--json'];
    running = launch(f.workspace, ['task', 'run', ...flags]); let started = false;
    for (let i = 0; i < 300; i++) { try { await fs.stat(path.join(f.workspace, 'started')); started = true; break; } catch { await pause(20); } }
    assert.ok(started);
    const requested = await launch(f.workspace, ['task', 'stop', ...flags]).closed; assert.equal(requested.code, 0, requested.stdout);
    assert.ok(['STOP_REQUESTED', 'STOPPED'].includes(JSON.parse(requested.stdout).phase));
    const result = await running.closed; assert.equal(result.code, 1, result.stdout);
    const record = JSON.parse(result.stdout); assert.deepEqual(record.result.reasonCodes, ['CANCELLED']); assert.equal(record.result.execution.cleanupConfirmed, true); assert.equal(record.task.phase, 'STOPPED');
  } finally { await running?.closed; await f.clean(); }
});

test('compiled task CLI confirms extra reads and separates historical PASS from live STALE status', async () => {
  const f = await fixture(); let p: ReturnType<typeof terminal> | undefined;
  try {
    f.config.snapshot = { profile: 'workspace-observation-v1', readPaths: ['src', 'test'], excludePaths: ['src/private'] };
    await f.put('src/value', 'input-v1'); await f.save();
    const flags = ['--id', 'inputs', '--state-dir', f.state];
    p = terminal(f.workspace, ['task', 'start', ...flags, '--goal', '입력 변경 감지']);
    const preview = await p.until('[y/N]:'); assert.match(preview, /읽을 경로: "src", "test"/); assert.match(preview, /추가 읽기 제외: "src\/private"/);
    assert.match(preview, /FRESH를 부여하지 않습니다/); assert.deepEqual(await fs.readdir(path.join(f.state, 'runs')), []);
    p.send({ input: 'y\n' }); assert.equal((await p.closed).code, 0);
    const run = await launch(f.workspace, ['task', 'run', ...flags, '--json']).closed; assert.equal(run.code, 0, run.stdout);
    const r = JSON.parse(run.stdout); assert.equal(r.result.status, 'ACTUAL_PASS'); assert.equal(r.task.freshness, 'UNKNOWN');
    await f.put('src/value', 'input-v2');
    const status = await launch(f.workspace, ['task', 'status', ...flags]).closed;
    assert.equal(status.code, 0); assert.match(status.stdout, /ACTUAL_PASS.*현재 유효성 STALE/); assert.match(status.stdout, /관찰된 변경: "src\/value"/);
    const json = await launch(f.workspace, ['task', 'status', ...flags, '--json']).closed;
    assert.equal(JSON.parse(json.stdout).freshness, 'STALE'); assert.equal(JSON.parse(json.stdout).completion, 'UNAVAILABLE');
    const report = await launch(f.workspace, ['report', '--id', r.result.evidenceId, '--state-dir', f.state]).closed;
    assert.equal(JSON.parse(report.stdout).status, 'ACTUAL_PASS'); assert.equal(JSON.parse(report.stdout).freshness, 'UNKNOWN');
  } finally { await p?.stop(); await f.clean(); }
});

test('required input task CLI reports blocked budget, per-file cause and explicit recovery without auto-run', async () => {
  const f = await fixture(); let p: ReturnType<typeof terminal> | undefined;
  try {
    f.config.snapshot = { profile: 'workspace-observation-v1', readPaths: ['data', 'test'], excludePaths: [], requiredFiles: ['data/input.json'] }; await f.save();
    const flags = ['--id', 'required', '--state-dir', f.state];
    p = terminal(f.workspace, ['task', 'start', ...flags, '--goal', '필수 입력 검사']);
    const text = await p.until('[y/N]:'); assert.match(text, /필수 입력 파일: "data\/input.json"/); assert.match(text, /확인으로 면제하지 않습니다/);
    p.send({ input: 'y\n' }); assert.equal((await p.closed).code, 0);
    const blocked = await launch(f.workspace, ['task', 'run', ...flags, '--json']).closed; assert.equal(blocked.code, 2, blocked.stdout);
    const r = JSON.parse(blocked.stdout); assert.equal(r.result.execution, null); assert.equal(r.task.attemptsUsed, 1); assert.equal(r.task.inputObservation.required.state, 'INCOMPLETE');
    const status = await launch(f.workspace, ['task', 'status', ...flags]).closed;
    assert.match(status.stdout, /미확인 필수 파일: "data\/input.json" — MISSING_INPUT/); assert.match(status.stdout, /프로젝트 전체 비율 아님/);
    await f.put('data/input.json', '{}');
    const current = await launch(f.workspace, ['task', 'status', ...flags, '--json']).closed;
    assert.equal(JSON.parse(current.stdout).inputObservation.required.state, 'OBSERVED'); assert.equal(JSON.parse(current.stdout).gates[0].latestStatus, 'BLOCKED');
    const pass = await launch(f.workspace, ['task', 'run', ...flags, '--json']).closed; assert.equal(pass.code, 0, pass.stdout); assert.equal(JSON.parse(pass.stdout).task.freshness, 'UNKNOWN');
  } finally { await p?.stop(); await f.clean(); }
});

test('single guided run displays and enforces required reads without creating task observations', async () => {
  const f = await fixture(); let p: ReturnType<typeof terminal> | undefined;
  try {
    f.config.snapshot = { profile: 'workspace-observation-v1', readPaths: ['data', 'test'], excludePaths: [], requiredFiles: ['data/input.json'] }; await f.save();
    p = terminal(f.workspace, ['run', '--state-dir', f.state]); const text = await p.until('[y/N]:');
    assert.match(text, /읽을 경로/); assert.match(text, /필수 입력 파일/); assert.match(text, /필수 파일 확인을 위한 부분 관찰만/);
    p.send({ input: 'yes\n' }); const r = await p.closed; assert.equal(r.code, 2); assert.match(r.output, /REQUIRED_INPUTS_UNOBSERVED/); assert.match(r.output, /data\/input.json/);
    await assert.rejects(fs.stat(path.join(f.state, 'tasks')), { code: 'ENOENT' });
  } finally { await p?.stop(); await f.clean(); }
});

test('v2 compiled CLI discloses metadata/dependency reads and persists first baseline only after confirmation', async () => {
  const f = await fixture(); let p: ReturnType<typeof terminal> | undefined;
  try {
    const git = (...args: string[]) => promisify(execFile)('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', ...args], { cwd: f.workspace, env: { PATH: process.env.PATH, HOME: f.root, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } });
    await git('init', '--quiet', '--object-format=sha1'); await git('add', '--', 'test');
    f.config.snapshot = { profile: 'workspace-inputs-v2', readPaths: ['.'], excludePaths: [], dependencyRoots: ['node_modules/demo'], outputPaths: ['coverage'] };
    await f.put('node_modules/demo/package.json', '{"name":"demo","version":"1.0.0"}');
    await f.put('node_modules/demo/index.js', 'export default 1;'); await f.save();
    const flags = ['--id', 'domain', '--state-dir', f.state];
    p = terminal(f.workspace, ['task', 'start', ...flags, '--goal', '입력 domain 확인']);
    const text = await p.until('[y/N]:'); assert.match(text, /\.git\/index만/); assert.match(text, /node_modules\/demo/); assert.match(text, /최초 입력 baseline/); assert.match(text, /입력 해시에서 제외하지 않음/);
    const before = await launch(f.workspace, ['task', 'status', ...flags, '--json']).closed; assert.equal(JSON.parse(before.stdout).baseline, null);
    p.send({ input: 'yes\n' }); assert.equal((await p.closed).code, 0);
    const first = await launch(f.workspace, ['task', 'status', ...flags, '--json']).closed; const baselineId = JSON.parse(first.stdout).baseline.id; assert.ok(baselineId);
    const run = await launch(f.workspace, ['task', 'run', ...flags, '--json']).closed; assert.equal(run.code, 0, run.stdout);
    await f.put('node_modules/demo/index.js', 'export default 2;');
    const status = await launch(f.workspace, ['task', 'status', ...flags, '--json']).closed; const view = JSON.parse(status.stdout);
    assert.equal(view.baseline.id, baselineId); assert.equal(view.baseline.comparison, 'CHANGED'); assert.equal(view.freshness, 'STALE');
    const human = await launch(f.workspace, ['task', 'status', ...flags]).closed; assert.match(human.stdout, /최초 입력 기준:/); assert.match(human.stdout, /Git index: OBSERVED/);
  } finally { await p?.stop(); await f.clean(); }
});

test('input policy expansion during PTY confirmation is not approved or automatically observed', async () => {
  const f = await fixture(); let p: ReturnType<typeof terminal> | undefined;
  try {
    f.config.snapshot = { profile: 'workspace-observation-v1', readPaths: ['test'], excludePaths: [] }; await f.save();
    p = terminal(f.workspace, ['task', 'start', '--id', 'policy-drift', '--state-dir', f.state, '--goal', '검토 중 읽기 범위 변경']);
    await p.until('[y/N]:'); f.config.snapshot.readPaths.push('.'); await f.save(); p.send({ input: 'yes\n' });
    const denied = await p.closed; assert.equal(denied.code, 2); assert.match(denied.output, /PLAN_DRIFT/);
    const status = await taskStatus({ workspace: f.workspace, stateRoot: f.state }, 'policy-drift');
    assert.equal(status.phase, 'DRAFT'); assert.equal(status.inputObservation.capturedAt, null);
    assert.deepEqual(await fs.readdir(path.join(f.state, 'runs')), []);
  } finally { await p?.stop(); await f.clean(); }
});

test('SIGKILL leaves task operation and verifier reservation unresolved, even after fixture-owned process death', async () => {
  const f = await fixture(); let child: ReturnType<typeof launch> | undefined; let pid: number | undefined;
  try {
    f.config.gates.unit = await f.program('long.mjs', "import fs from'node:fs';fs.writeFileSync('pid',String(process.pid));setTimeout(()=>{},8000);");
    f.config.gates.unit.timeoutMs = 10000; await f.save();
    const ctx = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath };
    const c = await createTask(ctx, { id: 'crash', title: 'crash', goal: 'fixture crash', declaredModifyPaths: [], gateIds: ['unit'], maxAttempts: 2 });
    await approveTask(ctx, c.id, c.integrityDigest);
    child = launch(f.workspace, ['task', 'run', '--id', c.id, '--state-dir', f.state, '--json']);
    for (let i = 0; i < 300; i++) { try { pid = Number(await fs.readFile(path.join(f.workspace, 'pid'), 'utf8')); break; } catch { await pause(20); } }
    assert.ok(pid); child.child.kill('SIGKILL'); await child.closed;
    process.kill(-pid, 'SIGKILL'); pid = undefined; // Only this disposable fixture's process group.
    const s = await taskStatus(ctx, c.id); assert.equal(s.phase, 'OPERATION_PENDING'); assert.equal(s.ownerLiveness, 'UNKNOWN'); assert.equal(s.attemptsUsed, 1); assert.equal(s.history.length, 0);
    assert.equal((await stopTask(ctx, c.id)).phase, 'STOP_REQUESTED');
    await assert.rejects(runTask(ctx, c.id), (e: unknown) => (e as { code?: string }).code === 'TASK_BUSY_OR_UNRECONCILED');
    assert.equal((await fs.readdir(path.join(f.state, 'locks'))).length, 1);
  } finally {
    if (pid) try { process.kill(-pid, 'SIGKILL'); } catch {}
    if (child?.child.exitCode === null) child.child.kill('SIGKILL');
    await child?.closed; await f.clean();
  }
});
