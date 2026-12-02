import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import mutableFs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fixture, testGate } from './helpers.ts';
import { observeInputs, compareInputs, observePlan, freshness, OBSERVATION_LIMITS } from '../src/observation.ts';
import { byteDigest, digest, loadPlan, validateConfig } from '../src/config.ts';
import type { SnapshotPolicy } from '../src/config.ts';
import { createTask, approveTask, runTask, taskStatus, listTasks, stopTask } from '../src/tasks.ts';
import { TaskStore } from '../src/task-store.ts';
import { Store } from '../src/store.ts';

const policy = (): SnapshotPolicy => ({ profile: 'workspace-observation-v1', readPaths: ['src', 'test'], excludePaths: [] });
const input = (id = 'observe', gates = ['unit']) => ({ id, title: '입력 관찰', goal: '과거 PASS의 변경 감지', declaredModifyPaths: [], gateIds: gates, maxAttempts: 5 });
const code = (name: string) => (e: unknown) => (e as { code?: string }).code === name;
async function setup() {
  const f = await fixture(); f.config.snapshot = policy();
  await f.put('src/value.txt', 'green'); await f.save();
  const context = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath };
  const contract = await createTask(context, input()); const store = new TaskStore(f.state, f.workspace);
  await approveTask(context, contract.id, contract.integrityDigest);
  return { ...f, context, contract, store };
}

test('observer hashes actual bytes despite restored timestamps, and detects mode/membership/type changes', async () => {
  const f = await fixture();
  try {
    const file = await f.put('src/value.txt', 'first'); const st = await fs.stat(file);
    const observe = () => observeInputs(f.workspace, f.configPath, policy()); const before = await observe();
    await fs.writeFile(file, 'other'); await fs.utimes(file, st.atime, st.mtime);
    assert.ok(compareInputs(before, await observe()).changed.includes('src/value.txt'));
    await fs.writeFile(file, 'first'); await fs.chmod(file, (st.mode & 0o777) ^ 0o100);
    assert.ok(compareInputs(before, await observe()).changed.includes('src/value.txt'));
    await fs.chmod(file, st.mode & 0o777); await f.put('src/new.txt', 'new');
    assert.ok(compareInputs(before, await observe()).changed.includes('src'));
    await fs.unlink(path.join(f.workspace, 'src/new.txt')); await fs.unlink(file);
    assert.ok(compareInputs(before, await observe()).changed.includes('src'));
    await fs.mkdir(file); assert.ok(compareInputs(before, await observe()).changed.includes('src/value.txt'));
  } finally { await f.clean(); }
});

test('observer skips protected/custom excluded contents, aliases and special files without following them', async () => {
  const f = await fixture();
  try {
    const secret = 'synthetic-private-input-not-for-hashing';
    for (const p of ['.env', 'src/.env.local', 'node_modules/pkg/secret.txt', '.git/config', 'private/data', 'src/private.key']) await f.put(p, secret);
    const outside = path.join(f.root, 'outside'); await fs.mkdir(outside); await fs.writeFile(path.join(outside, 'secret'), secret);
    await fs.symlink(outside, path.join(f.workspace, 'alias')); await fs.symlink(path.join(outside, 'secret'), path.join(f.workspace, 'src/link'));
    await fs.link(path.join(outside, 'secret'), path.join(f.workspace, 'src/hard'));
    execFileSync('/usr/bin/mkfifo', [path.join(f.workspace, 'src/fifo')]);
    const p: SnapshotPolicy = { profile: 'workspace-observation-v1', readPaths: ['.', '.env', 'alias/secret'], excludePaths: ['private'] };
    const observed = await observeInputs(f.workspace, f.configPath, p); const text = JSON.stringify(observed);
    assert.ok(!text.includes(secret)); assert.ok(!text.includes(byteDigest(Buffer.from(secret))));
    assert.equal(observed.entries.find(e => e.path === '.env')?.kind, 'excluded');
    assert.equal(observed.entries.find(e => e.path === 'src/hard')?.contentDigest, null);
    assert.equal(observed.entries.find(e => e.path === 'src/link')?.kind, 'symlink');
    assert.equal(observed.entries.find(e => e.path === 'src/fifo')?.kind, 'special');
    assert.equal(observed.entries.find(e => e.path === 'alias/secret')?.contentDigest, null);
    assert.ok(observed.issues.includes('INPUT_ALIAS')); assert.ok(observed.issues.includes('INPUT_NOT_READ'));
    assert.equal(compareInputs(observed, observed).matched, false);
  } finally { await f.clean(); }
});

