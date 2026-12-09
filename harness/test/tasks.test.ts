import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fixture, testGate } from './helpers.ts';
import { createTask, approveTask, taskReview, runTask, taskStatus, taskHistory, stopTask, listTasks } from '../src/tasks.ts';
import { TaskStore } from '../src/task-store.ts';
import { Store } from '../src/store.ts';
import { digest } from '../src/config.ts';

const input = (extra = {}) => ({ id: 'fix', title: '회귀 검사', goal: '작업별 검사 이력 기록', declaredModifyPaths: ['src', 'test'], gateIds: ['unit'], maxAttempts: 5, ...extra });
async function setup(extra = {}) {
  const f = await fixture(); await f.save();
  const context = { workspace: f.workspace, stateRoot: f.state };
  const contract = await createTask({ ...context, configPath: f.configPath }, input(extra));
  const store = new TaskStore(f.state, f.workspace);
  return { ...f, context, contract, store, approve: () => approveTask(context, 'fix', contract.integrityDigest) };
}
const code = (expected: string) => (e: unknown) => (e as { code?: string }).code === expected;
const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
async function until(file: string) {
  for (let i = 0; i < 300; i++) { try { await fs.stat(file); return; } catch { await pause(20); } }
  throw Error('fixture marker missing: ' + file);
}

test('task draft -> confirmed -> red/green/red evidence history; no automatic completion', async () => {
  const f = await setup();
  try {
    const bytes = await fs.readFile(f.configPath);
    assert.equal((await taskStatus(f.context, 'fix')).phase, 'DRAFT');
    await assert.rejects(runTask(f.context, 'fix'), code('TASK_NOT_APPROVED'));
    await assert.rejects(approveTask(f.context, 'fix', 'sha256:wrong'), code('TASK_CONTRACT_CHANGED'));
    await f.approve();
    for (const fail of [true, false, true]) {
      await f.put('test/pass.test.mjs', `import{test}from'node:test';test('sample',()=>{${fail ? "throw Error('red')" : ''}});`);
      const r = await runTask(f.context, 'fix');
      assert.equal(r.result.status, fail ? 'ACTUAL_FAIL' : 'ACTUAL_PASS');
      assert.equal(r.task.phase, 'APPROVED'); assert.equal(r.task.completion, 'UNAVAILABLE'); assert.equal(r.task.freshness, 'UNKNOWN');
    }
    const s = await taskStatus(f.context, 'fix'); assert.equal(s.history.length, 3); assert.equal(s.attemptsUsed, 3);
    assert.deepEqual(s.history.map(r => r.status), ['ACTUAL_FAIL', 'ACTUAL_PASS', 'ACTUAL_FAIL']);
    assert.deepEqual(s.gatesWithoutLatestPass, ['unit']); assert.equal(s.scopeEnforcement, 'declaration-only');
    assert.ok(s.recordedExecutionMs > 0); assert.deepEqual(await fs.readFile(f.configPath), bytes);
    assert.equal((await new Store(f.state).read(s.history[1].evidenceId)).status, 'ACTUAL_PASS');
  } finally { await f.clean(); }
});

test('history replays stored Gate requests, responses and reviews without running or reading current config', async () => {
  const f = await setup({goal:'PRIVATE_GOAL_MARKER'});
  try {
    assert.deepEqual((await taskHistory(f.context,'fix')).rows,[]);
    await assert.rejects(runTask(f.context,'fix'),code('TASK_NOT_APPROVED'));
    assert.equal((await taskHistory(f.context,'fix')).summary.settled,0);
    await f.approve(); await f.put('test/pass.test.mjs', "import test from 'node:test'; test('x',()=>{throw Error('PRIVATE_LOG_MARKER')})");
    const red = await runTask(f.context,'fix');
    await f.put('test/pass.test.mjs',"import test from 'node:test'; test('x',()=>{})"); const green = await runTask(f.context,'fix');
    const eid = green.result.evidenceId!, dir = f.store.location('fix');
    const before = await fs.readFile(path.join(dir,'state.json'));
    const other = await createTask({...f.context,configPath:f.configPath},input({id:'other'}));
    await assert.rejects(f.store.recordFeedback(other.id,eid,'useful'),code('FEEDBACK_REQUIRES_SETTLED_EVIDENCE'));
    await assert.rejects(f.store.recordFeedback('fix',green.attemptId,'useful'),code('FEEDBACK_REQUIRES_SETTLED_EVIDENCE'));
    await assert.rejects(f.store.recordFeedback('fix',eid,'free text forbidden'),code('INVALID_GATE_FEEDBACK'));
    await f.put('.veyrix-harness/config.json','not a config anymore');
    const results = await Promise.allSettled(['weak-assertion','useful'].map(flag=>f.store.recordFeedback('fix',eid,flag)));
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1); assert.ok(results.some(r=>r.status==='rejected'&&r.reason.code==='FEEDBACK_PATH_EXISTS'));
    const h = await taskHistory(f.context,'fix');
    assert.deepEqual(h.rows.map(r=>[r.response.evidenceId,r.gateReview.status,r.response.tests?.failed]),[[red.result.evidenceId,'ACTUAL_FAIL',1],[eid,'ACTUAL_PASS',0]]);
    assert.equal(h.rows[0].operatorFeedback,null); assert.ok(h.rows[1].operatorFeedback); assert.equal(h.summary.unreviewed,1);
    assert.equal(h.summary.findings[h.rows[1].operatorFeedback.finding],1); assert.equal(h.pending,null); assert.equal(h.currentInputs,'NOT_OBSERVED');
    for (const value of ['PRIVATE_GOAL_MARKER','PRIVATE_LOG_MARKER',f.workspace]) assert.ok(!JSON.stringify(h).includes(value));
    assert.deepEqual(await fs.readFile(path.join(dir,'state.json')),before); assert.equal(h.completion,'UNAVAILABLE');
  } finally { await f.clean(); }
});

test('feedback is private and evidence-bound; a broken opinion cannot alter a Gate or its budget', async () => {
  const f = await setup(); try {
    await f.approve(); const first = await runTask(f.context,'fix'), second = await runTask(f.context,'fix');
    const eid = first.result.evidenceId!, dir = f.store.location('fix'), file = path.join(dir,`feedback-${eid}.json`);
    await f.store.recordFeedback('fix',eid,'useful'); assert.equal((await fs.stat(file)).mode & 0o777,0o600);
    await fs.chmod(file,0o644); await assert.rejects(taskHistory(f.context,'fix'),code('INSECURE_TASK_STORE')); await fs.chmod(file,0o600);
    await fs.copyFile(file,path.join(dir,`feedback-${second.result.evidenceId}.json`)); await assert.rejects(taskHistory(f.context,'fix'),code('FEEDBACK_BINDING_MISMATCH'));
    await fs.writeFile(file,'{'); await assert.rejects(taskHistory(f.context,'fix'),code('CORRUPT_TASK_RECORD'));
    await assert.rejects(f.store.recordFeedback('fix',eid,'useful'),code('FEEDBACK_PATH_EXISTS'));
    const s = await taskStatus(f.context,'fix',false); assert.equal(s.attemptsUsed,2); assert.equal(s.gates[0].latestStatus,'ACTUAL_PASS');
    assert.equal((await runTask(f.context,'fix')).task.attemptsUsed,3);
  } finally { await f.clean(); }
});

test('declared modify paths are not a write sandbox or test-coverage claim', async () => {
  const f = await fixture();
  try {
    f.config.gates.unit = await f.program('check.mjs', "import fs from'node:fs';fs.writeFileSync('outside-declared-scope.txt','synthetic marker');"); await f.save();
    const ctx = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath };
    const c = await createTask(ctx, input({ declaredModifyPaths: ['src'] })); await approveTask(ctx, c.id, c.integrityDigest);
    const r = await runTask(ctx, c.id); assert.equal(r.result.status, 'ACTUAL_PASS'); assert.equal(r.result.tests, null);
    assert.equal(await fs.readFile(path.join(f.workspace, 'outside-declared-scope.txt'), 'utf8'), 'synthetic marker');
    assert.equal(r.task.scopeEnforcement, 'declaration-only'); assert.equal(r.task.completion, 'UNAVAILABLE'); assert.equal(r.task.isolation, 'none');
  } finally { await f.clean(); }
});