test('oversized, missing and cancelled observations stay bounded/unknown, never silently complete', async () => {
  const f = await fixture();
  try {
    const big = await fs.open(await f.put('src/big', ''), 'r+'); await big.truncate(OBSERVATION_LIMITS.fileBytes + 1); await big.close();
    const p = policy(); p.readPaths.push('missing');
    const observed = await observeInputs(f.workspace, f.configPath, p);
    assert.ok(observed.issues.includes('OBSERVATION_BYTE_LIMIT')); assert.ok(observed.issues.includes('MISSING_INPUT'));
    assert.equal(observed.entries.find(e => e.path === 'src/big')?.contentDigest, null);
    assert.equal(observed.completeness, 'partial'); assert.equal(observed.stability, 'unverified'); assert.equal(compareInputs(observed, observed).matched, false);
    const cancelled = await observeInputs(f.workspace, f.configPath, p, AbortSignal.abort());
    assert.equal(cancelled.bytesRead, 0); assert.deepEqual(cancelled.entries, []); assert.ok(cancelled.issues.includes('OBSERVATION_CANCELLED'));
  } finally { await f.clean(); }
});

test('entry cap does not mistake a truncated inventory for matching inputs', async t => {
  const f = await fixture();
  try {
    for (let i = 0; i < OBSERVATION_LIMITS.entries + 1; i++) await f.put(`src/f${i}`, '');
    // Exercise the entry limit independently of machine load; the time limit has its own fixture.
    t.mock.method(performance, 'now', () => 0);
    const observed = await observeInputs(f.workspace, f.configPath, policy());
    t.mock.restoreAll();
    assert.ok(observed.entries.length <= OBSERVATION_LIMITS.entries); assert.ok(observed.issues.includes('OBSERVATION_ENTRY_LIMIT'));
    assert.equal(compareInputs(observed, observed).matched, false);
  } finally { await f.clean(); }
});