test('task input denies policy/approval/command injection, invalid scope, no gates and invalid limits', async () => {
  const f = await fixture();
  try {
    await f.save(); const context = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath };
    for (const changes of [{ approval: true }, { command: 'id' }, { requiredControls: [] }, { completion: 'VERIFIED' }, { id: '../escape' }, { id: 'fix\n' }, { gateIds: ['unit\n'] }, { declaredModifyPaths: ['../other'] }, { declaredModifyPaths: ['src/*'] }, { gateIds: [] }, { gateIds: ['absent'] }, { gateIds: ['unit', 'unit'] }, { maxAttempts: 0 }, { maxAttempts: 101 }, { goal: '  ' }]) {
      await assert.rejects(createTask(context, input(changes)));
    }
    assert.deepEqual((await listTasks(context)).tasks, []);
    const callerOwned = input(); const promise = createTask(context, callerOwned);
    callerOwned.goal = 'changed after call'; callerOwned.gateIds.push('absent');
    assert.equal((await promise).goal, '작업별 검사 이력 기록');
    await assert.rejects(createTask(context, input()), code('TASK_ALREADY_EXISTS'));
  } finally { await f.clean(); }
});

test('fixed plan/trust/required controls rechecked, confirmation never upgrades changed contracts', async () => {
  const f = await setup();
  try {
    const original = await fs.readFile(f.configPath);
    f.config.gates.unit.timeoutMs++; await f.save();
    await assert.rejects(f.approve(), code('PLAN_DRIFT'));
    assert.equal((await taskStatus(f.context, 'fix')).approved, false);
    await fs.writeFile(f.configPath, original); await f.approve();
    f.config.execution.requiredControls = ['network-denial']; await f.save();
    await assert.rejects(runTask(f.context, 'fix'), code('PLAN_DRIFT'));
    assert.equal((await taskStatus(f.context, 'fix')).attemptsUsed, 0);
    await assert.rejects(approveTask(f.context, 'fix', f.contract.integrityDigest), code('PLAN_DRIFT'));
    await assert.rejects(taskReview(f.context, 'fix'), code('PLAN_DRIFT'));
    assert.equal((await taskStatus(f.context, 'fix')).completion, 'UNAVAILABLE');
  } finally { await f.clean(); }
  for (const [trusted, controls, reason] of [[false, [], 'PROJECT_CODE_NOT_TRUSTED'], [true, ['network-denial'], 'REQUIRED_CONTROLS_UNSUPPORTED']] as const) {
    const f = await fixture();
    try {
      f.config.execution = { trustedProjectCode: trusted, requiredControls: [...controls] }; await f.save();
      const ctx = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath }; const c = await createTask(ctx, input());
      await assert.rejects(approveTask(ctx, 'fix', c.integrityDigest), code(reason));
      assert.equal((await taskStatus(ctx, 'fix')).approved, false); assert.deepEqual(await fs.readdir(path.join(f.state, 'runs')), []);
    } finally { await f.clean(); }
  }
});

test('attempt limit persists across instances and repeated confirmation; stop is permanent', async () => {
  const f = await setup({ maxAttempts: 1 });
  try {
    await f.approve(); await runTask(f.context, 'fix');
    const before = await fs.readFile(path.join(f.store.location('fix'), 'state.json'));
    await f.approve(); assert.deepEqual(await fs.readFile(path.join(f.store.location('fix'), 'state.json')), before);
    await assert.rejects(runTask({ ...f.context }, 'fix'), code('TASK_ATTEMPT_LIMIT'));
    assert.equal((await taskStatus(f.context, 'fix')).phase, 'ATTEMPT_LIMIT');
    assert.equal((await stopTask(f.context, 'fix')).phase, 'STOPPED');
    const marker = await fs.readFile(path.join(f.store.location('fix'), 'stop.json'));
    await stopTask(f.context, 'fix'); assert.deepEqual(await fs.readFile(path.join(f.store.location('fix'), 'stop.json')), marker);
    await assert.rejects(runTask(f.context, 'fix'), code('TASK_STOPPED')); await assert.rejects(f.approve(), code('TASK_STOPPED'));
    assert.equal((await taskStatus(f.context, 'fix')).history.length, 1);
  } finally { await f.clean(); }
});