test('Git skip-worktree/assume-unchanged and ignore rules do not replace actual-byte observation', async () => {
  const f = await fixture();
  try {
    await f.put('src/value.txt', 'first'); await f.put('.gitignore', 'ignored/\n'); await f.put('ignored/input', 'old');
    const git = (...args: string[]) => execFileSync('/usr/bin/git', ['-C', f.workspace, '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', ...args],
      { env: { PATH: '/usr/bin:/bin', HOME: process.env.HOME, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' }, encoding: 'utf8' });
    git('init', '-q'); git('add', 'src/value.txt', '.gitignore'); git('update-index', '--skip-worktree', 'src/value.txt'); git('update-index', '--assume-unchanged', 'src/value.txt');
    const p = policy(); p.readPaths.push('ignored'); const before = await observeInputs(f.workspace, f.configPath, p);
    await f.put('src/value.txt', 'other'); await f.put('ignored/input', 'new'); assert.equal(git('diff', '--name-only'), '');
    const changes = compareInputs(before, await observeInputs(f.workspace, f.configPath, p)).changed;
    assert.ok(changes.includes('src/value.txt')); assert.ok(changes.includes('ignored/input'));
  } finally { await f.clean(); }
});

test('task PASS remains immutable while source changes become STALE, and new runs keep fixed-plan red/green history', async () => {
  const f = await fixture();
  try {
    f.config.snapshot = policy(); await f.put('src/value.txt', 'green');
    await f.put('test/pass.test.mjs', "import{test}from'node:test';import fs from'node:fs';import assert from'node:assert/strict';test('value',()=>assert.equal(fs.readFileSync('src/value.txt','utf8'),'green'));");
    await f.save(); const ctx = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath };
    const c = await createTask(ctx, input()); await approveTask(ctx, c.id, c.integrityDigest);
    const first = await runTask(ctx, c.id); assert.equal(first.result.status, 'ACTUAL_PASS'); assert.equal(first.task.freshness, 'UNKNOWN');
    assert.equal(first.task.gates[0].current.comparison, 'MATCHED_OBSERVATIONS');
    const file = path.join(f.state, 'runs', first.result.evidenceId!, 'evidence.json'); const bytes = await fs.readFile(file);
    await f.put('src/value.txt', 'red00'); const stale = await taskStatus(ctx, c.id);
    assert.equal(stale.freshness, 'STALE'); assert.equal(stale.gates[0].latestStatus, 'ACTUAL_PASS'); assert.ok(stale.gates[0].current.changedPaths.includes('src/value.txt'));
    assert.deepEqual(await fs.readFile(file), bytes); assert.equal((await new Store(f.state).read(first.result.evidenceId!)).status, 'ACTUAL_PASS');
    assert.equal((await runTask(ctx, c.id)).result.status, 'ACTUAL_FAIL');
    await f.put('src/value.txt', 'green'); const green = await runTask(ctx, c.id);
    assert.equal(green.result.status, 'ACTUAL_PASS'); assert.equal(green.task.freshness, 'UNKNOWN'); assert.equal(green.task.completion, 'UNAVAILABLE');
    assert.deepEqual(green.task.history.map(h => h.status), ['ACTUAL_PASS', 'ACTUAL_FAIL', 'ACTUAL_PASS']);
    assert.equal(green.task.history[1].current.freshness, 'STALE'); assert.equal(green.task.planDigest, c.planDigest);
  } finally { await f.clean(); }
});

test('one common observed input domain invalidates every Gate, not just the most recent Gate', async () => {
  const f = await fixture();
  try {
    f.config.snapshot = policy(); f.config.gates.second = testGate(); await f.put('src/shared.txt', 'before'); await f.save();
    const ctx = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath }; const c = await createTask(ctx, input('both', ['unit', 'second'])); await approveTask(ctx, c.id, c.integrityDigest);
    await runTask(ctx, c.id, 'unit'); await runTask(ctx, c.id, 'second'); await f.put('src/shared.txt', 'after');
    const s = await taskStatus(ctx, c.id); assert.deepEqual(s.gates.map(g => g.current.freshness), ['STALE', 'STALE']);
    assert.deepEqual(s.gates.map(g => g.latestStatus), ['ACTUAL_PASS', 'ACTUAL_PASS']);
  } finally { await f.clean(); }
});

test('before/after changes during the observation window are STALE; A-to-B-to-A equality is never FRESH', async () => {
  for (const restore of [false, true]) {
    const f = await fixture();
    try {
      f.config.snapshot = policy(); await f.put('src/value.txt', 'first');
      await f.put('test/pass.test.mjs', `import{test}from'node:test';import fs from'node:fs';test('mutation',()=>{fs.writeFileSync('src/value.txt','other');${restore ? "fs.writeFileSync('src/value.txt','first');" : ''}});`);
      await f.save(); const ctx = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath }; const c = await createTask(ctx, input()); await approveTask(ctx, c.id, c.integrityDigest);
      const r = await runTask(ctx, c.id); assert.equal(r.result.status, 'ACTUAL_PASS'); assert.equal(r.result.freshness, 'UNKNOWN');
      assert.equal(r.task.freshness, restore ? 'UNKNOWN' : 'STALE'); assert.equal(r.task.completion, 'UNAVAILABLE');
      if (restore) assert.equal(r.task.gates[0].current.comparison, 'MATCHED_OBSERVATIONS');
      else assert.ok(r.task.gates[0].current.reasons.includes('INPUTS_CHANGED_DURING_WINDOW'));
    } finally { await f.clean(); }
  }
});

test('frozen input policy is independent of edited config; config drift is checked before new path resolution', async () => {
  const f = await setup();
  try {
    await runTask(f.context, f.contract.id);
    f.config.snapshot!.readPaths = ['newly-requested-private']; f.config.gates.unit.executable = '/definitely-not-approved'; await f.save();
    const currentPlan = await observePlan(f.workspace, f.configPath, f.contract.configDigest, f.contract.planDigest);
    assert.equal(currentPlan.state, 'CHANGED'); assert.equal(currentPlan.reason, 'PLAN_DRIFT');
    await assert.rejects(loadPlan(f.workspace, f.configPath, f.contract.configDigest), code('PLAN_DRIFT'));
    const s = await taskStatus(f.context, f.contract.id); assert.equal(s.freshness, 'STALE');
    assert.ok(!s.inputObservation.issues.includes('MISSING_INPUT')); // Original src/test policy, not the new missing root.
    await assert.rejects(runTask(f.context, f.contract.id), code('PLAN_DRIFT'));
    assert.equal((await f.store.read(f.contract.id)).state.attempts.length, 1);
  } finally { await f.clean(); }
});