test('task stop reaches active runner cooperatively; concurrent task invocation cannot dispatch', async () => {
  const f = await fixture(); let pending: ReturnType<typeof runTask> | undefined;
  try {
    f.config.gates.unit = await f.program('wait.mjs', "import fs from'node:fs';fs.writeFileSync('started','yes');setTimeout(()=>{},8000);");
    f.config.gates.unit.timeoutMs = 10000; await f.save();
    const ctx = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath }; const c = await createTask(ctx, input());
    await approveTask(ctx, 'fix', c.integrityDigest); pending = runTask(ctx, 'fix');
    await until(path.join(f.workspace, 'started'));
    const active = await taskStatus(ctx, 'fix'); assert.equal(active.phase, 'OPERATION_PENDING'); assert.equal(active.attemptsUsed, 1);
    await assert.rejects(runTask(ctx, 'fix'), code('TASK_BUSY_OR_UNRECONCILED'));
    const stopped = await stopTask(ctx, 'fix'); assert.ok(['STOP_REQUESTED', 'STOPPED'].includes(stopped.phase));
    const result = await pending;
    assert.equal(result.result.status, 'ACTUAL_FAIL'); assert.deepEqual(result.result.reasonCodes, ['CANCELLED']);
    assert.equal(result.result.execution?.cleanupConfirmed, true); assert.equal(result.task.phase, 'STOPPED');
    assert.equal(result.task.history.length, 1); assert.deepEqual(await fs.readdir(path.join(f.state, 'locks')), []);
  } finally { await pending?.catch(() => {}); await f.clean(); }
});

test('missing/corrupt linked evidence blocks status and next runs instead of reusing a PASS', async () => {
  const f = await setup();
  try {
    await f.approve(); const run = await runTask(f.context, 'fix');
    const file = path.join(f.state, 'runs', run.result.evidenceId!, 'evidence.json'); const bytes = await fs.readFile(file);
    await fs.writeFile(file, '{}'); await assert.rejects(taskStatus(f.context, 'fix')); await assert.rejects(runTask(f.context, 'fix'));
    await fs.writeFile(file, bytes); assert.equal((await taskStatus(f.context, 'fix')).attemptsUsed, 1);
    await fs.unlink(file); await assert.rejects(taskStatus(f.context, 'fix')); await assert.rejects(runTask(f.context, 'fix'));
  } finally { await f.clean(); }
});

test('task creation rejects workspace overlap and alias ancestry before creating a store', async () => {
  const f = await fixture();
  try {
    await f.save(); const base = { workspace: f.workspace, configPath: f.configPath };
    await assert.rejects(createTask({ ...base, stateRoot: path.join(f.workspace, 'state') }, input()), code('STORE_OVERLAPS_WORKSPACE'));
    const target = path.join(f.root, 'alias-target'), alias = path.join(f.root, 'alias'); await fs.mkdir(target); await fs.symlink(target, alias);
    await assert.rejects(createTask({ ...base, stateRoot: path.join(alias, 'new', 'state') }, input()), code('UNSUPPORTED_ALIAS'));
    assert.deepEqual(await fs.readdir(target), []);
  } finally { await f.clean(); }
});