test('drafts/legacy tasks do not acquire an implicit input snapshot policy; list/stop do not rehash current inputs', async () => {
  const f = await fixture();
  try {
    await f.save(); const ctx = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath };
    const c = await createTask(ctx, input('legacy')); await approveTask(ctx, c.id, c.integrityDigest); await runTask(ctx, c.id);
    await f.put('src/new', 'changed'); const old = await taskStatus(ctx, c.id); assert.equal(old.freshness, 'UNKNOWN'); assert.equal(old.inputObservation.enabled, false);
    assert.equal((await new TaskStore(f.state, f.workspace).read(c.id)).state.attempts[0].observationId, undefined);
    f.config.snapshot = policy(); await f.save(); const draft = await createTask(ctx, input('draft'));
    assert.equal((await taskStatus(ctx, draft.id)).inputObservation.capturedAt, null);
    await approveTask(ctx, draft.id, draft.integrityDigest); assert.equal((await taskStatus(ctx, draft.id)).inputObservation.capturedAt, null);
    await runTask(ctx, draft.id); await f.put('src/new', 'other');
    const list = await listTasks(ctx); assert.ok(list.tasks.every(t => t.inputObservation.capturedAt === null));
    assert.equal((await stopTask(ctx, draft.id)).inputObservation.capturedAt, null);
    assert.equal((await taskStatus(ctx, draft.id)).freshness, 'STALE'); // Explicit status still observes approved reads.
  } finally { await f.clean(); }
});

test('missing/corrupt observations or a removed reference block status and reuse without rewriting verifier evidence', async () => {
  const f = await setup();
  try {
    const r = await runTask(f.context, f.contract.id); const stateFile = path.join(f.store.location(f.contract.id), 'state.json'); const stateBytes = await fs.readFile(stateFile);
    const { state } = await f.store.read(f.contract.id); const file = path.join(f.store.location(f.contract.id), 'observations', state.attempts[0].observationId! + '.json'); const bytes = await fs.readFile(file);
    assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
    await fs.writeFile(file, '{}'); await assert.rejects(taskStatus(f.context, f.contract.id)); await assert.rejects(runTask(f.context, f.contract.id));
    await fs.unlink(file); await assert.rejects(taskStatus(f.context, f.contract.id)); await fs.writeFile(file, bytes, { mode: 0o600 });
    const tampered = JSON.parse(stateBytes.toString()); delete tampered.attempts[0].observationId;
    const { integrityDigest: _, ...body } = tampered; tampered.integrityDigest = digest(body); await fs.writeFile(stateFile, JSON.stringify(tampered));
    await assert.rejects(taskStatus(f.context, f.contract.id), code('TASK_OBSERVATION_MISSING'));
    await fs.writeFile(stateFile, stateBytes); assert.equal((await taskStatus(f.context, f.contract.id)).freshness, 'UNKNOWN');
    assert.equal((await new Store(f.state).read(r.result.evidenceId!)).status, 'ACTUAL_PASS');
  } finally { await f.clean(); }
});

test('observation commit failure retains the reservation and does not adopt the orphan core PASS', async () => {
  const f = await setup(); const save = TaskStore.prototype.saveObservation;
  try {
    TaskStore.prototype.saveObservation = async () => { throw Error('injected observation commit failure'); };
    await assert.rejects(runTask(f.context, f.contract.id), code('TASK_NEEDS_RECONCILIATION')); TaskStore.prototype.saveObservation = save;
    const s = await taskStatus(f.context, f.contract.id); assert.equal(s.phase, 'OPERATION_PENDING'); assert.equal(s.history.length, 0);
    const [id] = await fs.readdir(path.join(f.state, 'runs')); assert.equal((await new Store(f.state).read(id)).status, 'ACTUAL_PASS');
    await assert.rejects(runTask(f.context, f.contract.id), code('TASK_BUSY_OR_UNRECONCILED'));
  } finally { TaskStore.prototype.saveObservation = save; await f.clean(); }
});

test('stop control is revalidated after observation publication before releasing the task reservation', async () => {
  const f = await setup(); const save = TaskStore.prototype.saveObservation;
  try {
    TaskStore.prototype.saveObservation = async function(id, body) {
      const saved = await save.call(this, id, body);
      await fs.writeFile(path.join(this.location(id), 'stop.json'), '{}', { mode: 0o600 });
      return saved;
    };
    await assert.rejects(runTask(f.context, f.contract.id), code('TASK_NEEDS_RECONCILIATION')); TaskStore.prototype.saveObservation = save;
    const { state } = await f.store.read(f.contract.id); assert.ok(state.active); assert.equal(state.attempts.length, 0);
    assert.equal(await f.store.locked(f.contract.id), true);
    assert.equal((await fs.readdir(path.join(f.store.location(f.contract.id), 'observations'))).length, 1);
    await assert.rejects(runTask(f.context, f.contract.id), code('TASK_BUSY_OR_UNRECONCILED'));
  } finally { TaskStore.prototype.saveObservation = save; await f.clean(); }
});

test('a non-dispatched BUSY reservation has no execution freshness, even with recorded input observations', async () => {
  const f = await setup(); let release: (() => Promise<void>) | null = null;
  try {
    release = await new Store(f.state).acquire(digest(f.workspace), randomUUID()); assert.ok(release);
    const r = await runTask(f.context, f.contract.id); assert.deepEqual(r.result.reasonCodes, ['BUSY']);
    assert.equal(r.task.freshness, 'UNKNOWN'); assert.deepEqual(r.task.gates[0].current.reasons, ['NOT_EXECUTED']);
    assert.ok((await f.store.read(f.contract.id)).state.attempts[0].observationId);
  } finally { await release?.(); await f.clean(); }
});

test('observer open-boundary probe sees allowed reads but no excluded opens; injected EACCES stays unknown', async () => {
  const f = await fixture(); const open = mutableFs.open; const opened: string[] = [];
  try {
    await f.put('src/allowed', 'allowed'); await f.put('src/unreadable', 'synthetic unreadable input'); await f.put('.env', 'synthetic secret'); await f.put('private/data', 'private');
    mutableFs.open = async (target, flags, mode) => {
      opened.push(String(target));
      if (String(target).endsWith('/src/unreadable')) throw Object.assign(Error('injected permission error'), { code: 'EACCES' });
      return open(target, flags, mode);
    };
    syncBuiltinESMExports();
    const observed = await observeInputs(f.workspace, f.configPath, { profile: 'workspace-observation-v1', readPaths: ['.'], excludePaths: ['private'] });
    assert.ok(opened.includes(path.join(f.workspace, 'src/allowed'))); assert.ok(!opened.includes(path.join(f.workspace, '.env')));
    assert.ok(!opened.some(p => p.startsWith(path.join(f.workspace, 'private') + '/')));
    assert.equal(observed.entries.find(e => e.path === 'src/unreadable')?.contentDigest, null); assert.ok(observed.issues.includes('UNREADABLE_INPUT'));
    assert.equal(compareInputs(observed, observed).matched, false);
  } finally { mutableFs.open = open; syncBuiltinESMExports(); await f.clean(); }
});

test('a partial after-observation cannot hide a known before/current byte mismatch', async () => {
  const f = await fixture();
  try {
    await f.put('src/value', 'old'); const before = await observeInputs(f.workspace, f.configPath, policy());
    const after = structuredClone(before); after.entries.forEach(e => { e.contentDigest = null; }); after.issues.push('UNREADABLE_INPUT');
    await f.put('src/value', 'new'); const current = await observeInputs(f.workspace, f.configPath, policy());
    const plan = { state: 'MATCH' as const, planDigest: digest('fixture-plan'), reason: null };
    const result = freshness({ schemaVersion: 1, recordType: 'verifier-input-observation', id: randomUUID(), taskId: 'fixture',
      contractDigest: digest('fixture-contract'), evidenceId: randomUUID(), before, after, afterPlan: plan, integrityDigest: digest('unit fixture') }, current, plan, true);
    assert.equal(result.freshness, 'STALE'); assert.ok(result.changedPaths.includes('src/value'));
  } finally { await f.clean(); }
});

test('observation references are bound to their exact evidence, not merely the task', async () => {
  const f = await setup();
  try {
    await runTask(f.context, f.contract.id); await runTask(f.context, f.contract.id);
    const { state } = await f.store.read(f.contract.id); state.attempts[1].observationId = state.attempts[0].observationId;
    const { integrityDigest: _, ...body } = state;
    await fs.writeFile(path.join(f.store.location(f.contract.id), 'state.json'), JSON.stringify({ ...body, integrityDigest: digest(body) }));
    await assert.rejects(taskStatus(f.context, f.contract.id), code('TASK_OBSERVATION_MISMATCH'));
    await assert.rejects(runTask(f.context, f.contract.id), code('TASK_OBSERVATION_MISMATCH'));
    assert.equal((await fs.readdir(path.join(f.state, 'runs'))).length, 2);
  } finally { await f.clean(); }
});

test('snapshot config accepts only explicit relative roots and no completeness/approval/control injection', async () => {
  const f = await fixture();
  try {
    for (const changes of [{ readPaths: [] }, { readPaths: ['../outside'] }, { readPaths: ['src/*'] }, { excludePaths: ['/etc'] }, { profile: 'immutable' }, { complete: true }, { requiredControls: [] }]) {
      assert.throws(() => validateConfig({ ...f.config, snapshot: { ...policy(), ...changes } }));
    }
    f.config.snapshot = policy(); await f.save();
    await assert.rejects(createTask({ workspace: f.workspace, stateRoot: f.state, configPath: f.configPath }, { ...input(), snapshotPolicy: policy() }));
  } finally { await f.clean(); }
});