test('contract/state corruption, alias and insecure private paths fail closed', async () => {
  const f = await setup();
  try {
    const file = path.join(f.store.location('fix'), 'contract.json'); const bytes = await fs.readFile(file);
    const data = JSON.parse(bytes.toString()); data.goal = 'tampered'; await fs.writeFile(file, JSON.stringify(data));
    await assert.rejects(taskStatus(f.context, 'fix'), code('CORRUPT_TASK_RECORD'));
    await fs.writeFile(file, bytes); await fs.chmod(file, 0o644);
    await assert.rejects(taskStatus(f.context, 'fix'), code('INSECURE_TASK_STORE')); await fs.chmod(file, 0o600);
    await fs.rename(file, file + '.saved'); await fs.symlink(file + '.saved', file);
    await assert.rejects(taskStatus(f.context, 'fix'), code('UNSUPPORTED_ALIAS')); await fs.unlink(file); await fs.rename(file + '.saved', file);
    const stateFile = path.join(f.store.location('fix'), 'state.json'); const state = JSON.parse(await fs.readFile(stateFile, 'utf8'));
    state.revision = 100; const { integrityDigest: _, ...body } = state; state.integrityDigest = digest(body); await fs.writeFile(stateFile, JSON.stringify(state));
    await assert.rejects(taskStatus(f.context, 'fix'), code('CORRUPT_TASK_RECORD'));
  } finally { await f.clean(); }
});

test('failure to commit task/evidence association never returns a pass or permits retry', async () => {
  const f = await setup(); const original = TaskStore.prototype.writeState;
  try {
    await f.approve(); TaskStore.prototype.writeState = async function(id, state, revision) {
      if (state.attempts.length) throw Error('injected post-dispatch task storage failure');
      return original.call(this, id, state, revision);
    };
    await assert.rejects(runTask(f.context, 'fix'));
    TaskStore.prototype.writeState = original;
    const s = await taskStatus(f.context, 'fix'); assert.equal(s.phase, 'OPERATION_PENDING'); assert.equal(s.attemptsUsed, 1); assert.equal(s.history.length, 0);
    const [runId] = await fs.readdir(path.join(f.state, 'runs')); assert.equal((await new Store(f.state).read(runId)).status, 'ACTUAL_PASS');
    await assert.rejects(runTask(f.context, 'fix'), code('TASK_BUSY_OR_UNRECONCILED'));
    assert.equal((await stopTask(f.context, 'fix')).phase, 'STOP_REQUESTED');
  } finally { TaskStore.prototype.writeState = original; await f.clean(); }
});

test('missing terminal evidence or corrupt stop control keeps task pending', async () => {
  const f = await setup(); const original = Store.prototype.save;
  try {
    await f.approve(); Store.prototype.save = async () => { throw Error('injected verifier evidence failure'); };
    await assert.rejects(runTask(f.context, 'fix'), code('TASK_NEEDS_RECONCILIATION')); Store.prototype.save = original;
    assert.equal((await taskStatus(f.context, 'fix')).phase, 'OPERATION_PENDING');
    assert.equal((await stopTask(f.context, 'fix')).phase, 'STOP_REQUESTED');
    await fs.writeFile(path.join(f.store.location('fix'), 'stop.json'), '{}'); await assert.rejects(taskStatus(f.context, 'fix'), code('CORRUPT_TASK_RECORD'));
  } finally { Store.prototype.save = original; await f.clean(); }
});

test('separate tasks share the existing workspace lock; BUSY reservations count without dispatch', async () => {
  const f = await fixture(); let running: ReturnType<typeof runTask> | undefined;
  try {
    f.config.gates.unit = await f.program('wait.mjs', "import fs from'node:fs';fs.writeFileSync('started','yes');setTimeout(()=>{},8000);");
    f.config.gates.unit.timeoutMs = 10000;
    f.config.gates.other = await f.program('other.mjs', "import fs from'node:fs';fs.writeFileSync('other-marker','must not run');"); await f.save();
    const ctx = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath };
    for (const [id, gate] of [['first', 'unit'], ['second', 'other']]) {
      const c = await createTask(ctx, input({ id, gateIds: [gate], maxAttempts: 1 })); await approveTask(ctx, id, c.integrityDigest);
    }
    running = runTask(ctx, 'first'); await until(path.join(f.workspace, 'started'));
    const busy = await runTask(ctx, 'second'); assert.deepEqual(busy.result.reasonCodes, ['BUSY']); assert.equal(busy.task.attemptsUsed, 1);
    await assert.rejects(fs.stat(path.join(f.workspace, 'other-marker')));
    await stopTask(ctx, 'first'); await running;
    await assert.rejects(runTask(ctx, 'second'), code('TASK_ATTEMPT_LIMIT'));
  } finally { await running?.catch(() => {}); await f.clean(); }
});

test('unreadable stop control aborts active work and preserves an unresolved task operation', async () => {
  const f = await fixture(); let running: ReturnType<typeof runTask> | undefined;
  try {
    f.config.gates.unit = await f.program('wait.mjs', "import fs from'node:fs';fs.writeFileSync('started','yes');setTimeout(()=>{},8000);");
    f.config.gates.unit.timeoutMs = 10000; await f.save();
    const ctx = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath }; const c = await createTask(ctx, input()); await approveTask(ctx, c.id, c.integrityDigest);
    running = runTask(ctx, c.id); const rejected = assert.rejects(running, code('TASK_NEEDS_RECONCILIATION'));
    await until(path.join(f.workspace, 'started'));
    const file = path.join(new TaskStore(f.state, f.workspace).location(c.id), 'stop.json'); await fs.writeFile(file, '{}', { mode: 0o600 });
    await rejected; await fs.unlink(file); // Restore only this fixture's corrupt control to inspect retained reservation.
    assert.equal((await taskStatus(ctx, c.id)).phase, 'OPERATION_PENDING');
    assert.deepEqual(await fs.readdir(path.join(f.state, 'locks')), []);
  } finally { await running?.catch(() => {}); await f.clean(); }
});

test('reservation or approval commit failure cannot dispatch or silently release task ownership', async () => {
  const original = TaskStore.prototype.writeState;
  for (const duringApproval of [true, false]) {
    const f = await setup();
    try {
      if (!duringApproval) await f.approve();
      TaskStore.prototype.writeState = async () => { throw Error('injected commit failure'); };
      await assert.rejects(duringApproval ? f.approve() : runTask(f.context, 'fix'), code('TASK_NEEDS_RECONCILIATION'));
      TaskStore.prototype.writeState = original;
      assert.equal((await taskStatus(f.context, 'fix')).phase, 'OPERATION_PENDING'); assert.deepEqual(await fs.readdir(path.join(f.state, 'runs')), []);
      assert.equal((await stopTask(f.context, 'fix')).phase, 'STOP_REQUESTED');
    } finally { TaskStore.prototype.writeState = original; await f.clean(); }
  }
});

test('selection, workspace binding and observed-history-only semantics', async () => {
  const f = await fixture();
  try {
    f.config.gates.other = testGate('test/fail.test.mjs'); await f.save();
    const ctx = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath };
    const c = await createTask(ctx, input({ gateIds: ['unit', 'other'] })); await approveTask(ctx, 'fix', c.integrityDigest);
    await assert.rejects(runTask(ctx, 'fix'), code('GATE_REQUIRED')); await assert.rejects(runTask(ctx, 'fix', 'absent'), code('GATE_NOT_APPROVED'));
    const r = await runTask(ctx, 'fix', 'unit'); assert.deepEqual(r.task.gatesWithoutLatestPass, ['other']);
    assert.equal(r.task.gates[0].latestStatus, 'ACTUAL_PASS'); assert.equal(r.task.gates[1].latestStatus, 'NOT_RUN');
    await f.put('src/changed-after-test.ts', 'export const changed = true;');
    const s = await taskStatus(ctx, 'fix'); assert.equal(s.freshness, 'UNKNOWN'); assert.equal(s.completion, 'UNAVAILABLE');
    assert.equal((await listTasks(ctx)).tasks.length, 1);
    const another = path.join(f.root, 'another'); await fs.mkdir(another);
    assert.deepEqual((await listTasks({ workspace: another, stateRoot: f.state })).tasks, []);
    await assert.rejects(taskStatus({ workspace: another, stateRoot: f.state }, 'fix'));
    const source = new TaskStore(f.state, f.workspace), destination = new TaskStore(f.state, another);
    await fs.mkdir(destination.directory, { mode: 0o700 }); await fs.cp(source.location('fix'), destination.location('fix'), { recursive: true });
    await assert.rejects(taskStatus({ workspace: another, stateRoot: f.state }, 'fix'), code('TASK_BINDING_MISMATCH'));
    assert.equal((await taskStatus(ctx, 'fix')).attemptsUsed, 1);
  } finally { await f.clean(); }
});
